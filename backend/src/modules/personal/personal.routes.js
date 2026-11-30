import express from 'express';
import { protect } from '../../middleware/auth.middleware.js';
import {
  getSpaceController,
  updateSpaceController,
  getSummaryController,
  listEntriesController,
  createEntryController,
  updateEntryController,
  deleteEntryController,
  listGoalsController,
  createGoalController,
  updateGoalController,
  deleteGoalController,
  adjustGoalController,
  listObligationsController,
  createObligationController,
  updateObligationController,
  markObligationPaidController,
  deleteObligationController,
  exportEntriesController,
  listBudgetsController,
  createBudgetController,
  deleteBudgetController,
  listDebtsController,
  createDebtController,
  updateDebtController,
  deleteDebtController,
  acknowledgeDebtController,
  listDebtsWithMeController,
  getCalendarController,
  getInsightsController,
} from './personal.controller.js';

const router = express.Router();
router.use(protect);

// Space provisioning + settings (lazily created on first read)
router.get('/space', getSpaceController);
router.patch('/space', updateSpaceController);

// Dashboard
router.get('/summary', getSummaryController);

// Entries
router.get('/entries', listEntriesController);
router.post('/entries', createEntryController);
router.patch('/entries/:entryId', updateEntryController);
router.delete('/entries/:entryId', deleteEntryController);
router.get('/entries-export.csv', exportEntriesController);

// Goals
router.get('/goals', listGoalsController);
router.post('/goals', createGoalController);
router.patch('/goals/:goalId', updateGoalController);
router.delete('/goals/:goalId', deleteGoalController);
router.post('/goals/:goalId/adjust', adjustGoalController);

// Obligations
router.get('/obligations', listObligationsController);
router.post('/obligations', createObligationController);
router.patch('/obligations/:obligationId', updateObligationController);
router.post('/obligations/:obligationId/paid', markObligationPaidController);
router.delete('/obligations/:obligationId', deleteObligationController);

// Budgets — spending ceilings measured against recorded entries.
router.get('/budgets', listBudgetsController);
router.post('/budgets', createBudgetController);
router.delete('/budgets/:budgetId', deleteBudgetController);

// Debts — money borrowed / lent, with digital acknowledgement.
// NOTE: '/debts-with-me' is a distinct literal path — '/debts/:debtId' does
// not shadow it.
router.get('/debts-with-me', listDebtsWithMeController);
router.get('/debts', listDebtsController);
router.post('/debts', createDebtController);
router.patch('/debts/:debtId', updateDebtController);
router.delete('/debts/:debtId', deleteDebtController);
router.post('/debts/:debtId/acknowledge', acknowledgeDebtController);

// Financial calendar — obligations, goal deadlines, large entries by month.
router.get('/calendar', getCalendarController);

// Deterministic financial insights — computed from records, never invented.
router.get('/insights', getInsightsController);

export default router;
