import { useQuery } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { externalLoansApi } from './api';

export function useMyExternalLoansSummary() {
  const { activeWorkspace } = useWorkspace();
  const chamaId = activeWorkspace?._id || activeWorkspace?.id;
  return useQuery({
    queryKey: ['external-loans', 'member-summary', chamaId],
    enabled: Boolean(chamaId),
    queryFn: () => externalLoansApi.getMySummary(chamaId!),
    staleTime: 30_000,
  });
}

export function useChamaExternalLoanReport(enabled: boolean) {
  const { activeWorkspace } = useWorkspace();
  const chamaId = activeWorkspace?._id || activeWorkspace?.id;
  return useQuery({
    queryKey: ['external-loans', 'chama-report', chamaId],
    enabled: Boolean(chamaId && enabled),
    queryFn: () => externalLoansApi.getChamaReport(chamaId!),
    staleTime: 60_000,
  });
}
