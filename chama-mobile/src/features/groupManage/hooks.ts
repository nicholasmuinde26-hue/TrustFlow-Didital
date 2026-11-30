import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { groupManageApi } from './api';

function useGroupId() {
  const { activeWorkspace, type } = useWorkspace();
  const groupId = activeWorkspace?._id || activeWorkspace?.id;
  return { groupId: String(groupId || ''), enabled: Boolean(groupId && type === 'contribution-group') };
}

export function useGroupManageActions() {
  const queryClient = useQueryClient();
  const { groupId } = useGroupId();

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['workspace-members', groupId] });
    queryClient.invalidateQueries({ queryKey: ['members', groupId] });
    queryClient.invalidateQueries({ queryKey: ['group-fund', groupId] });
    queryClient.invalidateQueries({ queryKey: ['group-pledges', groupId] });
  };

  const addByPhone = useMutation({
    mutationFn: (phone: string) => groupManageApi.addByPhone(groupId, phone),
    onSuccess: invalidate,
  });

  const inviteByPhone = useMutation({
    mutationFn: ({ phone, message }: { phone: string; message?: string }) =>
      groupManageApi.inviteByPhone(groupId, phone, message),
    onSuccess: invalidate,
  });

  const setRole = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: 'member' | 'co_organizer' }) =>
      groupManageApi.setRole(groupId, memberId, role),
    onSuccess: invalidate,
  });

  const removeMember = useMutation({
    mutationFn: (memberId: string) => groupManageApi.removeMember(groupId, memberId),
    onSuccess: invalidate,
  });

  const updateFundDetails = useMutation({
    mutationFn: (payload: { target_amount?: number }) => groupManageApi.updateFundDetails(groupId, payload),
    onSuccess: invalidate,
  });

  const extendFund = useMutation({
    mutationFn: (contribution_end_date: string) => groupManageApi.extendFund(groupId, contribution_end_date),
    onSuccess: invalidate,
  });

  const sendReminders = useMutation({
    mutationFn: () => groupManageApi.sendReminders(groupId),
    onSuccess: invalidate,
  });

  return { addByPhone, inviteByPhone, setRole, removeMember, updateFundDetails, extendFund, sendReminders };
}
