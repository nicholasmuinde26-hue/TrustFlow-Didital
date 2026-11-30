import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { savingsApi } from './api';

export function useSavingsOverview() {
  const { activeWorkspace, type, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['savings-overview', workspaceId],
    enabled: Boolean(workspaceId && type === 'chama' && hasModule('savings')),
    queryFn: () => savingsApi.getOverview(workspaceId),
    staleTime: 60_000,
  });
}
