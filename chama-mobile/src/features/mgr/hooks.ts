import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { mgrApi } from './api';

export function useMgrOverview() {
  const { activeWorkspace, type, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['mgr-overview', workspaceId],
    enabled: Boolean(workspaceId && type === 'chama' && hasModule('mgr')),
    queryFn: () => mgrApi.getOverview(workspaceId),
    staleTime: 60_000,
  });
}

function useMgrMutation(fn: (roundId: string) => Promise<any>) {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mgr-overview', workspaceId] });
    },
  });
}

export function useConfirmMgrPosition() {
  return useMgrMutation((roundId) => mgrApi.confirmPosition(roundId));
}

export function useMarkMgrReceived() {
  return useMgrMutation((roundId) => mgrApi.markReceived(roundId));
}

export function useMgrMembers() {
  const { activeWorkspace, type, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['mgr-members', workspaceId],
    enabled: Boolean(workspaceId && type === 'chama' && hasModule('mgr')),
    queryFn: () => mgrApi.getMembers(workspaceId),
    staleTime: 120_000,
  });
}

function useMgrRoundAction(fn: (roundId: string) => Promise<any>) {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mgr-overview', workspaceId] });
    },
  });
}

export function useSendMgrReminders() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useMutation({
    mutationFn: ({ roundId, channels, participantId }: { roundId: string; channels?: string[]; participantId?: string }) =>
      mgrApi.sendReminders(roundId, { channels, participantId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mgr-overview', workspaceId] });
    },
  });
}

export function useProposeMgrPayout() {
  return useMgrRoundAction((roundId) => mgrApi.proposePayout(roundId, {}));
}

export function useDisburseMgrPayout() {
  return useMgrRoundAction((roundId) => mgrApi.disbursePayout(roundId));
}

export function useRecordMgrPayment() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useMutation({
    mutationFn: (payload: { memberId: string; amount: number; paymentMethod?: string; phoneNumber?: string; reference?: string }) =>
      mgrApi.recordPayment(workspaceId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mgr-overview', workspaceId] });
    },
  });
}

function useMgrWorkspaceMutation(fn: (workspaceId: string, ...args: any[]) => Promise<any>) {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useMutation({
    mutationFn: (args: any) => fn(workspaceId, ...(Array.isArray(args) ? args : [args])),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mgr-overview', workspaceId] });
    },
  });
}

export function useCreateMgrPolicy() {
  return useMgrWorkspaceMutation((id, policyData) => mgrApi.createPolicy(id, policyData));
}

export function useUpdateMgrPolicy() {
  return useMgrWorkspaceMutation((id, policyId, policyData) => mgrApi.updatePolicy(id, policyId, policyData));
}

export function useActivateMgrPolicy() {
  return useMgrWorkspaceMutation((id, policyId) => mgrApi.activatePolicy(id, policyId));
}

export function useReorderMgrRotation() {
  return useMgrWorkspaceMutation((id, policyId, newOrderArray) => mgrApi.reorderRotation(id, policyId, newOrderArray));
}
