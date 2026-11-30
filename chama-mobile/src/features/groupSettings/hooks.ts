import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { groupSettingsApi, UpdateGroupPayload } from './api';

export function useGroupSettings(enabled = true) {
  const { activeWorkspace, type } = useWorkspace();
  const groupId = String(activeWorkspace?._id || activeWorkspace?.id || '');
  return useQuery({
    queryKey: ['group-settings', groupId],
    enabled: enabled && Boolean(groupId) && type === 'contribution-group',
    queryFn: () => groupSettingsApi.get(groupId),
    staleTime: 30_000,
  });
}

export function useUpdateGroupSettings() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const groupId = String(activeWorkspace?._id || activeWorkspace?.id || '');

  return useMutation({
    mutationFn: (payload: UpdateGroupPayload) => groupSettingsApi.update(groupId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group-settings', groupId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-members', groupId] });
    },
  });
}
