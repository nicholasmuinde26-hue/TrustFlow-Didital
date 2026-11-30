import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { pollsApi, Poll } from './api';

export function usePolls() {
  const { activeWorkspace, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<Poll[]>({
    queryKey: ['workspace-polls', workspaceId],
    enabled: Boolean(workspaceId && hasModule('polls')),
    queryFn: () => pollsApi.getPolls(workspaceId),
    staleTime: 60_000,
  });
}

export function useCastVote() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useMutation({
    mutationFn: ({ pollId, optionId }: { pollId: string; optionId: string }) =>
      pollsApi.castVote(workspaceId, pollId, optionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-polls', workspaceId] });
    },
  });
}
