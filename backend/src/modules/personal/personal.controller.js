import * as PersonalService from './personal.service.js';
import * as DraftsService from './personal.drafts.service.js';
import * as IousService from './personal.ious.service.js';

const wrap = (fn) => async (req, res, next) => {
  try { res.json({ success: true, data: await fn(req) }); } catch (error) { next(error); }
};

// Space
export const getSpaceController = wrap((req) => PersonalService.getSpace(req.user._id));
export const updateSpaceController = wrap((req) => PersonalService.updateSpace(req.user._id, req.body || {}));

// Summary
export const getSummaryController = wrap((req) => PersonalService.getSummary(req.user._id));

// Entries
export const listEntriesController = wrap((req) =>
  PersonalService.listEntries(req.user._id, req.query));
export const createEntryController = wrap((req) =>
  PersonalService.createEntry(req.user._id, req.body || {}));
export const updateEntryController = wrap((req) =>
  PersonalService.updateEntry(req.user._id, req.params.entryId, req.body || {}));
export const deleteEntryController = wrap((req) =>
  PersonalService.deleteEntry(req.user._id, req.params.entryId));

// Goals
export const listGoalsController = wrap((req) =>
  PersonalService.listGoals(req.user._id, req.query));
export const createGoalController = wrap((req) =>
  PersonalService.createGoal(req.user._id, req.body || {}));
export const updateGoalController = wrap((req) =>
  PersonalService.updateGoal(req.user._id, req.params.goalId, req.body || {}));
export const deleteGoalController = wrap((req) =>
  PersonalService.deleteGoal(req.user._id, req.params.goalId));
export const adjustGoalController = wrap((req) =>
  PersonalService.adjustGoalProgress(req.user._id, req.params.goalId, req.body?.delta));

// Obligations
export const listObligationsController = wrap((req) =>
  PersonalService.listObligations(req.user._id, req.query));
export const createObligationController = wrap((req) =>
  PersonalService.createObligation(req.user._id, req.body || {}));
export const updateObligationController = wrap((req) =>
  PersonalService.updateObligation(req.user._id, req.params.obligationId, req.body || {}));
export const markObligationPaidController = wrap((req) =>
  PersonalService.markObligationPaid(req.user._id, req.params.obligationId));
export const deleteObligationController = wrap((req) =>
  PersonalService.deleteObligation(req.user._id, req.params.obligationId));

// Export
export const exportEntriesController = async (req, res, next) => {
  try {
    const csv = await PersonalService.exportEntriesCsv(req.user._id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="personal-entries.csv"');
    res.status(200).send(csv);
  } catch (error) { next(error); }
};

// Budgets
export const listBudgetsController = wrap((req) => PersonalService.listBudgets(req.user._id));
export const createBudgetController = wrap((req) => PersonalService.createBudget(req.user._id, req.body || {}));
export const deleteBudgetController = wrap((req) => PersonalService.deleteBudget(req.user._id, req.params.budgetId));

// Debts
export const listDebtsController = wrap((req) => PersonalService.listDebts(req.user._id, req.query));
export const createDebtController = wrap((req) => PersonalService.createDebt(req.user._id, req.body || {}));
export const updateDebtController = wrap((req) => PersonalService.updateDebt(req.user._id, req.params.debtId, req.body || {}));
export const deleteDebtController = wrap((req) => PersonalService.deleteDebt(req.user._id, req.params.debtId));
export const acknowledgeDebtController = wrap((req) => PersonalService.acknowledgeDebt(req.user._id, req.params.debtId));
export const listDebtsWithMeController = wrap((req) => PersonalService.listDebtsWithMe(req.user._id));

export const getCalendarController = wrap((req) => PersonalService.getCalendar(req.user._id, req.query));

export const getInsightsController = wrap((req) => PersonalService.getInsights(req.user._id));

// Import drafts — review inbox for automatic tracking (SMS paste/share, USSD).
export const importDraftsController = wrap((req) =>
  DraftsService.importDrafts(req.user._id, req.body?.items || []));
export const listDraftsController = wrap((req) =>
  DraftsService.listDrafts(req.user._id, req.query));
export const confirmDraftController = wrap((req) =>
  DraftsService.confirmDraft(req.user._id, req.params.draftId, req.body || {}));
export const dismissDraftController = wrap((req) =>
  DraftsService.dismissDraft(req.user._id, req.params.draftId));
export const listMerchantRulesController = wrap((req) =>
  DraftsService.listMerchantRules(req.user._id));

// Challenges — solo savings plans (52-week, rent reserve, % of income)
export const getChallengeTemplatesController = wrap(() => PersonalService.getChallengeTemplates());
export const getGoalScheduleController = wrap((req) =>
  PersonalService.getGoalSchedule(req.user._id, req.params.goalId));

// IOU share links + repayment ledger
export const createIouShareController = wrap((req) =>
  IousService.createShare(req.user._id, req.params.debtId, req.body || {}));
export const revokeIouShareController = wrap((req) =>
  IousService.revokeShare(req.user._id, req.params.debtId));
export const getIouShareController = wrap((req) =>
  IousService.getShareStatus(req.user._id, req.params.debtId));
export const listIouRepaymentsController = wrap((req) =>
  IousService.listRepayments(req.user._id, req.params.debtId));
export const recordIouRepaymentController = wrap((req) =>
  IousService.recordRepayment(req.user._id, req.params.debtId, req.body || {}));
export const confirmIouRepaymentController = wrap((req) =>
  IousService.confirmRepayment(req.user._id, req.params.debtId, req.params.repaymentId));
export const sendIouLinkController = wrap((req) =>
  IousService.sendIouLink(req.user._id, req.params.debtId));

// Public IOU endpoints — no auth; the share token is the credential.
const publicWrap = (fn) => async (req, res, next) => {
  try { res.json({ success: true, data: await fn(req) }); } catch (error) { next(error); }
};
export const getPublicIouController = publicWrap((req) => IousService.getPublicIou(req.params.token));
export const publicAcknowledgeController = publicWrap((req) => IousService.publicAcknowledge(req.params.token));
export const publicDisputeController = publicWrap((req) =>
  IousService.publicDispute(req.params.token, req.body || {}));

// Personal trust score — solo-user credit signal built from Personal Space data
import * as TrustService from './personal.trust.service.js';

export const getTrustScoreController = wrap((req) =>
  TrustService.getPersonalTrustScore(req.user._id));
export const recomputeTrustScoreController = wrap((req) =>
  TrustService.getPersonalTrustScore(req.user._id, { force: true }));
export const shareTrustScoreController = wrap((req) =>
  TrustService.sharePersonalTrustScore(req.user._id));
export const revokeTrustScoreShareController = wrap((req) =>
  TrustService.revokePersonalTrustScoreShare(req.user._id));
export const getPublicPersonalTrustController = publicWrap((req) =>
  TrustService.getPublicPersonalTrustByToken(req.params.token));

// Solo→group bridge suggestions (nudges + funnel)
import * as SuggestService from './personal.suggest.service.js';

export const getSuggestionsController = wrap((req) =>
  SuggestService.getSuggestions(req.user._id));
export const clickSuggestionController = wrap((req) =>
  SuggestService.clickSuggestion(req.user._id, req.params.key));
export const dismissSuggestionController = wrap((req) =>
  SuggestService.dismissSuggestion(req.user._id, req.params.key));
