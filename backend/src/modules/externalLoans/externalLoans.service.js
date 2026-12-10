import mongoose from 'mongoose';
import AppError from '../../utils/AppError.js';
import ExternalLoanRequest from '../../models/ExternalLoanRequest.js';
import Chama from '../../models/Chama.js';
import MarketplaceListing from '../../models/MarketplaceListing.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import MemberDisbursement from '../../models/MemberDisbursement.js';
import * as itemRegistry from './externalLoanItemRegistry.service.js';
import { assessChamaRisk } from './externalLoanReporting.service.js';
import * as accounting from './externalLoanAccounting.service.js';
import { withTransaction } from '../../utils/transaction.js';
import { AUDIT_ACTIONS } from '../../constants/audit.constants.js';
import { recordExternalLoanAudit } from './externalLoanAudit.service.js';

const positive = (value, name) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new AppError(`${name} must be greater than zero`, 400);
  return number;
};

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

function validatePledgedCollateral(value = {}) {
  const declaredValue = value.declaredValue == null || value.declaredValue === '' ? null : Number(value.declaredValue);
  if (declaredValue !== null && (!Number.isFinite(declaredValue) || declaredValue < 0)) {
    throw new AppError('Pledged collateral value must be a non-negative amount', 400);
  }
  return {
    type: String(value.type || '').trim() || null,
    description: String(value.description || '').trim() || null,
    declaredValue,
  };
}

async function validateIntendedAllocations({ chamaId, body, purpose, requestedAmount, cashAmount, items }) {
  if (body.intendedAllocations === undefined) return [];
  if (!Array.isArray(body.intendedAllocations) || body.intendedAllocations.length < 1 || body.intendedAllocations.length > 200) {
    throw new AppError('Provide between 1 and 200 intended member allocations', 400);
  }
  const seen = new Set();
  const itemTotals = new Map();
  const normalized = body.intendedAllocations.map((allocation) => {
    const membershipId = String(allocation.membershipId || '');
    if (!mongoose.isValidObjectId(membershipId)) throw new AppError('Every intended allocation needs a valid chama membership', 400);
    const type = allocation.disbursementType;
    if (!['cash', 'item'].includes(type) || (purpose === 'cash' && type !== 'cash') || (purpose === 'items' && type !== 'item')) {
      throw new AppError('Intended allocation type must match the external loan purpose', 400);
    }
    const collateral = validatePledgedCollateral(allocation.pledgedCollateral);
    if (type === 'cash') {
      if (seen.has(`${membershipId}:cash`)) throw new AppError('A member can only have one cash allocation in this plan', 400);
      seen.add(`${membershipId}:cash`);
      const cashAmount = positive(allocation.cashAmount, 'Member cash allocation');
      return { membershipId, disbursementType: type, cashAmount, itemDetails: {}, pledgedCollateral: collateral };
    }
    const itemId = String(allocation.itemDetails?.itemId || '');
    if (!mongoose.isValidObjectId(itemId)) throw new AppError('Select an item included in the requested marketplace items', 400);
    const requestedItem = items.find((item) => String(item.listingId) === itemId);
    if (!requestedItem) throw new AppError('An intended member item must be included in the chama request', 400);
    const key = `${membershipId}:item:${itemId}`;
    if (seen.has(key)) throw new AppError('Combine duplicate item allocations for the same member', 400);
    seen.add(key);
    const quantity = Number(allocation.itemDetails?.quantity ?? 1);
    if (!Number.isInteger(quantity) || quantity < 1) throw new AppError('Item allocation quantity must be a positive whole number', 400);
    itemTotals.set(itemId, (itemTotals.get(itemId) || 0) + quantity);
    return {
      membershipId,
      disbursementType: type,
      cashAmount: null,
      itemDetails: { itemId, itemName: requestedItem.itemName, quantity, unitCost: Number(requestedItem.unitCost) },
      pledgedCollateral: collateral,
    };
  });
  const memberships = await ChamaMembership.find({ _id: { $in: [...new Set(normalized.map((row) => row.membershipId))] }, chama_id: chamaId, status: 'active' }).select('_id').lean();
  const activeIds = new Set(memberships.map((membership) => String(membership._id)));
  const invalidMembership = normalized.find((row) => !activeIds.has(row.membershipId));
  if (invalidMembership) throw new AppError(`Member ${invalidMembership.membershipId} is not an active member of this chama`, 400);
  const plannedCash = roundMoney(normalized.reduce((sum, row) => sum + Number(row.cashAmount || 0), 0));
  if (Math.abs(plannedCash - Number(cashAmount || 0)) > 0.01) {
    throw new AppError('Intended member cash allocations must sum to the requested cash amount', 400);
  }
  for (const item of items) {
    if (itemTotals.get(String(item.listingId)) !== Number(item.quantity)) {
      throw new AppError(`Assign all ${item.quantity} ${item.itemName} unit(s) to members, or remove the member allocation plan`, 400);
    }
  }
  const plannedItemIds = new Set(itemTotals.keys());
  if ([...plannedItemIds].some((itemId) => !items.some((item) => String(item.listingId) === itemId))) throw new AppError('Every member item allocation must be included in the requested catalog items', 400);
  const plannedTotal = roundMoney(plannedCash + normalized.reduce((sum, row) => sum + (row.disbursementType === 'item' ? Number(row.itemDetails.unitCost) * Number(row.itemDetails.quantity) : 0), 0));
  if (Math.abs(plannedTotal - requestedAmount) > 0.01) throw new AppError('The member allocation plan must equal the total cash and items requested', 400);
  return normalized;
}

function buildMemberSchedule(total, durationMonths, firstDueDate = new Date()) {
  const regular = roundMoney(total / durationMonths);
  let remaining = total;
  return Array.from({ length: durationMonths }, (_, index) => {
    const dueDate = new Date(firstDueDate);
    dueDate.setMonth(dueDate.getMonth() + index + 1);
    const amountDue = index === durationMonths - 1 ? roundMoney(remaining) : regular;
    remaining = roundMoney(remaining - amountDue);
    return { installmentNumber: index + 1, dueDate, amountDue, amountPaid: 0, paidAt: null };
  });
}

function buildSchedule(principal, durationMonths, annualInterestRate, firstDueDate = new Date()) {
  const monthlyRate = annualInterestRate / 100 / 12;
  const payment = monthlyRate === 0
    ? principal / durationMonths
    : principal * monthlyRate / (1 - (1 + monthlyRate) ** -durationMonths);
  let balance = principal;
  return Array.from({ length: durationMonths }, (_, index) => {
    const dueDate = new Date(firstDueDate);
    dueDate.setMonth(dueDate.getMonth() + index + 1);
    const interest = balance * monthlyRate;
    const amountDue = roundMoney(index === durationMonths - 1 ? balance + interest : payment);
    balance = Math.max(0, balance - (amountDue - interest));
    return { installmentNumber: index + 1, dueDate, amountDue, amountPaid: 0, paidAt: null };
  });
}

async function reserveCatalogStock(items) {
  const reserved = [];
  try {
    for (const item of items) {
      const result = await MarketplaceListing.updateOne({
        _id: item.listingId,
        eligibleForExternalLoan: true,
        moderation_status: 'approved',
        visibility: 'public',
        suspended_by_module: { $ne: true },
        stockForExternalLoans: { $gte: item.quantity },
      }, { $inc: { stockForExternalLoans: -item.quantity } });
      if (result.modifiedCount !== 1) throw new AppError(`Not enough available external-loan stock for ${item.itemName}`, 409);
      reserved.push(item);
    }
  } catch (error) {
    await Promise.all(reserved.map((item) => MarketplaceListing.updateOne({ _id: item.listingId }, { $inc: { stockForExternalLoans: item.quantity } })));
    throw error;
  }
  return reserved;
}

const id = (value) => String(value);

export async function createRequest({ chamaId, userId, body }) {
  const chama = await Chama.findById(chamaId).select('_id').lean();
  if (!chama) throw new AppError('Chama not found', 404);
  let requestedAmount;
  const durationMonths = positive(body.durationMonths, 'Duration');
  const annualInterestRate = Number(body.annualInterestRate ?? 0);
  if (!Number.isFinite(annualInterestRate) || annualInterestRate < 0 || annualInterestRate > 100) {
    throw new AppError('Annual interest rate must be between 0 and 100', 400);
  }
  if (!['cash', 'items', 'mixed'].includes(body.purpose)) throw new AppError('Purpose must be cash, items, or mixed', 400);
  if (!body.description?.trim()) throw new AppError('Purpose description is required', 400);
  const cashAmount = body.purpose === 'cash'
    ? positive(body.requestedAmount, 'Requested amount')
    : body.purpose === 'mixed' ? positive(body.cashAmount, 'Cash portion') : 0;
  let items = [];
  if (body.purpose === 'items' || body.purpose === 'mixed') {
    if (!Array.isArray(body.items) || body.items.length === 0) {
      if (body.purpose === 'mixed') throw new AppError('A mixed application needs at least one marketplace item as well as its cash portion', 400);
      throw new AppError('Select at least one catalog item for an item funding request', 400);
    }
    const seen = new Set();
    for (const item of body.items) {
      if (!mongoose.isValidObjectId(item.listingId)) throw new AppError('Every selected item must have a valid listingId', 400);
      if (seen.has(String(item.listingId))) throw new AppError('Each catalog item may only appear once; combine its quantity', 400);
      seen.add(String(item.listingId));
      item.quantity = Number(item.quantity);
      if (!Number.isInteger(item.quantity) || item.quantity < 1) throw new AppError('Item quantity must be a positive whole number', 400);
    }
    const listings = await MarketplaceListing.find({
      _id: { $in: body.items.map((item) => item.listingId) },
      eligibleForExternalLoan: true,
      moderation_status: 'approved', visibility: 'public', suspended_by_module: { $ne: true },
    }).select('title wholesalePrice stockForExternalLoans riskCategory +eligibleForExternalLoan +wholesalePrice +stockForExternalLoans +riskCategory').lean();
    const listingById = new Map(listings.map((listing) => [String(listing._id), listing]));
    items = body.items.map((item) => {
      const listing = listingById.get(String(item.listingId));
      if (!listing) throw new AppError('A selected listing is no longer available for external loans', 409);
      if (!(Number(listing.wholesalePrice) > 0)) throw new AppError(`Wholesale price is not configured for ${listing.title}`, 409);
      if (item.quantity > Number(listing.stockForExternalLoans)) throw new AppError(`Requested quantity exceeds available external-loan stock for ${listing.title}`, 409);
      const unitCost = Number(listing.wholesalePrice);
      return { listingId: listing._id, itemName: listing.title, quantity: item.quantity, unitCost, totalCost: Math.round(unitCost * item.quantity * 100) / 100, riskCategory: listing.riskCategory || 'medium' };
    });
    const itemTotal = Math.round(items.reduce((sum, item) => sum + item.totalCost, 0) * 100) / 100;
    requestedAmount = roundMoney(itemTotal + cashAmount);
    if (body.purpose === 'items' && body.requestedAmount !== undefined && Number(body.requestedAmount) !== itemTotal) throw new AppError('Requested amount is calculated from current wholesale prices and must not be supplied separately', 400);
  } else {
    requestedAmount = cashAmount;
  }
  if (body.purpose === 'mixed' && cashAmount <= 0) throw new AppError('A mixed application must include a cash amount', 400);
  const intendedAllocations = await validateIntendedAllocations({ chamaId, body, purpose: body.purpose, requestedAmount, cashAmount, items });
  const request = await ExternalLoanRequest.create({
    chamaId, requestedBy: userId, requestedAmount, cashAmount, purpose: body.purpose,
    items, intendedAllocations, description: body.description.trim(),
    collateralInfo: body.collateralInfo || {},
    repaymentTerm: { durationMonths, annualInterestRate },
  });
  await recordExternalLoanAudit({ userId, chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_REQUEST_CREATED, resourceType: 'ExternalLoanRequest', resourceId: request._id, after: { status: request.status, purpose: request.purpose, requestedAmount: request.requestedAmount } });
  return request;
}

export async function listForChama(chamaId) {
  return ExternalLoanRequest.find({ chamaId }).populate({ path: 'intendedAllocations.membershipId', select: 'user_id role', populate: { path: 'user_id', select: 'name' } }).sort({ createdAt: -1 }).lean();
}

export async function listQueue(status = 'pending') {
  const filter = status === 'all' ? {} : { status };
  return ExternalLoanRequest.find(filter)
    .populate('chamaId', 'name')
    .populate({ path: 'intendedAllocations.membershipId', select: 'user_id role', populate: { path: 'user_id', select: 'name' } })
    .sort({ createdAt: 1 }).lean();
}

export async function getRequest(requestId, chamaId = null) {
  if (!mongoose.isValidObjectId(requestId)) throw new AppError('Invalid external loan request ID', 400);
  const filter = { _id: requestId };
  if (chamaId) filter.chamaId = chamaId;
  const request = await ExternalLoanRequest.findOne(filter).populate({ path: 'intendedAllocations.membershipId', select: 'user_id role', populate: { path: 'user_id', select: 'name' } }).lean();
  if (!request) throw new AppError('External loan request not found', 404);
  return request;
}

export async function decideRequest({ requestId, userId, decision, body }) {
  if (!['approve', 'reject'].includes(decision)) throw new AppError('Decision must be approve or reject', 400);
  const request = await ExternalLoanRequest.findById(requestId);
  if (!request) throw new AppError('External loan request not found', 404);
  if (request.status !== 'pending') throw new AppError('Only pending requests can be decided', 409);
  const notes = String(body.notes || '').trim();
  let catalogReservations = [];
  if (decision === 'reject') {
    if (!notes) throw new AppError('A reason is required to reject a request', 400);
    request.status = 'rejected';
    request.decision = { decidedBy: userId, decidedAt: new Date(), notes };
  } else {
    const principal = positive(body.principal ?? request.requestedAmount, 'Approved principal');
    if ((request.items || []).length && Math.abs(principal - Number(request.requestedAmount)) > 0.01) throw new AppError('The approved principal must match the requested cash and item total', 400);
    const riskAssessment = await assessChamaRisk({ externalLoanId: request._id, assessedBy: userId });
    const riskOverrideReason = String(body.riskOverrideReason || '').trim();
    if (request.intendedAllocations?.length && Math.abs(principal - Number(request.requestedAmount)) > 0.01) {
      throw new AppError('The approved principal must match the member allocation plan. Ask the chama to revise and resubmit the plan if the requested amount changes.', 409);
    }
    if (riskAssessment.riskCategory === 'high' && !riskOverrideReason) throw new AppError('This chama is rated high risk. An explicit riskOverrideReason is required to approve.', 409);
    const durationMonths = positive(body.durationMonths ?? request.repaymentTerm.durationMonths, 'Duration');
    const annualInterestRate = Number(body.annualInterestRate ?? request.repaymentTerm.annualInterestRate);
    if (!Number.isFinite(annualInterestRate) || annualInterestRate < 0 || annualInterestRate > 100) throw new AppError('Annual interest rate must be between 0 and 100', 400);
    const schedule = buildSchedule(principal, durationMonths, annualInterestRate, body.firstDueDate ? new Date(body.firstDueDate) : new Date());
    if (schedule.some((row) => Number.isNaN(row.dueDate.getTime()))) throw new AppError('First due date is invalid', 400);
    const totalRepayable = roundMoney(schedule.reduce((sum, row) => sum + row.amountDue, 0));
    request.status = 'approved';
    request.approvedTerms = { principal, durationMonths, annualInterestRate, totalRepayable };
    request.repaymentSchedule = schedule;
    request.decision = { decidedBy: userId, decidedAt: new Date(), notes: notes || null, riskAssessmentId: riskAssessment._id, riskOverrideReason: riskOverrideReason || null };
    catalogReservations = request.items?.length ? await reserveCatalogStock(request.items) : [];
  }
  try {
    await request.save();
  } catch (error) {
    if (catalogReservations?.length) {
      await Promise.all(catalogReservations.map((item) => MarketplaceListing.updateOne({ _id: item.listingId }, { $inc: { stockForExternalLoans: item.quantity } })));
    }
    throw error;
  }
  await recordExternalLoanAudit({ userId, chamaId: request.chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_DECIDED, resourceType: 'ExternalLoanRequest', resourceId: request._id, before: { status: 'pending' }, after: { status: request.status, approvedTerms: request.approvedTerms || null, decision: request.decision } });
  return request;
}

export async function recordDisbursement({ requestId, userId, body }) {
  return withTransaction(async (session) => {
    const request = await ExternalLoanRequest.findById(requestId, null, session ? { session } : {});
    if (!request) throw new AppError('External loan request not found', 404);
    if (request.status !== 'approved') throw new AppError('Only approved requests can be marked disbursed', 409);
    if (!['bank_transfer', 'cash', 'inventory_handover', 'mixed', 'other'].includes(body.method)) throw new AppError('A valid disbursement method is required', 400);
    if (request.purpose === 'items' && body.method !== 'inventory_handover') throw new AppError('Item loans must be recorded as an inventory handover', 400);
    if (request.purpose === 'cash' && !['bank_transfer', 'cash', 'other'].includes(body.method)) throw new AppError('Cash loans must use a cash transfer method', 400);
    if (request.purpose === 'mixed' && (body.method !== 'mixed' || !['bank_transfer', 'cash', 'other'].includes(body.cashMethod))) throw new AppError('Mixed loans need a valid method for their cash portion', 400);
    const amount = positive(body.amount ?? request.approvedTerms.principal, 'Disbursed amount');
    if (amount !== request.approvedTerms.principal) throw new AppError('Disbursed amount must match the approved principal; partial disbursement is not supported', 400);
    const date = body.date ? new Date(body.date) : new Date();
    if (Number.isNaN(date.getTime())) throw new AppError('Disbursement date is invalid', 400);
    request.status = 'disbursed';
    request.disbursement = { date, method: body.method, cashMethod: body.cashMethod || null, reference: String(body.reference || '').trim() || null, amount, recordedBy: userId };
    if (request.items?.length) await itemRegistry.registerLenderReceipt({ request, userId, session });
    const intended = request.intendedAllocations || [];
    if (intended.length) {
      if (Math.abs(intended.reduce((sum, row) => sum + (row.disbursementType === 'cash' ? Number(row.cashAmount || 0) : Number(row.itemDetails?.unitCost || 0) * Number(row.itemDetails?.quantity || 1)), 0) - amount) > 0.01) {
        throw new AppError('The saved member allocation plan does not match the approved disbursement amount', 409);
      }
      const totalInterest = roundMoney(Number(request.approvedTerms.totalRepayable) - Number(request.approvedTerms.principal));
      let allocatedInterest = 0;
      for (const [index, row] of intended.entries()) {
        const principal = roundMoney(row.disbursementType === 'cash' ? Number(row.cashAmount) : Number(row.itemDetails.unitCost) * Number(row.itemDetails.quantity));
        const interest = index === intended.length - 1
          ? roundMoney(totalInterest - allocatedInterest)
          : roundMoney(totalInterest * principal / Number(request.approvedTerms.principal));
        allocatedInterest = roundMoney(allocatedInterest + interest);
        const total = roundMoney(principal + interest);
        const itemDetails = row.disbursementType === 'item' ? {
          itemId: String(row.itemDetails.itemId), itemName: row.itemDetails.itemName,
          quantity: Number(row.itemDetails.quantity), unitValue: Number(row.itemDetails.unitCost),
        } : {};
        const [memberDisbursement] = await MemberDisbursement.create([{
          externalLoanId: request._id, chamaId: request.chamaId, membershipId: row.membershipId,
          disbursementType: row.disbursementType, cashAmount: row.disbursementType === 'cash' ? principal : null,
          itemDetails, repaymentObligation: { principal, interest, total, monthlyAmount: roundMoney(total / Number(request.approvedTerms.durationMonths)) },
          collateralPledged: row.pledgedCollateral || {}, status: 'planned', approvedBy: null, approvedAt: null,
          assessmentId: null, repaymentSchedule: buildMemberSchedule(total, Number(request.approvedTerms.durationMonths), date),
        }], session ? { session } : {});
        if (row.disbursementType === 'item') await itemRegistry.assignRegistryUnits({ requestId: request._id, chamaId: request.chamaId, memberDisbursement, session });
      }
    }
    await accounting.postChamaReceipt({ request, userId, session });
    await request.save(session ? { session } : {});
    await recordExternalLoanAudit({ userId, chamaId: request.chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_DISBURSED, resourceType: 'ExternalLoanRequest', resourceId: request._id, before: { status: 'approved' }, after: { status: request.status, disbursement: request.disbursement }, session });
    return request;
  });
}

export async function recordRepayment({ requestId, userId, body }) {
  return withTransaction(async (session) => {
    const request = await ExternalLoanRequest.findById(requestId, null, session ? { session } : {});
    if (!request) throw new AppError('External loan request not found', 404);
    if (request.status !== 'disbursed') throw new AppError('Repayments can only be recorded for disbursed loans', 409);
    const amount = positive(body.amount, 'Repayment amount');
    const method = String(body.method || 'mpesa');
    if (!['cash', 'bank_transfer', 'mpesa', 'other'].includes(method)) throw new AppError('Repayment method is invalid', 400);
    const balance = roundMoney(request.approvedTerms.totalRepayable - request.repayments.reduce((sum, row) => sum + row.amount, 0));
    if (amount > balance) throw new AppError('Repayment exceeds the outstanding balance', 400);
    request.repayments.push({ amount, method, reference: String(body.reference || '').trim() || null, recordedBy: userId });
    const repayment = request.repayments[request.repayments.length - 1];
    let remaining = amount;
    for (const installment of request.repaymentSchedule) {
      const due = roundMoney(installment.amountDue - installment.amountPaid);
      if (due <= 0) continue;
      const applied = Math.min(remaining, due);
      installment.amountPaid = roundMoney(installment.amountPaid + applied);
      if (installment.amountPaid >= installment.amountDue) installment.paidAt = new Date();
      remaining = roundMoney(remaining - applied);
      if (remaining <= 0) break;
    }
    const repaid = roundMoney(balance - amount) <= 0;
    if (repaid) request.status = 'repaid';
    const allocation = accounting.allocateRepayment({
      amount, principal: request.approvedTerms.principal, total: request.approvedTerms.totalRepayable,
      previousRepayments: request.repayments.filter((row) => String(row._id) !== String(repayment._id)),
    });
    repayment.principalAmount = allocation.principal;
    repayment.interestAmount = allocation.interest;
    const posting = await accounting.postChamaRepayment({ request, repayment, userId, session });
    repayment.ledgerTransactionId = posting?.transaction?._id || null;
    await request.save(session ? { session } : {});
    await recordExternalLoanAudit({ userId, chamaId: request.chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_REPAYMENT_RECORDED, resourceType: 'ExternalLoanRequest', resourceId: request._id, after: { amount, method, principalAmount: repayment.principalAmount, interestAmount: repayment.interestAmount, ledgerTransactionId: repayment.ledgerTransactionId, outstandingBalance: roundMoney(balance - amount) }, session });
    return { request, outstandingBalance: roundMoney(balance - amount) };
  });
}
