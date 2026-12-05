import {
  getMyVerification,
  refreshUserVerification,
  listDevices,
  revokeDevice,
} from './verification.service.js';
import {
  inviteGuardian,
  consentGuardian,
  listGuardianLinks,
  revokeGuardianLink,
  guardianActivity,
} from './guardian.service.js';
import {
  startIdentityVerification,
  handleIdentityWebhook,
} from './identity.service.js';

// ========================================
// GET /me/verification
// ========================================
// Person-level verification view: current level (optionally scoped to a
// workspace via ?chamaId= so L2 vouches count), signals, unlocks,
// next steps and Junior limits.

export const getMyVerificationController = async (req, res, next) => {
  try {
    const data = await getMyVerification(req.user._id, {
      chamaId: req.query.chamaId || null,
    });
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

// ========================================
// POST /me/verification/refresh
// ========================================
// Recompute the materialized UserVerification doc (level, signals,
// ageBand) from live sources. Cheap and idempotent — clients call it
// after binding a device or finishing KYC step-up.

export const refreshVerificationController = async (req, res, next) => {
  try {
    const doc = await refreshUserVerification(req.user._id);
    const view = await getMyVerification(req.user._id, {
      chamaId: req.body?.chamaId || null,
    });
    res.json({ success: true, data: { verification: doc, view } });
  } catch (error) {
    next(error);
  }
};

// ========================================
// GET /auth/devices  (mounted on the auth router)
// ========================================

export const listDevicesController = async (req, res, next) => {
  try {
    const devices = await listDevices(req.user._id);
    res.json({ success: true, data: devices });
  } catch (error) {
    next(error);
  }
};

// ========================================
// DELETE /auth/devices/:deviceId
// ========================================

export const revokeDeviceController = async (req, res, next) => {
  try {
    const device = await revokeDevice(req.user._id, req.params.deviceId);
    res.json({ success: true, data: device });
  } catch (error) {
    next(error);
  }
};

// ========================================
// GUARDIAN CONSENT (Junior accounts)
// ========================================

// POST /me/guardian/invite — minor nominates a guardian by phone;
// an OTP consent code is sent to the guardian.
export const inviteGuardianController = async (req, res, next) => {
  try {
    const result = await inviteGuardian(req.user._id, { guardianPhone: req.body?.guardianPhone });
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

// POST /me/guardian/consent — guardian (authenticated as themselves)
// enters the OTP sent to their phone to activate the link.
export const consentGuardianController = async (req, res, next) => {
  try {
    const result = await consentGuardian(req.user._id, {
      linkId: req.body?.linkId,
      guardianPhone: req.body?.guardianPhone,
      otpCode: req.body?.otpCode,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

// GET /me/guardian/links — both views: links where I'm the minor and
// links where I'm the guardian.
export const listGuardianLinksController = async (req, res, next) => {
  try {
    const data = await listGuardianLinks(req.user._id);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

// POST /me/guardian/links/:linkId/revoke — either side can end consent.
export const revokeGuardianLinkController = async (req, res, next) => {
  try {
    const data = await revokeGuardianLink(req.user._id, req.params.linkId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

// GET /me/guardian/links/:linkId/activity — guardian-only, totals only.
export const guardianActivityController = async (req, res, next) => {
  try {
    const data = await guardianActivity(req.user._id, req.params.linkId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

// ========================================
// ID STEP-UP (L4) — P5 plumbing
// ========================================

// POST /me/verification/identity/start — adult submits a Kenyan ID
// number + explicit consent; provider stub resolves synchronously,
// real vendors go pending → webhook.
export const startIdentityController = async (req, res, next) => {
  try {
    const result = await startIdentityVerification(req.user._id, {
      idNumber: req.body?.idNumber,
      consent: req.body?.consent === true,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

// POST /webhooks/identity/:provider — PUBLIC. Vendors sign the raw body
// with IDENTITY_WEBHOOK_SECRET (HMAC-SHA256 hex in x-identity-signature).
export const identityWebhookController = async (req, res, next) => {
  try {
    const result = await handleIdentityWebhook({
      provider: req.params.provider,
      body: req.body,
      signature: req.get('x-identity-signature') || '',
    });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};
