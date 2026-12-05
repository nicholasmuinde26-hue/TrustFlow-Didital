import express from 'express';
import { rateLimit } from '../../middleware/rateLimit.middleware.js';
import { getPublicPersonalTrustController } from './personal.controller.js';

// Public personal trust score — a solo user shares this link with a
// prospective chama, lender or landlord. Token-gated, rate-limited,
// and returns grade + component values only (never transactions).
const router = express.Router();

const publicTrustLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  message: 'Too many requests. Please try again shortly.',
});

router.get('/:token', publicTrustLimiter, getPublicPersonalTrustController);

export default router;
