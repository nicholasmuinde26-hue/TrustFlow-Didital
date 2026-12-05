import express from 'express';
import { rateLimit } from '../../middleware/rateLimit.middleware.js';
import {
  getPublicIouController,
  publicAcknowledgeController,
  publicDisputeController,
} from './personal.controller.js';

// Public IOU links — the counterparty has no account and never authenticates.
// Token-gated (hash lookup), rate-limited, and read-mostly: the only writes
// are acknowledge/dispute, which is exactly the bilateral record the feature
// exists to create.
const router = express.Router();

const publicIouLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  message: 'Too many requests. Please try again shortly.',
});
const publicIouWriteLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  message: 'Too many attempts. Please try again shortly.',
});

router.get('/:token', publicIouLimiter, getPublicIouController);
router.post('/:token/acknowledge', publicIouWriteLimiter, publicAcknowledgeController);
router.post('/:token/dispute', publicIouWriteLimiter, publicDisputeController);

export default router;
