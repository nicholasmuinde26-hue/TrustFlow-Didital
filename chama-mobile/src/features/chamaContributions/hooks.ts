import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { chamaContributionsApi } from './api';

export const chamaContributionKeys = {
  all: ['chama-contributions'] as const,
  list: (workspaceId?: string) => ['chama-contributions', workspaceId] as const,
  detail: (workspaceId?: string, id?: string) => ['chama-contributions', workspaceId, id] as const,
};

export function useChamaContributions(enabled = true) {
  const { activeWorkspace, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: chamaContributionKeys.list(workspaceId),
    // Chama-only feature — the routes are chama-scoped.
    enabled: enabled && Boolean(workspaceId) && type === 'chama',
    queryFn: () => chamaContributionsApi.list(workspaceId),
    staleTime: 30_000,
  });
}

export function useChamaContribution(contributionId?: string) {
  const { activeWorkspace, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: chamaContributionKeys.detail(workspaceId, contributionId),
    enabled: Boolean(workspaceId) && Boolean(contributionId) && type === 'chama',
    queryFn: () => chamaContributionsApi.get(workspaceId, contributionId!),
    staleTime: 15_000,
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: chamaContributionKeys.all });
}

export function useCreateContribution() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) => chamaContributionsApi.create(workspaceId, payload),
    onSuccess: invalidate,
  });
}

export function useApproveContribution() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => chamaContributionsApi.approve(workspaceId, id),
    onSuccess: invalidate,
  });
}

export function useRejectContribution() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      chamaContributionsApi.reject(workspaceId, id, reason),
    onSuccess: invalidate,
  });
}

export function useCloseContribution() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => chamaContributionsApi.closeCollection(workspaceId, id),
    onSuccess: invalidate,
  });
}

export function useProposePayout() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string; disbursement_method: string; phone_number?: string; notes?: string }) =>
      chamaContributionsApi.proposePayout(workspaceId, id, payload),
    onSuccess: invalidate,
  });
}

export function useDisburseContribution() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => chamaContributionsApi.disburse(workspaceId, id),
    onSuccess: invalidate,
  });
}

export function useSignPayoutApproval() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ requestId, status, comment }: { requestId: string; status?: 'approved' | 'rejected'; comment?: string }) =>
      chamaContributionsApi.signPayoutApproval(requestId, status, comment),
    onSuccess: invalidate,
  });
}

export function useCancelContribution() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      chamaContributionsApi.cancel(workspaceId, id, reason),
    onSuccess: invalidate,
  });
}
