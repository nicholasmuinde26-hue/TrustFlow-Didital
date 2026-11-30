import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { burialApi, ArrearsAgeing, ArrearsReminderResult, Beneficiary, CreateBurialCasePayload, Household, LegacyImportBatch, LegacyImportBatchDetail, LevyCollection, MyCoverage } from './api';

function useBurialWorkspace() {
  const { activeWorkspace, hasModule, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const enabled = Boolean(workspaceId && hasModule('burial_welfare') && type === 'burial-chama');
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
