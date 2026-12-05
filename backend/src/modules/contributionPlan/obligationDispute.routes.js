import express from 'express';
import { protect } from '../../middleware/auth.middleware.js';
import { requireModule } from '../../middleware/module.middleware.js';
import {
  raiseObligationDispute,
  listObligationDisputes,
  resolveObligationDispute,
} from './obligationDispute.controller.js';

const router = express.Router();
router.use(protect);
router.use('/:workspaceId', requireModule('contributions'));

// Any active member may raise a dispute on their own obligation; officials
// may raise on a member's behalf. Role checks live in the service.
router.post('/:workspaceId/obligations/:obligationId/disputes', raiseObligationDispute);
router.get('/:workspaceId/disputes', listObligationDisputes);
router.post('/:workspaceId/disputes/:disputeId/resolve', resolveObligationDispute);

export default router;
