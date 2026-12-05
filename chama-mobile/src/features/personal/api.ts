import api, { unwrap } from '../../api/client';
import type {
  CalendarResponse,
  ChallengeTemplate,
  EntriesPage,
  GoalSchedule,
  ImportDraftItem,
  InsightsResponse,
  MerchantRule,
  PersonalBudget,
  DebtRepayment,
  IouShareCreated,
  IouShareStatus,
  PersonalDebt,
  PersonalEntry,
  PersonalEntryDraft,
  PersonalGoal,
  PersonalObligation,
  PersonalSpace,
  PersonalSummary,
  PersonalNudge,
  PersonalTrustScore,
  SuggestionsResponse,
  VerificationView,
  GuardianActivity,
  GuardianInviteResult,
  GuardianLinksResponse,
} from './types';

// Personal Space API — every endpoint is scoped to the logged-in user on the
// backend, so none of these calls take a workspaceId. That is what lets a
// user with zero workspaces use the whole surface.

export type EntryFilters = {
  entryType?: 'income' | 'expense';
  category?: string;
  source?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
};

export type CreateEntryPayload = {
  entryType: 'income' | 'expense';
  category?: string;
  amount: number;
  source?: string;
  occurredAt?: string;
  note?: string;
  goalId?: string;
  debtId?: string;
  reference?: string;
};

const call = <T,>(request: Promise<{ data: any }>) => request.then((res) => unwrap<T>(res));

export const personalApi = {
  // ── Space ────────────────────────────────────────────────────────────
  getSpace: () => call<PersonalSpace>(api.get('/personal/space')),
  updateSpace: (payload: Record<string, any>) =>
    call<PersonalSpace>(api.patch('/personal/space', payload)),

  // ── Summary / dashboard ──────────────────────────────────────────────
  getSummary: () => call<PersonalSummary>(api.get('/personal/summary')),

  // ── Entries ──────────────────────────────────────────────────────────
  listEntries: (filters: EntryFilters = {}) =>
    call<EntriesPage>(api.get('/personal/entries', { params: filters })),
  createEntry: (payload: CreateEntryPayload) =>
    call<PersonalEntry>(api.post('/personal/entries', payload)),
  updateEntry: (entryId: string, payload: Record<string, any>) =>
    call<PersonalEntry>(api.patch(`/personal/entries/${entryId}`, payload)),
  deleteEntry: (entryId: string) =>
    call<{ deleted: boolean }>(api.delete(`/personal/entries/${entryId}`)),

  // ── Goals ────────────────────────────────────────────────────────────
  listGoals: (status?: string) =>
    call<PersonalGoal[]>(api.get('/personal/goals', { params: status ? { status } : {} })),
  createGoal: (payload: { name: string; type?: string; targetAmount: number; targetDate?: string; source?: string; note?: string; plan?: Record<string, any> }) =>
    call<PersonalGoal>(api.post('/personal/goals', payload)),
  challengeTemplates: () => call<ChallengeTemplate[]>(api.get('/personal/challenge-templates')),
  goalSchedule: (goalId: string) => call<GoalSchedule>(api.get(`/personal/goals/${goalId}/schedule`)),
  updateGoal: (goalId: string, payload: Record<string, any>) =>
    call<PersonalGoal>(api.patch(`/personal/goals/${goalId}`, payload)),
  adjustGoal: (goalId: string, delta: number) =>
    call<PersonalGoal>(api.post(`/personal/goals/${goalId}/adjust`, { delta })),
  deleteGoal: (goalId: string) =>
    call<{ deleted: boolean }>(api.delete(`/personal/goals/${goalId}`)),

  // ── Obligations (bills) ──────────────────────────────────────────────
  listObligations: (params: { status?: string; upcoming?: boolean } = {}) =>
    call<PersonalObligation[]>(api.get('/personal/obligations', { params })),
  createObligation: (payload: { title: string; category?: string; amount: number; dueDate: string; recurring?: string; note?: string }) =>
    call<PersonalObligation>(api.post('/personal/obligations', payload)),
  updateObligation: (id: string, payload: Record<string, any>) =>
    call<PersonalObligation>(api.patch(`/personal/obligations/${id}`, payload)),
  markObligationPaid: (id: string) =>
    call<{ paid: boolean; next: PersonalObligation | null }>(api.post(`/personal/obligations/${id}/paid`)),
  deleteObligation: (id: string) =>
    call<{ deleted: boolean }>(api.delete(`/personal/obligations/${id}`)),

  // ── Budgets ──────────────────────────────────────────────────────────
  listBudgets: () => call<PersonalBudget[]>(api.get('/personal/budgets')),
  createBudget: (payload: { category?: string; period?: string; amount: number; note?: string; isOverall?: boolean }) =>
    call<PersonalBudget>(api.post('/personal/budgets', payload)),
  deleteBudget: (id: string) =>
    call<{ deleted: boolean }>(api.delete(`/personal/budgets/${id}`)),

  // ── Debts ────────────────────────────────────────────────────────────
  listDebts: (params: { status?: string; direction?: string } = {}) =>
    call<PersonalDebt[]>(api.get('/personal/debts', { params })),
  listDebtsWithMe: () => call<PersonalDebt[]>(api.get('/personal/debts-with-me')),
  createDebt: (payload: { direction: 'borrowed' | 'lent'; counterparty: string; counterpartyUserId?: string; counterpartyPhone?: string; principal: number; reason?: string; dueDate?: string; note?: string }) =>
    call<PersonalDebt>(api.post('/personal/debts', payload)),
  updateDebt: (id: string, payload: Record<string, any>) =>
    call<PersonalDebt>(api.patch(`/personal/debts/${id}`, payload)),
  acknowledgeDebt: (id: string) =>
    call<{ acknowledged: boolean }>(api.post(`/personal/debts/${id}/acknowledge`)),
  deleteDebt: (id: string) =>
    call<{ deleted: boolean }>(api.delete(`/personal/debts/${id}`)),

  // ── IOU share links + repayment ledger ────────────────────────────────
  createIouShare: (debtId: string, opts: { remindersEnabled?: boolean } = {}) =>
    call<IouShareCreated>(api.post(`/personal/debts/${debtId}/share`, opts)),
  revokeIouShare: (debtId: string) =>
    call<{ revoked: boolean }>(api.delete(`/personal/debts/${debtId}/share`)),
  getIouShare: (debtId: string) =>
    call<IouShareStatus>(api.get(`/personal/debts/${debtId}/share`)),
  sendIouLink: (debtId: string) =>
    call<{ sent: boolean; url: string; phone: string }>(api.post(`/personal/debts/${debtId}/send-link`)),
  listIouRepayments: (debtId: string) =>
    call<DebtRepayment[]>(api.get(`/personal/debts/${debtId}/repayments`)),
  recordIouRepayment: (debtId: string, payload: { amount: number; paidAt?: string; note?: string }) =>
    call<{ repayment: DebtRepayment; debt: PersonalDebt }>(api.post(`/personal/debts/${debtId}/repayments`, payload)),

  // ── Import drafts (review inbox) ────────────────────────────────────
  importDrafts: (items: ImportDraftItem[]) =>
    call<{ created: PersonalEntryDraft[]; skipped: { reference?: string; reason: string }[]; count: number }>(
      api.post('/personal/drafts/import', { items }),
    ),
  listDrafts: (params: { status?: string; page?: number; limit?: number } = {}) =>
    call<{ drafts: PersonalEntryDraft[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(
      api.get('/personal/drafts', { params }),
    ),
  confirmDraft: (draftId: string, overrides: Record<string, any> = {}) =>
    call<{ entry: PersonalEntry; draft: PersonalEntryDraft }>(
      api.post(`/personal/drafts/${draftId}/confirm`, overrides),
    ),
  dismissDraft: (draftId: string) =>
    call<{ dismissed: boolean }>(api.post(`/personal/drafts/${draftId}/dismiss`)),
  listMerchantRules: () => call<MerchantRule[]>(api.get('/personal/merchant-rules')),

  // ── Calendar / insights ──────────────────────────────────────────────
  getCalendar: (month?: string) =>
    call<CalendarResponse>(api.get('/personal/calendar', { params: month ? { month } : {} })),
  getInsights: () => call<InsightsResponse>(api.get('/personal/insights')),

  // ── Personal trust score ────────────────────────────────────────────
  getTrustScore: () => call<PersonalTrustScore>(api.get('/personal/trust-score')),
  recomputeTrustScore: () => call<PersonalTrustScore>(api.post('/personal/trust-score/recompute')),
  shareTrustScore: () => call<PersonalTrustScore>(api.post('/personal/trust-score/share')),
  revokeTrustShare: () => call<{ revoked: boolean }>(api.delete('/personal/trust-score/share')),

  // ── Person-level verification ladder ────────────────────────────────
  getVerification: (chamaId?: string) =>
    call<VerificationView>(api.get('/me/verification', { params: chamaId ? { chamaId } : {} })),
  startIdentityCheck: (idNumber: string) =>
    call<{ status: string; provider?: string; message?: string }>(
      api.post('/me/verification/identity/start', { idNumber, consent: true }),
    ),

  // ── Junior guardian consent ─────────────────────────────────────────
  listGuardianLinks: () => call<GuardianLinksResponse>(api.get('/me/guardian/links')),
  inviteGuardian: (guardianPhone: string) =>
    call<GuardianInviteResult>(api.post('/me/guardian/invite', { guardianPhone })),
  consentGuardian: (payload: { linkId?: string; guardianPhone?: string; otpCode: string }) =>
    call<{ linkId: string; minorName: string; status: string; message: string }>(api.post('/me/guardian/consent', payload)),
  revokeGuardianLink: (linkId: string) =>
    call<{ revoked: boolean; linkId: string }>(api.post(`/me/guardian/links/${linkId}/revoke`)),
  getGuardianActivity: (linkId: string) =>
    call<GuardianActivity>(api.get(`/me/guardian/links/${linkId}/activity`)),

  // ── Solo→group bridge suggestions ──────────────────────────────────
  getSuggestions: () => call<SuggestionsResponse>(api.get('/personal/suggestions')),
  clickSuggestion: (key: string) =>
    call<{ key: string; clickedAt: string; cta: PersonalNudge }>(api.post(`/personal/suggestions/${key}/click`)),
  dismissSuggestion: (key: string) =>
    call<{ dismissed: boolean }>(api.post(`/personal/suggestions/${key}/dismiss`)),
};
