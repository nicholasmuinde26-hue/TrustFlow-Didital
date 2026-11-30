import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { officialsApi, RateableOfficial, RatingPayload } from './api';

export function useRateableOfficials(enabled = true) {
  const { activeWorkspace, hasModule, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<RateableOfficial[]>({
    queryKey: ['rateable-officials', workspaceId],
    enabled: Boolean(workspaceId && hasModule('officials') && type === 'chama' && enabled),
    queryFn: () => officialsApi.list(workspaceId!),
    staleTime: 60_000,
  });
}

export function useOfficialRatingActions() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  const submit = useMutation({
    mutationFn: ({ membershipId, payload }: { membershipId: string; payload: RatingPayload }) =>
      officialsApi.submitRating(workspaceId!, membershipId, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rateable-officials', workspaceId] }),
  });

  return { submit };
}
