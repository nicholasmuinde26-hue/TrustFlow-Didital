import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { personalApi, type CreateEntryPayload, type EntryFilters } from './api';
import type { ImportDraftItem } from './types';

// All personal queries share the ['personal', ...] prefix and every mutation
// invalidates that prefix, so a write refreshes summary, calendar and
// insights together. None of these depend on WorkspaceContext — personal
// finance belongs to the user, not a group.

const KEY = 'personal';
const invalidateAll = (qc: ReturnType<typeof useQueryClient>) =>
  qc.invalidateQueries({ queryKey: [KEY] });

// ── Queries ──────────────────────────────────────────────────────────────

export function usePersonalSpace() {
  return useQuery({ queryKey: [KEY, 'space'], queryFn: personalApi.getSpace, staleTime: 300_000 });
}

export function usePersonalSummary() {
  return useQuery({ queryKey: [KEY, 'summary'], queryFn: personalApi.getSummary, staleTime: 30_000 });
}

export function usePersonalEntries(filters: EntryFilters = {}) {
  return useQuery({
    queryKey: [KEY, 'entries', filters],
    queryFn: () => personalApi.listEntries(filters),
    staleTime: 15_000,
  });
}

export function usePersonalGoals(status?: string) {
  return useQuery({
    queryKey: [KEY, 'goals', status || 'all'],
    queryFn: () => personalApi.listGoals(status),
    staleTime: 30_000,
  });
}

export function usePersonalObligations(params: { status?: string; upcoming?: boolean } = {}) {
  return useQuery({
    queryKey: [KEY, 'obligations', params],
    queryFn: () => personalApi.listObligations(params),
    staleTime: 30_000,
  });
}

export function usePersonalBudgets() {
  return useQuery({ queryKey: [KEY, 'budgets'], queryFn: personalApi.listBudgets, staleTime: 60_000 });
}

export function usePersonalDebts() {
  return useQuery({ queryKey: [KEY, 'debts'], queryFn: () => personalApi.listDebts(), staleTime: 30_000 });
}

export function usePersonalDebtsWithMe() {
  return useQuery({ queryKey: [KEY, 'debts-with-me'], queryFn: personalApi.listDebtsWithMe, staleTime: 30_000 });
}

export function usePersonalInsights() {
  return useQuery({ queryKey: [KEY, 'insights'], queryFn: personalApi.getInsights, staleTime: 60_000 });
}

export function usePersonalCalendar(month?: string) {
  return useQuery({
    queryKey: [KEY, 'calendar', month || 'current'],
    queryFn: () => personalApi.getCalendar(month),
    staleTime: 60_000,
  });
}

// ── Mutations ────────────────────────────────────────────────────────────

export function useCreatePersonalEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateEntryPayload) => personalApi.createEntry(payload),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useDeletePersonalEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entryId: string) => personalApi.deleteEntry(entryId),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useCreatePersonalGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Parameters<typeof personalApi.createGoal>[0]) => personalApi.createGoal(payload),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useAdjustPersonalGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ goalId, delta }: { goalId: string; delta: number }) => personalApi.adjustGoal(goalId, delta),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useDeletePersonalGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (goalId: string) => personalApi.deleteGoal(goalId),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useChallengeTemplates() {
  return useQuery({
    queryKey: [KEY, 'challenge-templates'],
    queryFn: personalApi.challengeTemplates,
    staleTime: 300_000,
  });
}

export function useGoalSchedule(goalId: string | null) {
  return useQuery({
    queryKey: [KEY, 'goal-schedule', goalId],
    queryFn: () => personalApi.goalSchedule(goalId!),
    enabled: Boolean(goalId),
    staleTime: 60_000,
  });
}

export function useCreatePersonalObligation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Parameters<typeof personalApi.createObligation>[0]) => personalApi.createObligation(payload),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useMarkObligationPaid() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => personalApi.markObligationPaid(id),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useDeletePersonalObligation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => personalApi.deleteObligation(id),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useCreatePersonalBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Parameters<typeof personalApi.createBudget>[0]) => personalApi.createBudget(payload),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useDeletePersonalBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => personalApi.deleteBudget(id),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useCreatePersonalDebt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Parameters<typeof personalApi.createDebt>[0]) => personalApi.createDebt(payload),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useAcknowledgePersonalDebt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => personalApi.acknowledgeDebt(id),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useDeletePersonalDebt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => personalApi.deleteDebt(id),
    onSuccess: () => invalidateAll(qc),
  });
}

// ── IOU share links ──────────────────────────────────────────────────────

export function useCreateIouShare() {
  return useMutation({
    mutationFn: ({ debtId, remindersEnabled }: { debtId: string; remindersEnabled?: boolean }) =>
      personalApi.createIouShare(debtId, { remindersEnabled }),
  });
}

export function useSendIouLink() {
  return useMutation({
    mutationFn: (debtId: string) => personalApi.sendIouLink(debtId),
  });
}

export function useUpdatePersonalSpace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, any>) => personalApi.updateSpace(payload),
    onSuccess: () => invalidateAll(qc),
  });
}

// ── Import drafts ────────────────────────────────────────────────────────

export function usePersonalDrafts(status = 'pending') {
  return useQuery({
    queryKey: [KEY, 'drafts', status],
    queryFn: () => personalApi.listDrafts({ status, limit: 100 }),
    staleTime: 15_000,
  });
}

export function useImportPersonalDrafts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: ImportDraftItem[]) => personalApi.importDrafts(items),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY, 'drafts'] }),
  });
}

export function useConfirmPersonalDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ draftId, overrides }: { draftId: string; overrides?: Record<string, any> }) =>
      personalApi.confirmDraft(draftId, overrides),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useDismissPersonalDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (draftId: string) => personalApi.dismissDraft(draftId),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY, 'drafts'] }),
  });
}

export function usePersonalMerchantRules() {
  return useQuery({
    queryKey: [KEY, 'merchant-rules'],
    queryFn: personalApi.listMerchantRules,
    staleTime: 300_000,
  });
}

// ── Personal trust score ────────────────────────────────────────────────
export function usePersonalTrustScore() {
  return useQuery({
    queryKey: [KEY, 'trust-score'],
    queryFn: personalApi.getTrustScore,
    staleTime: 60_000,
  });
}

export function useShareTrustScore() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => personalApi.shareTrustScore(),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY, 'trust-score'] }),
  });
}

export function useRevokeTrustShare() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => personalApi.revokeTrustShare(),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY, 'trust-score'] }),
  });
}

// ── Person-level verification ladder ────────────────────────────────────
export function useMyVerification(chamaId?: string) {
  return useQuery({
    queryKey: [KEY, 'verification', chamaId ?? 'global'],
    queryFn: () => personalApi.getVerification(chamaId),
    staleTime: 60_000,
  });
}

// ── Junior guardian consent ─────────────────────────────────────────────
export function useGuardianLinks() {
  return useQuery({
    queryKey: [KEY, 'guardian-links'],
    queryFn: personalApi.listGuardianLinks,
    staleTime: 60_000,
  });
}

export function useGuardianMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: [KEY, 'guardian-links'] });
  return {
    invite: useMutation({ mutationFn: (guardianPhone: string) => personalApi.inviteGuardian(guardianPhone), onSuccess: invalidate }),
    consent: useMutation({
      mutationFn: (payload: { linkId?: string; guardianPhone?: string; otpCode: string }) => personalApi.consentGuardian(payload),
      onSuccess: invalidate,
    }),
    revoke: useMutation({ mutationFn: (linkId: string) => personalApi.revokeGuardianLink(linkId), onSuccess: invalidate }),
    activity: useMutation({ mutationFn: (linkId: string) => personalApi.getGuardianActivity(linkId) }),
  };
}

// ── Solo→group bridge suggestions ───────────────────────────────────────
export function usePersonalSuggestions() {
  return useQuery({
    queryKey: [KEY, 'suggestions'],
    queryFn: personalApi.getSuggestions,
    staleTime: 300_000,
  });
}

export function useClickSuggestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => personalApi.clickSuggestion(key),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY, 'suggestions'] }),
  });
}

export function useDismissSuggestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => personalApi.dismissSuggestion(key),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY, 'suggestions'] }),
  });
}
