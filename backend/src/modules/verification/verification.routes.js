import express from 'express';
import { protect } from '../../middleware/auth.middleware.js';
import {
  getMyVerificationController,
  refreshVerificationController,
  inviteGuardianController,
  consentGuardianController,
  listGuardianLinksController,
  revokeGuardianLinkController,
  guardianActivityController,
  startIdentityController,
  identityWebhookController,
} from './verification.controller.js';

const router = express.Router();

// Mounted at /api/v1 — person-level verification endpoints.
router.get('/me/verification', protect, getMyVerificationController);
router.post('/me/verification/refresh', protect, refreshVerificationController);

// ID step-up (L4) — start is user-initiated; the webhook is public and
// authenticated by HMAC signature instead of a session.
router.post('/me/verification/identity/start', protect, startIdentityController);
router.post('/webhooks/identity/:provider', identityWebhookController);

// Junior (under-18) guardian consent.
router.post('/me/guardian/invite', protect, inviteGuardianController);
router.post('/me/guardian/consent', protect, consentGuardianController);
router.get('/me/guardian/links', protect, listGuardianLinksController);
router.post('/me/guardian/links/:linkId/revoke', protect, revokeGuardianLinkController);
router.get('/me/guardian/links/:linkId/activity', protect, guardianActivityController);

export default router;
