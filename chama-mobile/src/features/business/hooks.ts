import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../../workspace/WorkspaceContext';
import { businessApi, businessExtrasApi, CreateItemPayload, RecordTransactionPayload } from './api';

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

// ── Kitchen / staff / rentals / marketplace ─────────────────────────────

function useExtrasQuery<T>(key: string, fn: (id: string) => Promise<T>, enabled = true) {
  const { workspaceId, enabled: wsEnabled } = useBusinessWorkspace();
  return useQuery<T>({
    queryKey: [key, workspaceId],
    enabled: Boolean(workspaceId && wsEnabled && enabled),
    queryFn: () => fn(workspaceId),
    staleTime: 30_000,
  });
}

export function useStaff() {
  return useExtrasQuery<any[]>('business-staff', businessExtrasApi.staff);
}

export function useRentalListings() {
  return useExtrasQuery<any[]>('business-rental-listings', businessExtrasApi.rentalListings);
}

export function useRentalInquiries() {
  return useExtrasQuery<any[]>('business-rental-inquiries', businessExtrasApi.rentalInquiries, true);
}

export function useBusinessExtrasActions() {
  const queryClient = useQueryClient();
  const { workspaceId } = useBusinessWorkspace();
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['business-staff', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['business-rental-listings', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['business-rental-inquiries', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['business-sales', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['business-inventory', workspaceId] });
  };
  return {
    kitchenStatus: useMutation({
      mutationFn: ({ transactionId, status }: { transactionId: string; status: 'queued' | 'ready' }) =>
        businessExtrasApi.setKitchenStatus(workspaceId, transactionId, status),
      onSuccess: invalidate,
    }),
    appointStaff: useMutation({
      mutationFn: (payload: Record<string, any>) => businessExtrasApi.appointStaff(workspaceId, payload),
      onSuccess: invalidate,
    }),
    revokeStaff: useMutation({
      mutationFn: (staffId: string) => businessExtrasApi.revokeStaff(workspaceId, staffId),
      onSuccess: invalidate,
    }),
    createListing: useMutation({
      mutationFn: (payload: Record<string, any>) => businessExtrasApi.createRentalListing(workspaceId, payload),
      onSuccess: invalidate,
    }),
    setListingStatus: useMutation({
      mutationFn: ({ listingId, status }: { listingId: string; status: string }) =>
        businessExtrasApi.setRentalListingStatus(workspaceId, listingId, status),
      onSuccess: invalidate,
    }),
    deleteListing: useMutation({
      mutationFn: (listingId: string) => businessExtrasApi.deleteRentalListing(workspaceId, listingId),
      onSuccess: invalidate,
    }),
    setInquiryStatus: useMutation({
      mutationFn: ({ inquiryId, status }: { inquiryId: string; status: string }) =>
        businessExtrasApi.setRentalInquiryStatus(workspaceId, inquiryId, status),
      onSuccess: invalidate,
    }),
    publishItem: useMutation({
      mutationFn: (itemId: string) => businessExtrasApi.publishItem(workspaceId, itemId),
      onSuccess: invalidate,
    }),
    unpublishItem: useMutation({
      mutationFn: (itemId: string) => businessExtrasApi.unpublishItem(workspaceId, itemId),
      onSuccess: invalidate,
    }),
  };
}
