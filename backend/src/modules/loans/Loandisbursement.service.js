import ChamaLoan from '../../models/ChamaLoan.js';
import AppError from '../../utils/AppError.js';
import loanAccounting from './Loanaccounting.service.js';
import { LOAN_STATUS } from './Loan.constants.js';
import { createAuditLog, AUDIT_SCOPE_TYPES } from '../../services/audit.service.js';
import { AUDIT_ACTIONS } from '../../constants/audit.constants.js';

import ChamaMembership from '../../models/ChamaMembership.js';
import ApprovalRequest from '../../models/ApprovalRequest.js';
import { allGuaranteesAccepted } from './Loanguarantor.service.js';
import { creditMemberWallet } from '../finance/index.js';
import { sendB2cPayout } from '../../services/b2cPayout.service.js';
import { getOutflowPolicy, assertPayeeEligible } from '../../services/treasurerControls.service.js';
import { withTransaction } from '../../utils/transaction.js';
import { notifyWorkspace } from '../../services/workspaceNotify.js';

/**
 * Kicks off disbursement. The loan is NOT marked `disbursed` here — only
 * `disbursement_pending` — because a B2C request being accepted by
 * Safaricom is not the same as funds actually settling. See spec
 * section 11: "Do not mark the loan as disbursed merely because a B2C
 * request was sent."
 */
export async function initiateDisbursement({ chama, loanId, userId }) {
  const loan = await ChamaLoan.findOne({ _id: loanId, chama_id: chama._id });
  if (!loan) throw new AppError('Loan not found', 404);
  if (loan.status !== LOAN_STATUS.APPROVED) {
    throw new AppError('Only an approved loan can be disbursed', 400);
  }

  // An approval request already in flight — return the loan as-is rather
  // than stacking a second one.
  const pendingRequest = await ApprovalRequest.findOne({
    resource_type: 'LOAN_DISBURSEMENT',
    resource_id: loan._id,
    status: 'pending',
  }).select('_id').lean();
  if (pendingRequest) {
    loan.disbursement = { ...loan.disbursement, status: 'pending', approval_request_id: pendingRequest._id };
    await loan.save();
    return loan;
  }

  // Conflict of Interest Recusal: The applicant can never disburse their own loan
  if (userId) {
    const disburserMembership = await ChamaMembership.findOne({ chama_id: chama._id, user_id: userId });
    if (disburserMembership && String(disburserMembership._id) === String(loan.membership_id)) {
      throw new AppError('Conflict of interest recusal: You cannot disburse your own loan application.', 403);
    }
  }

  // Guarantor Check: All guarantors must have accepted
  if (!allGuaranteesAccepted(loan)) {
    throw new AppError('Cannot disburse loan: All requested guarantors must accept their guarantee requests first.', 400);
  }

  // The applicant may not have typed a phone number into the loan application
  // form (it was an optional field there), but the borrower's own account
  // phone is already known — chama auth is phone-based, every membership's
  // user record has one. Fall back to it here instead of hard-blocking a
  // legitimately approved loan on a field the applicant simply left blank.
  if (loan.disbursement_method === 'mpesa' && !loan.phone_number) {
    const borrowerMembership = await ChamaMembership.findById(loan.membership_id).populate('user_id', 'phone');
    const borrowerPhone = borrowerMembership?.user_id?.phone;

    if (!borrowerPhone) {
      throw new AppError('An approved loan with a member phone number is required for M-Pesa disbursement', 400);
    }

    loan.phone_number = borrowerPhone;
  }

  // ---------------------------------------------------------------
  // MAKER-CHECKER: disbursement is an outflow, so it needs the chama's
  // configured N-of-M sign-off (treasurer_controls.outflows) before a
  // single shilling moves. The initiator's membership anchors the
  // ApprovalRequest; officials in the eligible pool sign off via the
  // generic approvals endpoint, and approval.service calls
  // executeApprovedDisbursement when the quorum lands.
  // ---------------------------------------------------------------

  const initiatorMembership = userId
    ? await ChamaMembership.findOne({ chama_id: chama._id, user_id: userId, status: 'active' })
    : null;

  if (!initiatorMembership) {
    throw new AppError('An active chama membership is required to initiate a disbursement', 403);
  }

  const policy = await getOutflowPolicy(chama);

  // Payee cooling-off is checked HERE too — surfacing a 423 at initiation
  // is far better than discovering it after the approval quorum signed off.
  if (loan.disbursement_method === 'mpesa') {
    await assertPayeeEligible({
      chamaId: chama._id,
      membershipId: loan.membership_id,
      phone: loan.phone_number,
      policy,
    });
  }

  const approvalRequest = await ApprovalRequest.create({
    chama_id: chama._id,
    resource_type: 'LOAN_DISBURSEMENT',
    resource_id: loan._id,
    action: 'DISBURSE',
    title: `Loan disbursement ${loan.reference || loan._id}`,
    description: `Disburse KES ${Number(loan.amount).toLocaleString('en-KE')} to the borrower via ${loan.disbursement_method}.`,
    amount: loan.amount,
    initiated_by: initiatorMembership._id,
    required_approvals: policy.requiredSignatures,
    eligible_roles: policy.eligibleRoles,
    allow_initiator_approval: false,
    metadata: {
      loan_reference: loan.reference || null,
      disbursement_method: loan.disbursement_method,
      phone_number: loan.phone_number || null,
    },
    status: 'pending',
  });

  loan.disbursement = {
    ...loan.disbursement,
    status: 'pending',
    provider: loan.disbursement_method,
    approval_request_id: approvalRequest._id,
  };
  await loan.save();

  notifyWorkspace('Chama', chama._id, 'LOAN_REQUIRES_DISBURSEMENT', {
    message: `Loan ${loan.reference || ''} is approved and awaiting ${policy.requiredSignatures} sign-off(s) before disbursement.`,
    amount: loan.amount,
    membershipId: loan.membership_id,
    entityType: 'ChamaLoan',
    entityId: loan._id,
    targetRoles: policy.eligibleRoles,
  });

  return loan;
}

/**
 * Called by approval.service when a LOAN_DISBURSEMENT ApprovalRequest
 * reaches a final decision. On approval the actual money movement runs;
 * on rejection the loan stays APPROVED with the disbursement marked
 * failed so it can be re-initiated cleanly.
 */
export async function handleDisbursementDecision(request) {
  const loan = await ChamaLoan.findOne({ _id: request.resource_id, chama_id: request.chama_id });
  if (!loan) return null;

  if (request.status === 'rejected' || request.status === 'cancelled') {
    if (String(loan.disbursement?.approval_request_id) === String(request._id)) {
      loan.disbursement.status = 'failed';
      loan.disbursement.failure_reason = `Disbursement ${request.status} by officials`;
      loan.disbursement.approval_request_id = null;
      await loan.save();
    }
    return loan;
  }

  if (request.status !== 'approved') return loan;
  if (loan.status !== LOAN_STATUS.APPROVED) return loan;
  if (String(loan.disbursement?.approval_request_id) !== String(request._id)) return loan;

  // Resolve the chama for the downstream posting paths, and the
  // initiator's USER id (ApprovalRequest.initiated_by is a membership).
  const { default: Chama } = await import('../../models/Chama.js');
  const chama = await Chama.findById(request.chama_id);
  if (!chama) return loan;

  const initiatorMembership = request.initiated_by
    ? await ChamaMembership.findById(request.initiated_by).select('user_id').lean()
    : null;

  return executeApprovedDisbursement({
    chama,
    loan,
    userId: initiatorMembership?.user_id || null,
  });
}

/**
 * The money-movement half of disbursement — only ever reached after the
 * ApprovalRequest quorum has signed off.
 */
async function executeApprovedDisbursement({ chama, loan, userId }) {
  loan.status = LOAN_STATUS.DISBURSEMENT_PENDING;
  loan.disbursement = {
    ...loan.disbursement,
    status: 'processing',
    approval_request_id: null,
  };
  await loan.save();

  if (loan.disbursement_method !== 'mpesa') {
    if (loan.disbursement_method === 'wallet') {
      return markDisbursed({ loan, userId, chama });
    }
    // Manual channels (bank/cash) are confirmed explicitly by the treasurer
    // via confirmManualDisbursement — no automatic provider round trip.
    return loan;
  }

  try {
    // Idempotent B2C: the key is derived from the loan so a retry after a
    // timeout replays the existing attempt instead of double-paying, and
    // the payee cooling-off / fraud watch applies automatically.
    const attempt = await sendB2cPayout({
      idempotencyKey: `loan-disburse-${loan._id}`,
      resourceType: 'LOAN_DISBURSEMENT',
      resourceId: loan._id,
      chamaId: chama._id,
      membershipId: loan.membership_id,
      amount: loan.amount,
      phoneNumber: loan.phone_number,
      remarks: `Chama loan ${loan.reference}`,
      occasion: 'Loan disbursement',
      initiatedBy: userId,
    });

    loan.disbursement.provider_reference = attempt.conversation_id || attempt.originator_conversation_id || null;
    loan.disbursement.originator_conversation_id = attempt.originator_conversation_id || null;
    await loan.save();
    return loan;
  } catch (error) {
    loan.status = LOAN_STATUS.APPROVED; // roll back so it can be retried
    loan.disbursement.status = 'failed';
    loan.disbursement.failure_reason = error.message;
    await loan.save();

    await createAuditLog({
      actorUserId: userId,
      scopeType: AUDIT_SCOPE_TYPES.CHAMA,
      chamaId: chama._id,
      action: AUDIT_ACTIONS.LOAN_DISBURSEMENT_FAILED,
      resourceType: 'ChamaLoan',
      resourceId: loan._id,
      after: { reason: error.message },
    }).catch(() => null);

    throw error;
  }
}

/** Called from the M-Pesa B2C result webhook once the provider confirms settlement. */
export async function confirmMpesaDisbursement({ conversationId, success, failureReason, chamaLookup }) {
  const loan = await ChamaLoan.findOne({ 'disbursement.provider_reference': conversationId });
  if (!loan) return null;
  if (loan.status !== LOAN_STATUS.DISBURSEMENT_PENDING) return loan;

  if (!success) {
    loan.status = LOAN_STATUS.APPROVED;
    loan.disbursement.status = 'failed';
    loan.disbursement.failure_reason = failureReason || 'Provider declined the disbursement';
    await loan.save();
    return loan;
  }

  return markDisbursed({ loan, userId: loan.created_by, chamaLookup });
}

export async function confirmManualDisbursement({ chama, loanId, userId, disbursementMethod, externalReference }) {
  const loan = await ChamaLoan.findOne({ _id: loanId, chama_id: chama._id, status: LOAN_STATUS.DISBURSEMENT_PENDING });
  if (!loan) throw new AppError('Loan is not awaiting disbursement confirmation', 400);

  loan.disbursement.provider = disbursementMethod || loan.disbursement_method;
  loan.disbursement_method = disbursementMethod || loan.disbursement_method;
  loan.disbursement.provider_reference = externalReference || loan.disbursement.provider_reference;
  return markDisbursed({ loan, userId, chama });
}

async function markDisbursed({ loan, userId, chama, chamaLookup }) {
  const resolvedChama = chama || (chamaLookup ? await chamaLookup(loan.chama_id) : { _id: loan.chama_id });

  loan.status = LOAN_STATUS.ACTIVE;
  loan.disbursement.status = 'successful';
  loan.disbursement.disbursed_at = new Date();
  loan.balances.principal_outstanding = loan.amount;
  loan.balances.interest_outstanding = loan.interest_amount;

  // Status flip, GL journal and wallet credit are one unit of work — a
  // crash between them must not leave a "disbursed" loan with no ledger
  // entries or a wallet credit with no loan.
  const walletMembership = loan.disbursement_method === 'wallet'
    ? await ChamaMembership.findById(loan.membership_id).select('user_id')
    : null;

  await withTransaction(async (session) => {
    await loanAccounting.postDisbursement({ chama: resolvedChama, loan, userId, session });
    if (walletMembership) {
      await creditMemberWallet({
        userId: walletMembership.user_id,
        amount: loan.amount,
        sourceType: 'ChamaLoan',
        sourceId: loan._id,
        createdBy: userId,
        externalReference: loan.reference,
        session
      });
    }
    await loan.save(session ? { session } : {});
  });

  await createAuditLog({
    actorUserId: userId,
    scopeType: AUDIT_SCOPE_TYPES.CHAMA,
    chamaId: loan.chama_id,
    action: AUDIT_ACTIONS.LOAN_DISBURSED,
    resourceType: 'ChamaLoan',
    resourceId: loan._id,
    after: { amount: loan.amount, reference: loan.reference },
  }).catch(() => null);

  return loan;
}

export default { initiateDisbursement, handleDisbursementDecision, confirmMpesaDisbursement, confirmManualDisbursement };
