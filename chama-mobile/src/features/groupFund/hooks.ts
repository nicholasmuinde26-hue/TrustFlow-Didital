import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { groupFundApi, GroupFundDashboard, GroupPledge } from './api';

function useGroupId() {
  const { activeWorkspace, type } = useWorkspace();
  const groupId = activeWorkspace?._id || activeWorkspace?.id;
  return { groupId: groupId!, enabled: Boolean(groupId && type === 'contribution-group') };
}

export function useGroupFundDashboard(enabled = true) {
  const { groupId, enabled: wsEnabled } = useGroupId();
  return useQuery<GroupFundDashboard>({
    queryKey: ['group-fund', groupId],
    enabled: wsEnabled && enabled,
    queryFn: () => groupFundApi.dashboard(groupId),
    staleTime: 30_000,
  });
}

export function useGroupPledges(enabled = true) {
  const { groupId, enabled: wsEnabled } = useGroupId();
  return useQuery<GroupPledge[]>({
    queryKey: ['group-pledges', groupId],
    enabled: wsEnabled && enabled,
    queryFn: () => groupFundApi.pledges(groupId),
    staleTime: 30_000,
  });
}

export function useGroupFundActions() {
  const queryClient = useQueryClient();
  const { groupId } = useGroupId();
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['group-fund', groupId] });
    queryClient.invalidateQueries({ queryKey: ['group-pledges', groupId] });
  };

  const setPledge = useMutation({
    mutationFn: ({ amount, reason }: { amount: number; reason?: string }) =>
      groupFundApi.setMyPledge(groupId, amount, reason),
    onSuccess: invalidate,
  });

  const payStk = useMutation({
    mutationFn: ({ pledgeId, amount, phoneNumber, idempotencyKey }: { pledgeId: string; amount: number; phoneNumber: string; idempotencyKey: string }) =>
      groupFundApi.payPledgeStk(groupId, pledgeId, { amount, phoneNumber, idempotencyKey }),
    onSuccess: invalidate,
  });

  return { setPledge, payStk };
}
