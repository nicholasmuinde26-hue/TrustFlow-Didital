import mongoose from 'mongoose';
import ObligationDispute from '../../models/ObligationDispute.js';
import ContributionObligation from '../../models/ContributionObligation.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import AppError from '../../utils/AppError.js';
import { toDecimal } from '../../shared/decimal.js';
import { syncLinkedFine } from './contributionObligation.service.js';
import notificationService from '../../services/notification.service.js';

const DISPUTABLE_STATUSES = ['pending', 'partially_paid', 'overdue'];
const OFFICIAL_ROLES = ['treasurer', 'chairperson'];

const isOfficial = (membership) => OFFICIAL_ROLES.includes(membership?.role);

const disputeDto = (d) => ({
  id: String(d._id),
  obligationId: String(d.obligation_id),
  reason: d.reason,
  details: d.details,
  evidence: d.evidence || [],
  status: d.status,
  adjustedAmount: d.adjusted_amount != null ? d.adjusted_amount.toString() : null,
  resolutionNote: d.resolution_note,
  resolvedAt: d.resolved_at,
  createdAt: d.createdAt,
});

const notifyMember = async ({ chamaId, membershipId, dispute, obligation, outcome, sentBy }) => {
  try {
    const label = outcome === 'waived' ? 'waived' : outcome === 'adjusted' ? 'adjusted' : 'upheld';
    await notificationService.createNotification({
      chamaId,
      recipientMembershipId: membershipId,
      notificationType: 'FINE_APPLIED',
      title: `Dispute ${label}`,
      message: `Your dispute about "${obligation?.notes || 'a contribution'}" was ${label}${dispute.resolution_note ? `: ${dispute.resolution_note}` : '.'}`,
      relatedEntityType: 'ObligationDispute',
      relatedEntityId: dispute._id,
      actionUrl: `/workspace/${chamaId}/my-chama`,
      actionText: 'View contribution',
      sentBy,
    });
  } catch (error) {
    console.error('[obligationDisputes] Member notification failed:', error.message);
  }
};

/**
 * A member questions an obligation they owe. Officials may also raise one on
 * a member's behalf (e.g. contesting a charge leadership itself posted).
 */
export const raiseDispute = async ({ chama, membership, userId, obligationId, body }) => {
  const { reason, details, evidence } = body || {};
  if (typeof reason !== 'string' || reason.trim().length < 5) {
    throw new AppError('Tell us briefly what is wrong with this charge (at least 5 characters).', 400);
  }

  const obligation = await ContributionObligation.findOne({
    _id: obligationId,
    owner_type: 'Chama',
    owner_id: chama._id,
  });
  if (!obligation) throw new AppError('Contribution not found in this chama', 404);
  if (String(obligation.participant_id) !== String(membership._id) && !isOfficial(membership)) {
    throw new AppError('You can only dispute your own contributions.', 403);
  }
  if (!DISPUTABLE_STATUSES.includes(obligation.status)) {
    throw new AppError(`A ${obligation.status} contribution cannot be disputed.`, 409);
  }

  const existing = await ObligationDispute.findOne({ obligation_id: obligation._id, status: 'open' }).lean();
  if (existing) throw new AppError('There is already an open dispute for this contribution.', 409);

  try {
    const dispute = await ObligationDispute.create({
      obligation_id: obligation._id,
      owner_type: obligation.owner_type,
      owner_id: obligation.owner_id,
      participant_type: obligation.participant_type,
      participant_id: obligation.participant_id,
      raised_by: userId,
      reason: reason.trim().slice(0, 1000),
      details: String(details || '').trim().slice(0, 2000),
      evidence: Array.isArray(evidence) ? evidence.map((e) => String(e).slice(0, 500)).slice(0, 10) : [],
    });
    return dispute;
  } catch (err) {
    if (err?.code === 11000) throw new AppError('There is already an open dispute for this contribution.', 409);
    throw err;
  }
};

/** Officials see every dispute in the chama; members see only their own. */
export const listDisputes = async ({ chama, membership, status, obligationId }) => {
  const filter = { owner_type: 'Chama', owner_id: chama._id };
  if (!isOfficial(membership)) filter.participant_id = membership._id;
  if (status) filter.status = status;
  if (obligationId) {
    if (!mongoose.Types.ObjectId.isValid(obligationId)) throw new AppError('Invalid obligation id', 400);
    filter.obligation_id = obligationId;
  }

  const disputes = await ObligationDispute.find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .populate({ path: 'obligation_id', select: 'expected_amount paid_amount status due_date notes plan_id', populate: { path: 'plan_id', select: 'name' } })
    .lean();

  // Officials need to know WHO is disputing - resolve member names in one
  // batch rather than one populate per row (participant_id is polymorphic).
  const memberIds = [...new Set(
    disputes.filter((d) => d.participant_type === 'ChamaMembership').map((d) => String(d.participant_id))
  )];
  const memberships = memberIds.length
    ? await ChamaMembership.find({ _id: { $in: memberIds }, chama_id: chama._id })
        .populate('user_id', 'name')
        .lean()
    : [];
  const nameByMember = new Map(memberships.map((m) => [String(m._id), m.user_id?.name || 'Member']));

  return disputes.map((d) => ({
    ...disputeDto(d),
    memberName: nameByMember.get(String(d.participant_id)) || null,
    ...disputeDto(d),
    obligation: d.obligation_id
      ? {
          expectedAmount: d.obligation_id.expected_amount?.toString?.() ?? d.obligation_id.expected_amount,
          paidAmount: d.obligation_id.paid_amount?.toString?.() ?? d.obligation_id.paid_amount,
          status: d.obligation_id.status,
          dueDate: d.obligation_id.due_date,
          notes: d.obligation_id.notes,
          planName: d.obligation_id.plan_id?.name || null,
        }
      : null,
  }));
};

const recomputeStatus = (obligation, now = new Date()) => {
  const remaining = toDecimal(obligation.expected_amount).minus(toDecimal(obligation.paid_amount || 0));
  if (!remaining.greaterThan(0)) {
    obligation.status = 'paid';
    if (!obligation.paid_at) obligation.paid_at = now;
    return;
  }
  const wasPaid = toDecimal(obligation.paid_amount || 0).greaterThan(0);
  if (obligation.due_date && new Date(obligation.due_date) < now) {
    obligation.status = 'overdue';
  } else {
    obligation.status = wasPaid ? 'partially_paid' : 'pending';
  }
};

/**
 * Resolve an open dispute. 'adjusted' requires adjustedAmount (the new total
 * expected, not a reduction); 'waived' forgives the outstanding balance.
 */
export const resolveDispute = async ({ chama, resolver, disputeId, body }) => {
  if (!isOfficial(resolver)) throw new AppError('Only the treasurer or chairperson can resolve disputes', 403);

  const { outcome, resolutionNote, adjustedAmount } = body || {};
  if (!['upheld', 'adjusted', 'waived'].includes(outcome)) {
    throw new AppError('Outcome must be upheld, adjusted or waived', 400);
  }
  if (typeof resolutionNote !== 'string' || resolutionNote.trim().length < 3) {
    throw new AppError('Add a short note explaining the decision', 400);
  }

  const dispute = await ObligationDispute.findOne({
    _id: disputeId,
    owner_type: 'Chama',
    owner_id: chama._id,
    status: 'open',
  });
  if (!dispute) throw new AppError('Open dispute not found', 404);

  const obligation = await ContributionObligation.findById(dispute.obligation_id);
  if (!obligation) throw new AppError('The disputed contribution no longer exists', 404);

  const now = new Date();
  const note = resolutionNote.trim().slice(0, 1000);

  if (outcome === 'adjusted') {
    const adjusted = Number(adjustedAmount);
    if (!Number.isFinite(adjusted) || adjusted < 0) {
      throw new AppError('Enter the adjusted total amount for this contribution', 400);
    }
    const paid = Number(toDecimal(obligation.paid_amount || 0).toString());
    if (adjusted < paid) {
      throw new AppError(`The adjusted amount cannot be less than what has already been paid (KES ${paid.toFixed(2)}).`, 400);
    }
    obligation.expected_amount = mongoose.Types.Decimal128.fromString(adjusted.toFixed(2));
    recomputeStatus(obligation, now);
    dispute.adjusted_amount = mongoose.Types.Decimal128.fromString(adjusted.toFixed(2));
  } else if (outcome === 'waived') {
    obligation.status = 'waived';
    obligation.waived_by = resolver.user_id;
    obligation.waived_at = now;
    obligation.waiver_reason = note;
  }
  // 'upheld' changes nothing on the obligation.

  await obligation.save();
  await syncLinkedFine(obligation, null);

  dispute.status = outcome;
  dispute.resolved_by = resolver.user_id;
  dispute.resolved_at = now;
  dispute.resolution_note = note;
  await dispute.save();

  await notifyMember({
    chamaId: chama._id,
    membershipId: obligation.participant_id,
    dispute,
    obligation,
    outcome,
    sentBy: resolver.user_id,
  });

  return dispute;
};
