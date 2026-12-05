import crypto from 'crypto';
import UserVerification from '../../models/UserVerification.js';
import AppError from '../../utils/AppError.js';
import env from '../../config/env.js';
import { hashIdNumber, refreshUserVerification, assertNotJunior } from './verification.service.js';
import { getIdentityProvider } from './identity.provider.js';
import { createAuditLog, AUDIT_SCOPE_TYPES } from '../../services/audit.service.js';

// ========================================
// ID STEP-UP — L4 registry verification (P5)
// ========================================
//
// Plumbing only: the provider is swappable and nothing here is enforced
// until a workspace sets min_verification_level = L4. What IS enforced:
//
//   - consent must be explicit (consent: true) — the UI shows the notice
//   - Kenyan ID format: 8 digits, or 9 for Maisha Namba
//   - minors can never start an ID check (no ID collection for juniors)
//   - the raw ID number is NEVER stored — only its HMAC (idHash) plus the
//     provider reference and result
//   - duplicate detection: an ID hash already claimed/verified on another
//     account blocks or flags the attempt for manual review
//
// Provider interface (see identity.provider.js):
//   start({ idNumber, idHash, userId, callbackUrl })
//     → { providerRef, immediate?: { status, reason } }
//   Real vendors return no `immediate` — the result arrives at
//   POST /webhooks/identity/:provider signed with IDENTITY_WEBHOOK_SECRET.
// ========================================

// Kenyan national ID: 8 digits; Maisha Namba (new format): 9 digits.
export const isValidKenyanId = (idNumber) => /^\d{8}(\d)?$/.test(String(idNumber || '').trim());

const auditIdentity = async ({ action, actorUserId, resourceId, after = null, metadata = null }) => {
  try {
    await createAuditLog({
      actorUserId,
      scopeType: AUDIT_SCOPE_TYPES.USER,
      action,
      resourceType: 'UserVerification',
      resourceId,
      after,
      metadata,
    });
  } catch (err) {
    console.error(JSON.stringify({ level: 'warn', event: 'identity_audit_failed', action, error: err.message }));
  }
};

const findDoc = (userId) => UserVerification.findOne({ userId });

// Another account already holding this ID hash (verified or in-flight).
const findDuplicate = async (idHash, excludeUserId) =>
  UserVerification.findOne({
    userId: { $ne: excludeUserId },
    'identity.idHash': idHash,
    'identity.status': { $in: ['pending', 'verified', 'manual_review'] },
  }).select('userId identity.status').lean();

// ========================================
// START — user submits ID number + consent
// ========================================

export const startIdentityVerification = async (userId, { idNumber, consent }) => {
  await assertNotJunior(userId, 'verify an ID');

  if (consent !== true) {
    throw new AppError('ID verification requires consent — confirm you agree to the ID check', 400);
  }

  const cleanId = String(idNumber || '').trim();
  if (!isValidKenyanId(cleanId)) {
    throw new AppError('Enter a valid Kenyan ID number (8 digits, or 9 for Maisha Namba)', 400);
  }

  const provider = getIdentityProvider();
  if (!provider) {
    throw new AppError('ID verification is not enabled yet — it unlocks when a provider is configured', 503);
  }

  const idHash = hashIdNumber(cleanId);

  // Already verified → nothing to do.
  const existing = await findDoc(userId);
  if (existing?.identity?.status === 'verified') {
    throw new AppError('Your ID is already verified', 409);
  }

  // Cooldown between attempts + stale-pending guard.
  const cooldownMs = (env.identityAttemptCooldownSeconds || 60) * 1000;
  const lastAttempt = existing?.identity?.lastAttemptAt;
  if (lastAttempt && Date.now() - new Date(lastAttempt).getTime() < cooldownMs) {
    throw new AppError('Please wait a moment before trying again', 429);
  }
  const pendingFresh =
    existing?.identity?.status === 'pending' &&
    existing?.identity?.lastAttemptAt &&
    Date.now() - new Date(existing.identity.lastAttemptAt).getTime() < 15 * 60 * 1000;
  if (pendingFresh) {
    throw new AppError('A verification is already in progress — check your phone for the result', 409);
  }

  // Duplicate-account detection before spending a provider attempt.
  const dup = await findDuplicate(idHash, userId);
  if (dup) {
    await auditIdentity({
      action: 'IDENTITY_DUPLICATE_BLOCKED',
      actorUserId: userId,
      resourceId: userId,
      after: { reason: 'id_hash_claimed_elsewhere', otherAccountStatus: dup.identity?.status },
    });
    throw new AppError('This ID is already linked to another account — contact support if this is a mistake', 409);
  }

  const doc = await UserVerification.findOneAndUpdate(
    { userId },
    {
      $set: {
        'identity.status': 'pending',
        'identity.method': 'registry',
        'identity.provider': provider.name,
        'identity.idHash': idHash,
        'identity.lastAttemptAt': new Date(),
        'identity.failReason': '',
        'identity.consentAt': new Date(),
      },
      $setOnInsert: { userId },
    },
    { returnDocument: 'after', upsert: true, runValidators: true }
  );

  const apiBase = env.publicApiUrl || env.appUrl;
  const callbackUrl = apiBase ? `${apiBase}/api/v1/webhooks/identity/${provider.name}` : null;

  let providerRef;
  let immediate = null;
  try {
    const started = await provider.start({ idNumber: cleanId, idHash, userId: String(userId), callbackUrl });
    providerRef = started.providerRef;
    immediate = started.immediate || null;
  } catch (err) {
    doc.identity.status = 'failed';
    doc.identity.failReason = `provider_error: ${String(err.message || err).slice(0, 200)}`;
    await doc.save();
    throw new AppError('The ID check could not be started — please try again later', 502);
  }

  doc.identity.providerRef = providerRef;
  await doc.save();

  await auditIdentity({
    action: 'IDENTITY_VERIFICATION_STARTED',
    actorUserId: userId,
    resourceId: userId,
    after: { provider: provider.name, providerRef },
  });

  if (immediate) {
    return applyIdentityResult({
      provider: provider.name,
      providerRef,
      status: immediate.status,
      reason: immediate.reason,
    });
  }

  return {
    status: 'pending',
    provider: provider.name,
    providerRef,
    message: 'ID check started — the result will appear here once the provider responds.',
  };
};

// ========================================
// APPLY RESULT — shared by stub + webhook
// ========================================

const RESULT_STATUS = {
  verified: 'verified',
  failed: 'failed',
  rejected: 'failed',
  manual_review: 'manual_review',
  review: 'manual_review',
};

export const applyIdentityResult = async ({ provider, providerRef, status, reason = '' }) => {
  const mapped = RESULT_STATUS[String(status || '').toLowerCase()] || 'failed';

  const doc = await UserVerification.findOne({ 'identity.providerRef': providerRef });
  if (!doc) {
    throw new AppError('Unknown verification session', 404);
  }

  const userId = doc.userId;
  const wasVerified = doc.identity?.status === 'verified';

  doc.identity.status = mapped;
  doc.identity.failReason = mapped === 'verified' ? '' : String(reason || '').slice(0, 300);
  if (mapped === 'verified') {
    doc.identity.verifiedAt = new Date();
    doc.identity.method = 'registry';

    // Re-check duplicates at completion time — another account may have
    // verified the same ID while this attempt was in flight.
    const dup = await findDuplicate(doc.identity.idHash, userId);
    if (dup) {
      doc.identity.status = 'manual_review';
      doc.identity.failReason = 'duplicate_id_hash';
    }
  }
  await doc.save();

  await refreshUserVerification(userId);

  const action =
    doc.identity.status === 'verified' ? 'IDENTITY_VERIFIED'
    : doc.identity.status === 'manual_review' ? 'IDENTITY_MANUAL_REVIEW'
    : 'IDENTITY_FAILED';
  await auditIdentity({
    action,
    actorUserId: userId,
    resourceId: userId,
    after: { provider, providerRef, status: doc.identity.status, reason: doc.identity.failReason || undefined },
  });

  return {
    status: doc.identity.status,
    provider,
    levelKey: doc.identity.status === 'verified' ? 'L4' : undefined,
    message:
      doc.identity.status === 'verified'
        ? 'ID verified — your account now shows ID verified (L4).'
        : doc.identity.status === 'manual_review'
          ? 'Your ID check needs a manual review — we will let you know the outcome.'
          : 'The ID check did not pass. You can try again or use another verification path.',
    previouslyVerified: wasVerified,
  };
};

// ========================================
// WEBHOOK — provider callbacks (public route)
// ========================================

export const verifyWebhookSignature = (provider, rawBody, signature) => {
  const secret = env.identityWebhookSecret;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(String(signature));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

export const handleIdentityWebhook = async ({ provider, body, signature }) => {
  // Providers sign the raw request body. Express has already parsed JSON,
  // so we re-serialize canonically — real integrations should send the
  // signature over the exact bytes; the stub provider and tests use this
  // canonical form.
  const rawBody = JSON.stringify(body || {});
  if (!verifyWebhookSignature(provider, rawBody, signature)) {
    throw new AppError('Invalid webhook signature', 401);
  }

  const { providerRef, status, reason } = body || {};
  if (!providerRef || !status) {
    throw new AppError('providerRef and status are required', 400);
  }

  return applyIdentityResult({ provider, providerRef, status, reason });
};
