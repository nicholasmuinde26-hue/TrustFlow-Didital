import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { workspaceDashboardApi, WorkspaceDashboardData } from './dashboardApi';

export function useWorkspaceDashboard() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<WorkspaceDashboardData>({
    queryKey: ['workspace-dashboard', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => workspaceDashboardApi.getDashboard(workspaceId),
    staleTime: 30_000,
  });
}
