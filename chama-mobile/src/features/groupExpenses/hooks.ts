import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { groupExpensesApi, GroupExpense, GroupFinanceSummary } from './api';

function useGroupContext() {
  const { activeWorkspace, type } = useWorkspace();
  const groupId = activeWorkspace?._id || activeWorkspace?.id;
  return {
    groupId: String(groupId || ''),
    enabled: Boolean(groupId && type === 'contribution-group'),
  };
}

export function useGroupExpenses(enabled = true) {
  const { groupId, enabled: wsEnabled } = useGroupContext();
  return useQuery<GroupExpense[]>({
    queryKey: ['group-expenses', groupId],
    enabled: wsEnabled && enabled,
    queryFn: () => groupExpensesApi.list(groupId),
    staleTime: 30_000,
  });
}

export function useGroupFinanceSummary(enabled = true) {
  const { groupId, enabled: wsEnabled } = useGroupContext();
  return useQuery<GroupFinanceSummary>({
    queryKey: ['group-finance-summary', groupId],
    enabled: wsEnabled && enabled,
    queryFn: () => groupExpensesApi.summary(groupId),
    staleTime: 30_000,
  });
}

export function useCreateGroupExpense() {
  const queryClient = useQueryClient();
  const { groupId } = useGroupContext();
  return useMutation({
    mutationFn: (payload: { title: string; amount: number; category?: string; description?: string; receipt_name?: string; receipt_url?: string }) =>
      groupExpensesApi.create(groupId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group-expenses', groupId] });
      queryClient.invalidateQueries({ queryKey: ['group-finance-summary', groupId] });
    },
  });
}
