import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { businessApi, CreateItemPayload, RecordTransactionPayload } from './api';

function useBusinessWorkspace() {
  const { activeWorkspace, type } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const enabled = Boolean(workspaceId && type === 'business');
  return { workspaceId: workspaceId!, enabled };
}

export function useBusinessSummary(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBusinessWorkspace();
  return useQuery({
    queryKey: ['business-summary', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => businessApi.summary(workspaceId),
    staleTime: 30_000,
  });
}

export function useBusinessSales(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBusinessWorkspace();
  return useQuery({
    queryKey: ['business-sales', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => businessApi.sales(workspaceId),
    staleTime: 30_000,
  });
}

export function useBusinessExpenses(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBusinessWorkspace();
  return useQuery({
    queryKey: ['business-expenses', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => businessApi.expenses(workspaceId),
    staleTime: 30_000,
  });
}

export function useBusinessInventory(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBusinessWorkspace();
  return useQuery({
    queryKey: ['business-inventory', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => businessApi.inventory(workspaceId),
    staleTime: 60_000,
  });
}

export function useBusinessCustomers(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBusinessWorkspace();
  return useQuery({
    queryKey: ['business-customers', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => businessApi.customers(workspaceId),
    staleTime: 60_000,
  });
}

export function useBusinessSuppliers(enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBusinessWorkspace();
  return useQuery({
    queryKey: ['business-suppliers', workspaceId],
    enabled: wsEnabled && enabled,
    queryFn: () => businessApi.suppliers(workspaceId),
    staleTime: 60_000,
  });
}

function useInvalidateBusiness() {
  const { workspaceId } = useBusinessWorkspace();
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ['business-summary', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['business-sales', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['business-expenses', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['business-inventory', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['business-customers', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['business-suppliers', workspaceId] });
  };
}

export function useRecordSale() {
  const { workspaceId } = useBusinessWorkspace();
  const invalidate = useInvalidateBusiness();
  return useMutation({
    mutationFn: (payload: RecordTransactionPayload) => businessApi.createSale(workspaceId, payload),
    onSuccess: invalidate,
  });
}

export function useRecordExpense() {
  const { workspaceId } = useBusinessWorkspace();
  const invalidate = useInvalidateBusiness();
  return useMutation({
    mutationFn: (payload: RecordTransactionPayload) => businessApi.createExpense(workspaceId, payload),
    onSuccess: invalidate,
  });
}

export function useCreateInventoryItem() {
  const { workspaceId } = useBusinessWorkspace();
  const invalidate = useInvalidateBusiness();
  return useMutation({
    mutationFn: (payload: CreateItemPayload) => businessApi.createItem(workspaceId, payload),
    onSuccess: invalidate,
  });
}

export function useRestockItem() {
  const { workspaceId } = useBusinessWorkspace();
  const invalidate = useInvalidateBusiness();
  return useMutation({
    mutationFn: ({ itemId, addQuantity }: { itemId: string; addQuantity: number }) =>
      businessApi.restockItem(workspaceId, itemId, addQuantity),
    onSuccess: invalidate,
  });
}

export function useCreateCustomer() {
  const { workspaceId } = useBusinessWorkspace();
  const invalidate = useInvalidateBusiness();
  return useMutation({
    mutationFn: (payload: { name: string; phone?: string; email?: string }) =>
      businessApi.createCustomer(workspaceId, payload),
    onSuccess: invalidate,
  });
}

export function usePosSale() {
  const { workspaceId } = useBusinessWorkspace();
  const invalidate = useInvalidateBusiness();
  return useMutation({
    mutationFn: (payload: Parameters<typeof businessApi.posSale>[1]) => businessApi.posSale(workspaceId, payload),
    onSuccess: invalidate,
  });
}

export function useCreateSupplier() {
  const { workspaceId } = useBusinessWorkspace();
  const invalidate = useInvalidateBusiness();
  return useMutation({
    mutationFn: (payload: { name: string; phone?: string; email?: string; contact_person?: string }) =>
      businessApi.createSupplier(workspaceId, payload),
    onSuccess: invalidate,
  });
}
