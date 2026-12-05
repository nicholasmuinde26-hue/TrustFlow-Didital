/**
 * ============================================================================
 * MEETING CASH COLLECTION SERVICE
 * ============================================================================
 *
 * Kenyan chamas still collect contributions in cash at meetings. The
 * treasurer counts the notes in front of the group, a second member
 * witnesses the count, and the cash is banked afterwards. This service
 * records both halves of that ritual:
 *
 *  - recordCollection()   the witnessed count, taken at the meeting
 *  - depositToBank()      the treasurer banking that cash later, matched
 *                         back against the collection so any short/over
 *                         lands as an explicit variance
 *
 * The actual money movement reuses cashDeposit.service.js#depositCashToBank
 * (the same CASH -> BANK double-entry posting every other deposit uses),
 * so the ledger stays the single source of truth — this module only adds
 * the meeting/witness/matching paper trail on top.
 * ============================================================================
 */

import MeetingCashCollection from "../../models/MeetingCashCollection.js";
import ChamaMeetingRecord from "../../models/ChamaMeetingRecord.js";
import ChamaMembership from "../../models/ChamaMembership.js";
import AppError from "../../utils/AppError.js";
import { toDecimal } from "../../shared/decimal.js";
import { depositCashToBank } from "../finance/index.js";
import { createAuditLog, AUDIT_SCOPE_TYPES } from "../../services/audit.service.js";
import { AUDIT_ACTIONS } from "../../constants/audit.constants.js";

const ZERO = toDecimal(0);

const MEMBER_POPULATE = {
  path: "user_id",
  select: "name phone"
};

function serializeMembership(member) {
  if (!member) return null;
  return {
    membership_id: member._id,
    name: member.user_id?.name || "",
    phone: member.user_id?.phone || ""
  };
}

async function requireActiveMember(chamaId, membershipId, label) {
  if (!membershipId) {
    throw new AppError(`${label} is required`, 400);
  }
  const member = await ChamaMembership.findOne({
    _id: membershipId,
    chama_id: chamaId,
    status: "active"
  }).populate(MEMBER_POPULATE);
  if (!member) {
    throw new AppError(`${label} must be an active member of this chama`, 400);
  }
  return member;
}

export async function listCollections(chamaId, { meetingId } = {}) {
  const filter = { chama_id: chamaId };
  if (meetingId) filter.meeting_record_id = meetingId;

  const collections = await MeetingCashCollection.find(filter)
    .populate({
      path: "witness_membership_id",
      populate: MEMBER_POPULATE
    })
    .populate({
      path: "collector_membership_id",
      populate: MEMBER_POPULATE
    })
    .populate({
      path: "entries.membership_id",
      populate: MEMBER_POPULATE
    })
    .sort({ createdAt: -1 })
    .limit(100);

  return collections.map((collection) => ({
    ...collection.toJSON(),
    witness: serializeMembership(collection.witness_membership_id),
    collector: serializeMembership(collection.collector_membership_id),
    entries: (collection.entries || []).map((entry) => ({
      ...entry.toJSON(),
      member: serializeMembership(entry.membership_id)
    }))
  }));
}

/**
 * Record the witnessed cash count taken at a meeting. `membership` is the
 * acting treasurer/official's own membership (already role-checked by the
 * controller); `body.witness_membership_id` must point at a DIFFERENT
 * active member.
 */
export async function recordCollection({ chama, membership, userId, body }) {
  const meeting = await ChamaMeetingRecord.findOne({
    _id: body.meeting_record_id,
    chama_id: chama._id
  });
  if (!meeting) {
    throw new AppError("Meeting not found for this chama", 404);
  }

  const total = toDecimal(body.total_amount);
  if (!total.isFinite() || total.lte(ZERO)) {
    throw new AppError("Total amount must be greater than zero", 400);
  }

  const witness = await requireActiveMember(
    chama._id,
    body.witness_membership_id,
    "Witness"
  );
  if (String(witness._id) === String(membership?._id)) {
    throw new AppError("The witness must be a different member from the collector", 400);
  }

  // Optional per-member breakdown — when present it must add up to the
  // counted total, otherwise the two numbers disagree and the record
  // can't be trusted.
  const rawEntries = Array.isArray(body.entries) ? body.entries : [];
  const entries = [];
  let entriesSum = ZERO;
  for (const entry of rawEntries) {
    const amount = toDecimal(entry.amount);
    if (!amount.isFinite() || amount.lte(ZERO)) {
      throw new AppError("Every breakdown amount must be greater than zero", 400);
    }
    const entryMember = await requireActiveMember(
      chama._id,
      entry.membership_id,
      "Breakdown member"
    );
    entriesSum = entriesSum.plus(amount);
    entries.push({
      membership_id: entryMember._id,
      user_id: entryMember.user_id?._id || entryMember.user_id,
      name: entryMember.user_id?.name || "",
      amount: amount.toFixed(2)
    });
  }
  if (entries.length && !entriesSum.eq(total)) {
    throw new AppError(
      `Breakdown adds up to ${entriesSum.toFixed(2)} but the counted total is ${total.toFixed(2)}`,
      400
    );
  }

  const collection = await MeetingCashCollection.create({
    chama_id: chama._id,
    meeting_record_id: meeting._id,
    currency: body.currency || "KES",
    collected_by: userId,
    collector_membership_id: membership?._id || null,
    witness_membership_id: witness._id,
    witness_name: witness.user_id?.name || "",
    witness_phone: witness.user_id?.phone || "",
    total_amount: total.toFixed(2),
    entries,
    notes: (body.notes || "").slice(0, 500)
  });

  await createAuditLog({
    actorUserId: userId,
    scopeType: AUDIT_SCOPE_TYPES.CHAMA,
    chamaId: chama._id,
    action: AUDIT_ACTIONS.MEETING_CASH_COLLECTION_RECORDED,
    resourceType: "MeetingCashCollection",
    resourceId: collection._id,
    after: {
      meeting_record_id: meeting._id,
      total_amount: total.toFixed(2),
      witness_membership_id: witness._id,
      entries_count: entries.length
    }
  }).catch(() => null);

  return collection;
}

/**
 * Bank the collected cash. `amount` defaults to the full collected total;
 * the treasurer may bank a different figure, and any difference from what
 * was counted at the meeting is recorded as an explicit variance — that
 * mismatch is exactly what this feature exists to surface. One collection
 * gets one deposit record; the record then closes as 'matched' or
 * 'variance'.
 */
export async function depositToBank({ chama, userId, collectionId, body }) {
  const collection = await MeetingCashCollection.findOne({
    _id: collectionId,
    chama_id: chama._id
  });
  if (!collection) {
    throw new AppError("Cash collection not found", 404);
  }
  if (collection.status !== "collected") {
    throw new AppError("This collection has already been deposited", 409);
  }

  const amount = toDecimal(body.amount ?? collection.total_amount);
  if (!amount.isFinite() || amount.lte(ZERO)) {
    throw new AppError("Deposit amount must be greater than zero", 400);
  }

  const result = await depositCashToBank({
    ownerType: "Chama",
    ownerId: chama._id,
    userId,
    bankAccountId: body.bank_account_id || null,
    amount: amount.toFixed(2),
    reference: body.reference || "",
    notes: body.notes || `Meeting cash collection ${collection._id}`
  });

  const total = toDecimal(collection.total_amount);
  const variance = amount.minus(total);
  const matched = variance.abs().lt(toDecimal("0.005"));

  collection.status = matched ? "matched" : "variance";
  collection.deposit = {
    amount: amount.toFixed(2),
    reference: (body.reference || "").slice(0, 120),
    bank_account_id: result.bank_account?.id || body.bank_account_id || null,
    deposited_by: userId,
    deposited_at: new Date(),
    variance_amount: variance.toFixed(2)
  };
  await collection.save();

  await createAuditLog({
    actorUserId: userId,
    scopeType: AUDIT_SCOPE_TYPES.CHAMA,
    chamaId: chama._id,
    action: AUDIT_ACTIONS.MEETING_CASH_COLLECTION_DEPOSITED,
    resourceType: "MeetingCashCollection",
    resourceId: collection._id,
    after: {
      deposit_amount: amount.toFixed(2),
      collected_amount: total.toFixed(2),
      variance_amount: variance.toFixed(2),
      status: collection.status
    }
  }).catch(() => null);

  return { collection, deposit: result };
}
