import api, { unwrap } from '../../api/client';

const base = '/businesses';

export type BusinessSummary = {
  profile: any;
  dashboard: {
    cashIn: string;
    cashOut: string;
    netCash: string;
    availableCash: string;
  };
  accounts: { name: string; channel: string; code: string; account_type: string; balance: string }[];
  recentSales: any[];
  recentTransactions: any[];
  salesChart: { month: string; sales: number; expenses: number }[];
};

export type BusinessTransaction = {
  _id: string;
  type: 'sale' | 'expense';
  direction: 'cash_in' | 'cash_out';
  amount: number | string;
  currency?: string;
  payment_channel?: string;
  status?: string;
  description?: string;
  customer_name?: string;
  customer_phone?: string;
  external_reference?: string;
  receipt?: {
    items?: { item_id?: string; name: string; qty: number; price: number; total: number }[];
    subtotal?: number;
    discount?: number;
    mpesa_prompt_sent?: boolean;
  } | null;
  createdAt?: string;
};

export type BusinessItem = {
  _id: string;
  name: string;
  sku?: string;
  category?: string;
  description?: string;
  icon?: string;
  price?: number;
  online_price?: number | null;
  cost_price?: number;
  quantity?: number;
  reorder_level?: number;
  track_stock?: boolean;
  visible_online?: boolean;
  status?: string;
  marketplace_listed?: boolean;
  publish_error?: { message?: string } | null;
};

export type DirectoryEntry = {
  _id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  contact_person?: string | null;
  total_spent?: string | number;
  total_paid_out?: string | number;
  last_transaction_at?: string;
};

export type CreateItemPayload = {
  name: string;
  sku?: string;
  category?: string;
  description?: string;
  price: number;
  quantity?: number;
  cost_price?: number;
  publish_to_marketplace?: boolean;
};

export type RecordTransactionPayload = {
  amount: number;
  description?: string;
  customerName?: string;
  customerPhone?: string;
  paymentChannel?: string;
  externalReference?: string;
  sendStk?: boolean;
};

export const businessApi = {
  summary: async (businessId: string) => {
    const res = unwrap<any>(await api.get(`${base}/${businessId}/summary`));
    return (res?.data || res) as BusinessSummary;
  },

  sales: async (businessId: string) => {
    const res = unwrap<any>(await api.get(`${base}/${businessId}/sales`));
    const list = Array.isArray(res) ? res : res?.data || [];
    return (Array.isArray(list) ? list : []) as BusinessTransaction[];
  },

  expenses: async (businessId: string) => {
    const res = unwrap<any>(await api.get(`${base}/${businessId}/expenses`));
    const list = Array.isArray(res) ? res : res?.data || [];
    return (Array.isArray(list) ? list : []) as BusinessTransaction[];
  },

  createSale: async (businessId: string, payload: RecordTransactionPayload) => {
    const res = unwrap<any>(await api.post(`${base}/${businessId}/sales`, payload));
    return (res?.data || res) as any;
  },

  createExpense: async (businessId: string, payload: RecordTransactionPayload) => {
    const res = unwrap<any>(await api.post(`${base}/${businessId}/expenses`, payload));
    return (res?.data || res) as any;
  },

  inventory: async (businessId: string) => {
    const res = unwrap<any>(await api.get(`${base}/${businessId}/inventory`));
    const list = Array.isArray(res) ? res : res?.data || [];
    return (Array.isArray(list) ? list : []) as BusinessItem[];
  },

  createItem: async (businessId: string, payload: CreateItemPayload) => {
    const res = unwrap<any>(await api.post(`${base}/${businessId}/inventory`, payload));
    return (res?.data || res) as BusinessItem;
  },

  restockItem: async (businessId: string, itemId: string, addQuantity: number) => {
    const res = unwrap<any>(await api.post(`${base}/${businessId}/inventory/${itemId}/restock`, { add_quantity: addQuantity }));
    return (res?.data || res) as BusinessItem;
  },

  customers: async (businessId: string) => {
    const res = unwrap<any>(await api.get(`${base}/${businessId}/customers`));
    const list = Array.isArray(res) ? res : res?.data || [];
    return (Array.isArray(list) ? list : []) as DirectoryEntry[];
  },

  createCustomer: async (businessId: string, payload: { name: string; phone?: string; email?: string }) => {
    const res = unwrap<any>(await api.post(`${base}/${businessId}/customers`, payload));
    return (res?.data || res) as DirectoryEntry;
  },

  suppliers: async (businessId: string) => {
    const res = unwrap<any>(await api.get(`${base}/${businessId}/suppliers`));
    const list = Array.isArray(res) ? res : res?.data || [];
    return (Array.isArray(list) ? list : []) as DirectoryEntry[];
  },

  createSupplier: async (businessId: string, payload: { name: string; phone?: string; email?: string; contact_person?: string }) => {
    const res = unwrap<any>(await api.post(`${base}/${businessId}/suppliers`, payload));
    return (res?.data || res) as DirectoryEntry;
  },

  posSale: async (
    businessId: string,
    payload: {
      items: { item_id: string; qty: number }[];
      discount?: number;
      payment_channel?: string;
      customer_name?: string;
      customer_phone?: string;
      description?: string;
    }
  ) => {
    const res = unwrap<any>(await api.post(`${base}/${businessId}/pos/sale`, payload));
    return (res?.data || res) as {
      transaction: any;
      receipt_number?: string;
      receipt?: any;
      items?: { item_id: string; name: string; qty: number; price: number; total: number }[];
      subtotal?: number;
      discount?: number;
      total?: number;
      stk?: any;
    };
  },
};

// ── Kitchen, staff, rentals, marketplace publishing ────────────────────

export const businessExtrasApi = {
  // Kitchen — same sale queue as Sales/POS; kitchen_status: queued | ready
  setKitchenStatus: async (businessId: string, transactionId: string, kitchenStatus: 'queued' | 'ready') => {
    const res = unwrap<any>(await api.patch(`${base}/${businessId}/transactions/${transactionId}/kitchen-status`, { kitchen_status: kitchenStatus }));
    return (res?.data || res) as any;
  },

  // Staff
  staff: async (businessId: string) => {
    const res = unwrap<any>(await api.get(`${base}/${businessId}/staff`));
    const list = Array.isArray(res) ? res : res?.data || res?.staff || [];
    return (Array.isArray(list) ? list : []) as any[];
  },
  appointStaff: async (businessId: string, payload: Record<string, any>) => {
    const res = unwrap<any>(await api.post(`${base}/${businessId}/staff`, payload));
    return (res?.data || res) as any;
  },
  revokeStaff: async (businessId: string, staffId: string) => {
    const res = unwrap<any>(await api.delete(`${base}/${businessId}/staff/${staffId}`));
    return (res?.data || res) as any;
  },

  // Rental listings & inquiries
  rentalListings: async (businessId: string) => {
    const res = unwrap<any>(await api.get(`${base}/${businessId}/rental-listings`));
    const list = Array.isArray(res) ? res : res?.data || res?.listings || [];
    return (Array.isArray(list) ? list : []) as any[];
  },
  createRentalListing: async (businessId: string, payload: Record<string, any>) => {
    const res = unwrap<any>(await api.post(`${base}/${businessId}/rental-listings`, payload));
    return (res?.data || res) as any;
  },
  updateRentalListing: async (businessId: string, listingId: string, payload: Record<string, any>) => {
    const res = unwrap<any>(await api.put(`${base}/${businessId}/rental-listings/${listingId}`, payload));
    return (res?.data || res) as any;
  },
  setRentalListingStatus: async (businessId: string, listingId: string, status: string) => {
    const res = unwrap<any>(await api.patch(`${base}/${businessId}/rental-listings/${listingId}/status`, { status }));
    return (res?.data || res) as any;
  },
  deleteRentalListing: async (businessId: string, listingId: string) => {
    const res = unwrap<any>(await api.delete(`${base}/${businessId}/rental-listings/${listingId}`));
    return (res?.data || res) as any;
  },
  rentalInquiries: async (businessId: string) => {
    const res = unwrap<any>(await api.get(`${base}/${businessId}/rental-inquiries`));
    const list = Array.isArray(res) ? res : res?.data || res?.inquiries || [];
    return (Array.isArray(list) ? list : []) as any[];
  },
  setRentalInquiryStatus: async (businessId: string, inquiryId: string, status: string) => {
    const res = unwrap<any>(await api.patch(`${base}/${businessId}/rental-inquiries/${inquiryId}/status`, { status }));
    return (res?.data || res) as any;
  },

  // Marketplace publishing for inventory items
  publishItem: async (businessId: string, itemId: string, payload: Record<string, any> = {}) => {
    const res = unwrap<any>(await api.post(`${base}/${businessId}/inventory/${itemId}/publish`, payload));
    return (res?.data || res) as any;
  },
  unpublishItem: async (businessId: string, itemId: string) => {
    const res = unwrap<any>(await api.post(`${base}/${businessId}/inventory/${itemId}/unpublish`, {}));
    return (res?.data || res) as any;
  },
};
