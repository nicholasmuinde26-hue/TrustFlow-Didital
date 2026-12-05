import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { reportsApi, type ReportQuery } from './api';

export function useFinanceReport(query: ReportQuery | null) {
  const { activeWorkspace, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['finance-report', workspaceId, query],
    enabled: Boolean(workspaceId && query?.reportType && hasModule('finance_core')),
    queryFn: () => reportsApi.getReport(workspaceId!, query!),
    staleTime: 60_000,
  });
}
