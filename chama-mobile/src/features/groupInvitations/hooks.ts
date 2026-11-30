import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { groupInvitationsApi, GroupInvitation } from './api';

export function useMyGroupInvitations(enabled = true) {
  return useQuery<GroupInvitation[]>({
    queryKey: ['group-invitations-mine'],
    enabled,
    queryFn: () => groupInvitationsApi.mine('pending'),
    staleTime: 30_000,
  });
}

export function useGroupInvitationActions() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['group-invitations-mine'] });
    queryClient.invalidateQueries({ queryKey: ['workspaces'] });
  };

  const accept = useMutation({
    mutationFn: (invitationId: string) => groupInvitationsApi.accept(invitationId),
    onSuccess: invalidate,
  });

  const decline = useMutation({
    mutationFn: (invitationId: string) => groupInvitationsApi.decline(invitationId),
    onSuccess: invalidate,
  });

  return { accept, decline };
}
