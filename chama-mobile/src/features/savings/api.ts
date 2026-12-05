import api, { unwrap } from '../../api/client';

export type SavingsGrowthPoint = {
  period: string;
  balance: number;
  deposits: number;
  shared_out: number;
};

export type SavingsMember = {
  membership_id: string;
  name: string;
  role?: string;
  avatar_url?: string | null;
  is_active_member: boolean;
  balance: number;
  recent_deposits_30d: number;
  deposit_count: number;
  last_activity?: string | null;
};

export type SavingsOverview = {
  totals: {
    total_savings: number;
    deposits_30d: number;
    shared_out_total: number;
    active_savers: number;
    deposit_count: number;
  };
  growth: SavingsGrowthPoint[];
  members: SavingsMember[];
};

export type SavingsDepositResult = {
  paymentIntent?: { _id?: string; status?: string };
  stk?: any;
  authorizationUrl?: string | null;
  reference?: string | null;
};

export type PaymentIntentStatus = {
  _id?: string;
  status?: string;
  amount?: number;
  reference?: string;
};

export type WithdrawalRequest = {
  _id: string;
  amount?: number;
  status?: string;
  reason?: string;
  requested_at?: string;
  created_at?: string;
  createdAt?: string;
  contribution_plan_id?: any;
};

export type SavingsActivityItem = {
  id: string;
  amount: number;
  method?: string | null;
  status?: string;
  paid_at?: string | null;
  reference?: string | null;
  failure_reason?: string | null;
};

export type SavingsActivity = {
  items: SavingsActivityItem[];
  totals: { deposited: number; count: number };
};

export const savingsApi = {
  getOverview: async (chamaId: string) => {
    return unwrap<SavingsOverview>(await api.get(`/chamas/${chamaId}/savings-overview`));
  },

  getActivity: async (chamaId: string) => {
    return unwrap<SavingsActivity>(await api.get(`/chamas/${chamaId}/savings/activity`));
  },

  // M-Pesa STK deposit — settles against the member's savings obligation.
  depositMpesa: async (chamaId: string, payload: { amount: number; phoneNumber: string; idempotencyKey?: string }) => {
    return unwrap<SavingsDepositResult>(await api.post(`/chamas/${chamaId}/savings/deposit`, payload));
  },

  // Card (Paystack) deposit — returns an authorization URL to open, then
  // poll getPaymentIntent until the webhook settles the intent.
  depositCard: async (chamaId: string, payload: { amount: number; callbackUrl?: string; idempotencyKey?: string }) => {
    return unwrap<SavingsDepositResult>(await api.post(`/chamas/${chamaId}/savings/deposit`, {
      ...payload,
      provider: 'paystack',
      callbackUrl: payload.callbackUrl || 'chamamobile://payment-return',
    }));
  },

  // Wallet-balance deposit — settles synchronously; the wallet PIN is
  // verified server-side before the balance is debited.
  depositWallet: async (chamaId: string, payload: { amount: number; walletPin: string; idempotencyKey?: string }) => {
    return unwrap<SavingsDepositResult>(await api.post(`/chamas/${chamaId}/savings/deposit`, {
      amount: payload.amount,
      provider: 'wallet',
      walletPin: payload.walletPin,
      idempotencyKey: payload.idempotencyKey,
    }));
  },

  getPaymentIntent: async (chamaId: string, intentId: string) => {
    const res = await api.get(`/chamas/${chamaId}/payment-intents/${intentId}`);
    const data: any = unwrap(res);
    return (data?.paymentIntent || data) as PaymentIntentStatus;
  },

  requestWithdrawal: async (chamaId: string, payload: { contributionPlanId?: string | null; amount: number; reason?: string }) => {
    return unwrap<any>(await api.post(`/chamas/${chamaId}/withdrawals`, payload));
  },

  getMyWithdrawals: async (chamaId: string) => {
    const res = await api.get(`/chamas/${chamaId}/withdrawals/mine`);
    const data: any = unwrap(res);
    return (data?.withdrawals || data || []) as WithdrawalRequest[];
  },
};

// ── Savings share-outs ─────────────────────────────────────────────────

export type ShareoutItem = {
  _id: string;
  member_id?: any;
  amount?: number | string;
  status?: 'pending' | 'paid' | 'cancelled';
  paid_at?: string | null;
  disbursement_method?: string;
};

export type SavingsShareout = {
  _id: string;
  status?: 'draft' | 'pending_approval' | 'approved' | 'completed' | 'cancelled';
  policy_id?: any;
  total_amount?: number | string;
  items?: ShareoutItem[];
  period_label?: string;
  as_of_date?: string;
  createdAt?: string;
  trigger?: string;
};

export type ShareoutPolicy = {
  _id: string;
  name?: string;
  status?: string;
  frequency?: string;
  recipients_rule?: any;
};

export const shareoutApi = {
  listPolicies: async (chamaId: string) => {
    const res = await api.get(`/chamas/${chamaId}/savings-share-policies`);
    const data: any = unwrap(res);
    return (data?.policies || data?.data?.policies || data || []) as ShareoutPolicy[];
  },

  previewShareout: async (chamaId: string, policyId: string) => {
    const res = await api.get(`/chamas/${chamaId}/savings-shareouts/preview`, { params: { policyId } });
    return unwrap<any>(res);
  },

  createPolicy: async (chamaId: string, payload: Record<string, any>) => {
    const res = await api.post(`/chamas/${chamaId}/savings-share-policies`, payload);
    const data: any = unwrap(res);
    return (data?.policy || data?.data?.policy || data) as ShareoutPolicy;
  },

  listShareouts: async (chamaId: string, status?: string) => {
    const res = await api.get(`/chamas/${chamaId}/savings-shareouts`, { params: status ? { status } : {} });
    const data: any = unwrap(res);
    return (data?.shareouts || data?.data?.shareouts || data || []) as SavingsShareout[];
  },

  getShareout: async (chamaId: string, shareoutId: string) => {
    const res = await api.get(`/chamas/${chamaId}/savings-shareouts/${shareoutId}`);
    const data: any = unwrap(res);
    return (data?.shareout || data?.data || data) as SavingsShareout;
  },

  createShareout: async (chamaId: string, payload: { policy_id: string; period_label?: string; as_of_date?: string }) => {
    const res = await api.post(`/chamas/${chamaId}/savings-shareouts`, payload);
    const data: any = unwrap(res);
    return (data?.shareout || data?.data || data) as SavingsShareout;
  },

  approveShareout: async (chamaId: string, shareoutId: string) => {
    const res = await api.patch(`/chamas/${chamaId}/savings-shareouts/${shareoutId}/approve`, {});
    const data: any = unwrap(res);
    return (data?.shareout || data?.data || data) as SavingsShareout;
  },

  payShareoutItem: async (chamaId: string, shareoutId: string, itemId: string, disbursement_method: string) => {
    const res = await api.patch(`/chamas/${chamaId}/savings-shareouts/${shareoutId}/items/${itemId}/pay`, { disbursement_method });
    const data: any = unwrap(res);
    return (data?.shareout || data?.data || data) as SavingsShareout;
  },

  cancelShareout: async (chamaId: string, shareoutId: string) => {
    const res = await api.patch(`/chamas/${chamaId}/savings-shareouts/${shareoutId}/cancel`, {});
    const data: any = unwrap(res);
    return (data?.shareout || data?.data || data) as SavingsShareout;
  },
};
