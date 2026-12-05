import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { announcementsApi, Announcement, AnnouncementPayload } from './api';

export function useAnnouncements(enabled = true) {
  const { activeWorkspace, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  // Business announcements are creator-only on the backend — staff and
  // chama members get 403, so don't poll for them.
  const isBusinessNonOwner = activeWorkspace?.type === 'business'
    && String(activeWorkspace?.role || '') !== 'owner';

  return useQuery<Announcement[]>({
    queryKey: ['announcements', workspaceId],
    enabled: Boolean(workspaceId && hasModule('announcements') && !isBusinessNonOwner && enabled),
    queryFn: () => announcementsApi.list(workspaceId!),
    staleTime: 60_000,
  });
}

export function useAnnouncementActions() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['announcements', workspaceId] });

  const create = useMutation({
    mutationFn: (payload: AnnouncementPayload) => announcementsApi.create(workspaceId!, payload),
    onSuccess: invalidate,
  });

  const setPinned = useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) =>
      announcementsApi.setPinned(workspaceId!, id, pinned),
    onSuccess: invalidate,
  });

  const approve = useMutation({
    mutationFn: (id: string) => announcementsApi.approve(workspaceId!, id),
    onSuccess: invalidate,
  });

  const reject = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      announcementsApi.reject(workspaceId!, id, reason),
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: (id: string) => announcementsApi.remove(workspaceId!, id),
    onSuccess: invalidate,
  });

  return { create, setPinned, approve, reject, remove };
}
