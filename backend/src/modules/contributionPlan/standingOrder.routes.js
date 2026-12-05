import express from 'express';

import { protect } from '../../middleware/auth.middleware.js';
import { requireChamaMember } from '../../middleware/chama.middleware.js';
import { requireModule } from '../../middleware/module.middleware.js';
import {
  createStandingOrder,
  getMyOrder,
  listOrders,
  cancelOrder,
} from './standingOrder.controller.js';

// Mounted at /api/v1/chamas/:chamaId/standing-orders
const router = express.Router({ mergeParams: true });

router.use(protect, requireChamaMember);
router.use(requireModule('contributions'));

// Member self-service
router.get('/mine', getMyOrder);
router.post('/', createStandingOrder);
router.post('/:membershipId/cancel', cancelOrder);
router.post('/cancel', cancelOrder); // cancels the caller's own order

// Officials view
router.get('/', listOrders);

export default router;
