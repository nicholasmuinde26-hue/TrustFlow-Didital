import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { savingsApi, shareoutApi } from './api';

export function useSavingsOverview() {
  const { activeWorkspace, type, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['savings-overview', workspaceId],
    enabled: Boolean(workspaceId && type === 'chama' && hasModule('savings')),
    queryFn: () => savingsApi.getOverview(workspaceId),
    staleTime: 60_000,
  });
}

// ── Savings share-outs ─────────────────────────────────────────────────

export function useShareoutPolicies(enabled = true) {
  const { activeWorkspace, type, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['shareout-policies', workspaceId],
    enabled: Boolean(workspaceId && type === 'chama' && hasModule('savings_shareout') && enabled),
    queryFn: () => shareoutApi.listPolicies(workspaceId!),
    staleTime: 60_000,
  });
}

export function useShareouts(status?: string) {
  const { activeWorkspace, type, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['shareouts', workspaceId, status || 'all'],
    enabled: Boolean(workspaceId && type === 'chama' && hasModule('savings_shareout')),
    queryFn: () => shareoutApi.listShareouts(workspaceId!, status),
    staleTime: 30_000,
  });
}

export function useShareoutActions() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['shareouts', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['shareout-policies', workspaceId] });
  };

  return {
    createPolicy: useMutation({
      mutationFn: (payload: Record<string, any>) => shareoutApi.createPolicy(workspaceId!, payload),
      onSuccess: invalidate,
    }),
    create: useMutation({
      mutationFn: (payload: { policy_id: string; period_label?: string; as_of_date?: string }) =>
        shareoutApi.createShareout(workspaceId!, payload),
      onSuccess: invalidate,
    }),
    approve: useMutation({
      mutationFn: (shareoutId: string) => shareoutApi.approveShareout(workspaceId!, shareoutId),
      onSuccess: invalidate,
    }),
    payItem: useMutation({
      mutationFn: ({ shareoutId, itemId, method }: { shareoutId: string; itemId: string; method: string }) =>
        shareoutApi.payShareoutItem(workspaceId!, shareoutId, itemId, method),
      onSuccess: invalidate,
    }),
    cancel: useMutation({
      mutationFn: (shareoutId: string) => shareoutApi.cancelShareout(workspaceId!, shareoutId),
      onSuccess: invalidate,
    }),
  };
}
