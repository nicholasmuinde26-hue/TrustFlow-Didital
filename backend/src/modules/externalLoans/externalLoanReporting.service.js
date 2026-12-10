import mongoose from 'mongoose';
import AppError from '../../utils/AppError.js';
import Chama from '../../models/Chama.js';
import ChamaLoan from '../../models/ChamaLoan.js';
import ExternalLoanRequest from '../../models/ExternalLoanRequest.js';
import ExternalLoanAssessment from '../../models/ExternalLoanAssessment.js';
import MemberDisbursement from '../../models/MemberDisbursement.js';
import ExternalLoanPolicy from '../../models/ExternalLoanPolicy.js';
import { AUDIT_ACTIONS } from '../../constants/audit.constants.js';
import { recordExternalLoanAudit } from './externalLoanAudit.service.js';

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (rows, get) => rows.reduce((total, row) => total + Number(get(row) || 0), 0);
const repaid = (record) => sum(record.repayments || [], (item) => item.amount);
const outstanding = (record) => ['disbursed', 'defaulted'].includes(record.status)
  ? round2(Math.max(0, Number(record.approvedTerms?.totalRepayable || 0) - repaid(record)))
  : 0;
const memberRepaid = (record) => repaid(record);
const memberOutstanding = (record) => ['disbursed', 'defaulted'].includes(record.status)
  ? round2(Math.max(0, Number(record.repaymentObligation?.total || 0) - memberRepaid(record)))
  : 0;

function overdueBalance(schedule, now = new Date()) {
  return (schedule || []).reduce((total, item) => {
    if (new Date(item.dueDate) >= now) return total;
    return total + Math.max(0, Number(item.amountDue || 0) - Number(item.amountPaid || 0));
  }, 0);
}

export async function assessChamaRisk({ externalLoanId, assessedBy = null }) {
  if (!mongoose.isValidObjectId(externalLoanId)) throw new AppError('Invalid external loan request ID', 400);
  const request = await ExternalLoanRequest.findById(externalLoanId).lean();
  if (!request) throw new AppError('External loan request not found', 404);
  const [history, internalDefaults] = await Promise.all([
    ExternalLoanRequest.find({ chamaId: request.chamaId, status: { $in: ['disbursed', 'repaid', 'defaulted'] } }).lean(),
    ChamaLoan.countDocuments({ chama_id: request.chamaId, status: 'defaulted' }),
  ]);
  const dueRows = history.flatMap((loan) => loan.repaymentSchedule || []);
  const completedDue = dueRows.filter((item) => Number(item.amountPaid) >= Number(item.amountDue) && item.paidAt);
  const onTimeAmount = sum(completedDue.filter((item) => new Date(item.paidAt) <= new Date(item.dueDate)), (item) => item.amountDue);
  const paidAmount = sum(dueRows, (item) => item.amountPaid);
  const onTimeRepaymentRate = paidAmount > 0 ? Math.max(0, Math.min(1, onTimeAmount / paidAmount)) : null;
  const defaultedCount = history.filter((loan) => loan.status === 'defaulted').length + internalDefaults;
  const defaultRate = history.length + internalDefaults > 0 ? defaultedCount / (history.length + internalDefaults) : null;
  const totalOutstanding = history.reduce((total, loan) => total + outstanding(loan), 0);
  const totalOverdue = history.reduce((total, loan) => total + overdueBalance(loan.repaymentSchedule), 0);
  const overdueShare = totalOutstanding > 0 ? Math.min(1, totalOverdue / totalOutstanding) : (totalOverdue > 0 ? 1 : 0);
  const hasHistory = history.length > 0 || internalDefaults > 0;
  const score = Math.round(hasHistory
    ? Math.max(0, Math.min(100, (onTimeRepaymentRate ?? 0.5) * 100 - (defaultRate ?? 0) * 40 - overdueShare * 30))
    : 50);
  const riskCategory = score >= 75 ? 'low' : score >= 50 ? 'medium' : 'high';
  const reasons = [];
  if (!hasHistory) reasons.push('Limited repayment history; manual review recommended.');
  if (defaultedCount) reasons.push(`${defaultedCount} defaulted loan(s) recorded across internal and external lending.`);
  if (totalOverdue > 0) reasons.push(`KES ${round2(totalOverdue).toLocaleString()} is past due on external loans.`);
  if (onTimeRepaymentRate !== null && onTimeRepaymentRate < 0.8) reasons.push('Historical on-time repayment rate is below 80%.');
  const assessment = await ExternalLoanAssessment.create({
    externalLoanId: request._id, chamaId: request.chamaId, assessedBy, score, riskCategory,
    components: { externalLoanCount: history.length, onTimeRepaymentRate, defaultRate, overdueShare, outstandingBalance: round2(totalOutstanding) },
    reasons,
  });
  if (assessedBy) await recordExternalLoanAudit({ userId: assessedBy, chamaId: request.chamaId, action: AUDIT_ACTIONS.EXTERNAL_LOAN_RISK_ASSESSED, resourceType: 'ExternalLoanAssessment', resourceId: assessment._id, after: { externalLoanId: request._id, score, riskCategory, reasons } });
  return assessment;
}

export async function listRequestAssessments(externalLoanId) {
  return ExternalLoanAssessment.find({ externalLoanId }).sort({ createdAt: -1 }).limit(10).lean();
}

export async function getPortfolioReport() {
  const requests = await ExternalLoanRequest.find({ status: { $in: ['approved', 'disbursed', 'repaid', 'defaulted'] } }).populate('chamaId', 'name').lean();
  const totals = {
    loanCount: requests.length,
    principalDisbursed: round2(sum(requests.filter((r) => r.disbursement?.amount), (r) => r.disbursement.amount)),
    totalRepaid: round2(requests.reduce((total, r) => total + repaid(r), 0)),
    outstanding: round2(requests.reduce((total, r) => total + outstanding(r), 0)),
    contractedInterest: round2(requests.reduce((total, r) => total + Math.max(0, Number(r.approvedTerms?.totalRepayable || 0) - Number(r.approvedTerms?.principal || 0)), 0)),
    interestIncome: round2(requests.reduce((total, r) => total + sum(r.repayments || [], (payment) => payment.interestAmount), 0)),
    defaultedCount: requests.filter((r) => r.status === 'defaulted').length,
  };
  const disbursedCount = requests.filter((r) => r.disbursement?.amount > 0).length;
  totals.defaultRate = disbursedCount ? round2(totals.defaultedCount / disbursedCount) : 0;
  totals.realizedInterestRoi = totals.principalDisbursed > 0 ? round2(totals.interestIncome / totals.principalDisbursed * 100) : 0;
  return { totals, loans: requests.map((r) => ({ id: r._id, chamaId: r.chamaId?._id, chamaName: r.chamaId?.name, purpose: r.purpose, status: r.status, principal: r.approvedTerms?.principal || r.disbursement?.amount || 0, contractedInterest: Math.max(0, Number(r.approvedTerms?.totalRepayable || 0) - Number(r.approvedTerms?.principal || 0)), repaid: round2(repaid(r)), outstanding: outstanding(r), createdAt: r.createdAt })) };
}

export async function getAgingReport() {
  const [requests, members] = await Promise.all([
    ExternalLoanRequest.find({ status: { $in: ['disbursed', 'defaulted'] } }).populate('chamaId', 'name').lean(),
    MemberDisbursement.find({ status: { $in: ['disbursed', 'defaulted'] } }).populate('chamaId', 'name').populate('membershipId', 'user_id').lean(),
  ]);
  const now = Date.now();
  const plannedMembers = members.filter((r) => r.status === 'planned');
  const activeMembers = members.filter((r) => r.status !== 'planned');
  const buckets = { days30: 0, days60: 0, days90Plus: 0 };
  const entries = [];
  const add = (record, schedule, type, id, chamaId, chamaName) => {
    let balance = 0; let oldestDays = 0;
    for (const installment of schedule || []) {
      const remaining = Math.max(0, Number(installment.amountDue || 0) - Number(installment.amountPaid || 0));
      const days = Math.floor((now - new Date(installment.dueDate).getTime()) / 86_400_000);
      if (remaining <= 0 || days <= 0) continue;
      balance += remaining; oldestDays = Math.max(oldestDays, days);
      if (days >= 90) buckets.days90Plus += remaining;
      else if (days >= 60) buckets.days60 += remaining;
      else if (days >= 30) buckets.days30 += remaining;
    }
    if (balance > 0) entries.push({ id, type, chamaId, chamaName, overdue: round2(balance), oldestDays });
  };
  for (const request of requests) add(request, request.repaymentSchedule, 'chama', request._id, request.chamaId?._id, request.chamaId?.name);
  for (const record of members) add(record, record.repaymentSchedule, 'member', record._id, record.chamaId?._id, record.chamaId?.name);
  return { buckets: Object.fromEntries(Object.entries(buckets).map(([key, value]) => [key, round2(value)])), entries: entries.sort((a, b) => b.oldestDays - a.oldestDays) };
}

export async function getChamaReport(chamaId) {
  const chama = await Chama.findById(chamaId).select('name').lean();
  if (!chama) throw new AppError('Chama not found', 404);
  const [requests, members, latestAssessment, policy] = await Promise.all([
    ExternalLoanRequest.find({ chamaId }).sort({ createdAt: -1 }).lean(),
    MemberDisbursement.find({ chamaId }).populate({ path: 'membershipId', populate: { path: 'user_id', select: 'name' } }).sort({ createdAt: -1 }).lean(),
    ExternalLoanAssessment.find({ chamaId }).sort({ createdAt: -1 }).limit(1).lean(),
    ExternalLoanPolicy.findOne({ chamaId }).lean(),
  ]);
  const now = Date.now();
  const insuranceRequiredAbove = Number(policy?.insuranceRequiredAbove ?? 100000);
  const physicalInventoryCheckIntervalDays = Number(policy?.physicalInventoryCheckIntervalDays ?? 90);
  const openItems = members.filter((r) => r.disbursementType === 'item' && ['disbursed', 'defaulted'].includes(r.status));
  const hasCurrentCoverage = (r) => Number(r.itemDetails?.insurance?.coverageAmount || 0) >= Number(r.repaymentObligation?.principal || 0)
    && new Date(r.itemDetails?.insurance?.expiresAt || 0).getTime() > now;
  const daysSinceInspection = (r) => r.inventoryControl?.lastCheckedAt ? (now - new Date(r.inventoryControl.lastCheckedAt).getTime()) / 86_400_000 : Infinity;
  return {
    chama: { id: chamaId, name: chama.name },
    summary: {
      requestCount: requests.length,
      approvedPrincipal: round2(sum(requests, (r) => r.approvedTerms?.principal)),
      totalRepaid: round2(requests.reduce((total, r) => total + repaid(r), 0)),
      externalOutstanding: round2(requests.reduce((total, r) => total + outstanding(r), 0)),
      memberAllocations: activeMembers.length,
      plannedMemberAllocations: plannedMembers.length,
      memberOutstanding: round2(activeMembers.reduce((total, r) => total + memberOutstanding(r), 0)),
      defaultedMembers: activeMembers.filter((r) => r.status === 'defaulted').length,
      unconfirmedItemHandovers: activeMembers.filter((r) => r.disbursementType === 'item' && r.status !== 'approved' && r.receiptConfirmation?.status !== 'confirmed').length,
      disputedItemHandovers: activeMembers.filter((r) => r.receiptConfirmation?.status === 'disputed').length,
      uninsuredHighValueItems: openItems.filter((r) => Number(r.repaymentObligation?.principal || 0) >= insuranceRequiredAbove && !hasCurrentCoverage(r)).length,
      insuranceExpiringSoon: openItems.filter((r) => {
        const expiry = new Date(r.itemDetails?.insurance?.expiresAt || 0).getTime();
        return expiry > now && expiry <= now + 30 * 86_400_000;
      }).length,
      inventoryChecksOverdue: openItems.filter((r) => daysSinceInspection(r) > physicalInventoryCheckIntervalDays).length,
      inventoryDiscrepancies: openItems.filter((r) => r.inventoryControl?.lastCheckStatus === 'discrepancy').length,
    },
    controls: { insuranceRequiredAbove, physicalInventoryCheckIntervalDays },
    riskAssessment: latestAssessment[0] || null,
    requests,
    memberAllocations: activeMembers,
    plannedMemberAllocations: plannedMembers,
  };
}

export async function getMyLoanSummary({ chamaId, membershipId }) {
  const records = await MemberDisbursement.find({ chamaId, membershipId, status: { $ne: 'planned' } }).populate('externalLoanId', 'purpose status repaymentSchedule approvedTerms').sort({ createdAt: -1 }).lean();
  return {
    totals: {
      allocations: records.length,
      receivedPrincipal: round2(sum(records, (r) => r.repaymentObligation?.principal)),
      totalObligation: round2(sum(records, (r) => r.repaymentObligation?.total)),
      totalRepaid: round2(records.reduce((total, r) => total + memberRepaid(r), 0)),
      outstanding: round2(records.reduce((total, r) => total + memberOutstanding(r), 0)),
    },
    loans: records.map((r) => ({ ...r, outstandingBalance: memberOutstanding(r) })),
  };
}

/** Compare the lender's recorded disbursement with member-level allocations.
 * Approved allocations are reserved but not yet handed over; all other
 * allocation statuses represent assets already received by a member.
 */
export async function getAllocationReconciliation(externalLoanId, chamaId = null) {
  if (!mongoose.isValidObjectId(externalLoanId)) throw new AppError('Invalid external loan request ID', 400);
  const filter = { _id: externalLoanId };
  if (chamaId) filter.chamaId = chamaId;
  const request = await ExternalLoanRequest.findOne(filter).populate('chamaId', 'name').lean();
  if (!request) throw new AppError('External loan request not found', 404);
  const allocations = await MemberDisbursement.find({ externalLoanId: request._id }).lean();
  const planned = allocations.filter((row) => row.status === 'planned');
  const active = allocations.filter((row) => ['approved', 'disbursed', 'repaid', 'defaulted'].includes(row.status));
  const principalOf = (rows) => round2(sum(rows, (row) => row.repaymentObligation?.principal));
  const committedPrincipal = round2(principalOf(active) + principalOf(planned));
  const receivedPrincipal = principalOf(active.filter((row) => row.status !== 'approved'));
  const lenderDisbursed = round2(request.disbursement?.amount || 0);
  const itemRows = (request.items || []).map((item) => {
    const matches = [...active, ...planned].filter((row) => row.disbursementType === 'item' && String(row.itemDetails?.itemId) === String(item.listingId));
    const planMatches = planned.filter((row) => row.disbursementType === 'item' && String(row.itemDetails?.itemId) === String(item.listingId));
    const committedQuantity = sum(matches, (row) => row.itemDetails?.quantity || 0);
    const receivedQuantity = sum(matches.filter((row) => row.status !== 'planned' && row.status !== 'approved'), (row) => row.itemDetails?.quantity || 0);
    const pendingHandoverQuantity = sum(matches.filter((row) => row.status === 'approved'), (row) => row.itemDetails?.quantity || 0);
    const confirmedQuantity = sum(matches.filter((row) => row.receiptConfirmation?.status === 'confirmed'), (row) => row.itemDetails?.quantity || 0);
    const disputedQuantity = sum(matches.filter((row) => row.receiptConfirmation?.status === 'disputed'), (row) => row.itemDetails?.quantity || 0);
    return {
      itemId: item.listingId,
      itemName: item.itemName,
      requestedQuantity: item.quantity,
      committedQuantity,
      plannedQuantity: sum(planMatches, (row) => row.itemDetails?.quantity || 0),
      receivedQuantity,
      confirmedQuantity,
      disputedQuantity,
      unallocatedQuantity: Math.max(0, item.quantity - committedQuantity),
      pendingHandoverQuantity,
      pendingMemberConfirmationQuantity: Math.max(0, receivedQuantity - confirmedQuantity),
      overallocatedQuantity: Math.max(0, committedQuantity - item.quantity),
    };
  });
  const overallocatedAmount = Math.max(0, round2(committedPrincipal - lenderDisbursed));
  const pendingHandoverAmount = principalOf(active.filter((row) => row.status === 'approved'));
  const unallocatedAmount = Math.max(0, round2(lenderDisbursed - committedPrincipal));
  const issues = [];
  if (overallocatedAmount > 0) issues.push('Member principal allocations exceed the amount recorded as received from VeriCircle.');
  if (itemRows.some((row) => row.overallocatedQuantity > 0)) issues.push('Member item quantities exceed the quantities requested from VeriCircle.');
  if (pendingHandoverAmount > 0) issues.push('Approved member allocations are awaiting handover.');
  if (planned.length > 0) issues.push('The submitted member plan includes allocations awaiting individual eligibility assessments.');
  if (itemRows.some((row) => row.pendingHandoverQuantity > 0)) issues.push('Approved item allocations are awaiting handover.');
  if (itemRows.some((row) => row.pendingMemberConfirmationQuantity > 0)) issues.push('Handed-over items are awaiting member receipt confirmation.');
  if (itemRows.some((row) => row.disputedQuantity > 0)) issues.push('A member reported a mismatch in an item handover; review the custody record.');
  return {
    externalLoan: {
      id: request._id,
      chamaId: request.chamaId?._id,
      chamaName: request.chamaId?.name,
      purpose: request.purpose,
      status: request.status,
      lenderDisbursed,
      currency: 'KES',
    },
    monetary: {
      committedPrincipal,
      plannedPrincipal: principalOf(planned),
      plannedMemberAllocations: planned.length,
      receivedPrincipal,
      pendingHandoverPrincipal: pendingHandoverAmount,
      unallocatedPrincipal: unallocatedAmount,
      overallocatedPrincipal: overallocatedAmount,
      withinDisbursedPrincipal: overallocatedAmount === 0,
    },
    items: itemRows,
    issues,
    requiresReview: issues.length > 0,
    reconciledAt: new Date(),
  };
}
