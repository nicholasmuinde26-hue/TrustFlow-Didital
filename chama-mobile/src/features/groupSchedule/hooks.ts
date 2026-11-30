import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { groupScheduleApi, RsvpStatus } from './api';

export function useUpdateMyRsvp() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const groupId = String(activeWorkspace?._id || activeWorkspace?.id || '');

  return useMutation({
    mutationFn: (rsvpStatus: RsvpStatus) => groupScheduleApi.updateRsvp(groupId, rsvpStatus),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-members', groupId] });
      queryClient.invalidateQueries({ queryKey: ['members', groupId] });
    },
  });
}
