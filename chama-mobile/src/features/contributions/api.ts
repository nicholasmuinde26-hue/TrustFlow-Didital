import api, { unwrap } from '../../api/client';

export type ContributionPlan = {
  _id: string;
  id?: string;
  name: string;
  expected_amount: number;
  amount?: number;
  interval?: string;
  frequency?: string;
  contribution_type?: 'fixed' | 'free_will' | 'target' | 'merry_go_round' | string;
  behavior?: string | null;
  system_key?: string | null;
  template_key?: string | null;
  schedule?: { category?: string };
  start_date?: string;
  status: string;
};

export type Obligation = {
  _id: string;
  id?: string;
  plan_id?: string;
  participant_id?: string;
  expected_amount: number;
  paid_amount: number;
  due_date?: string;
  status: string;
};

export type OwedItem = {
  obligation_id: string;
  plan_id: string;
  id?: string;
  name: string;
  description?: string;
  purpose?: string;
  behavior?: string;
  behavior_label?: string;
  contribution_type?: string;
  frequency?: string;
  period_key?: string | null;
  due_date?: string | null;
  expected: number;
  paid: number;
  outstanding: number;
  status: string;
  state: 'pending' | 'partial' | 'overdue' | 'waived' | 'paid' | string;
  bucket: 'due' | 'overdue' | 'under_dispute' | 'upcoming';
  dispute?: {
    id: string;
    status: string;
    reason?: string;
    resolution_note?: string | null;
    resolved_at?: string | null;
    raised_at?: string;
  } | null;
  payment_count?: number;
  last_payment?: { amount: number; method?: string; paid_at?: string; reference?: string } | null;
  last_rule_change?: { at: string; fields: string[] } | null;
};

export type OwedView = {
  generated_at: string;
  totals: {
    outstanding: number;
    due_now: number;
    due: number;
    overdue: number;
    upcoming: number;
    under_dispute: number;
    settled: number;
    waived: number;
  };
  buckets: {
    due: OwedItem[];
    overdue: OwedItem[];
    under_dispute: OwedItem[];
    upcoming: OwedItem[];
  };
  forecast?: {
    horizon_periods: number;
    total: number;
    items: {
      plan_id: string;
      name: string;
      purpose?: string;
      period_key?: string | null;
      period_label?: string;
      due_date?: string | null;
      amount: number;
      is_estimate: boolean;
    }[];
  };
  recent_payments: {
    obligation_id: string;
    plan_name: string;
    amount: number;
    method?: string;
    reference?: string;
    paid_at: string;
  }[];
};

export const contributionsApi = {
  getPlans: async (workspaceId: string, ownerType: string) => {
    return unwrap<ContributionPlan[]>(
      await api.get('/contribution-plans', {
        params: { owner_id: workspaceId, owner_type: ownerType, status: 'active' },
      })
    );
  },

  getObligations: async (planId: string, workspaceId: string, ownerType: string, participantId: string) => {
    return unwrap<Obligation[]>(
      await api.get(`/contribution-plans/${planId}/obligations`, {
        params: {
          owner_id: workspaceId,
          owner_type: ownerType,
          participant_id: participantId,
          status: 'pending,partially_paid,overdue',
        },
      })
    );
  },

  triggerStkPush: async (payload: {
    chamaId: string;
    obligationId: string;
    amount: number;
    phoneNumber: string;
    accountReference: string;
    transactionDescription: string;
    idempotencyKey: string;
  }) => {
    return unwrap<any>(
      await api.post('/mpesa/contributions/stk-push', {
        ...payload,
        productType: 'contribution',
      })
    );
  },

  /** Raise a dispute on one of the member's own obligations (chama workspaces). */
  raiseObligationDispute: async (
    workspaceId: string,
    obligationId: string,
    payload: { reason: string; details?: string }
  ) => {
    return unwrap<any>(
      await api.post(`/workspaces/${workspaceId}/obligations/${obligationId}/disputes`, payload)
    );
  },

  /** Aggregated "what I owe" across every plan - chama workspaces only. */
  getOwed: async (workspaceId: string) => {
    return unwrap<OwedView>(
      await api.get(`/chamas/${workspaceId}/contribution-calendar/me/owed`)
    );
  },

  getPaymentIntent: async (workspaceId: string, paymentIntentId: string, ownerType: string) => {
    const path = ownerType === 'ContributionGroup'
      ? `/mpesa/payment-intents/${paymentIntentId}`
      : `/chamas/${workspaceId}/payment-intents/${paymentIntentId}`;
    return unwrap<any>(await api.get(path));
  },

  /** Card (Paystack) contribution payment — POST /contributions/ with
   *  paymentMethod CARD. Returns providerResponse.authorizationUrl +
   *  paymentIntentId; settlement credits obligations via the allocation
   *  pipeline exactly like an M-Pesa payment. */
  payByCard: async (payload: { obligationId?: string; planId?: string; amount: number; callbackUrl?: string }) => {
    return unwrap<any>(await api.post('/contributions/', {
      ...payload,
      paymentMethod: 'CARD',
      callbackUrl: payload.callbackUrl || 'chamamobile://payment-return',
    }));
  },

  /** Pay from the member's wallet balance — POST /contributions/ with
   *  paymentMethod WALLET. Settles synchronously through the same allocation
   *  pipeline as M-Pesa/card; the wallet PIN is verified server-side. */
  payFromWallet: async (payload: { obligationId?: string; planId?: string; amount: number; walletPin: string; membershipId?: string }) => {
    return unwrap<any>(await api.post('/contributions/', {
      ...payload,
      paymentMethod: 'WALLET',
    }));
  },

  /** Poll a contribution payment intent until it settles. */
  getPaymentStatus: async (paymentIntentId: string) => {
    return unwrap<any>(await api.get(`/contributions/payments/${paymentIntentId}/status`));
  },
};
