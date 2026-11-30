import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { trustScoreApi, TrustScoreData } from './api';

export function useTrustScore() {
  const { activeWorkspace, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<TrustScoreData>({
    queryKey: ['trust-score', workspaceId],
    enabled: Boolean(workspaceId && hasModule('trust')),
    queryFn: () => trustScoreApi.getLatest(workspaceId),
    staleTime: 60_000,
  });
}
