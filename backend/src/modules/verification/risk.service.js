import User from '../../models/User.js';
import UserVerification from '../../models/UserVerification.js';
import env from '../../config/env.js';
import { getRiskProvider } from './risk.provider.js';
import { createAuditLog, AUDIT_SCOPE_TYPES } from '../../services/audit.service.js';

// ========================================
// RISK SIGNALS — SIM-swap / network age (P6)
// ========================================
//
// Plumbing only: results are recorded on UserVerification.signals and
// surfaced in GET /me/verification. Nothing blocks on them yet — the
// real vendor (Safaricom IMSI API) needs company registration and lead
// time, so RISK_PROVIDER stays 'none' in production until approved.
//
// Checks are cheap-guarded: one call per phone per
// RISK_CHECK_INTERVAL_DAYS, triggered on NEW device binds (a SIM swap
// is exactly what a new-device login on a money account should catch).
// ========================================

const auditRisk = async ({ action, actorUserId, resourceId, after = null }) => {
  try {
    await createAuditLog({
      actorUserId,
      scopeType: AUDIT_SCOPE_TYPES.USER,
      action,
      resourceType: 'UserVerification',
      resourceId,
      after,
    });
  } catch (err) {
    console.error(JSON.stringify({ level: 'warn', event: 'risk_audit_failed', action, error: err.message }));
  }
};

// Record network-risk signals for a user. Best-effort by contract:
// callers may fire-and-forget; every failure path returns a result
// object instead of throwing so login flows are never blocked.
export const checkPhoneRisk = async (userId, { trigger = 'manual', force = false } = {}) => {
  const provider = getRiskProvider();
  if (!provider) return { checked: false, reason: 'provider_disabled' };

  const user = await User.findById(userId).select('phone').lean();
  if (!user?.phone) return { checked: false, reason: 'no_phone' };

  const doc = await UserVerification.findOne({ userId }).select('signals').lean();
  const lastChecked = doc?.signals?.simSwapCheckedAt;
  const intervalMs = (env.riskCheckIntervalDays || 7) * 24 * 3600 * 1000;
  if (!force && lastChecked && Date.now() - new Date(lastChecked).getTime() < intervalMs) {
    return { checked: false, reason: 'cooldown', lastCheckedAt: lastChecked };
  }

  let result;
  try {
    result = await provider.checkNumber({ phone: user.phone });
  } catch (err) {
    return { checked: false, reason: `provider_error: ${String(err.message || err).slice(0, 120)}` };
  }

  const simSwap = result?.simSwap || {};
  const status = ['clean', 'swapped', 'unknown'].includes(simSwap.status) ? simSwap.status : 'unknown';

  await UserVerification.updateOne(
    { userId },
    {
      $set: {
        'signals.simSwapCheckedAt': new Date(),
        'signals.simSwapStatus': status,
        'signals.lastSimSwapAt': simSwap.lastSwapAt || null,
        'signals.imsiHash': result?.imsiHash || '',
        'signals.networkAgeFlag': ['new', 'established', 'unknown'].includes(result?.networkAge)
          ? result.networkAge
          : 'unknown',
      },
      $setOnInsert: { userId },
    },
    { upsert: true }
  );

  if (status === 'swapped') {
    await auditRisk({
      action: 'RISK_SIM_SWAP_DETECTED',
      actorUserId: userId,
      resourceId: userId,
      after: { trigger, lastSwapAt: simSwap.lastSwapAt || null, provider: provider.name },
    });
  }

  return { checked: true, provider: provider.name, simSwapStatus: status, networkAge: result?.networkAge || 'unknown' };
};
