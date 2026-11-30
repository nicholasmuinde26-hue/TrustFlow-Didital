import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { assetsApi, ChamaAsset, PortfolioDashboard } from './api';

export function useChamaAssets(enabled = true) {
  const { activeWorkspace, hasModule, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<ChamaAsset[]>({
    queryKey: ['chama-assets', workspaceId],
    enabled: Boolean(workspaceId && hasModule('assets') && type === 'chama' && enabled),
    queryFn: () => assetsApi.list(workspaceId!),
    staleTime: 60_000,
  });
}

export function usePortfolioDashboard(enabled = true) {
  const { activeWorkspace, hasModule, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<PortfolioDashboard>({
    queryKey: ['portfolio-dashboard', workspaceId],
    enabled: Boolean(workspaceId && hasModule('assets') && type === 'chama' && enabled),
    queryFn: () => assetsApi.portfolioDashboard(workspaceId!),
    staleTime: 60_000,
  });
}
