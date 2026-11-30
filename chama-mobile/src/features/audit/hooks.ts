import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { auditApi } from './api';

export function useAuditChainVerify() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['audit-chain-verify', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => auditApi.verifyAuditChain(workspaceId),
    staleTime: 60_000,
  });
}
