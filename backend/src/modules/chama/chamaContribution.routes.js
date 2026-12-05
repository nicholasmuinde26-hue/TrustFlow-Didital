import express from "express";

import {
  createController,
  listController,
  getController,
  approveController,
  rejectController,
  contributeController,
  recordCashController,
  closeCollectionController,
  proposePayoutController,
  disburseController,
  cancelController,
} from "./chamaContribution.controller.js";

import { protect } from "../../middleware/auth.middleware.js";
import { requireChamaMember, requireSecretaryOrManager } from "../../middleware/chama.middleware.js";
import { requireModule } from "../../middleware/module.middleware.js";

const router = express.Router();

router.use(protect);

// ========================================
// CREATE / LIST / GET
// ========================================
// Any active member can propose a new internal contribution and can see
// the ones already running.

router.post("/:id/chama-contributions", requireChamaMember, requireModule("contributions"), createController);
router.get("/:id/chama-contributions", requireChamaMember, requireModule("contributions"), listController);
router.get("/:id/chama-contributions/:contributionId", requireChamaMember, requireModule("contributions"), getController);

// ========================================
// APPROVE / REJECT
// ========================================
// Chairperson, Treasurer, or Secretary only - a member-proposed
// contribution can't start collecting money until an official opens it.

router.patch("/:id/chama-contributions/:contributionId/approve", requireChamaMember, requireModule("contributions"), requireSecretaryOrManager, approveController);
router.patch("/:id/chama-contributions/:contributionId/reject", requireChamaMember, requireModule("contributions"), requireSecretaryOrManager, rejectController);

// ========================================
// CHIP IN
// ========================================
// Any active member, free-form amount, via M-Pesa STK push.

router.post("/:id/chama-contributions/:contributionId/contribute", requireChamaMember, requireModule("contributions"), contributeController);

// An official recording an already-settled cash chip-in on a member's behalf.
router.post(
  "/:id/chama-contributions/:contributionId/record-cash",
  requireChamaMember, requireModule("contributions"),
  requireSecretaryOrManager,
  recordCashController
);

// ========================================
// CLOSE / PAYOUT / CANCEL
// ========================================

router.patch(
  "/:id/chama-contributions/:contributionId/close",
  requireChamaMember, requireModule("contributions"),
  requireSecretaryOrManager,
  closeCollectionController
);

router.post(
  "/:id/chama-contributions/:contributionId/propose-payout",
  requireChamaMember, requireModule("contributions"),
  requireSecretaryOrManager,
  proposePayoutController
);

router.post(
  "/:id/chama-contributions/:contributionId/disburse",
  requireChamaMember, requireModule("contributions"),
  requireSecretaryOrManager,
  disburseController
);

router.patch("/:id/chama-contributions/:contributionId/cancel", requireChamaMember, requireModule("contributions"), requireSecretaryOrManager, cancelController);

export default router;
