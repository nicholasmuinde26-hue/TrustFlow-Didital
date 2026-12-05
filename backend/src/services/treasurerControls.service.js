import Chama from '../models/Chama.js';
import ChamaMembership from '../models/ChamaMembership.js';
import PayeeWatch from '../models/PayeeWatch.js';
import AppError from '../utils/AppError.js';
import phoneUtil from '../utils/phone.js';
import { notifyWorkspace } from './workspaceNotify.js';

// ======================================================================
// TREASURER CONTROLS — shared outflow policy + payee watch
// ======================================================================
//
// Every path that can move money OUT of a chama (MGR payout settlement,
// loan disbursement/B2C, member-wallet withdrawal, burial benefit, asset
// profit share) resolves the same group-level policy from
// chama.treasurer_controls.outflows:
//
//   required_signatures  N distinct officials who must approve (N-of-M)
//   eligible_roles       the M-role pool allowed to sign
//   cooling_off_hours    hold on payouts to a payee whose phone changed
//                        or who was just added
//
// Defaults preserve the spirit of the old hardcoded chairperson+treasurer
// rule while letting a group widen the pool (e.g. 2-of-3 including the
// secretary) without a code change.
// ======================================================================

const DEFAULT_OUTFLOW_POLICY = Object.freeze({
  requiredSignatures: 2,
  eligibleRoles: ['chairperson', 'secretary', 'treasurer'],
  coolingOffHours: 24,
});

/**
 * Resolve the chama's outflow maker-checker policy. Accepts either a
 * Chama document or a bare chamaId.
 */
export const getOutflowPolicy = async (chamaOrId) => {
  let chama = chamaOrId;
  if (!chama || typeof chama !== 'object' || !chama.treasurer_controls) {
    chama = await Chama.findById(typeof chamaOrId === 'object' ? chamaOrId?._id : chamaOrId).lean();
  }
  const outflows = chama?.treasurer_controls?.outflows || {};
  const eligibleRoles = Array.isArray(outflows.eligible_roles) && outflows.eligible_roles.length
    ? outflows.eligible_roles
    : DEFAULT_OUTFLOW_POLICY.eligibleRoles;
  return {
    requiredSignatures: Number.isFinite(Number(outflows.required_signatures))
      ? Math.min(5, Math.max(1, Math.round(Number(outflows.required_signatures))))
      : DEFAULT_OUTFLOW_POLICY.requiredSignatures,
    eligibleRoles,
    coolingOffHours: Number.isFinite(Number(outflows.cooling_off_hours))
      ? Math.min(720, Math.max(0, Number(outflows.cooling_off_hours)))
      : DEFAULT_OUTFLOW_POLICY.coolingOffHours,
  };
};

/**
 * Count distinct active memberships whose role is in `roles`, excluding
 * the given membership ids (initiator, recipient — they can never count
 * toward the quorum).
 */
export const countEligibleOfficials = async (chamaId, roles, excludeMembershipIds = [], session = null) => {
  const query = {
    chama_id: chamaId,
    status: 'active',
    role: { $in: roles },
    _id: { $nin: excludeMembershipIds.filter(Boolean) },
  };
  const docs = await ChamaMembership.find(query).select('_id').session(session || null).lean();
  return docs.length;
};

// ======================================================================
// PAYEE WATCH
// ======================================================================

const normalizePayeePhone = (phone) => {
  if (!phone) return null;
  try {
    return phoneUtil.formatPhone(String(phone));
  } catch {
    return null;
  }
};

/**
 * Record that we have observed `phone` as a payout destination for this
 * membership in this chama. First observation (or a brand-new member)
 * alerts officials and starts the cooling-off clock; a changed number
 * does the same and stamps phone_changed_at.
 *
 * Never throws — a notification/lookup failure must not break the money
 * path that called it. Returns the watch doc (or null on failure).
 */
export const recordPayeeObserved = async ({ chamaId, membership, phone, source = 'unknown', notify = true }) => {
  try {
    const normalized = normalizePayeePhone(phone);
    if (!normalized || !chamaId || !membership?._id) return null;

    const existing = await PayeeWatch.findOne({
      chama_id: chamaId,
      membership_id: membership._id,
    });

    const isNewPayee = !existing;
    const phoneChanged = Boolean(existing && existing.phone !== normalized);

    if (!isNewPayee && !phoneChanged) {
      // Same number seen again — just refresh provenance, never reset the
      // cooling-off clock on routine traffic.
      if (existing.last_source !== source) {
        existing.last_source = source;
        await existing.save().catch(() => null);
      }
      return existing;
    }

    const now = new Date();
    const watch = existing || new PayeeWatch({
      chama_id: chamaId,
      membership_id: membership._id,
      user_id: membership.user_id || null,
      added_at: now,
    });
    watch.phone = normalized;
    watch.user_id = membership.user_id || watch.user_id || null;
    watch.last_source = source;
    if (phoneChanged) watch.phone_changed_at = now;
    await watch.save();

    if (notify) {
      const memberName = membership.user_id?.name || membership.user_id?.phone || 'a member';
      notifyWorkspace('Chama', chamaId, phoneChanged ? 'PAYEE_PHONE_CHANGED' : 'PAYEE_ADDED', {
        message: phoneChanged
          ? `Payout phone for ${memberName} changed to ${normalized}. Outflows to this payee are on cooling-off — verify before approving.`
          : `New payee ${memberName} (${normalized}) added. Outflows to this payee are on cooling-off.`,
        membershipId: membership._id,
        userId: membership.user_id?._id || membership.user_id,
        entityType: 'PayeeWatch',
        entityId: watch._id,
        targetRoles: ['chairperson', 'secretary', 'treasurer', 'auditor'],
      });
    }

    return watch;
  } catch (error) {
    console.error('[payee-watch] recordPayeeObserved failed:', error.message);
    return null;
  }
};

/**
 * When did this payee's hold start? Returns the later of added_at and
 * phone_changed_at — whichever event most recently put them on cooling-off.
 */
export const getPayeeHoldStart = (watch) => {
  if (!watch) return null;
  const candidates = [watch.added_at, watch.phone_changed_at].filter(Boolean);
  if (!candidates.length) return null;
  return new Date(Math.max(...candidates.map((d) => new Date(d).getTime())));
};

/**
 * Returns { onHold, holdUntil, reason } for a payee. onHold is true while
 * the group's cooling_off_hours window after the last payee event is
 * still open. cooling_off_hours = 0 disables the hold entirely.
 */
export const getPayeeHold = async ({ chamaOrPolicy, chamaId, membershipId, phone }) => {
  const policy = typeof chamaOrPolicy === 'object' && chamaOrPolicy.requiredSignatures !== undefined
    ? chamaOrPolicy
    : await getOutflowPolicy(chamaOrPolicy || chamaId);

  if (!policy.coolingOffHours || policy.coolingOffHours <= 0) {
    return { onHold: false, holdUntil: null, reason: null };
  }

  // Resolve the watch doc — prefer membership_id, fall back to phone so a
  // brand-new payee we have never seen is treated as "just added".
  let watch = null;
  if (membershipId) {
    watch = await PayeeWatch.findOne({ chama_id: chamaId, membership_id: membershipId }).lean();
  }

  const normalized = normalizePayeePhone(phone);

  // PHONE-CHANGE CHECK — the actual fraud vector. The watch may be keyed
  // by membership with an OLD number on file while this payout goes to a
  // NEW one; the change only "officially" happens when money is sent to
  // it, so detect the mismatch HERE and start the hold immediately
  // rather than letting the first payout to the new number through.
  if (watch && normalized && watch.phone && watch.phone !== normalized) {
    const membership = await ChamaMembership.findById(membershipId)
      .populate('user_id', 'name phone').lean();
    if (membership) {
      await recordPayeeObserved({
        chamaId,
        membership,
        phone: normalized,
        source: 'phone_change_detected',
      });
    }
    const holdUntil = new Date(Date.now() + policy.coolingOffHours * 60 * 60 * 1000);
    return { onHold: true, holdUntil, reason: 'payee_phone_changed' };
  }

  if (!watch) {
    if (normalized) {
      watch = await PayeeWatch.findOne({ chama_id: chamaId, phone: normalized }).lean();
    }
  }

  const holdStart = getPayeeHoldStart(watch);
  if (!holdStart) {
    // Never observed — treat an unseen payee as brand new and start the
    // hold NOW by recording them. This is the "new payee added" case the
    // control exists for.
    if (membershipId) {
      const membership = await ChamaMembership.findById(membershipId)
        .populate('user_id', 'name phone').lean();
      if (membership) {
        await recordPayeeObserved({
          chamaId,
          membership,
          phone: phone || membership.user_id?.phone,
          source: 'first_seen',
        });
      }
    }
    const holdUntil = new Date(Date.now() + policy.coolingOffHours * 60 * 60 * 1000);
    return { onHold: true, holdUntil, reason: 'payee_not_seen_before' };
  }

  const holdUntil = new Date(holdStart.getTime() + policy.coolingOffHours * 60 * 60 * 1000);
  if (holdUntil > new Date()) {
    return { onHold: true, holdUntil, reason: watch.phone_changed_at ? 'payee_phone_changed' : 'payee_newly_added' };
  }
  return { onHold: false, holdUntil: null, reason: null };
};

/**
 * Hard gate for B2C money movement: throws when the payee is inside the
 * cooling-off window. Called by the idempotent B2C sender so EVERY
 * outbound M-Pesa payout is covered, not just the ones we remembered to
 * check individually.
 */
export const assertPayeeEligible = async ({ chamaId, membershipId, phone, policy }) => {
  const resolved = policy || await getOutflowPolicy(chamaId);
  const hold = await getPayeeHold({ chamaOrPolicy: resolved, chamaId, membershipId, phone });
  if (hold.onHold) {
    throw new AppError(
      `Payout to this payee is on cooling-off until ${hold.holdUntil.toISOString()} ` +
      `(${hold.reason === 'payee_phone_changed' ? 'their phone number recently changed' : 'they were recently added as a payee'}). ` +
      `Verify the destination with the member and the chairperson before retrying.`,
      423
    );
  }
};

export default {
  getOutflowPolicy,
  countEligibleOfficials,
  recordPayeeObserved,
  getPayeeHold,
  getPayeeHoldStart,
  assertPayeeEligible,
};
