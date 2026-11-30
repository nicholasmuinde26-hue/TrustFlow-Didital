import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { contributionsApi, ContributionPlan, Obligation, OwedView } from './api';

export function useContributionPlans() {
  const { activeWorkspace, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const ownerType = ['chama', 'burial-chama'].includes(type) ? 'Chama' : 'ContributionGroup';

  return useQuery({
    queryKey: ['contribution-plans', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => contributionsApi.getPlans(workspaceId, ownerType),
    staleTime: 60_000,
  });
}

export type MyObligation = Obligation & { __plan?: ContributionPlan };

export function useMyObligations() {
  const { activeWorkspace, type, membershipId } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const ownerType = ['chama', 'burial-chama'].includes(type) ? 'Chama' : 'ContributionGroup';

  return useQuery<MyObligation[]>({
    queryKey: ['my-obligations', workspaceId, membershipId],
    enabled: Boolean(workspaceId && membershipId),
    queryFn: async () => {
      const plans = await contributionsApi.getPlans(workspaceId!, ownerType);
      const planList = Array.isArray(plans) ? plans : [];
      const perPlan = await Promise.all(
        planList.map(async (plan) => {
          const planId = String(plan._id || plan.id);
          try {
            const result = await contributionsApi.getObligations(
              planId,
              workspaceId!,
              ownerType,
              membershipId!
            );
            const list: Obligation[] = Array.isArray(result)
              ? result
              : (result as any)?.obligations || [];
            return list.map((entry: Obligation) => ({ ...entry, __plan: plan }));
          } catch {
            return [];
          }
        })
      );
      return perPlan
        .flat()
        .filter(
          (entry) =>
            Number(entry.expected_amount ?? 0) - Number(entry.paid_amount ?? 0) > 0
        );
    },
    staleTime: 60_000,
  });
}

/**
 * The member's aggregated "what I owe" - only available on chama workspaces
 * (the endpoint lives under /chamas/:id/contribution-calendar). Returns
 * null data for contribution groups so callers can fall back to the
 * per-plan obligation scan.
 */
export function useMyOwed() {
  const { activeWorkspace, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const isChama = ['chama', 'burial-chama'].includes(type);

  return useQuery<OwedView | null>({
    queryKey: ['my-owed', workspaceId],
    enabled: Boolean(workspaceId) && isChama,
    queryFn: async () => {
      try {
        return await contributionsApi.getOwed(workspaceId!);
      } catch {
        return null;
      }
    },
    staleTime: 60_000,
  });
}

export function useRaiseObligationDispute() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useMutation({
    mutationFn: ({ obligationId, reason, details }: { obligationId: string; reason: string; details?: string }) =>
      contributionsApi.raiseObligationDispute(workspaceId!, obligationId, { reason, details }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-owed', workspaceId] });
      void queryClient.invalidateQueries({ queryKey: ['my-obligations', workspaceId] });
    },
  });
}

export function usePaymentIntentPolling(paymentIntentId: string | null) {
  const { activeWorkspace, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const ownerType = ['chama', 'burial-chama'].includes(type) ? 'Chama' : 'ContributionGroup';

  return useQuery({
    queryKey: ['payment-intent', paymentIntentId],
    enabled: Boolean(paymentIntentId && workspaceId),
    queryFn: () => contributionsApi.getPaymentIntent(workspaceId, paymentIntentId!, ownerType),
    refetchInterval: (query) => {
      const status = query.state.data?.status || query.state.data?.paymentIntent?.status;
      if (['completed', 'failed', 'cancelled'].includes(String(status).toLowerCase())) {
        return false;
      }
      return 2500;
    },
  });
}
