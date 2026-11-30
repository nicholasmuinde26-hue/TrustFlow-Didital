import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { groupActivityApi, GroupAuditLog, GroupAuditVerification } from './api';

function useGroupContext() {
  const { activeWorkspace, type } = useWorkspace();
  const groupId = activeWorkspace?._id || activeWorkspace?.id;
  return {
    groupId: String(groupId || ''),
    enabled: Boolean(groupId && type === 'contribution-group'),
  };
}

export function useGroupAuditLogs(page = 1, limit = 50, enabled = true) {
  const { groupId, enabled: wsEnabled } = useGroupContext();
  return useQuery<{ logs: GroupAuditLog[]; pagination: any }>({
    queryKey: ['group-audit-logs', groupId, page],
    enabled: wsEnabled && enabled,
    queryFn: () => groupActivityApi.auditLogs(groupId, page, limit),
    staleTime: 30_000,
  });
}

export function useGroupAuditVerification(enabled = true) {
  const { groupId, enabled: wsEnabled } = useGroupContext();
  return useQuery<GroupAuditVerification>({
    queryKey: ['group-audit-verify', groupId],
    enabled: wsEnabled && enabled,
    queryFn: () => groupActivityApi.verifyChain(groupId),
    staleTime: 60_000,
  });
}
