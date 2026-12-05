import ChamaLoan from '../../models/ChamaLoan.js';
import AppError from '../../utils/AppError.js';
import { getOrCreatePolicy } from './Loanpolicy.service.js';
import { checkEligibility } from './Loaneligibility.service.js';
import { requestGuarantors, allGuaranteesAccepted, anyGuaranteeDeclined, validateGuarantor } from './Loanguarantor.service.js';
import { resolveApprovalPlan } from './Loanconflict.service.js';
import { loanReference, LOAN_STATUS, LOAN_TYPE } from './Loan.constants.js';
import { createAuditLog, AUDIT_SCOPE_TYPES } from '../../services/audit.service.js';
import { AUDIT_ACTIONS } from '../../constants/audit.constants.js';
import domainEventEmitter from '../../services/domainEvent.emitter.js';
import { assertNotJunior } from '../verification/verification.service.js';

const REQUIRED_FIELDS_MESSAGE = 'Amount, purpose, repayment period, and repayment frequency are required';

export async function applyForLoan({ chama, membership, userId, applicantPhone, data }) {
  // Junior (under-18) accounts can't borrow — loans unlock at 18+.
  await assertNotJunior(userId, 'apply for loans');

  const amount = Number(data.amount);
  const repaymentPeriodMonths = Number(data.repayment_period_months);
  const loanType = data.loan_type && Object.values(LOAN_TYPE).includes(data.loan_type) ? data.loan_type : LOAN_TYPE.STANDARD;

  if (!Number.isFinite(amount) || amount <= 0 || !data.purpose) {
    throw new AppError(REQUIRED_FIELDS_MESSAGE, 400);
  }
  if (loanType !== LOAN_TYPE.EMERGENCY && (!Number.isFinite(repaymentPeriodMonths) || repaymentPeriodMonths <= 0)) {
    throw new AppError(REQUIRED_FIELDS_MESSAGE, 400);
  }

  const policy = await getOrCreatePolicy(chama._id);

  let parentLoan = null;
  if (loanType === LOAN_TYPE.TOPUP) {
    if (!policy.topup_enabled) throw new AppError('Loan top-ups are not enabled for this Chama', 400);
    if (!data.parent_loan_id) throw new AppError('A top-up must reference the original loan (parent_loan_id)', 400);

    parentLoan = await ChamaLoan.findOne({
      _id: data.parent_loan_id,
      chama_id: chama._id,
      membership_id: membership._id,
      status: { $in: ['active', 'partially_repaid'] },
    });
    if (!parentLoan) {
      throw new AppError('The referenced loan is not an active loan of yours eligible for a top-up', 400);
    }
  }

  const loan = new ChamaLoan({
    chama_id: chama._id,
    membership_id: membership._id,
    loan_type: loanType,
    parent_loan_id: parentLoan ? parentLoan._id : null,
    amount,
    purpose: data.purpose,
    repayment_period_months: loanType === LOAN_TYPE.EMERGENCY ? 1 : repaymentPeriodMonths,
    repayment_frequency: data.repayment_frequency || 'monthly',
    disbursement_method: data.disbursement_method || 'mpesa',
    // The applicant's own account phone (auth is phone-based, so every user
    // has one) is a reasonable default when they don't type a different
    // disbursement number into the form — leaving this null was the reason
    // approved loans with the default 'mpesa' method were later blocked at
    // disbursement time for a field the applicant simply left blank.
    phone_number: data.phone_number || applicantPhone || null,
    disbursement_account: data.disbursement_account || null,
    status: LOAN_STATUS.DRAFT,
    interest_rate_percent: policy.interest_rate_percent,
    interest_type: policy.interest_type,
    created_by: userId,
  });

  const eligibility = await checkEligibility({
    chama,
    membership,
    policy,
    amount,
    purpose: data.purpose,
    repaymentPeriodMonths: loan.repayment_period_months,
    repaymentFrequency: loan.repayment_frequency,
    loanType,
  });

  loan.eligibility = {
    eligible: eligibility.eligible,
    reason: eligibility.reason,
    savings_balance: eligibility.savings ?? null,
    loan_limit: eligibility.loanLimit ?? null,
    existing_outstanding: eligibility.existingOutstanding ?? null,
    membership_months: eligibility.membershipMonths ?? null,
    checked_at: new Date(),
  };

  if (!eligibility.eligible) {
    loan.status = LOAN_STATUS.ELIGIBILITY_FAILED;
    await loan.save();
    return loan;
  }

  const requestedGuarantors = Array.isArray(data.guarantors) ? data.guarantors : [];
  const minGuarantorsRequired = Number(policy.min_guarantors_required || 0);
  if (minGuarantorsRequired > 0 && requestedGuarantors.length < minGuarantorsRequired) {
    throw new AppError(
      `This loan requires at least ${minGuarantorsRequired} guarantor(s) — only ${requestedGuarantors.length} provided`,
      400
    );
  }

  loan.submitted_at = new Date();
  if (!loan.reference) loan.reference = loanReference();

  const plan = await resolveApprovalPlan({ chama, membership, policy, amount: loan.amount });
  applyApprovalPlan(loan, plan);

  if (plan.conflict && !plan.quorumFeasible) {
    // Conflict-of-interest recusal leaves no feasible approval path —
    // stop here rather than let the applicant's own role bypass governance.
    loan.status = LOAN_STATUS.BLOCKED_CONFLICT;
    await loan.save();

    await createAuditLog({
      actorUserId: userId,
      scopeType: AUDIT_SCOPE_TYPES.CHAMA,
      chamaId: chama._id,
      action: AUDIT_ACTIONS.LOAN_CREATED,
      resourceType: 'ChamaLoan',
      resourceId: loan._id,
      after: { amount: loan.amount, status: loan.status, reference: loan.reference, reason: loan.governance_block_reason },
    }).catch(() => null);

    return loan;
  }

  // A loan with guarantors attached is NOT yet ready for the approval
  // queue — it must sit in `submitted` (guarantors pending) until every
  // guarantor explicitly accepts (see Loanguarantor.service.js). Setting
  // status straight to `pending_approval` here would let an official
  // approve a loan whose guarantors never confirmed, which
  // Loandisbursement.service.js's own guarantor check shows was never the
  // intent. Guarantor validation errors are also allowed to propagate
  // (rather than being swallowed) so a bad guarantor selection blocks the
  // application with a clear reason instead of silently submitting with
  // no guarantors at all.
  if (requestedGuarantors.length) {
    loan.status = LOAN_STATUS.SUBMITTED;
    await requestGuarantors({ chama, policy, loan, guarantors: requestedGuarantors });
    await maybeAutoSubmit(loan, policy, { chama, membership });
  } else {
    loan.status = LOAN_STATUS.PENDING_APPROVAL;
  }

  await loan.save();


  await createAuditLog({
    actorUserId: userId,
    scopeType: AUDIT_SCOPE_TYPES.CHAMA,
    chamaId: chama._id,
    action: AUDIT_ACTIONS.LOAN_CREATED,
    resourceType: 'ChamaLoan',
    resourceId: loan._id,
    after: { amount: loan.amount, status: loan.status, reference: loan.reference },
  }).catch(() => null);

  // Emit domain event for loan submission
  domainEventEmitter.emitLoanSubmitted({
    chamaId: chama._id,
    loanId: loan._id,
    amount: loan.amount,
    memberName: membership.user_id?.name || 'Member',
    membershipId: membership._id,
    sentBy: membership._id,
    entityType: 'ChamaLoan',
    entityId: loan._id
  });

  return loan;
}

/** Stamps the recusal outcome from resolveApprovalPlan() onto a loan. */
function applyApprovalPlan(loan, plan) {
  loan.required_approval_roles = plan.requiredRoles;
  loan.recused_roles = plan.recusedRoles;
  loan.recusal_quorum_required = plan.quorumRequired;
  loan.conflict_of_interest = plan.conflict;
  loan.governance_block_reason = plan.conflict && !plan.quorumFeasible ? plan.blockReason : null;
  return loan;
}

/** Moves a loan from "guarantors pending" into the approval queue once every
 *  required guarantee has been accepted (or none were required). */
export async function maybeAutoSubmit(loan, policy, { chama, membership } = {}) {
  if (loan.status !== LOAN_STATUS.SUBMITTED) return loan;
  if (anyGuaranteeDeclined(loan)) return loan; // stays submitted; applicant must replace the guarantor
  if (!allGuaranteesAccepted(loan)) return loan;

  const resolvedChama = chama || { _id: loan.chama_id };
  const resolvedMembership = membership || (await (await import('../../models/ChamaMembership.js')).default.findById(loan.membership_id));
  const plan = await resolveApprovalPlan({ chama: resolvedChama, membership: resolvedMembership, policy, amount: loan.amount });
  applyApprovalPlan(loan, plan);

  if (plan.conflict && !plan.quorumFeasible) {
    loan.status = LOAN_STATUS.BLOCKED_CONFLICT;
    return loan;
  }

  loan.status = LOAN_STATUS.PENDING_APPROVAL;
  loan.submitted_at = new Date();
  if (!loan.reference) loan.reference = loanReference();

  // The loan is now waiting on the officials: ask them to decide. Emitted here
  // (not at submission) so a loan still waiting on guarantors does not nag
  // the chairperson/treasurer early, and fires again only once it truly
  // reaches the approval queue after the last guarantor accepts.
  domainEventEmitter.emitDomainEvent('LOAN_REQUIRES_APPROVAL', {
    chamaId: loan.chama_id,
    loanId: loan._id,
    amount: loan.amount,
    memberName: resolvedMembership?.user_id?.name || 'A member',
    sentBy: resolvedMembership?._id,
    excludeInitiator: true, // an official must not be asked to approve their own loan
    entityType: 'ChamaLoan',
    entityId: loan._id
  });

  return loan;
}

export async function getLoanOrThrow(chamaId, loanId) {
  const loan = await ChamaLoan.findOne({ _id: loanId, chama_id: chamaId });
  if (!loan) throw new AppError('Loan not found', 404);
  return loan;
}

export async function replaceGuarantor({ chama, loan, membership, oldGuarantorMembershipId, newGuarantor }) {
  if (String(loan.membership_id) !== String(membership._id)) {
    throw new AppError('Only the applicant can update guarantors on this loan', 403);
  }
  if (loan.status !== LOAN_STATUS.SUBMITTED) {
    throw new AppError('Guarantors can only be changed while the loan is awaiting guarantor acceptance', 400);
  }

  const policy = await getOrCreatePolicy(chama._id);
  await validateGuarantor({
    chama,
    policy,
    guarantorMembershipId: newGuarantor.membership_id,
    proposedAmount: newGuarantor.guaranteed_amount,
    borrowerMembershipId: loan.membership_id,
  });

  loan.guarantors = loan.guarantors.filter((g) => String(g.membership_id) !== String(oldGuarantorMembershipId));
  loan.guarantors.push({
    membership_id: newGuarantor.membership_id,
    guaranteed_amount: newGuarantor.guaranteed_amount,
    status: 'pending',
    requested_at: new Date(),
    responded_at: null,
  });

  await maybeAutoSubmit(loan, policy);
  await loan.save();
  return loan;
}

export default { applyForLoan, maybeAutoSubmit, getLoanOrThrow, replaceGuarantor };