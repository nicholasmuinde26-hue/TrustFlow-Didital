import * as PersonalService from './personal.service.js';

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
