import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { disputesApi, DisputeStatus, DisputeSubjectType } from './api';

export function useDisputes(status?: DisputeStatus, enabled = true) {
  const { activeWorkspace, hasModule, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['disputes', workspaceId, status],
    enabled: Boolean(workspaceId && hasModule('disputes') && type === 'chama' && enabled),
    queryFn: () => disputesApi.list(workspaceId!, status),
    staleTime: 30_000,
  });
}

export function useDisputeActions() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['disputes', workspaceId] });

  const raise = useMutation({
    mutationFn: (payload: { subjectType: DisputeSubjectType; title: string; description: string }) =>
      disputesApi.raise(workspaceId!, payload),
    onSuccess: invalidate,
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status, resolutionNotes }: { id: string; status: 'investigating' | 'resolved' | 'dismissed'; resolutionNotes?: string }) =>
      disputesApi.updateStatus(workspaceId!, id, { status, resolutionNotes }),
    onSuccess: invalidate,
  });

  return { raise, updateStatus };
}
