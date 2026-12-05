import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { financeApi, financeOpsApi, WalletData } from './api';

export function useWallet() {
  const { activeWorkspace, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<WalletData>({
    queryKey: ['my-wallet', workspaceId],
    // Wallet endpoint is chama-backed only — burial chamas have no member
    // wallet (cover replaces it), and groups/business have none either.
    enabled: Boolean(workspaceId) && type === 'chama',
    queryFn: () => financeApi.getWallet(workspaceId),
    staleTime: 30_000,
  });
}

export type MonthlyPoint = {
  month: string;
  label: string;
  contributions: number;
  savings: number;
};

export type MyFinanceSummary = {
  my_total_contributions?: number;
  my_payment_count?: number;
  my_monthly?: MonthlyPoint[];
  my_recent_activity?: any[];
};

export function useMyFinanceSummary() {
  const { activeWorkspace, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<MyFinanceSummary>({
    queryKey: ['my-finance-summary', workspaceId],
    enabled: Boolean(workspaceId) && ['chama', 'burial-chama'].includes(type),
    queryFn: () => financeApi.getMySummary(workspaceId!),
    staleTime: 60_000,
  });
}

// ── Official books ─────────────────────────────────────────────────────

export function useLedger(scope: string = 'all') {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<any[]>({
    queryKey: ['finance-ledger', workspaceId, scope],
    enabled: Boolean(workspaceId),
    queryFn: () => financeApi.getLedger(workspaceId, { scope }),
    staleTime: 30_000,
  });
}

export function useFinanceTransactions(view: 'mine' | 'chama' = 'chama', scope: string = 'chama') {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<{ transactions: any[]; meta: any }>({
    queryKey: ['finance-transactions', workspaceId, view, scope],
    enabled: Boolean(workspaceId),
    queryFn: () => financeApi.getTransactions(workspaceId, { view, scope }),
    staleTime: 30_000,
  });
}

export function useContributionPlans(ownerType: string) {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<any[]>({
    queryKey: ['contribution-plans', workspaceId, ownerType],
    enabled: Boolean(workspaceId && ownerType),
    queryFn: () => financeApi.getContributionPlans(workspaceId, ownerType),
    staleTime: 60_000,
  });
}

export function useContributionObligations(planId: string | null, ownerType: string) {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<any[]>({
    queryKey: ['contribution-obligations', workspaceId, planId, ownerType],
    enabled: Boolean(workspaceId && planId),
    queryFn: () => financeApi.getContributionObligations(planId!, workspaceId, ownerType),
    staleTime: 30_000,
  });
}

export function useRecordContribution() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useMutation({
    mutationFn: (payload: { obligationId: string; amount: number; paymentMethod: string }) =>
      financeApi.recordContribution({ workspaceId: workspaceId!, ...payload }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['finance-ledger', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['finance-transactions', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['contribution-obligations', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['contribution-register'] });
    },
  });
}

// ── Bank accounts / reconciliation / adjustments ───────────────────────

export function useBankAccounts() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useQuery<any[]>({
    queryKey: ['bank-accounts', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => financeOpsApi.bankAccounts(workspaceId!),
    staleTime: 60_000,
  });
}

export function useFinancialAccounts() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useQuery<any[]>({
    queryKey: ['financial-accounts', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => financeOpsApi.accounts(workspaceId!),
    staleTime: 60_000,
  });
}

export function useAdjustments() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useQuery<any[]>({
    queryKey: ['finance-adjustments', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => financeOpsApi.adjustments(workspaceId!),
    staleTime: 30_000,
  });
}

export function useReconciliationSessions() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useQuery<any[]>({
    queryKey: ['recon-sessions', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => financeOpsApi.reconciliationSessions(workspaceId!),
    staleTime: 30_000,
  });
}

export function useReconciliationSession(sessionId: string | null) {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useQuery<any>({
    queryKey: ['recon-session', workspaceId, sessionId],
    enabled: Boolean(workspaceId && sessionId),
    queryFn: () => financeOpsApi.reconciliationSession(workspaceId!, sessionId!),
    staleTime: 15_000,
  });
}

export function useFinanceOpsActions() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const invalidate = () => {
    for (const key of ['bank-accounts', 'financial-accounts', 'finance-adjustments', 'recon-sessions', 'recon-session', 'finance-ledger', 'finance-transactions']) {
      queryClient.invalidateQueries({ queryKey: [key, workspaceId] });
    }
  };
  return {
    createBankAccount: useMutation({
      mutationFn: (payload: Record<string, any>) => financeOpsApi.createBankAccount(workspaceId!, payload),
      onSuccess: invalidate,
    }),
    deactivateBankAccount: useMutation({
      mutationFn: (id: string) => financeOpsApi.deactivateBankAccount(workspaceId!, id),
      onSuccess: invalidate,
    }),
    requestAdjustment: useMutation({
      mutationFn: (payload: Record<string, any>) => financeOpsApi.requestAdjustment(workspaceId!, payload),
      onSuccess: invalidate,
    }),
    decideAdjustment: useMutation({
      mutationFn: ({ id, decision, comment }: { id: string; decision: string; comment?: string }) =>
        financeOpsApi.decideAdjustment(workspaceId!, id, { decision, comment }),
      onSuccess: invalidate,
    }),
    cancelAdjustment: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason?: string }) => financeOpsApi.cancelAdjustment(workspaceId!, id, reason || ''),
      onSuccess: invalidate,
    }),
    createSession: useMutation({
      mutationFn: (payload: Record<string, any>) => financeOpsApi.createReconciliationSession(workspaceId!, payload),
      onSuccess: invalidate,
    }),
    addLines: useMutation({
      mutationFn: ({ sessionId, lines }: { sessionId: string; lines: Record<string, any>[] }) =>
        financeOpsApi.addReconciliationLines(workspaceId!, sessionId, lines),
      onSuccess: invalidate,
    }),
    autoMatch: useMutation({
      mutationFn: (sessionId: string) => financeOpsApi.autoMatchReconciliation(workspaceId!, sessionId),
      onSuccess: invalidate,
    }),
    ignoreLine: useMutation({
      mutationFn: ({ sessionId, lineId }: { sessionId: string; lineId: string }) =>
        financeOpsApi.ignoreReconciliationLine(workspaceId!, sessionId, lineId),
      onSuccess: invalidate,
    }),
    unmatchLine: useMutation({
      mutationFn: ({ sessionId, lineId }: { sessionId: string; lineId: string }) =>
        financeOpsApi.unmatchReconciliationLine(workspaceId!, sessionId, lineId),
      onSuccess: invalidate,
    }),
    completeSession: useMutation({
      mutationFn: ({ sessionId, force }: { sessionId: string; force?: boolean }) =>
        financeOpsApi.completeReconciliationSession(workspaceId!, sessionId, !!force),
      onSuccess: invalidate,
    }),
  };
}
