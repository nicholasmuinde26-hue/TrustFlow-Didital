import api, { unwrap } from '../../api/client';

// Ad-hoc, cause-based contributions inside a chama (emergency, wedding,
// purchase…) — separate from scheduled dues, savings and MGR. Mirrors the
// web's chamaContribution.api.js.

export type ChamaContributionStatus =
  | 'pending_approval'
  | 'active'
  | 'closed'
  | 'payout_pending'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export type ChamaContribution = {
  _id: string;
  title: string;
  purpose?: string;
  description?: string;
  beneficiary_membership_id?: any;
  target_amount?: number | string | null;
  collected_amount?: number | string | null;
  balance?: number | string | null;
  deadline?: string | null;
  status: ChamaContributionStatus;
  created_by?: any;
  account_code?: string;
  contributors_count?: number;
  payments_count?: number;
  my_contributed?: number;
  last_contribution_at?: string | null;
  payout_approval?: {
    _id?: string;
    status?: string;
    approved?: number;
    required?: number;
    signed_by?: string[];
    initiated_by?: string;
  } | null;
  payments?: any[];
  createdAt?: string;
};

const base = (workspaceId: string) => `/chamas/${workspaceId}/chama-contributions`;

export const chamaContributionsApi = {
  list: async (workspaceId: string, status?: string) => {
    const res = unwrap<any>(await api.get(base(workspaceId), {
      params: status ? { status } : undefined,
    }));
    const data = res?.data || res;
    return (Array.isArray(data?.contributions) ? data.contributions : []) as ChamaContribution[];
  },

  get: async (workspaceId: string, contributionId: string) => {
    const res = unwrap<any>(await api.get(`${base(workspaceId)}/${contributionId}`));
    const data = res?.data || res;
    return (data?.contribution || data) as ChamaContribution;
  },

  create: async (workspaceId: string, payload: Record<string, unknown>) => {
    const res = unwrap<any>(await api.post(base(workspaceId), payload));
    return (res?.data?.contribution || res?.contribution || res) as ChamaContribution;
  },

  approve: async (workspaceId: string, contributionId: string) => {
    return unwrap<any>(await api.patch(`${base(workspaceId)}/${contributionId}/approve`));
  },

  reject: async (workspaceId: string, contributionId: string, reason?: string) => {
    return unwrap<any>(await api.patch(`${base(workspaceId)}/${contributionId}/reject`, { reason }));
  },

  contribute: async (workspaceId: string, contributionId: string, amount: number, phoneNumber: string) => {
    const res = unwrap<any>(await api.post(`${base(workspaceId)}/${contributionId}/contribute`, {
      amount,
      phone_number: phoneNumber,
    }));
    const data = res?.data || res;
    return {
      paymentIntentId: data?.intent?._id || data?.paymentIntent?._id || data?.paymentIntentId,
      checkoutRequestId: data?.stk?.CheckoutRequestID || data?.checkoutRequestId,
      customerMessage: data?.stk?.CustomerMessage || data?.customerMessage,
    };
  },

  // Wallet-balance chip-in — settles synchronously, no STK prompt.
  contributeWallet: async (workspaceId: string, contributionId: string, amount: number, walletPin: string) => {
    const res = unwrap<any>(await api.post(`${base(workspaceId)}/${contributionId}/contribute`, {
      amount,
      payment_method: 'wallet',
      wallet_pin: walletPin,
    }));
    const data = res?.data || res;
    return {
      paymentIntentId: data?.paymentIntentId || data?.intent?._id,
      reference: data?.reference,
      status: data?.intent?.status,
    };
  },

  recordCash: async (workspaceId: string, contributionId: string, memberId: string, amount: number) => {
    return unwrap<any>(await api.post(`${base(workspaceId)}/${contributionId}/record-cash`, {
      member_id: memberId,
      amount,
    }));
  },

  closeCollection: async (workspaceId: string, contributionId: string) => {
    return unwrap<any>(await api.patch(`${base(workspaceId)}/${contributionId}/close`));
  },

  proposePayout: async (
    workspaceId: string,
    contributionId: string,
    payload: { disbursement_method: string; phone_number?: string; notes?: string },
  ) => {
    return unwrap<any>(await api.post(`${base(workspaceId)}/${contributionId}/propose-payout`, payload));
  },

  disburse: async (workspaceId: string, contributionId: string) => {
    return unwrap<any>(await api.post(`${base(workspaceId)}/${contributionId}/disburse`));
  },

  cancel: async (workspaceId: string, contributionId: string, reason?: string) => {
    return unwrap<any>(await api.patch(`${base(workspaceId)}/${contributionId}/cancel`, { reason }));
  },

  // Payout approvals use the shared approvals workflow — one official's
  // sign-off is a POST /approvals/:requestId/signoff.
  signPayoutApproval: async (requestId: string, status: 'approved' | 'rejected' = 'approved', comment?: string) => {
    return unwrap<any>(await api.post(`/approvals/${requestId}/signoff`, { status, comment }));
  },
};
