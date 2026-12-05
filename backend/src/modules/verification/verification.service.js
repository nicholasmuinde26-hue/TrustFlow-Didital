import crypto from 'crypto';
import mongoose from 'mongoose';
import User from '../../models/User.js';
import UserVerification from '../../models/UserVerification.js';
import UserDevice from '../../models/UserDevice.js';
import VerificationAttestation from '../../models/VerificationAttestation.js';
import ChamaMemberKyc from '../../models/ChamaMemberKyc.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import PersonalTrustScore from '../../models/PersonalTrustScore.js';
import AppError from '../../utils/AppError.js';
import env from '../../config/env.js';
import { createAuditLog, AUDIT_SCOPE_TYPES } from '../../services/audit.service.js';

// ========================================
// VERIFICATION LADDER (person-level)
// ========================================
//
//   L0 phone    — OTP proved control of the number. Unlocks Personal
//                 Space and joining by invite/code.
//   L1 device   — bound trusted device (client PIN/biometric). Unlocks
//                 contribute / limited payouts.
//   L2 vouched  — workspace-scoped: officials/members attest in person,
//                 or a reviewed member KYC exists. Full membership in
//                 THAT group only — never a global level.
//   L3 proven   — Personal Trust Score >= 60 (months of on-time bills,
//                 contributions, repaid IOUs). Small loans where the
//                 group allows.
//   L4 id       — registry-checked government ID (vendor step-up, P5).
//                 Official roles, larger loans/payouts, lender sharing.
//
// IMPORTANT: nothing below L4 is a legal-identity check. Labels in the
// UI must say "vouched"/"proven", never "verified identity".
// ========================================

export const LEVELS = {
  0: { key: 'L0', label: 'Phone verified', short: 'phone' },
  1: { key: 'L1', label: 'Trusted device', short: 'device' },
  2: { key: 'L2', label: 'Vouched', short: 'vouched' },
  3: { key: 'L3', label: 'Proven', short: 'proven' },
  4: { key: 'L4', label: 'ID verified', short: 'id' },
};

export const levelLabel = (n) => LEVELS[n]?.label || LEVELS[0].label;

const OFFICIAL_ROLES = new Set(['chairperson', 'treasurer', 'secretary', 'auditor']);

const ageBandFor = (birthYear) => {
  if (!birthYear) return 'unknown';
  const age = new Date().getFullYear() - Number(birthYear);
  if (age < 18) return 'minor';
  if (age >= 18) return 'adult';
  return 'unknown';
};

// ========================================
// GLOBAL LEVEL — what the person has earned anywhere
// ========================================

const computeGlobalLevel = async (userId) => {
  const [user, doc, deviceCount, trust] = await Promise.all([
    User.findById(userId).select('isPhoneVerified birth_year id_number').lean(),
    UserVerification.findOne({ userId }).select('identity signals').lean(),
    UserDevice.countDocuments({ userId, revokedAt: null }),
    PersonalTrustScore.findOne({ userId }).select('status score').lean(),
  ]);

  let level = 0;
  const signals = { phone: !!user?.isPhoneVerified, device: deviceCount > 0 };

  if (signals.phone) level = 0; // L0 baseline — everyone authenticated is here
  if (signals.device) level = Math.max(level, 1);

  // L3 proven: the personal trust score is the track-record signal.
  // score >= 60 already implies sms/verified evidence (self-capped at 59).
  if (trust?.status === 'ready' && (trust.score ?? 0) >= 60) {
    level = Math.max(level, 3);
  }

  // L4 id: registry-verified identity only — manual review caps at L2.
  if (doc?.identity?.status === 'verified' && doc.identity.method === 'registry') {
    level = 4;
  }

  return { level, signals, user, doc };
};

// ========================================
// WORKSPACE VOUCH (L2) — per-chama
// ========================================
//
// L2 is earned inside a specific workspace, so it is never written to
// UserVerification.level. A workspace vouch exists when the subject has
// EITHER a leadership-reviewed member KYC in that chama OR enough live
// attestations:
//   - 1 attestation from an official (chairperson/treasurer/secretary/
//     auditor), or
//   - 2 attestations from distinct members.
// ========================================

export const workspaceVouchLevel = async (userId, chamaId) => {
  if (!chamaId || !mongoose.Types.ObjectId.isValid(chamaId)) return 0;

  const [verifiedKyc, attestations] = await Promise.all([
    ChamaMemberKyc.findOne({
      status: 'verified',
      membership_id: { $in: await ChamaMembership.find({ user_id: userId, chama_id: chamaId }).distinct('_id') },
    }).select('_id').lean(),
    VerificationAttestation.find({
      subjectUserId: userId,
      workspaceId: chamaId,
      revokedAt: null,
    }).select('attesterUserId attesterRole').lean(),
  ]);

  if (verifiedKyc) return 2;
  if (!attestations.length) return 0;

  const officials = attestations.filter((a) => OFFICIAL_ROLES.has(a.attesterRole)).length;
  const distinct = new Set(attestations.map((a) => String(a.attesterUserId))).size;
  return officials >= 1 || distinct >= 2 ? 2 : 0;
};

// The level that applies in a given context. Without a chamaId this is
// just the global level; with one, workspace vouches can raise it to L2.
export const effectiveLevel = async (userId, chamaId = null) => {
  const { level } = await computeGlobalLevel(userId);
  if (!chamaId) return level;
  return Math.max(level, await workspaceVouchLevel(userId, chamaId));
};

// ========================================
// MATERIALIZED DOC — refreshed lazily
// ========================================

// Best-effort audit for person-level verification events. USER scope
// carries no workspace ids; failures must not break the underlying
// action, so errors are swallowed after logging.
const auditVerification = async ({ action, actorUserId, resourceType, resourceId, before = null, after = null, metadata = null }) => {
  try {
    await createAuditLog({
      actorUserId,
      scopeType: AUDIT_SCOPE_TYPES.USER,
      action,
      resourceType,
      resourceId,
      before,
      after,
      metadata,
    });
  } catch (err) {
    console.error(JSON.stringify({ level: 'warn', event: 'verification_audit_failed', action, error: err.message }));
  }
};

export const refreshUserVerification = async (userId) => {
  const { level, signals, user, doc } = await computeGlobalLevel(userId);
  const birthYear = user?.birth_year ?? null;
  const previousLevel = doc?.level ?? null;

  // Lazy migration for legacy sign-ups (USSD used to collect a raw
  // id_number): hash the self-declared value into claimedIdHash so it
  // can participate in duplicate detection without ever storing or
  // treating the raw number as verified.
  const claimedIdHash = hashIdNumber(user?.id_number);

  const set = {
    level,
    'signals.phoneVerifiedAt': signals.phone ? (doc?.signals?.phoneVerifiedAt || new Date()) : null,
    'signals.deviceBoundAt': signals.device ? (doc?.signals?.deviceBoundAt || new Date()) : null,
    ageBand: ageBandFor(birthYear),
    birthYear,
    lastComputedAt: new Date(),
  };
  if (claimedIdHash && doc?.identity?.claimedIdHash !== claimedIdHash) {
    set['identity.claimedIdHash'] = claimedIdHash;
  }

  const updated = await UserVerification.findOneAndUpdate(
    { userId },
    { $set: set, $setOnInsert: { userId } },
    { returnDocument: 'after', upsert: true, runValidators: true }
  );

  if (previousLevel !== level) {
    await auditVerification({
      action: 'VERIFICATION_LEVEL_CHANGED',
      actorUserId: userId,
      resourceType: 'UserVerification',
      resourceId: userId,
      before: previousLevel === null ? null : { level: previousLevel },
      after: { level },
    });
  }

  return updated;
};

// ========================================
// PROFILE VIEW — level, signals, next steps
// ========================================

const NEXT_STEPS = {
  0: [
    { key: 'device', label: 'Add this device with a PIN or biometric', unlocks: 'L1 Trusted device' },
    { key: 'vouch', label: 'Get vouched by officials in a group', unlocks: 'L2 Vouched (per group)' },
    { key: 'record', label: 'Keep recording bills and savings', unlocks: 'L3 Proven' },
  ],
  1: [
    { key: 'vouch', label: 'Get vouched by officials in a group', unlocks: 'L2 Vouched (per group)' },
    { key: 'record', label: 'Keep recording bills and savings', unlocks: 'L3 Proven' },
  ],
  3: [
    { key: 'id', label: 'Verify your ID when an action needs it', unlocks: 'L4 ID verified' },
  ],
  4: [],
};

// What each level unlocks, per the plan's ladder.
export const LEVEL_UNLOCKS = {
  0: ['Personal Space', 'join groups by invite or code', 'record contributions'],
  1: ['contribute', 'receive limited payouts'],
  2: ['full membership in the vouching group'],
  3: ['small loans where the group allows'],
  4: ['official roles', 'larger loans and payouts', 'sharing with lenders'],
};

export const getMyVerification = async (userId, { chamaId = null } = {}) => {
  const [doc, globalLevel, vouchLevel] = await Promise.all([
    UserVerification.findOne({ userId }).lean(),
    computeGlobalLevel(userId).then((r) => r.level),
    chamaId ? workspaceVouchLevel(userId, chamaId) : Promise.resolve(0),
  ]);

  const level = Math.max(globalLevel, vouchLevel);
  const meta = LEVELS[level] || LEVELS[0];
  const isMinor = doc?.ageBand === 'minor';

  const limits = isMinor
    ? {
        junior: true,
        noLoans: true,
        noPayoutsAbove: 0,
        noOfficialRoles: true,
        noUssd: true,
        noIdCollection: true,
      }
    : {};

  return {
    level,
    levelKey: meta.key,
    levelLabel: meta.label,
    globalLevel,
    workspaceVouched: vouchLevel === 2,
    ageBand: doc?.ageBand || 'unknown',
    signals: {
      phoneVerified: !!doc?.signals?.phoneVerifiedAt || globalLevel >= 0,
      deviceBound: !!doc?.signals?.deviceBoundAt,
      simSwapChecked: !!doc?.signals?.simSwapCheckedAt,
      simSwapStatus: doc?.signals?.simSwapStatus || '',
      networkAgeFlag: doc?.signals?.networkAgeFlag || '',
    },
    identity: doc?.identity || { status: 'none', method: 'none' },
    unlocks: LEVEL_UNLOCKS[level] || [],
    nextSteps: isMinor ? [] : (NEXT_STEPS[level] || []),
    limits,
    disclaimer:
      'Levels below ID verified prove accountable identity — a phone ' +
      'number, trusted devices, vouches and track record — not legal ' +
      'identity. Only L4 checks a government ID against a registry.',
  };
};

// ========================================
// DEVICES — L1 binding
// ========================================

const DEVICE_ID_RE = /^[A-Za-z0-9._:-]{8,200}$/;

export const bindDevice = async (userId, { deviceId, platform = 'unknown', label = '' }) => {
  const clean = String(deviceId || '').trim();
  if (!DEVICE_ID_RE.test(clean)) {
    throw new AppError('Invalid device identifier', 400);
  }
  const plat = ['ios', 'android', 'web', 'ussd', 'unknown'].includes(platform) ? platform : 'unknown';

  // A first-seen (or previously revoked) device is the moment a SIM-swap
  // check matters — the network just proved the phone, not the SIM.
  const prior = await UserDevice.findOne({ userId, deviceId: clean }).select('revokedAt').lean();
  const isNewBinding = !prior || !!prior.revokedAt;

  const device = await UserDevice.findOneAndUpdate(
    { userId, deviceId: clean },
    {
      $set: { platform: plat, label: String(label || '').slice(0, 120), lastSeenAt: new Date(), revokedAt: null },
      $setOnInsert: { userId, deviceId: clean, boundAt: new Date() },
    },
    { returnDocument: 'after', upsert: true, runValidators: true }
  );

  const wasBound = !!device.boundAt && !device.revokedAt;

  await refreshUserVerification(userId);

  await auditVerification({
    action: 'DEVICE_BOUND',
    actorUserId: userId,
    resourceType: 'UserDevice',
    resourceId: device._id,
    after: { deviceId: clean, platform: plat, rebind: wasBound },
  });

  if (isNewBinding) {
    try {
      const { checkPhoneRisk } = await import('./risk.service.js');
      await checkPhoneRisk(userId, { trigger: 'new_device' });
    } catch {
      // risk signals are best-effort — never fail a device bind over them
    }
  }

  return device;
};

export const touchDevice = async (userId, deviceId) => {
  if (!deviceId) return;
  await UserDevice.updateOne(
    { userId, deviceId: String(deviceId), revokedAt: null },
    { $set: { lastSeenAt: new Date() } }
  );
};

export const listDevices = async (userId) =>
  UserDevice.find({ userId }).sort({ lastSeenAt: -1 }).lean();

export const revokeDevice = async (userId, deviceId) => {
  const device = await UserDevice.findOne({ userId, deviceId: String(deviceId), revokedAt: null });
  if (!device) throw new AppError('Device not found', 404);
  device.revokedAt = new Date();
  await device.save();
  await refreshUserVerification(userId);

  await auditVerification({
    action: 'DEVICE_REVOKED',
    actorUserId: userId,
    resourceType: 'UserDevice',
    resourceId: device._id,
    before: { deviceId: device.deviceId, platform: device.platform },
  });

  return device;
};

// ========================================
// AGE BAND — junior (under-18) detection
// ========================================
//
// Source of truth: UserVerification.ageBand (refreshed on OTP verify and
// complete-profile). Falls back to computing from User.birth_year when
// no verification doc exists yet.
// ========================================

export const getAgeBand = async (userId) => {
  const [doc, user] = await Promise.all([
    UserVerification.findOne({ userId }).select('ageBand birthYear').lean(),
    User.findById(userId).select('birth_year').lean(),
  ]);
  if (doc?.ageBand && doc.ageBand !== 'unknown') return doc.ageBand;
  return ageBandFor(user?.birth_year ?? doc?.birthYear ?? null);
};

export const isMinorUser = async (userId) => (await getAgeBand(userId)) === 'minor';

// Blocks an action for Junior accounts with a consistent 403.
export const assertNotJunior = async (userId, actionLabel = 'this action') => {
  if (await isMinorUser(userId)) {
    const err = new AppError(
      `Junior accounts can't ${actionLabel} — these unlock at 18+ with guardian consent.`,
      403
    );
    err.code = 'JUNIOR_RESTRICTED';
    throw err;
  }
};

// ========================================
// ASSERTION — for requireVerification middleware
// and workspace join gates
// ========================================

export const assertVerificationLevel = async (chama, userId, { minLevel = null } = {}) => {
  const required = minLevel ?? (chama?.join_requirements?.min_verification_level || '');
  if (!required) return;
  const reqNum = Number(String(required).replace('L', ''));
  if (!Number.isFinite(reqNum)) return;

  const have = await effectiveLevel(userId, chama?._id || null);
  if (have < reqNum) {
    const err = new AppError(
      `This group requires verification level ${LEVELS[reqNum]?.key || required} (${LEVELS[reqNum]?.label}). ${LEVELS[have]?.label || 'Phone verified'} is your current level.`,
      403
    );
    err.code = 'VERIFICATION_REQUIRED';
    err.requiredLevel = LEVELS[reqNum]?.key;
    err.currentLevel = LEVELS[have]?.key;
    throw err;
  }
};

// ========================================
// ID HASHING — minimisation for P5
// ========================================

export const hashIdNumber = (idNumber) => {
  const normalized = String(idNumber || '').replace(/\D/g, '');
  if (!normalized) return '';
  return crypto
    .createHmac('sha256', env.verificationIdSecret)
    .update(`ke-id:${normalized}`)
    .digest('hex');
};
