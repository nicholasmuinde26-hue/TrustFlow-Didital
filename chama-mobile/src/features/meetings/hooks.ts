import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { meetingsApi, Meeting, RsvpStatus } from './api';

export function useMeetings(enabled = true) {
  const { activeWorkspace, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<Meeting[]>({
    queryKey: ['meetings', workspaceId],
    enabled: Boolean(workspaceId && hasModule('meetings') && enabled),
    queryFn: () => meetingsApi.getMeetings(workspaceId!),
    staleTime: 60_000,
  });
}

export function useMeeting(meetingId?: string) {
  const { activeWorkspace, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<Meeting>({
    queryKey: ['meeting', workspaceId, meetingId],
    enabled: Boolean(workspaceId && meetingId && hasModule('meetings')),
    queryFn: () => meetingsApi.getMeeting(workspaceId!, meetingId!),
    staleTime: 30_000,
  });
}

export function useMeetingActions() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['meetings', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['meeting', workspaceId] });
  };

  const create = useMutation({
    mutationFn: (payload: { title: string; startsAt: string; link?: string }) =>
      meetingsApi.createMeeting(workspaceId!, payload),
    onSuccess: invalidate,
  });

  const rsvp = useMutation({
    mutationFn: ({ meetingId, status }: { meetingId: string; status: RsvpStatus }) =>
      meetingsApi.rsvp(workspaceId!, meetingId, status),
    onSuccess: (data) => {
      queryClient.setQueryData(['meeting', workspaceId, data.id], data);
      invalidate();
    },
  });

  const cancel = useMutation({
    mutationFn: (meetingId: string) => meetingsApi.cancelMeeting(workspaceId!, meetingId),
    onSuccess: invalidate,
  });

  return { create, rsvp, cancel };
}
