import mongoose from 'mongoose';
import Chama from '../../models/Chama.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import User from '../../models/User.js';
import VerificationAttestation from '../../models/VerificationAttestation.js';
import UserVerification from '../../models/UserVerification.js';
import AppError from '../../utils/AppError.js';
import env from '../../config/env.js';
import { createAuditLog, AUDIT_SCOPE_TYPES } from '../../services/audit.service.js';
import { effectiveLevel, workspaceVouchLevel, levelLabel } from './verification.service.js';

// ========================================
// VOUCHING — workspace-scoped L2 attestations
// ========================================
//
// An attestation is a member of the workspace stating they know the
// subject in person. Rules (plan defaults):
//
//   - attester: active member of THIS workspace with effectiveLevel >= L1
//     (a bound trusted device — an unbound account's vouch is weak)
//   - subject: active or pending member of the same workspace, not the
//     attester, and not a Junior (minors are handled by GuardianLink in P4)
//   - L2 threshold lives in workspaceVouchLevel: 1 official attestation
//     or 2 distinct member attestations
//   - abuse cap: MAX_VOUCHES_PER_MONTH attestations per attester per
//     rolling 30 days (env-overridable)
//   - revoking an attestation automatically lowers the subject's level
//     because effectiveLevel counts only live attestations
// ========================================

const OFFICIAL_ROLES = new Set(['chairperson', 'treasurer', 'secretary', 'auditor']);
const VOUCHABLE_ROLES = new Set([...OFFICIAL_ROLES, 'committee_member']); // may revoke any vouch in the workspace

const monthlyCap = () => Number(env.vouchMonthlyCap) || 10;

const validateIds = (chamaId, memberId, userId, label = 'ID') => {
  for (const [v, name] of [[chamaId, 'Chama ID'], [memberId, 'member ID'], [userId, 'user ID']]) {
    if (!v || !mongoose.Types.ObjectId.isValid(v)) {
      throw new AppError(`Invalid ${name}`, 400);
    }
  }
};

// ========================================
// ATTEST
// ========================================

export const attestMember = async ({ chamaId, memberId, attesterUserId, note = '' }) => {
  validateIds(chamaId, memberId, attesterUserId);

  const [attesterMembership, subjectMembership] = await Promise.all([
    ChamaMembership.findOne({
      chama_id: chamaId, user_id: attesterUserId, status: 'active',
    }).select('role').lean(),
    ChamaMembership.findOne({
      _id: memberId, chama_id: chamaId,
    }).select('user_id role status').lean(),
  ]);

  if (!attesterMembership) {
    throw new AppError('Only active members of this group can vouch for someone', 403);
  }
  if (!subjectMembership) {
    throw new AppError('Member not found in this group', 404);
  }
  if (!['active', 'pending'].includes(subjectMembership.status)) {
    throw new AppError('Only active or pending members can be vouched for', 400);
  }
  if (String(subjectMembership.user_id) === String(attesterUserId)) {
    throw new AppError('You cannot vouch for yourself', 400);
  }

  // Attester must hold a trusted device (L1) — vouching from an
  // unbound account is too weak to count toward L2.
  const attesterLevel = await effectiveLevel(attesterUserId, chamaId);
  if (attesterLevel < 1) {
    throw new AppError(
      'Bind a trusted device (verification L1) before vouching for someone.',
      403
    );
  }

  // Juniors cannot be vouched into full membership — guardian consent
  // (P4) is their path, not peer vouching.
  const subjectVerification = await UserVerification.findOne({
    userId: subjectMembership.user_id,
  }).select('ageBand').lean();
  if (subjectVerification?.ageBand === 'minor') {
    throw new AppError('Junior accounts need guardian consent, not peer vouching', 403);
  }

  // Abuse cap: rolling 30-day window per attester.
  const since = new Date(Date.now() - 30 * 864e5);
  const recent = await VerificationAttestation.countDocuments({
    attesterUserId, createdAt: { $gte: since },
  });
  if (recent >= monthlyCap()) {
    throw new AppError(
      `Vouching limit reached — you can vouch for up to ${monthlyCap()} people per month.`,
      429
    );
  }

  let attestation;
  try {
    attestation = await VerificationAttestation.create({
      subjectUserId: subjectMembership.user_id,
      attesterUserId,
      workspaceId: chamaId,
      attesterRole: attesterMembership.role || '',
      source: 'manual',
      note: String(note || '').slice(0, 500),
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError('You have already vouched for this member', 409);
    }
    throw err;
  }

  await createAuditLog({
    actorUserId: attesterUserId,
    scopeType: AUDIT_SCOPE_TYPES.CHAMA,
    chamaId,
    action: 'MEMBER_VOUCHED',
    resourceType: 'VerificationAttestation',
    resourceId: attestation._id,
    after: {
      subjectUserId: subjectMembership.user_id,
      attesterRole: attesterMembership.role,
    },
  });

  const subjectLevel = await effectiveLevel(subjectMembership.user_id, chamaId);

  return {
    attestation,
    subjectLevel,
    subjectLevelLabel: levelLabel(subjectLevel),
    vouchLevel: await workspaceVouchLevel(subjectMembership.user_id, chamaId),
  };
};

// ========================================
// REVOKE — attester or workspace official
// ========================================

export const revokeAttestation = async ({ chamaId, attestationId, actorUserId }) => {
  validateIds(chamaId, attestationId, actorUserId);

  const attestation = await VerificationAttestation.findOne({
    _id: attestationId, workspaceId: chamaId, revokedAt: null,
  });
  if (!attestation) throw new AppError('Vouch not found', 404);

  const isAttester = String(attestation.attesterUserId) === String(actorUserId);
  if (!isAttester) {
    const actorMembership = await ChamaMembership.findOne({
      chama_id: chamaId, user_id: actorUserId, status: 'active',
    }).select('role').lean();
    if (!actorMembership || !VOUCHABLE_ROLES.has(actorMembership.role)) {
      throw new AppError('Only the attester or a group official can revoke a vouch', 403);
    }
  }

  const subjectUserId = attestation.subjectUserId;
  attestation.revokedAt = new Date();
  attestation.revokedBy = actorUserId;
  await attestation.save();

  await createAuditLog({
    actorUserId,
    scopeType: AUDIT_SCOPE_TYPES.CHAMA,
    chamaId,
    action: 'MEMBER_VOUCH_REVOKED',
    resourceType: 'VerificationAttestation',
    resourceId: attestation._id,
    before: { attesterUserId: attestation.attesterUserId, attesterRole: attestation.attesterRole },
    after: { revokedBy: actorUserId },
  });

  // Level drops automatically — effectiveLevel counts live attestations
  // only. Report the new level so the client can show the change.
  const subjectLevel = await effectiveLevel(subjectUserId, chamaId);
  return { attestation, subjectLevel, subjectLevelLabel: levelLabel(subjectLevel) };
};

// ========================================
// LIST — transparency for the workspace
// ========================================

export const listMemberVouches = async ({ chamaId, memberId }) => {
  if (!chamaId || !mongoose.Types.ObjectId.isValid(chamaId) ||
      !memberId || !mongoose.Types.ObjectId.isValid(memberId)) {
    throw new AppError('Invalid Chama ID or member ID', 400);
  }
  const membership = await ChamaMembership.findOne({
    _id: memberId, chama_id: chamaId,
  }).select('user_id').lean();
  if (!membership) throw new AppError('Member not found in this group', 404);

  const attestations = await VerificationAttestation.find({
    subjectUserId: membership.user_id, workspaceId: chamaId,
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .populate('attesterUserId', 'name')
    .lean();

  return attestations.map((a) => ({
    _id: a._id,
    attesterUserId: a.attesterUserId?._id || a.attesterUserId,
    attesterName: a.attesterUserId?.name || 'Member',
    attesterRole: a.attesterRole,
    source: a.source,
    createdAt: a.createdAt,
    revokedAt: a.revokedAt || null,
    live: !a.revokedAt,
  }));
};

// Used by governance UI: how many live vouches each pending/active
// member has, for the join-approval screen.
export const vouchSummaryForWorkspace = async (chamaId) => {
  const rows = await VerificationAttestation.aggregate([
    { $match: { workspaceId: new mongoose.Types.ObjectId(chamaId), revokedAt: null } },
    {
      $group: {
        _id: '$subjectUserId',
        count: { $sum: 1 },
        officials: {
          $sum: { $cond: [{ $in: ['$attesterRole', [...OFFICIAL_ROLES]] }, 1, 0] },
        },
      },
    },
  ]);
  return rows.map((r) => ({
    userId: r._id,
    vouches: r.count,
    officialVouches: r.officials,
    vouched: r.officials >= 1 || r.count >= 2,
  }));
};
