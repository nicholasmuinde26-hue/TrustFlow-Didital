import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { financeApi, WalletData } from './api';

export function useWallet() {
  const { activeWorkspace, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery<WalletData>({
    queryKey: ['my-wallet', workspaceId],
    // Wallet endpoint is chama-backed only — skip for groups/business.
    enabled: Boolean(workspaceId) && ['chama', 'burial-chama'].includes(type),
    queryFn: () => financeApi.getWallet(workspaceId),
    staleTime: 30_000,
  });
}
