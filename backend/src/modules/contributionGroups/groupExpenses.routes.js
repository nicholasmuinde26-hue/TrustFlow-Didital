import express from 'express';

import {
  listGroupExpenses,
  createGroupExpense,
  listGroupTransactions,
  getGroupFinanceSummary
} from './groupExpenses.controller.js';

import { protect } from '../../middleware/auth.middleware.js';

import {
  requireContributionGroupMember,
  requireContributionGroupManager
} from '../../middleware/contributionGroup.middleware.js';

const router = express.Router();

// ========================================
// GROUP EXPENSES & FINANCE SUMMARY
// ========================================
//
// Powers the web "Updates / Transparency Feed" page and gives mobile a
// group-scoped expenses surface. Reading is member-wide; logging spending
// is limited to organizers and co-organizers.
//
// GET  /api/v1/contribution-groups/:groupId/expenses
// POST /api/v1/contribution-groups/:groupId/expenses
// GET  /api/v1/contribution-groups/:groupId/finance-summary
// ========================================

router.get(
  '/:groupId/expenses',
  protect,
  requireContributionGroupMember,
  listGroupExpenses
);

router.post(
  '/:groupId/expenses',
  protect,
  requireContributionGroupMember,
  requireContributionGroupManager,
  createGroupExpense
);

router.get(
  '/:groupId/transactions',
  protect,
  requireContributionGroupMember,
  listGroupTransactions
);

router.get(
  '/:groupId/finance-summary',
  protect,
  requireContributionGroupMember,
  getGroupFinanceSummary
);

export default router;
