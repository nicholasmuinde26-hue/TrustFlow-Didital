import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { burialApi, ArrearsAgeing, ArrearsReminderResult, Beneficiary, CreateBurialCasePayload, Household, LegacyImportBatch, LegacyImportBatchDetail, LevyCollection, MyCoverage, NextOfKinContact, NextOfKinContactInput } from './api';

function useBurialWorkspace() {
  const { activeWorkspace, hasModule } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  // Gate on the module only — the web deliberately lets burial-welfare
  // features (and equipment-hire/fundraising style modules) work in either
  // chama shell when enabled, so a type check here would break standard
  // chamas that turn the module on.
  const enabled = Boolean(workspaceId && hasModule('burial_welfare'));
  return { workspaceId: workspaceId!, enabled };
}

export function useBeneficiaries(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBurialWorkspace();
  return useQuery<Beneficiary[]>({
    queryKey: ['burial-beneficiaries', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => burialApi.beneficiaries(workspaceId),
    staleTime: 60_000,
  });
}

export function useMyBeneficiaries(membershipId?: string, enabled = true) {
  const { enabled: wsEnabled } = useBurialWorkspace();
  return useQuery<Beneficiary[]>({
    queryKey: ['burial-my-beneficiaries', membershipId],
    enabled: wsEnabled && enabled && Boolean(membershipId),
    queryFn: () => burialApi.myBeneficiaries(membershipId!),
    staleTime: 60_000,
  });
}

export function useAddBeneficiary(membershipId?: string) {
  const { workspaceId } = useBurialWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, any>) => burialApi.addBeneficiary(membershipId!, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['burial-my-beneficiaries', membershipId] });
      queryClient.invalidateQueries({ queryKey: ['burial-beneficiaries', workspaceId] });
    },
  });
}

export function useVerifyBeneficiary() {
  const { workspaceId } = useBurialWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ beneficiaryId, action }: { beneficiaryId: string; action: 'confirm' | 'reject' }) =>
      burialApi.verifyBeneficiary(beneficiaryId, action),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['burial-beneficiaries', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['burial-my-beneficiaries'] });
    },
  });
}

export function useCases(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBurialWorkspace();
  return useQuery<any[]>({
    queryKey: ['burial-cases', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => burialApi.listCases(workspaceId),
    staleTime: 30_000,
  });
}

export function useCase(caseId: string, enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBurialWorkspace();
  return useQuery<any>({
    queryKey: ['burial-case', workspaceId, caseId],
    enabled: wsEnabled && enabled && Boolean(caseId),
    queryFn: () => burialApi.getCase(caseId),
    staleTime: 30_000,
  });
}

export function useCommandCentre(enabled = true) {
  const { workspaceId, enabled: moduleEnabled } = useBurialWorkspace();
  return useQuery({
    queryKey: ['burial-command-centre', workspaceId],
    enabled: moduleEnabled && enabled,
    queryFn: () => burialApi.commandCentre(workspaceId),
    staleTime: 60_000,
  });
}

export function useHouseholds(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBurialWorkspace();
  return useQuery<{ membershipModel?: string; households: Household[] }>({
    queryKey: ['burial-households', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => burialApi.households(workspaceId),
    staleTime: 60_000,
  });
}

export function useMyCoverage(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBurialWorkspace();
  return useQuery<MyCoverage>({
    queryKey: ['burial-my-coverage', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => burialApi.myCoverage(workspaceId),
    staleTime: 60_000,
  });
}

export function useNextOfKin(membershipId?: string, enabled = true) {
  const { enabled: wsEnabled } = useBurialWorkspace();
  return useQuery<NextOfKinContact[]>({
    queryKey: ['burial-next-of-kin', membershipId],
    enabled: wsEnabled && enabled && Boolean(membershipId),
    queryFn: () => burialApi.nextOfKin(membershipId!),
    staleTime: 60_000,
  });
}

export function useReplaceNextOfKin(membershipId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (contacts: NextOfKinContactInput[]) => burialApi.replaceNextOfKin(membershipId!, contacts),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['burial-next-of-kin', membershipId] });
    },
  });
}

export function useCaseLevyCollection(caseId: string | undefined, enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBurialWorkspace();
  return useQuery<LevyCollection>({
    queryKey: ['burial-levy-collection', workspaceId, caseId],
    enabled: wsEnabled && enabled && Boolean(caseId),
    queryFn: () => burialApi.getCaseLevyCollection(caseId!),
    staleTime: 30_000,
  });
}

export function useArrearsAgeing(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBurialWorkspace();
  return useQuery<ArrearsAgeing>({
    queryKey: ['burial-arrears-ageing', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => burialApi.arrearsAgeing(workspaceId),
    staleTime: 60_000,
  });
}

export function useSendArrearsReminders() {
  const { workspaceId } = useBurialWorkspace();
  const queryClient = useQueryClient();
  return useMutation<ArrearsReminderResult, Error, void>({
    mutationFn: () => burialApi.sendArrearsReminders(workspaceId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['burial-arrears-ageing', workspaceId] });
    },
  });
}

export function useLegacyImportBatches(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBurialWorkspace();
  return useQuery<LegacyImportBatch[]>({
    queryKey: ['legacy-import-batches', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => burialApi.legacyImportBatches(workspaceId),
    staleTime: 30_000,
  });
}

export function useLegacyImportBatch(batchId: string | undefined, enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBurialWorkspace();
  return useQuery<LegacyImportBatchDetail>({
    queryKey: ['legacy-import-batch', workspaceId, batchId],
    enabled: wsEnabled && enabled && Boolean(batchId),
    queryFn: () => burialApi.getLegacyImportBatch(batchId!),
    staleTime: 15_000,
  });
}

export function useCreateLegacyImportBatch() {
  const { workspaceId } = useBurialWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { name: string; description?: string; source_type?: string }) =>
      burialApi.createLegacyImportBatch(workspaceId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['legacy-import-batches', workspaceId] });
    },
  });
}

export function useLegacyImportAction(batchId: string | undefined) {
  const { workspaceId } = useBurialWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['legacy-import-batch', workspaceId, batchId] });
      queryClient.invalidateQueries({ queryKey: ['legacy-import-batches', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['burial-beneficiaries', workspaceId] });
    },
  });
}

export function useCreateBurialCase() {
  const { workspaceId } = useBurialWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateBurialCasePayload) => burialApi.createCase(workspaceId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['burial-cases', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['burial-my-coverage', workspaceId] });
    },
  });
}

export function useBurialCaseAction(caseId: string) {
  const { workspaceId } = useBurialWorkspace();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['burial-case', workspaceId, caseId] });
      queryClient.invalidateQueries({ queryKey: ['burial-cases', workspaceId] });
    },
  });
}
