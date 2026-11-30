import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { loansApi } from './api';

export function useMyLoans() {
  const { activeWorkspace, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['my-loans', workspaceId],
    enabled: Boolean(workspaceId && hasModule('loans')),
    queryFn: () => loansApi.getMyLoans(workspaceId!),
    staleTime: 60_000,
  });
}

export function usePendingLoans() {
  const { activeWorkspace, role, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const isOfficial = ['chairperson', 'treasurer', 'secretary'].includes((role || '').toLowerCase());

  return useQuery({
    queryKey: ['pending-loans', workspaceId],
    enabled: Boolean(workspaceId && isOfficial && hasModule('loans')),
    queryFn: () => loansApi.getPortfolio(workspaceId!),
    staleTime: 30_000,
  });
}

export function useLoanHealth() {
  const { activeWorkspace, role, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const isOfficial = ['chairperson', 'treasurer', 'secretary', 'admin'].includes((role || '').toLowerCase());

  return useQuery({
    queryKey: ['loan-health', workspaceId],
    enabled: Boolean(workspaceId && isOfficial && hasModule('loans')),
    queryFn: () => loansApi.getLoanHealth(workspaceId!),
    staleTime: 60_000,
  });
}

export function useLoanReviewPacket(loanId: string | null) {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['loan-review', workspaceId, loanId],
    enabled: Boolean(workspaceId && loanId),
    queryFn: () => loansApi.getReviewPacket(workspaceId!, loanId!),
    staleTime: 30_000,
  });
}

export function useLoanActions() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['pending-loans', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['loan-health', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['loan-review', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['leadership-counts', workspaceId] });
  };

  const decide = useMutation({
    mutationFn: ({ loan, decision, comment }: { loan: any; decision: 'approved' | 'rejected'; comment?: string }) =>
      loansApi.decideLoan(workspaceId!, String(loan._id || loan.id), decision, comment, loan.updatedAt?.toString()),
    onSuccess: invalidate,
  });

  const disburse = useMutation({
    mutationFn: (loanId: string) => loansApi.disburseLoan(workspaceId!, loanId),
    onSuccess: invalidate,
  });

  const confirmDisbursement = useMutation({
    mutationFn: ({ loanId, disbursementMethod, externalReference }: { loanId: string; disbursementMethod: 'bank' | 'cash'; externalReference?: string }) =>
      loansApi.confirmManualDisbursement(workspaceId!, loanId, { disbursement_method: disbursementMethod, external_reference: externalReference }),
    onSuccess: invalidate,
  });

  return { decide, disburse, confirmDisbursement };
}

export function useMyGuarantees() {
  const { activeWorkspace, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['my-guarantees', workspaceId],
    enabled: Boolean(workspaceId && hasModule('loans')),
    queryFn: () => loansApi.getMyGuarantees(workspaceId!),
    staleTime: 60_000,
  });
}

export function useLoanRepayments(loanId: string | null) {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;

  return useQuery({
    queryKey: ['loan-repayments', workspaceId, loanId],
    enabled: Boolean(workspaceId && loanId),
    queryFn: () => loansApi.getRepayments(workspaceId!, loanId!),
    staleTime: 60_000,
  });
}

export function useGuaranteeResponse() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useMutation({
    mutationFn: ({ loanId, decision }: { loanId: string; decision: 'accepted' | 'declined' }) =>
      loansApi.respondGuarantee(workspaceId!, loanId, decision),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-guarantees', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['my-loans', workspaceId] });
    },
  });
}

export function useStkRepayment() {
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  return useMutation({
    mutationFn: ({ loanId, amount, phoneNumber }: { loanId: string; amount: number; phoneNumber: string }) =>
      loansApi.stkRepay(workspaceId!, loanId, { amount, phone_number: phoneNumber }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-loans', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['loan-repayments', workspaceId] });
    },
  });
}
