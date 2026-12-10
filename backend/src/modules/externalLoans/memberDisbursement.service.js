import mongoose from 'mongoose';
import AppError from '../../utils/AppError.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import ChamaLoan from '../../models/ChamaLoan.js';
import ContributionPayment from '../../models/ContributionPayment.js';
import ExternalLoanRequest from '../../models/ExternalLoanRequest.js';
import ExternalLoanPolicy from '../../models/ExternalLoanPolicy.js';
import DisbursementAssessment from '../../models/DisbursementAssessment.js';
import MemberDisbursement from '../../models/MemberDisbursement.js';
import MemberWallet from '../../models/MemberWallet.js';
import ExternalLoanInventoryCheck from '../../models/ExternalLoanInventoryCheck.js';
import { verifyMemberWalletPin, creditMemberWallet } from '../finance/memberWallet.service.js';
import paymentService from '../../payment/payment.service.js';
import { PAYMENT_PROVIDER, PAYMENT_TYPE } from '../../payment/payment.constants.js';
import { getExistingOutstanding } from '../loans/loanSavings.service.js';
import * as accounting from './externalLoanAccounting.service.js';
import * as itemRegistry from './externalLoanItemRegistry.service.js';
import { withTransaction } from '../../utils/transaction.js';
import { AUDIT_ACTIONS } from '../../constants/audit.constants.js';
import { recordExternalLoanAudit } from './externalLoanAudit.service.js';

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const number = (value) => Number(value?.toString?.() ?? value ?? 0);
const id = (value) => String(value);
const positive = (value, label) => {
  const result = Number(value);
  if (!Number.isFinite(result) || result <= 0) throw new AppError(`${label} must be greater than zero`, 400);
  return result;
};

const DEFAULT_POLICY = {
  minimumContributionMonths: 6, minimumTotalContributions: 0,
  maximumMemberPrincipal: 100000, maximumDebtToIncomeRatio: 0.4,
  collateralRequiredAbove: 50000, insuranceRequiredAbove: 100000,
  physicalInventoryCheckIntervalDays: 90, autoApproveScore: 80, defaultAfterDays: 90,
  contributionOffsetEnabled: true, delinquencyAlertThresholdDays: 30,
};

function monthsSince(date) {
  if (!date) return 0;
  const then = new Date(date);
  const now = new Date();
  return Math.max(0, (now.getFullYear() - then.getFullYear()) * 12 + now.getMonth() - then.getMonth());
}

async function memberOpenDebt(chamaId, membershipId) {
  const [internalOutstanding, internalLoans] = await Promise.all([
    getExistingOutstanding(chamaId, membershipId),
    ChamaLoan.find({ chama_id: chamaId, membership_id: membershipId, status: { $in: ['disbursed', 'active', 'partially_repaid', 'overdue'] } }).select('repayment_schedule').lean(),
  ]);
  const activeExternal = await MemberDisbursement.find({ chamaId, membershipId, status: { $in: ['approved', 'disbursed'] } }).select('repaymentObligation repayments').lean();
  const externalOutstanding = activeExternal.reduce((sum, row) => sum + Math.max(0, number(row.repaymentObligation.total) - (row.repayments || []).reduce((paid, repayment) => paid + number(repayment.amount), 0)), 0);
  const monthlyExternal = activeExternal.reduce((sum, row) => sum + number(row.repaymentObligation.monthlyAmount), 0);
  const monthlyInternal = internalLoans.reduce((sum, loan) => {
    const next = (loan.repayment_schedule || []).filter((item) => item.status !== 'paid').sort((a, b) => new Date(a.due_date) - new Date(b.due_date))[0];
    return sum + Math.max(0, number(next?.total_due) - number(next?.principal_paid) - number(next?.interest_paid));
  }, 0);
  return { outstanding: round2(internalOutstanding + externalOutstanding), monthly: round2(monthlyInternal + monthlyExternal) };
}

async function memberContributionTotal(chamaId, membershipId) {
  const rows = await ContributionPayment.aggregate([
    { $match: { owner_type: 'Chama', owner_id: new mongoose.Types.ObjectId(id(chamaId)), participant_type: 'ChamaMembership', participant_id: new mongoose.Types.ObjectId(id(membershipId)), status: 'completed' } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  return number(rows[0]?.total);
}

export async function getPolicy(chamaId) {
  const stored = await ExternalLoanPolicy.findOne({ chamaId }).lean();
  return { ...DEFAULT_POLICY, ...(stored || {}), chamaId };
}

export async function updatePolicy(chamaId, body, userId = null) {
  const allowed = Object.keys(DEFAULT_POLICY);
  const update = {};
  for (const key of allowed) {
    if (body[key] === undefined) continue;
    if (key === 'contributionOffsetEnabled') {
      if (typeof body[key] !== 'boolean') throw new AppError('contributionOffsetEnabled must be true or false', 400);
      update[key] = body[key];
      continue;
    }
    const value = Number(body[key]);
    if (!Number.isFinite(value) || value < 0) throw new AppError(`${key} must be a non-negative number`, 400);
    update[key] = value;
  }
  if (!Object.keys(update).length) throw new AppError('Provide at least one policy setting to update', 400);
  if (update.maximumDebtToIncomeRatio !== undefined && update.maximumDebtToIncomeRatio > 1) throw new AppError('maximumDebtToIncomeRatio must be between 0 and 1', 400);
  if (update.autoApproveScore !== undefined && update.autoApproveScore > 100) throw new AppError('autoApproveScore must be between 0 and 100', 400);
  if (update.defaultAfterDays !== undefined && (update.defaultAfterDays < 1 || update.defaultAfterDays > 365)) throw new AppError('defaultAfterDays must be between 1 and 365', 400);
  if (update.delinquencyAlertThresholdDays !== undefined && (!Number.isInteger(update.delinquencyAlertThresholdDays) || update.delinquencyAlertThresholdDays < 1 || update.delinquencyAlertThresholdDays > 365)) throw new AppError('delinquencyAlertThresholdDays must be a whole number between 1 and 365', 400);
  if (update.physicalInventoryCheckIntervalDays !== undefined && (!Number.isInteger(update.physicalInventoryCheckIntervalDays) || update.physicalInventoryCheckIntervalDays < 1 || update.physicalInventoryCheckIntervalDays > 365)) throw new AppError('physicalInventoryCheckIntervalDays must be a whole number from 1 to 365', 400);
  const previous = await ExternalLoanPolicy.findOne({ chamaId }).lean();
  const policy = await ExternalLoanPolicy.findOneAndUpdate({ chamaId }, { $set: update, $setOnInsert: { chamaId } }, { upsert: true, new: true, runValidators: true });
  if (userId) await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_POLICY_UPDATED, resourceType: 'ExternalLoanPolicy', resourceId: policy._id, before: previous, after: policy.toObject() });
  return policy;
}

export async function assessMember({ chamaId, externalLoanId, membershipId, userId, body }) {
  const [request, membership] = await Promise.all([
    ExternalLoanRequest.findOne({ _id: externalLoanId, chamaId }),
    ChamaMembership.findOne({ _id: membershipId, chama_id: chamaId, status: 'active' }).lean(),
  ]);
  if (!request) throw new AppError('External loan request not found', 404);
  if (request.status !== 'disbursed') throw new AppError('Member assessments require a disbursed chama-level external loan', 409);
  if (!membership) throw new AppError('Active chama membership not found', 404);
  const existingPlans = await MemberDisbursement.find({ externalLoanId, chamaId, membershipId, status: 'planned' }).lean();
  let requestedPrincipal = positive(body.requestedPrincipal, 'Member principal');
  let requestedItemId = null;
  let requestedQuantity = null;
  let plannedAllocation = null;
  const requestedType = request.purpose === 'items' ? 'item' : request.purpose === 'mixed' ? body.disbursementType : 'cash';
  if (!['cash', 'item'].includes(requestedType)) throw new AppError('Choose whether this member receives cash or a marketplace item', 400);
  if (requestedType === 'item') {
    if (!mongoose.isValidObjectId(body.itemId)) throw new AppError('Select a catalog item from the chama external loan', 400);
    requestedQuantity = Number(body.quantity ?? 1);
    if (!Number.isInteger(requestedQuantity) || requestedQuantity < 1) throw new AppError('Item quantity must be a positive whole number', 400);
    const item = (request.items || []).find((row) => String(row.listingId) === String(body.itemId));
    if (!item) throw new AppError('This item was not included in the chama external loan request', 400);
    plannedAllocation = existingPlans.find((row) => row.disbursementType === 'item' && String(row.itemDetails?.itemId) === String(body.itemId)) || null;
    if (existingPlans.length && !plannedAllocation) throw new AppError('This member should be assessed against the item assigned in the submitted allocation plan', 409);
    const already = await MemberDisbursement.aggregate([
      { $match: { externalLoanId: new mongoose.Types.ObjectId(id(externalLoanId)), 'itemDetails.itemId': String(body.itemId) } },
      { $group: { _id: null, quantity: { $sum: '$itemDetails.quantity' } } },
    ]);
    const reservedByThisPlan = Number(plannedAllocation?.itemDetails?.quantity || 0);
    if (number(already[0]?.quantity) - reservedByThisPlan + requestedQuantity > item.quantity) throw new AppError('Requested member quantity exceeds the item quantity available to the chama', 409);
    const catalogValue = round2(item.unitCost * requestedQuantity);
    if (catalogValue !== requestedPrincipal) throw new AppError('Member principal must match the catalog item value and quantity', 400);
    if (plannedAllocation && (requestedQuantity !== Number(plannedAllocation.itemDetails.quantity) || Math.abs(requestedPrincipal - Number(plannedAllocation.repaymentObligation.principal)) > 0.01)) {
      throw new AppError('The assessment must match the member allocation plan', 409);
    }
    requestedItemId = item.listingId;
  } else if (body.itemId || body.quantity) {
    throw new AppError('Cash assessments cannot include item details', 400);
  } else {
    plannedAllocation = existingPlans.find((row) => row.disbursementType === 'cash') || null;
    if (existingPlans.length && !plannedAllocation) throw new AppError('This member should be assessed against the cash allocation assigned in the submitted plan', 409);
    if (plannedAllocation && Math.abs(requestedPrincipal - Number(plannedAllocation.repaymentObligation.principal)) > 0.01) {
      throw new AppError('The assessment amount must match the member allocation plan', 409);
    }
  }
  const declaredMonthlyIncome = Number(body.declaredMonthlyIncome);
  if (!Number.isFinite(declaredMonthlyIncome) || declaredMonthlyIncome <= 0) throw new AppError('Declared monthly income must be greater than zero for a debt-to-income assessment', 400);
  const collateral = body.collateralPledged || plannedAllocation?.collateralPledged || {};
  const hasCollateral = Boolean(String(collateral.type || '').trim() || String(collateral.description || '').trim());
  const policy = await getPolicy(chamaId);
  const contributionPeriodMonths = monthsSince(membership.joined_at);
  const [totalContributions, debt, defaultedInternalLoan, defaultedExternalLoan] = await Promise.all([
    memberContributionTotal(chamaId, membershipId),
    memberOpenDebt(chamaId, membershipId),
    ChamaLoan.exists({ chama_id: chamaId, membership_id: membershipId, status: 'defaulted' }),
    MemberDisbursement.exists({ chamaId, membershipId, status: 'defaulted' }),
  ]);
  const hasDefaultedLoan = Boolean(defaultedInternalLoan || defaultedExternalLoan);
  const memberInDifficulty = await MemberDisbursement.exists({ chamaId, membershipId, status: 'disbursed', 'difficulty.flagged': true });
  const contributionPeriodMet = contributionPeriodMonths >= policy.minimumContributionMonths;
  const minimumContributionsMet = totalContributions >= policy.minimumTotalContributions;
  const memberCapMet = requestedPrincipal <= policy.maximumMemberPrincipal;
  const collateralRequirementMet = requestedPrincipal <= policy.collateralRequiredAbove || hasCollateral;
  const memberMonthlyPayment = Number(request.approvedTerms.totalRepayable) * requestedPrincipal / Number(request.approvedTerms.principal) / Number(request.approvedTerms.durationMonths);
  const debtToIncomeRatio = round2((debt.monthly + memberMonthlyPayment) / declaredMonthlyIncome);
  const debtToIncomeMet = debtToIncomeRatio <= policy.maximumDebtToIncomeRatio;
  const tenureScore = policy.minimumContributionMonths > 0 ? Math.min(1, contributionPeriodMonths / policy.minimumContributionMonths) : 1;
  const contributionScore = policy.minimumTotalContributions > 0 ? Math.min(1, totalContributions / policy.minimumTotalContributions) : 1;
  const capScore = Math.max(0, 1 - 0.5 * requestedPrincipal / policy.maximumMemberPrincipal);
  const dtiScore = policy.maximumDebtToIncomeRatio > 0 ? Math.max(0, 1 - 0.5 * debtToIncomeRatio / policy.maximumDebtToIncomeRatio) : (debtToIncomeRatio === 0 ? 1 : 0);
  const riskScore = Math.round((tenureScore * 20 + contributionScore * 20 + capScore * 20 + dtiScore * 30 + (collateralRequirementMet ? 10 : 0)));
  const failedHardGate = !contributionPeriodMet || !minimumContributionsMet || !memberCapMet || !collateralRequirementMet || hasDefaultedLoan || Boolean(memberInDifficulty) || !debtToIncomeMet;
  const decision = failedHardGate ? 'reject' : (riskScore >= policy.autoApproveScore ? 'approve' : 'manual_review');
  const assessment = await DisbursementAssessment.create({
    externalLoanId, chamaId, membershipId, assessedBy: userId, requestedPrincipal, requestedItemId, requestedQuantity,
    declaredMonthlyIncome, riskScore, decision, collateralPledged: collateral,
    criteria: {
      contributionPeriodMonths, contributionPeriodMet, totalContributions, minimumContributionsMet,
      existingLoanBalance: debt.outstanding, debtToIncomeRatio, debtToIncomeMet,
      hasDefaultedLoan, collateralProvided: hasCollateral,
      memberInDifficulty: Boolean(memberInDifficulty), collateralRequirementMet, memberCapMet,
    },
    notes: String(body.notes || '').trim(),
  });
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_MEMBER_ASSESSED, resourceType: 'DisbursementAssessment', resourceId: assessment._id, after: { externalLoanId, membershipId, requestedPrincipal, decision, riskScore } });
  return assessment;
}

function makeSchedule(total, durationMonths, firstDueDate = new Date()) {
  const regular = round2(total / durationMonths);
  let remaining = total;
  return Array.from({ length: durationMonths }, (_, i) => {
    const dueDate = new Date(firstDueDate);
    dueDate.setMonth(dueDate.getMonth() + i + 1);
    const amountDue = i === durationMonths - 1 ? round2(remaining) : regular;
    remaining = round2(remaining - amountDue);
    return { installmentNumber: i + 1, dueDate, amountDue, amountPaid: 0, paidAt: null };
  });
}

export async function approveMemberDisbursement({ chamaId, externalLoanId, assessmentId, userId, body }) {
  const [request, assessment] = await Promise.all([
    ExternalLoanRequest.findOne({ _id: externalLoanId, chamaId }),
    DisbursementAssessment.findOne({ _id: assessmentId, externalLoanId, chamaId }),
  ]);
  if (!request || request.status !== 'disbursed') throw new AppError('Disbursed chama-level external loan not found', 404);
  if (!assessment) throw new AppError('Member assessment not found', 404);
  if (assessment.decision === 'reject') throw new AppError('A failed eligibility assessment cannot be approved', 409);
  if (assessment.decision === 'manual_review' && !String(body.overrideReason || '').trim()) throw new AppError('An override reason is required for manual-review assessments', 400);
  const plannedType = assessment.requestedItemId ? 'item' : 'cash';
  const plannedFilter = {
    externalLoanId, chamaId, membershipId: assessment.membershipId, disbursementType: plannedType, status: 'planned',
    ...(plannedType === 'item' ? { 'itemDetails.itemId': String(assessment.requestedItemId) } : {}),
  };
  const plannedAllocation = await MemberDisbursement.findOne(plannedFilter);
  if (plannedType === 'cash' && await MemberDisbursement.exists({ externalLoanId, membershipId: assessment.membershipId, disbursementType: 'cash', status: { $ne: 'planned' } })) throw new AppError('This member already has a cash disbursement for this external loan', 409);
  const principal = Number(assessment.requestedPrincipal);
  const aggregate = await MemberDisbursement.aggregate([
    { $match: { externalLoanId: new mongoose.Types.ObjectId(id(externalLoanId)) } },
    { $group: { _id: null, principal: { $sum: '$repaymentObligation.principal' } } },
  ]);
  const allocated = number(aggregate[0]?.principal);
  const previouslyReserved = Number(plannedAllocation?.repaymentObligation?.principal || 0);
  if (allocated - previouslyReserved + principal > Number(request.disbursement.amount)) throw new AppError('Member allocations cannot exceed the amount received by the chama', 409);

  const durationMonths = Number(request.approvedTerms.durationMonths);
  const totalRepayable = Number(request.approvedTerms.totalRepayable);
  const interest = round2(totalRepayable - Number(request.approvedTerms.principal));
  const memberInterest = round2(interest * principal / Number(request.approvedTerms.principal));
  const memberTotal = round2(principal + memberInterest);
  const monthlyAmount = round2(memberTotal / durationMonths);
  const type = body.disbursementType;
  if (!['cash', 'item'].includes(type)) throw new AppError('Disbursement type must be cash or item', 400);
  if ((request.purpose === 'cash' && type !== 'cash') || (request.purpose === 'items' && type !== 'item')) throw new AppError('Member allocation type must match the chama external loan purpose', 400);
  let cashAmount = null;
  let itemDetails = {};
  if (type === 'cash') {
    if (assessment.requestedItemId) throw new AppError('This assessment is for an item allocation, not cash', 409);
    cashAmount = positive(body.cashAmount ?? principal, 'Cash amount');
    if (cashAmount !== principal) throw new AppError('Cash amount must match the assessed principal', 400);
  } else {
    if (!assessment.requestedItemId) throw new AppError('The assessment must specify the catalog item before approval', 409);
    itemDetails = body.itemDetails || {};
    if (String(itemDetails.itemId) !== String(assessment.requestedItemId)) throw new AppError('Selected item must match the member assessment', 400);
    itemDetails.quantity = Number(itemDetails.quantity ?? 1);
    if (!Number.isInteger(itemDetails.quantity) || itemDetails.quantity < 1 || itemDetails.quantity !== assessment.requestedQuantity) throw new AppError('Item quantity must match the member assessment', 400);
    const requestedItem = (request.items || []).find((item) => String(item.listingId) === String(itemDetails.itemId));
    if (!requestedItem) throw new AppError('This item was not included in the chama external loan request', 400);
    const priorItemAllocations = await MemberDisbursement.aggregate([
      { $match: { externalLoanId: new mongoose.Types.ObjectId(id(externalLoanId)), 'itemDetails.itemId': String(itemDetails.itemId) } },
      { $group: { _id: null, quantity: { $sum: '$itemDetails.quantity' } } },
    ]);
    const alreadyAllocated = number(priorItemAllocations[0]?.quantity) - Number(plannedAllocation?.itemDetails?.quantity || 0);
    if (alreadyAllocated + itemDetails.quantity > requestedItem.quantity) throw new AppError('Member allocations exceed the quantity requested from VeriCircle', 409);
    if (Math.abs(Number(requestedItem.unitCost) * itemDetails.quantity - principal) > 0.01) throw new AppError('Member principal must match the requested catalog item value and quantity', 400);
    itemDetails = {
      ...itemDetails,
      itemName: requestedItem.itemName,
      unitValue: requestedItem.unitCost,
    };
  }
  const firstDueDate = body.firstDueDate ? new Date(body.firstDueDate) : new Date();
  if (Number.isNaN(firstDueDate.getTime())) throw new AppError('First due date is invalid', 400);
  const disbursementData = {
    externalLoanId, chamaId, membershipId: assessment.membershipId, disbursementType: type,
    cashAmount, itemDetails,
    repaymentObligation: { principal, interest: memberInterest, total: memberTotal, monthlyAmount },
    collateralPledged: body.collateralPledged || assessment.collateralPledged || plannedAllocation?.collateralPledged || {}, assessmentId,
    overrideReason: String(body.overrideReason || '').trim() || null,
    approvedBy: userId,
    approvedAt: new Date(), status: 'approved',
    repaymentSchedule: makeSchedule(memberTotal, durationMonths, firstDueDate),
  };
  let disbursement;
  if (plannedAllocation) {
    Object.assign(plannedAllocation, disbursementData);
    disbursement = await plannedAllocation.save();
  } else {
    disbursement = await MemberDisbursement.create(disbursementData);
    if (type === 'item') await itemRegistry.assignRegistryUnits({ requestId: externalLoanId, chamaId, memberDisbursement: disbursement });
  }
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_MEMBER_ALLOCATION_APPROVED, resourceType: 'MemberDisbursement', resourceId: disbursement._id, after: { externalLoanId, membershipId: disbursement.membershipId, principal, disbursementType: type, status: disbursement.status, overrideReason: disbursement.overrideReason } });
  return disbursement;
}

export async function bulkApproveMemberDisbursements({ chamaId, externalLoanId, userId, body }) {
  const rows = body.assessments;
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 50) throw new AppError('Provide between 1 and 50 member assessments to approve', 400);
  const results = [];
  for (const item of rows) {
    try {
      const disbursement = await approveMemberDisbursement({ chamaId, externalLoanId, assessmentId: item.assessmentId, userId, body: item.body || {} });
      results.push({ assessmentId: String(item.assessmentId), success: true, disbursementId: String(disbursement._id) });
    } catch (error) {
      results.push({ assessmentId: String(item.assessmentId || ''), success: false, message: error.message || 'Could not approve allocation' });
    }
  }
  return { results, approvedCount: results.filter((item) => item.success).length, failedCount: results.filter((item) => !item.success).length };
}

export async function recordHandover({ chamaId, disbursementId, userId, body }) {
  return withTransaction(async (session) => {
    const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId }, null, session ? { session } : {});
    if (!record) throw new AppError('Member disbursement not found', 404);
    if (record.status !== 'approved') throw new AppError('Only approved member allocations can be handed over', 409);
    const method = String(body.method || 'cash');
    if (!['cash', 'bank_transfer', 'mpesa', 'wallet', 'other'].includes(method)) throw new AppError('Handover method is invalid', 400);
    record.status = 'disbursed';
    record.disbursementMethod = method;
    record.disbursedBy = userId;
    record.disbursedAt = body.date ? new Date(body.date) : new Date();
    if (Number.isNaN(record.disbursedAt.getTime())) throw new AppError('Handover date is invalid', 400);
    record.handoverReference = String(body.reference || '').trim() || null;
    if (record.disbursementType === 'item') {
      const quantity = Number(record.itemDetails.quantity || 1);
      let units = body.units;
      if (!Array.isArray(units) && quantity === 1) units = [{ serialNumber: body.serialNumber, condition: body.condition }];
      if (!Array.isArray(units) || units.length !== quantity) throw new AppError(`Record exactly ${quantity} item unit(s), including serial number and condition, before handover`, 400);
      units = units.map((unit) => ({ serialNumber: String(unit?.serialNumber || '').trim().toUpperCase(), condition: String(unit?.condition || '').trim() }));
      if (units.some((unit) => !unit.serialNumber || !['new', 'used', 'refurbished'].includes(unit.condition))) throw new AppError('Every item unit needs a serial number and valid condition', 400);
      const serialNumbers = units.map((unit) => unit.serialNumber.toLowerCase());
      if (new Set(serialNumbers).size !== serialNumbers.length) throw new AppError('Serial numbers must be unique within this handover', 400);
      const duplicate = await MemberDisbursement.exists({
        externalLoanId: record.externalLoanId,
        _id: { $ne: record._id },
        $or: [
          { 'itemDetails.serialNumber': { $in: units.map((unit) => unit.serialNumber) } },
          { 'itemDetails.units.serialNumber': { $in: units.map((unit) => unit.serialNumber) } },
        ],
      });
      if (duplicate) throw new AppError('An item serial number is already assigned on this external loan', 409);
      record.itemDetails.units = units;
      record.itemDetails.serialNumber = units.length === 1 ? units[0].serialNumber : null;
      record.itemDetails.condition = units.length === 1 ? units[0].condition : null;
      const policy = await getPolicy(chamaId);
      const highValue = Number(record.repaymentObligation.principal) >= Number(policy.insuranceRequiredAbove);
      const insurance = record.itemDetails.insurance || {};
      if (highValue && (!insurance.policyNumber || Number(insurance.coverageAmount) < Number(record.repaymentObligation.principal) || new Date(insurance.expiresAt || 0) <= new Date())) {
        throw new AppError('Add current insurance covering the full principal before handing over a high-value item', 409);
      }
      await itemRegistry.moveRegistryUnitsToMember({ memberDisbursement: record, userId, units, session });
    }
    const posting = await accounting.postMemberHandover({ record, userId, session });
    record.ledgerDisbursementTransactionId = posting?.transaction?._id || null;
    await record.save(session ? { session } : {});
    await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_MEMBER_DISBURSED, resourceType: 'MemberDisbursement', resourceId: record._id, before: { status: 'approved' }, after: { status: record.status, disbursementType: record.disbursementType, itemDetails: record.itemDetails, cashAmount: record.cashAmount, handoverReference: record.handoverReference, ledgerTransactionId: record.ledgerDisbursementTransactionId }, session });
    return record;
  });
}

export async function confirmMemberReceipt({ chamaId, disbursementId, membershipId, userId, body }) {
  const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId, membershipId });
  if (!record) throw new AppError('Member disbursement not found', 404);
  if (record.disbursementType !== 'item') throw new AppError('Receipt confirmation is only used for item handovers', 409);
  if (!['disbursed', 'repaid', 'defaulted'].includes(record.status) || !record.disbursedAt) throw new AppError('Only handed-over items can be confirmed', 409);
  if (record.receiptConfirmation?.status === 'confirmed') return { record, confirmed: true, alreadyConfirmed: true };
  const expected = (record.itemDetails.units || []).map((unit) => unit.serialNumber).filter(Boolean);
  if (!expected.length && record.itemDetails.serialNumber) expected.push(record.itemDetails.serialNumber);
  if (expected.length !== Number(record.itemDetails.quantity || 1)) throw new AppError('This handover is missing complete serial tracking; ask a chama official to update the handover record', 409);
  if (!Array.isArray(body.serialNumbers)) throw new AppError('Submit the serial number(s) you received', 400);
  const reported = body.serialNumbers.map((value) => String(value || '').trim()).filter(Boolean);
  const normalize = (values) => values.map((value) => value.toLowerCase()).sort();
  const matches = reported.length === expected.length && normalize(reported).every((value, index) => value === normalize(expected)[index]);
  if (!matches) {
    record.receiptConfirmation = {
      status: 'disputed', disputedAt: new Date(), reportedSerialNumbers: reported,
      disputeNote: String(body.note || 'Member reported a mismatch between the handover and received item serial numbers').trim().slice(0, 1000),
    };
    await record.save();
    await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_MEMBER_RECEIPT_DISPUTED, resourceType: 'MemberDisbursement', resourceId: record._id, after: { reportedSerialNumbers: reported, expectedSerialNumbers: expected, note: record.receiptConfirmation.disputeNote } });
    return { record, confirmed: false, disputed: true };
  }
  record.receiptConfirmation = { status: 'confirmed', confirmedAt: new Date(), confirmedBy: userId, confirmedSerialNumbers: reported, disputedAt: null, reportedSerialNumbers: [], disputeNote: null };
  await record.save();
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_MEMBER_RECEIPT_CONFIRMED, resourceType: 'MemberDisbursement', resourceId: record._id, after: { confirmedAt: record.receiptConfirmation.confirmedAt, serialNumbers: reported } });
  return { record, confirmed: true, alreadyConfirmed: false };
}

export async function resolveMemberReceiptDispute({ chamaId, disbursementId, userId, body }) {
  const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId });
  if (!record) throw new AppError('Member disbursement not found', 404);
  if (record.disbursementType !== 'item' || record.receiptConfirmation?.status !== 'disputed') throw new AppError('This item handover has no open receipt dispute', 409);
  if (!Array.isArray(body.units) || body.units.length !== Number(record.itemDetails.quantity || 1)) throw new AppError(`Record exactly ${Number(record.itemDetails.quantity || 1)} verified item unit(s)`, 400);
  const units = body.units.map((unit) => ({ serialNumber: String(unit?.serialNumber || '').trim().toUpperCase(), condition: String(unit?.condition || '').trim() }));
  if (units.some((unit) => !unit.serialNumber || !['new', 'used', 'refurbished'].includes(unit.condition))) throw new AppError('Every verified item needs a serial number and valid condition', 400);
  const normalized = units.map((unit) => unit.serialNumber.toLowerCase());
  if (new Set(normalized).size !== normalized.length) throw new AppError('Serial numbers must be unique', 400);
  const duplicate = await MemberDisbursement.exists({
    externalLoanId: record.externalLoanId,
    _id: { $ne: record._id },
    $or: [
      { 'itemDetails.serialNumber': { $in: units.map((unit) => unit.serialNumber) } },
      { 'itemDetails.units.serialNumber': { $in: units.map((unit) => unit.serialNumber) } },
    ],
  });
  if (duplicate) throw new AppError('An item serial number is already assigned on this external loan', 409);
  const previousUnits = record.itemDetails.units?.length
    ? record.itemDetails.units.map((unit) => ({ serialNumber: unit.serialNumber, condition: unit.condition }))
    : (record.itemDetails.serialNumber ? [{ serialNumber: record.itemDetails.serialNumber, condition: record.itemDetails.condition }] : []);
  const note = String(body.note || '').trim();
  if (!note) throw new AppError('Describe how the chama verified and corrected the item record', 400);
  record.itemDetails.units = units;
  record.itemDetails.serialNumber = units.length === 1 ? units[0].serialNumber : null;
  record.itemDetails.condition = units.length === 1 ? units[0].condition : null;
  record.receiptResolutionHistory.push({ resolvedBy: userId, note, previousUnits, correctedUnits: units });
  record.receiptConfirmation = { status: 'pending', confirmedAt: null, confirmedBy: null, confirmedSerialNumbers: [], disputedAt: null, reportedSerialNumbers: [], disputeNote: null };
  await record.save();
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_MEMBER_RECEIPT_DISPUTE_RESOLVED, resourceType: 'MemberDisbursement', resourceId: record._id, before: { receiptConfirmation: 'disputed', units: previousUnits }, after: { receiptConfirmation: 'pending_member_confirmation', units, note } });
  return record;
}

export async function listMemberDisbursements(chamaId, membershipId) {
  const filter = { chamaId };
  if (membershipId) {
    filter.membershipId = membershipId;
    filter.status = { $ne: 'planned' };
  }
  return MemberDisbursement.find(filter)
    .populate({ path: 'membershipId', select: 'user_id role', populate: { path: 'user_id', select: 'name' } })
    .populate('externalLoanId', 'purpose status approvedTerms')
    .sort({ createdAt: -1 }).lean();
}

export async function recordMemberRepayment({ chamaId, disbursementId, userId, body, source = 'manual', paymentIntentId = null, contributionPayment = null, session: existingSession = null }) {
  const apply = async (session) => {
    const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId }, null, session ? { session } : {});
    if (!record) throw new AppError('Member disbursement not found', 404);
    if (!['disbursed', 'defaulted'].includes(record.status)) throw new AppError('Repayment can only be recorded against an open member allocation', 409);
    if (paymentIntentId && record.repayments.some((payment) => String(payment.paymentIntentId) === String(paymentIntentId))) {
      return { disbursement: record, outstandingBalance: round2(record.repaymentObligation.total - record.repayments.reduce((sum, row) => sum + Number(row.amount), 0)) };
    }
    if (contributionPayment && record.repayments.some((payment) => String(payment.contributionPaymentId) === String(contributionPayment._id))) {
      return { disbursement: record, outstandingBalance: currentOutstanding(record), duplicate: true };
    }
    const amount = positive(body.amount, 'Repayment amount');
    const method = String(body.method || 'mpesa');
    if (!['cash', 'bank_transfer', 'mpesa', 'other'].includes(method)) throw new AppError('Repayment method is invalid', 400);
    const paidBefore = record.repayments.reduce((sum, payment) => sum + Number(payment.amount), 0);
    const outstanding = round2(record.repaymentObligation.total - paidBefore);
    if (amount > outstanding) throw new AppError('Repayment exceeds the member outstanding balance', 400);
    record.repayments.push({ amount, method, source, paymentIntentId, contributionPaymentId: contributionPayment?._id || null, reference: String(body.reference || '').trim() || null, recordedBy: userId });
    const repayment = record.repayments[record.repayments.length - 1];
    let remaining = amount;
    for (const installment of record.repaymentSchedule) {
      const due = round2(installment.amountDue - installment.amountPaid);
      if (due <= 0) continue;
      const applied = Math.min(remaining, due);
      installment.amountPaid = round2(installment.amountPaid + applied);
      if (installment.amountPaid >= installment.amountDue) installment.paidAt = new Date();
      remaining = round2(remaining - applied);
      if (remaining <= 0) break;
    }
    if (round2(outstanding - amount) <= 0) record.status = 'repaid';
    if (record.status === 'repaid') {
      record.sweepAuthorization.enabled = false;
      if (record.contributionOffsetAuthorization) record.contributionOffsetAuthorization.enabled = false;
    }
    if (source === 'contribution_offset') {
      record.contributionOffsetAuthorization ||= { enabled: false, maxPerContribution: 0 };
      record.contributionOffsetAuthorization.lastOffsetAt = new Date();
    }
    const allocation = accounting.allocateRepayment({
      amount, principal: record.repaymentObligation.principal, total: record.repaymentObligation.total,
      previousRepayments: record.repayments.filter((row) => String(row._id) !== String(repayment._id)),
    });
    repayment.principalAmount = allocation.principal;
    repayment.interestAmount = allocation.interest;
    const posting = source === 'contribution_offset'
      ? await accounting.postContributionOffsetRepayment({ record, repayment, contributionPayment, userId, session })
      : await accounting.postMemberRepayment({ record, repayment, userId, session });
    repayment.ledgerTransactionId = posting?.transaction?._id || null;
    await record.save(session ? { session } : {});
    await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_MEMBER_REPAYMENT_RECORDED, resourceType: 'MemberDisbursement', resourceId: record._id, after: { amount, source, principalAmount: repayment.principalAmount, interestAmount: repayment.interestAmount, ledgerTransactionId: repayment.ledgerTransactionId, outstandingBalance: round2(outstanding - amount) }, session });
    return { disbursement: record, outstandingBalance: round2(outstanding - amount) };
  };
  return existingSession ? apply(existingSession) : withTransaction(apply);
}

export async function updateContributionOffsetAuthorization({ chamaId, disbursementId, membershipId, userId, body }) {
  const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId, membershipId });
  if (!record) throw new AppError('Member disbursement not found', 404);
  if (!['disbursed', 'defaulted'].includes(record.status)) throw new AppError('Contribution offsets are available for active member loans', 409);
  record.contributionOffsetAuthorization ||= { enabled: false, maxPerContribution: 0 };
  const membership = await ChamaMembership.findById(membershipId).select('user_id').lean();
  if (String(membership?.user_id) !== String(userId)) throw new AppError('Only the member can authorize contribution offsets', 403);
  if (body.enabled === false) {
    record.contributionOffsetAuthorization.enabled = false;
    record.contributionOffsetAuthorization.revokedAt = new Date();
  } else {
    if (body.enabled !== true) throw new AppError('enabled must be true or false', 400);
    const maxPerContribution = positive(body.maxPerContribution, 'Maximum contribution offset');
    if (maxPerContribution > currentOutstanding(record)) throw new AppError('Maximum contribution offset cannot exceed the outstanding balance', 400);
    record.contributionOffsetAuthorization = { enabled: true, maxPerContribution, authorizedAt: new Date(), revokedAt: null, lastOffsetAt: record.contributionOffsetAuthorization?.lastOffsetAt || null };
  }
  await record.save();
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_CONTRIBUTION_OFFSET_AUTHORIZATION_UPDATED, resourceType: 'MemberDisbursement', resourceId: record._id, after: record.contributionOffsetAuthorization.toObject?.() || record.contributionOffsetAuthorization });
  return record.contributionOffsetAuthorization;
}

export async function applyContributionSurplusOffset({ chamaId, membershipId, surplusAmount, contributionPaymentId, userId = null, session = null, now = new Date() }) {
  let remaining = round2(Math.max(0, Number(surplusAmount) || 0));
  if (remaining <= 0 || !contributionPaymentId) return { applied: 0, remaining };
  const policy = await ExternalLoanPolicy.findOne({ chamaId }).select('contributionOffsetEnabled').lean();
  if (policy?.contributionOffsetEnabled === false) return { applied: 0, remaining, disabledByPolicy: true };
  const payment = await ContributionPayment.findOne({ _id: contributionPaymentId, owner_type: 'Chama', owner_id: chamaId, participant_type: 'ChamaMembership', participant_id: membershipId, status: 'completed' }, null, session ? { session } : {}).lean();
  if (!payment) return { applied: 0, remaining };
  let recordsQuery = MemberDisbursement.find({ chamaId, membershipId, status: { $in: ['disbursed', 'defaulted'] }, 'contributionOffsetAuthorization.enabled': true }).sort({ createdAt: 1 });
  if (session) recordsQuery = recordsQuery.session(session);
  const records = await recordsQuery;
  let applied = 0;
  for (const record of records) {
    const prior = record.repayments.find((row) => String(row.contributionPaymentId) === String(payment._id));
    if (prior) { applied = round2(applied + Number(prior.amount)); remaining = round2(Math.max(0, remaining - Number(prior.amount))); continue; }
    const cap = Number(record.contributionOffsetAuthorization?.maxPerContribution || 0);
    const outstanding = currentOutstanding(record);
    const dueInstallments = (record.repaymentSchedule || []).filter((row) => Number(row.amountPaid) < Number(row.amountDue) && new Date(row.dueDate) <= now);
    const nextInstallment = dueInstallments[0] || (record.repaymentSchedule || []).find((row) => Number(row.amountPaid) < Number(row.amountDue));
    const due = dueInstallments.length
      ? dueInstallments.reduce((sum, row) => sum + Number(row.amountDue) - Number(row.amountPaid), 0)
      : Math.max(0, Number(nextInstallment?.amountDue || 0) - Number(nextInstallment?.amountPaid || 0));
    const amount = round2(Math.min(remaining, cap, outstanding, due));
    if (amount <= 0) continue;
    const member = await ChamaMembership.findById(membershipId).select('user_id').lean();
    if (!member?.user_id) throw new AppError('Member account could not be resolved for contribution offset', 404);
    const repayment = await recordMemberRepayment({ chamaId, disbursementId: record._id, userId: userId || member.user_id, body: { amount, reference: `Contribution ${payment.reference}` }, source: 'contribution_offset', contributionPayment: payment, session });
    const settledAmount = repayment.duplicate ? Number(prior?.amount || 0) : amount;
    applied = round2(applied + settledAmount);
    remaining = round2(Math.max(0, remaining - settledAmount));
  }
  return { applied, remaining };
}

function currentOutstanding(record) {
  return round2(Math.max(0, Number(record.repaymentObligation.total) - record.repayments.reduce((sum, row) => sum + Number(row.amount), 0)));
}

export async function updateSweepAuthorization({ chamaId, disbursementId, membershipId, userId, body }) {
  const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId, membershipId });
  if (!record) throw new AppError('Member disbursement not found', 404);
  if (record.status !== 'disbursed') throw new AppError('Wallet sweep can only be enabled for an active disbursement', 409);
  if (body.enabled === false) {
    record.sweepAuthorization.enabled = false;
    record.sweepAuthorization.revokedAt = new Date();
    await record.save();
    await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_SWEEP_AUTHORIZATION_UPDATED, resourceType: 'MemberDisbursement', resourceId: record._id, after: { enabled: false, revokedAt: record.sweepAuthorization.revokedAt } });
    return record.sweepAuthorization;
  }
  if (body.enabled !== true) throw new AppError('enabled must be true or false', 400);
  const walletThreshold = Number(body.walletThreshold);
  const maxPerRun = positive(body.maxPerRun, 'Maximum sweep amount');
  if (!Number.isFinite(walletThreshold) || walletThreshold < 0) throw new AppError('Wallet threshold must be a non-negative amount', 400);
  if (maxPerRun > currentOutstanding(record)) throw new AppError('Maximum sweep amount cannot exceed the outstanding balance', 400);
  const membership = await ChamaMembership.findById(membershipId).select('user_id').lean();
  await verifyMemberWalletPin(userId, body.walletPin);
  if (String(membership?.user_id) !== String(userId)) throw new AppError('Only the member can authorize wallet sweeps', 403);
  record.sweepAuthorization = { enabled: true, walletThreshold, maxPerRun, authorizedAt: new Date(), revokedAt: null, lastSweepAt: record.sweepAuthorization?.lastSweepAt || null };
  await record.save();
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_SWEEP_AUTHORIZATION_UPDATED, resourceType: 'MemberDisbursement', resourceId: record._id, after: { enabled: true, walletThreshold, maxPerRun, authorizedAt: record.sweepAuthorization.authorizedAt } });
  return record.sweepAuthorization;
}

export async function requestDifficultySupport({ chamaId, disbursementId, membershipId, userId, reason }) {
  const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId, membershipId, status: { $in: ['disbursed', 'defaulted'] } });
  if (!record) throw new AppError('Active member disbursement not found', 404);
  const note = String(reason || '').trim();
  if (!note) throw new AppError('Please describe the difficulty so the chama can offer support', 400);
  record.difficulty = { flagged: true, reason: note, flaggedAt: new Date(), flaggedBy: userId, resolvedAt: null };
  await record.save();
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_DIFFICULTY_REPORTED, resourceType: 'MemberDisbursement', resourceId: record._id, after: { reason: note, flaggedAt: record.difficulty.flaggedAt } });
  return record;
}

export async function requestRestructuring({ chamaId, disbursementId, membershipId, userId, body }) {
  const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId, membershipId, status: { $in: ['disbursed', 'defaulted'] } });
  if (!record) throw new AppError('Open member disbursement not found', 404);
  if (record.restructuringRequests.some((row) => row.status === 'pending')) throw new AppError('A restructuring request is already awaiting review', 409);
  const proposedDurationMonths = Number(body.proposedDurationMonths);
  if (!Number.isInteger(proposedDurationMonths) || proposedDurationMonths < 1 || proposedDurationMonths > 60) throw new AppError('Proposed term must be 1 to 60 months', 400);
  const reason = String(body.reason || '').trim();
  if (!reason) throw new AppError('A reason is required for restructuring', 400);
  record.restructuringRequests.push({ proposedDurationMonths, reason, requestedBy: userId });
  record.difficulty.flagged = true;
  record.difficulty.reason = reason;
  record.difficulty.flaggedAt = new Date();
  record.difficulty.flaggedBy = userId;
  record.difficulty.resolvedAt = null;
  await record.save();
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_RESTRUCTURING_REQUESTED, resourceType: 'MemberDisbursement', resourceId: record._id, after: { requestId: record.restructuringRequests[record.restructuringRequests.length - 1]._id, proposedDurationMonths, reason } });
  return record;
}

function buildRestructuredSchedule(balance, durationMonths) {
  const regular = round2(balance / durationMonths);
  let remaining = balance;
  return Array.from({ length: durationMonths }, (_, i) => {
    const dueDate = new Date();
    dueDate.setMonth(dueDate.getMonth() + i + 1);
    const amountDue = i === durationMonths - 1 ? round2(remaining) : regular;
    remaining = round2(remaining - amountDue);
    return { installmentNumber: i + 1, dueDate, amountDue, amountPaid: 0, paidAt: null };
  });
}

export async function decideRestructuring({ chamaId, disbursementId, userId, body }) {
  const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId });
  if (!record) throw new AppError('Member disbursement not found', 404);
  const request = record.restructuringRequests.id(body.requestId);
  if (!request || request.status !== 'pending') throw new AppError('Pending restructuring request not found', 404);
  const decision = body.decision;
  const note = String(body.note || '').trim();
  if (!['approve', 'reject'].includes(decision)) throw new AppError('Decision must be approve or reject', 400);
  if (!note) throw new AppError('A decision note is required', 400);
  if (decision === 'approve') {
    const outstanding = currentOutstanding(record);
    if (outstanding <= 0) throw new AppError('A fully repaid disbursement cannot be restructured', 409);
    const previousSchedule = record.repaymentSchedule.map((item) => item.toObject());
    const replacementSchedule = buildRestructuredSchedule(outstanding, request.proposedDurationMonths);
    record.restructuringHistory.push({ changedBy: userId, reason: note, previousSchedule, replacementSchedule });
    record.repaymentSchedule = replacementSchedule;
    record.repaymentObligation.total = round2(outstanding + record.repayments.reduce((sum, row) => sum + Number(row.amount), 0));
    record.repaymentObligation.monthlyAmount = round2(outstanding / request.proposedDurationMonths);
    record.status = 'disbursed';
    record.difficulty.flagged = false;
    record.difficulty.resolvedAt = new Date();
  }
  request.status = decision === 'approve' ? 'approved' : 'rejected';
  request.decidedBy = userId;
  request.decidedAt = new Date();
  request.decisionNote = note;
  await record.save();
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_RESTRUCTURING_DECIDED, resourceType: 'MemberDisbursement', resourceId: record._id, after: { requestId: request._id, decision, note, repaymentSchedule: decision === 'approve' ? record.repaymentSchedule : undefined } });
  return record;
}

export async function updateCollateralRecovery({ chamaId, disbursementId, userId, body }) {
  const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId });
  if (!record) throw new AppError('Member disbursement not found', 404);
  if (record.status !== 'defaulted') throw new AppError('Collateral recovery can only be tracked for a defaulted allocation', 409);
  if (!record.collateralPledged?.type && !record.collateralPledged?.description) throw new AppError('No collateral is recorded for this allocation', 409);
  const allowed = ['notice_sent', 'in_recovery', 'recovered', 'released'];
  if (!allowed.includes(body.status)) throw new AppError('Recovery status is invalid', 400);
  const current = record.collateralRecovery.status;
  const transitions = { not_started: ['notice_sent'], notice_sent: ['in_recovery', 'released'], in_recovery: ['recovered', 'released'], recovered: [], released: [] };
  if (!transitions[current]?.includes(body.status)) throw new AppError(`Cannot move collateral recovery from ${current} to ${body.status}`, 409);
  const notes = String(body.notes || '').trim();
  if (!notes) throw new AppError('A note is required for each collateral recovery update', 400);
  record.collateralRecovery = { status: body.status, notes, updatedBy: userId, updatedAt: new Date() };
  record.collateralRecoveryHistory.push({ status: body.status, notes, changedBy: userId });
  await record.save();
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_COLLATERAL_RECOVERY_UPDATED, resourceType: 'MemberDisbursement', resourceId: record._id, after: { status: body.status, notes } });
  return record.collateralRecovery;
}

export async function updateItemInsurance({ chamaId, disbursementId, userId, body }) {
  const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId });
  if (!record) throw new AppError('Member disbursement not found', 404);
  if (record.disbursementType !== 'item' || !['approved', 'disbursed', 'defaulted'].includes(record.status)) throw new AppError('Insurance applies to item allocations awaiting or after handover', 409);
  const policy = await getPolicy(chamaId);
  const requiresInsurance = Number(record.repaymentObligation.principal) >= Number(policy.insuranceRequiredAbove);
  if (body.enabled === false) {
    if (requiresInsurance) throw new AppError('Insurance cannot be removed from a high-value item allocation', 409);
    const previous = record.itemDetails.insurance?.toObject?.() || record.itemDetails.insurance;
    record.itemDetails.insurance = {};
    await record.save();
    await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_MEMBER_INSURANCE_UPDATED, resourceType: 'MemberDisbursement', resourceId: record._id, before: previous, after: { enabled: false } });
    return record.itemDetails.insurance;
  }
  const provider = String(body.provider || '').trim();
  const policyNumber = String(body.policyNumber || '').trim();
  const coverageAmount = positive(body.coverageAmount, 'Insurance coverage amount');
  const expiresAt = new Date(body.expiresAt);
  if (!provider || provider.length > 160) throw new AppError('Insurance provider is required', 400);
  if (!policyNumber || policyNumber.length > 120) throw new AppError('Insurance policy number is required', 400);
  if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) throw new AppError('Insurance expiry must be a future date', 400);
  if (requiresInsurance && coverageAmount < Number(record.repaymentObligation.principal)) throw new AppError('High-value item insurance must cover at least the allocation principal', 400);
  const previous = record.itemDetails.insurance?.toObject?.() || record.itemDetails.insurance;
  record.itemDetails.insurance = { provider, policyNumber, coverageAmount, expiresAt, updatedBy: userId, updatedAt: new Date() };
  await record.save();
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_MEMBER_INSURANCE_UPDATED, resourceType: 'MemberDisbursement', resourceId: record._id, before: previous, after: { provider, policyNumberLast4: policyNumber.slice(-4), coverageAmount, expiresAt } });
  return record.itemDetails.insurance;
}

export async function recordPhysicalInventoryCheck({ chamaId, disbursementId, userId, body }) {
  const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId });
  if (!record) throw new AppError('Member disbursement not found', 404);
  if (record.disbursementType !== 'item' || !['disbursed', 'defaulted'].includes(record.status)) throw new AppError('Physical checks apply to open item allocations', 409);
  const expectedUnits = record.itemDetails.units?.length
    ? record.itemDetails.units.map((unit) => ({ serialNumber: unit.serialNumber, condition: unit.condition }))
    : (record.itemDetails.serialNumber ? [{ serialNumber: record.itemDetails.serialNumber, condition: record.itemDetails.condition }] : []);
  if (expectedUnits.length !== Number(record.itemDetails.quantity || 1)) throw new AppError('This item allocation is missing complete serial tracking', 409);
  if (!Array.isArray(body.units) || body.units.length !== expectedUnits.length) throw new AppError(`Record an observation for each of the ${expectedUnits.length} units`, 400);
  const expectedBySerial = new Map(expectedUnits.map((unit) => [unit.serialNumber.toLowerCase(), unit]));
  const seen = new Set();
  const observations = body.units.map((observation) => {
    const expectedSerialNumber = String(observation?.expectedSerialNumber || '').trim().toUpperCase();
    const key = expectedSerialNumber.toLowerCase();
    if (!expectedBySerial.has(key) || seen.has(key)) throw new AppError('Each tracked serial number must be inspected exactly once', 400);
    seen.add(key);
    if (typeof observation.present !== 'boolean') throw new AppError('Each inspection must state whether the item was found', 400);
    const location = String(observation.location || 'unknown');
    if (!['member', 'chama', 'recovered', 'unknown'].includes(location)) throw new AppError('Inventory location is invalid', 400);
    if (location === 'recovered' && observation.present !== true) throw new AppError('A recovered item must be marked as found during the inspection', 400);
    const observedSerialNumber = observation.present ? String(observation.observedSerialNumber || '').trim().toUpperCase() : null;
    const observedCondition = observation.present ? String(observation.observedCondition || '').trim() : null;
    if (observation.present && (!observedSerialNumber || !['new', 'used', 'refurbished'].includes(observedCondition))) throw new AppError('A found item needs an observed serial number and condition', 400);
    const expected = expectedBySerial.get(key);
    const matches = Boolean(observation.present && observedSerialNumber.toLowerCase() === expected.serialNumber.toLowerCase() && observedCondition === expected.condition);
    return { expectedSerialNumber: expected.serialNumber, observedSerialNumber, expectedCondition: expected.condition, observedCondition, present: observation.present, location, matches };
  });
  const discrepancyCount = observations.filter((unit) => !unit.matches).length;
  const notes = String(body.notes || '').trim();
  if (discrepancyCount && !notes) throw new AppError('Add inspection notes describing each discrepancy', 400);
  const checkedAt = body.checkedAt ? new Date(body.checkedAt) : new Date();
  if (Number.isNaN(checkedAt.getTime()) || checkedAt > new Date()) throw new AppError('Inspection date is invalid or in the future', 400);
  const check = await ExternalLoanInventoryCheck.create({
    externalLoanId: record.externalLoanId, memberDisbursementId: record._id, chamaId,
    membershipId: record.membershipId, checkedBy: userId, checkedAt,
    status: discrepancyCount ? 'discrepancy' : 'clear', discrepancyCount, units: observations, notes: notes || null,
  });
  record.inventoryControl = { lastCheckedAt: checkedAt, lastCheckStatus: check.status };
  await itemRegistry.applyInspectionLocations({ memberDisbursement: record, userId, observations });
  await record.save();
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_MEMBER_INVENTORY_CHECKED, resourceType: 'ExternalLoanInventoryCheck', resourceId: check._id, after: { memberDisbursementId: record._id, status: check.status, discrepancyCount, checkedAt, notes } });
  return check;
}

export async function listPhysicalInventoryChecks({ chamaId, disbursementId }) {
  const exists = await MemberDisbursement.exists({ _id: disbursementId, chamaId, disbursementType: 'item' });
  if (!exists) throw new AppError('Item disbursement not found', 404);
  return ExternalLoanInventoryCheck.find({ chamaId, memberDisbursementId: disbursementId }).populate('checkedBy', 'name').sort({ checkedAt: -1 }).limit(50).lean();
}

async function chargeWalletForRepayment({ record, amount, userId, source }) {
  const membership = await ChamaMembership.findById(record.membershipId).select('user_id').lean();
  if (!membership?.user_id) throw new AppError('Member wallet owner could not be found', 404);
  const reference = `EXTERNAL-LOAN-${source}-${record._id}-${new mongoose.Types.ObjectId()}`;
  const payment = await paymentService.initiate({
    type: PAYMENT_TYPE.LOAN, amount, currency: 'KES', provider: { name: PAYMENT_PROVIDER.WALLET },
    actorId: membership.user_id, chamaId: record.chamaId, participantId: record.membershipId,
    participantType: 'ChamaMembership', reference, displayReference: 'EXTERNAL-LOAN-REPAY',
    idempotencyKey: reference,
    metadata: { description: 'External loan repayment', ownerType: 'Chama', externalLoanId: String(record.externalLoanId), memberDisbursementId: String(record._id), payment_method: 'wallet' },
  });
  try {
    return await recordMemberRepayment({
      chamaId: record.chamaId, disbursementId: record._id, userId,
      body: { amount, reference: payment.reference || reference }, source, paymentIntentId: payment.paymentIntentId,
    });
  } catch (error) {
    await creditMemberWallet({
      userId: membership.user_id, amount, sourceType: 'payment',
      sourceId: payment.paymentIntentId, createdBy: userId,
      externalReference: payment.reference || reference,
    }).catch(async (refundError) => {
      record.sweepAuthorization.enabled = false;
      record.difficulty.flagged = true;
      record.difficulty.reason = `Wallet repayment refund needs review: ${refundError.message}`;
      record.difficulty.flaggedAt = new Date();
      await record.save().catch(() => null);
      console.error('[external-loans] wallet repayment refund failed:', refundError.message);
    });
    throw error;
  }
}

export async function initiateMemberWalletRepayment({ chamaId, disbursementId, membershipId, userId, body }) {
  const record = await MemberDisbursement.findOne({ _id: disbursementId, chamaId, membershipId, status: { $in: ['disbursed', 'defaulted'] } });
  if (!record) throw new AppError('Active member disbursement not found', 404);
  const amount = positive(body.amount, 'Repayment amount');
  if (amount > currentOutstanding(record)) throw new AppError('Repayment exceeds the member outstanding balance', 400);
  await verifyMemberWalletPin(userId, body.walletPin);
  return chargeWalletForRepayment({ record, amount, userId, source: 'wallet' });
}

export async function sweepAuthorizedWallets() {
  const records = await MemberDisbursement.find({ status: 'disbursed', 'sweepAuthorization.enabled': true }).limit(200);
  const results = { attempted: 0, paid: 0, skipped: 0, failed: 0 };
  const now = new Date();
  for (const record of records) {
    try {
      if (record.sweepAuthorization.lastSweepAt && now - record.sweepAuthorization.lastSweepAt < 23 * 60 * 60 * 1000) { results.skipped += 1; continue; }
      const due = round2(record.repaymentSchedule.filter((item) => new Date(item.dueDate) <= now).reduce((sum, item) => sum + Math.max(0, item.amountDue - item.amountPaid), 0));
      if (due <= 0) { results.skipped += 1; continue; }
      const membership = await ChamaMembership.findById(record.membershipId).select('user_id').lean();
      if (!membership?.user_id) { results.skipped += 1; continue; }
      const wallet = await MemberWallet.findOne({ user_id: membership.user_id }).select('balance reserved_balance').lean();
      const available = Math.max(0, number(wallet?.balance) - number(wallet?.reserved_balance));
      const amount = round2(Math.min(due, record.sweepAuthorization.maxPerRun, available - record.sweepAuthorization.walletThreshold));
      if (amount <= 0) { results.skipped += 1; continue; }
      const claimed = await MemberDisbursement.findOneAndUpdate({
        _id: record._id,
        status: 'disbursed',
        'sweepAuthorization.enabled': true,
        $or: [
          { 'sweepAuthorization.lastSweepAt': null },
          { 'sweepAuthorization.lastSweepAt': { $lte: new Date(now.getTime() - 23 * 60 * 60 * 1000) } },
        ],
      }, { $set: { 'sweepAuthorization.lastSweepAt': now } }, { new: true });
      if (!claimed) { results.skipped += 1; continue; }
      results.attempted += 1;
      await chargeWalletForRepayment({ record: claimed, amount, userId: membership.user_id, source: 'auto_sweep' });
      results.paid += 1;
    } catch (error) {
      results.failed += 1;
      console.error(`[external-loan-sweep] ${record._id}: ${error.message}`);
    }
  }
  return results;
}

export async function refreshExternalLoanDefaults() {
  const open = await MemberDisbursement.find({ status: 'disbursed' }).limit(1000);
  let flagged = 0;
  const now = new Date();
  for (const record of open) {
    const policy = await getPolicy(record.chamaId);
    const cutoff = now.getTime() - Number(policy.defaultAfterDays) * 24 * 60 * 60 * 1000;
    const overdue = record.repaymentSchedule.some((item) => item.amountPaid < item.amountDue && new Date(item.dueDate).getTime() < cutoff);
    if (!overdue) continue;
    record.status = 'defaulted';
    record.difficulty.flagged = true;
    record.difficulty.reason ||= 'Repayment schedule exceeded the chama external-loan default period';
    record.difficulty.flaggedAt ||= now;
    await record.save();
    await recordExternalLoanAudit({ chamaId: record.chamaId, action: AUDIT_ACTIONS.EXTERNAL_MEMBER_DEFAULTED, resourceType: 'MemberDisbursement', resourceId: record._id, after: { status: record.status, reason: record.difficulty.reason, flaggedAt: record.difficulty.flaggedAt }, isSystemGenerated: true });
    flagged += 1;
  }
  return { flagged };
}

export async function listAssessments(chamaId, externalLoanId) {
  return DisbursementAssessment.find({ chamaId, externalLoanId }).populate('membershipId', 'user_id role').sort({ createdAt: -1 }).lean();
}
