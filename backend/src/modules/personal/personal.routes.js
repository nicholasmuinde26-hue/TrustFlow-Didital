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
  getChallengeTemplatesController,
  getGoalScheduleController,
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
  importDraftsController,
  listDraftsController,
  confirmDraftController,
  dismissDraftController,
  listMerchantRulesController,
  createIouShareController,
  revokeIouShareController,
  getIouShareController,
  listIouRepaymentsController,
  recordIouRepaymentController,
  confirmIouRepaymentController,
  sendIouLinkController,
  getTrustScoreController,
  recomputeTrustScoreController,
  shareTrustScoreController,
  revokeTrustScoreShareController,
  getSuggestionsController,
  clickSuggestionController,
  dismissSuggestionController,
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
router.get('/goals/:goalId/schedule', getGoalScheduleController);
router.get('/challenge-templates', getChallengeTemplatesController);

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

// IOU share links + shared repayment timeline. The token itself is only
// ever returned once at creation — the DB stores its hash.
router.post('/debts/:debtId/share', createIouShareController);
router.delete('/debts/:debtId/share', revokeIouShareController);
router.get('/debts/:debtId/share', getIouShareController);
router.post('/debts/:debtId/send-link', sendIouLinkController);
router.get('/debts/:debtId/repayments', listIouRepaymentsController);
router.post('/debts/:debtId/repayments', recordIouRepaymentController);
router.post('/debts/:debtId/repayments/:repaymentId/confirm', confirmIouRepaymentController);

// Financial calendar — obligations, goal deadlines, large entries by month.
router.get('/calendar', getCalendarController);

// Deterministic financial insights — computed from records, never invented.
router.get('/insights', getInsightsController);

// Import drafts — review inbox for automatic tracking. Imported records land
// here first and only become real entries on confirm.
router.post('/drafts/import', importDraftsController);
router.get('/drafts', listDraftsController);
router.post('/drafts/:draftId/confirm', confirmDraftController);
router.post('/drafts/:draftId/dismiss', dismissDraftController);
router.get('/merchant-rules', listMerchantRulesController);

// Personal trust score — read serves the stored snapshot (refreshes when
// stale); recompute is rate-limited inside the service (15 min cooldown).
router.get('/trust-score', getTrustScoreController);
router.post('/trust-score/recompute', recomputeTrustScoreController);
router.post('/trust-score/share', shareTrustScoreController);
router.delete('/trust-score/share', revokeTrustScoreShareController);

export default router;

// Solo→group bridge — at most one nudge per week, suppressed during
// overdue bills; click/dismiss feed the funnel metrics.
router.get('/suggestions', getSuggestionsController);
router.post('/suggestions/:key/click', clickSuggestionController);
router.post('/suggestions/:key/dismiss', dismissSuggestionController);
