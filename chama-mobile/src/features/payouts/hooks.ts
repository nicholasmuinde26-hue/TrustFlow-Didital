import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { payoutsApi, Payout, Withdrawal } from './api';

const wkey = (workspaceId?: string) => ['payouts', 'withdrawals', workspaceId];
const pkey = (workspaceId?: string) => ['payouts', 'payouts', workspaceId];

function useWorkspaceId(module: string) {
  const { activeWorkspace, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const type = activeWorkspace?.type || activeWorkspace?.workspace_type;
  const enabled = Boolean(workspaceId && hasModule(module) && type === 'chama');
  return { workspaceId: workspaceId!, enabled };
}

export function useWithdrawals(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useWorkspaceId('withdrawals');
  return useQuery<Withdrawal[]>({
    queryKey: wkey(workspaceId),
    enabled: wsEnabled && enabled,
    queryFn: () => payoutsApi.listWithdrawals(workspaceId),
    staleTime: 30_000,
  });
}

export function useMyWithdrawals(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useWorkspaceId('withdrawals');
  return useQuery<Withdrawal[]>({
    queryKey: [...wkey(workspaceId), 'mine'],
    enabled: wsEnabled && enabled,
    queryFn: () => payoutsApi.myWithdrawals(workspaceId),
    staleTime: 30_000,
  });
}

export function useWithdrawalActions() {
  const queryClient = useQueryClient();
  const { workspaceId } = useWorkspaceId('withdrawals');
  const invalidate = () => queryClient.invalidateQueries({ queryKey: wkey(workspaceId) });

  const request = useMutation({
    mutationFn: (payload: { contributionPlanId: string; amount: number; reason?: string }) =>
      payoutsApi.requestWithdrawal(workspaceId, payload),
    onSuccess: invalidate,
  });
  const decide = useMutation({
    mutationFn: ({ id, decision, comment }: { id: string; decision: 'approved' | 'rejected'; comment?: string }) =>
      payoutsApi.decideWithdrawal(workspaceId, id, decision, comment),
    onSuccess: invalidate,
  });
  const settle = useMutation({
    mutationFn: ({ id, method, ref }: { id: string; method?: string; ref?: string }) =>
      payoutsApi.settleWithdrawal(workspaceId, id, method, ref),
    onSuccess: invalidate,
  });
  const cancel = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      payoutsApi.cancelWithdrawal(workspaceId, id, reason),
    onSuccess: invalidate,
  });
  return { request, decide, settle, cancel };
}

export function usePayouts(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useWorkspaceId('payouts');
  return useQuery<Payout[]>({
    queryKey: pkey(workspaceId),
    enabled: wsEnabled && enabled,
    queryFn: () => payoutsApi.listPayouts(workspaceId),
    staleTime: 30_000,
  });
}

export function useCurrentPayout(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useWorkspaceId('payouts');
  return useQuery<Payout | null>({
    queryKey: [...pkey(workspaceId), 'current'],
    enabled: wsEnabled && enabled,
    queryFn: () => payoutsApi.currentPayout(workspaceId),
    staleTime: 30_000,
  });
}

export function usePayoutActions() {
  const queryClient = useQueryClient();
  const { workspaceId } = useWorkspaceId('payouts');
  const invalidate = () => queryClient.invalidateQueries({ queryKey: pkey(workspaceId) });

  const start = useMutation({
    mutationFn: () => payoutsApi.startPayout(workspaceId),
    onSuccess: invalidate,
  });
  const approve = useMutation({
    mutationFn: (id: string) => payoutsApi.approvePayout(workspaceId, id),
    onSuccess: invalidate,
  });
  const pay = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload?: any }) => payoutsApi.payPayout(workspaceId, id, payload),
    onSuccess: invalidate,
  });
  const cancel = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      payoutsApi.cancelPayout(workspaceId, id, { reason }),
    onSuccess: invalidate,
  });
  return { start, approve, pay, cancel };
}
