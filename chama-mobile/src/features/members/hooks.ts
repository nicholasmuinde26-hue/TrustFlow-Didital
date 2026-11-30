import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { membersApi, WorkspaceMember } from './api';

export function useMembers() {
  const { activeWorkspace, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<WorkspaceMember[]>({
    queryKey: ['workspace-members', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => membersApi.getMembers(workspaceId!, type),
    staleTime: 60_000,
  });
}

export function useJoinRequests() {
  const { activeWorkspace, role } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const isOfficial = ['chairperson', 'treasurer', 'secretary'].includes((role || '').toLowerCase());

  return useQuery({
    queryKey: ['workspace-join-requests', workspaceId],
    enabled: Boolean(workspaceId && isOfficial),
    queryFn: () => membersApi.getJoinRequests(workspaceId),
    staleTime: 30_000,
  });
}
