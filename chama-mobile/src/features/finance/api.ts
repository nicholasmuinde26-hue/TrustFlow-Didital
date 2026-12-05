import api, { unwrap } from '../../api/client';

export type WalletData = {
  member_wallet?: {
    balance: number;
    available_balance: number;
    reserved_balance?: number;
    pin_set?: boolean;
    pin_locked_until?: string | null;
    entries?: any[];
  };
  contributions?: {
    total?: number;
    my_total_contributions?: number;
    my_payment_count?: number;
    payment_count?: number;
    my_recent_activity?: any[];
    recent_activity?: any[];
  };
  savings?: {
    total_balance: number;
    total_available_to_withdraw?: number;
    plans?: {
      plan_id: string;
      plan_name: string;
      balance: number;
      pending_withdrawal?: number;
      available_to_withdraw?: number;
    }[];
  };
  loan?: {
    balance: number;
    outstanding_balance?: number;
    outstanding_total?: number;
    active_loan?: { status?: string } | null;
  };
  withdrawals?: {
    total_pending: number;
    items?: {
      id: string;
      amount: number;
      reason?: string;
      requested_at?: string;
    }[];
  };
  pending_payout?: {
    amount: number;
    status?: string;
  };
  scope?: string;
  entries?: any[];
};

export const financeApi = {
  getWallet: async (workspaceId: string) => {
    return unwrap<WalletData>(await api.get(`/workspaces/${workspaceId}/finance/wallet`));
  },
  setWalletPin: async (workspaceId: string, pin: string) => {
    return unwrap<any>(await api.post(`/workspaces/${workspaceId}/finance/wallet/pin`, { pin }));
  },
  changeWalletPin: async (workspaceId: string, currentPin: string, newPin: string) => {
    return unwrap<any>(await api.patch(`/workspaces/${workspaceId}/finance/wallet/pin`, { currentPin, newPin }));
  },
  depositWallet: async (workspaceId: string, payload: { amount: number; pin?: string; phoneNumber?: string; provider?: string; callbackUrl?: string }) => {
    return unwrap<any>(await api.post(`/workspaces/${workspaceId}/finance/wallet/deposit`, payload));
  },
  getMySummary: async (workspaceId: string) => {
    return unwrap<any>(await api.get(`/workspaces/${workspaceId}/finance/summary/me`));
  },

  // ── Official books ──────────────────────────────────────────────────
  getLedger: async (workspaceId: string, params: { scope?: string; accountId?: string; dateFrom?: string; dateTo?: string } = {}) => {
    return unwrap<any[]>(await api.get(`/workspaces/${workspaceId}/finance/ledger`, { params }));
  },

  getTransactions: async (workspaceId: string, params: { view?: 'mine' | 'chama'; scope?: string } = {}) => {
    const res = await api.get(`/workspaces/${workspaceId}/finance/transactions`, { params });
    const data: any = unwrap(res);
    return {
      transactions: (data?.data || data || []) as any[],
      meta: data?.meta || res?.data?.meta || {},
    };
  },

  // ── Record a member's obligation payment (officials, cash/bank) ────
  getContributionPlans: async (workspaceId: string, ownerType: string) => {
    const res = await api.get('/contribution-plans', {
      params: { owner_id: workspaceId, owner_type: ownerType, status: 'active' },
    });
    const data: any = unwrap(res);
    return (data?.plans || data?.data?.plans || []) as any[];
  },

  getContributionObligations: async (planId: string, workspaceId: string, ownerType: string, participantId?: string, status = 'pending,partially_paid,overdue') => {
    const res = await api.get(`/contribution-plans/${planId}/obligations`, {
      params: { owner_id: workspaceId, owner_type: ownerType, status: status || undefined, participant_id: participantId || undefined },
    });
    const data: any = unwrap(res);
    return (data?.obligations || data?.data?.obligations || []) as any[];
  },

  recordContribution: async (payload: { workspaceId: string; obligationId: string; amount: number; paymentMethod: string }) => {
    return unwrap<any>(await api.post('/contributions', payload));
  },
};

// ── Bank accounts, reconciliation, adjustments ─────────────────────────

export const financeOpsApi = {
  // Bank accounts
  bankAccounts: async (workspaceId: string) => {
    const res = await api.get(`/workspaces/${workspaceId}/finance/bank-accounts`);
    const data: any = unwrap(res);
    return (data?.data || data?.bankAccounts || data || []) as any[];
  },
  createBankAccount: async (workspaceId: string, payload: Record<string, any>) => {
    const res = await api.post(`/workspaces/${workspaceId}/finance/bank-accounts`, payload);
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },
  updateBankAccount: async (workspaceId: string, bankAccountId: string, payload: Record<string, any>) => {
    const res = await api.patch(`/workspaces/${workspaceId}/finance/bank-accounts/${bankAccountId}`, payload);
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },
  deactivateBankAccount: async (workspaceId: string, bankAccountId: string) => {
    const res = await api.delete(`/workspaces/${workspaceId}/finance/bank-accounts/${bankAccountId}`);
    return unwrap<any>(res);
  },

  // Financial accounts (for adjustment debit/credit pickers)
  accounts: async (workspaceId: string) => {
    const res = await api.get(`/workspaces/${workspaceId}/finance/accounts`);
    const data: any = unwrap(res);
    return (data?.data || data?.accounts || data || []) as any[];
  },

  // Adjustments
  adjustments: async (workspaceId: string, params: Record<string, string> = {}) => {
    const res = await api.get(`/workspaces/${workspaceId}/finance/adjustments`, { params });
    const data: any = unwrap(res);
    return (data?.data || data?.adjustments || data || []) as any[];
  },
  requestAdjustment: async (workspaceId: string, payload: Record<string, any>) => {
    const res = await api.post(`/workspaces/${workspaceId}/finance/adjustments`, payload);
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },
  decideAdjustment: async (workspaceId: string, adjustmentId: string, payload: { decision: string; comment?: string }) => {
    const res = await api.post(`/workspaces/${workspaceId}/finance/adjustments/${adjustmentId}/decide`, payload);
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },
  cancelAdjustment: async (workspaceId: string, adjustmentId: string, reason = '') => {
    const res = await api.post(`/workspaces/${workspaceId}/finance/adjustments/${adjustmentId}/cancel`, { reason });
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },

  // Reconciliation sessions
  reconciliationSessions: async (workspaceId: string, params: Record<string, string> = {}) => {
    const res = await api.get(`/workspaces/${workspaceId}/finance/reconciliation/sessions`, { params });
    const data: any = unwrap(res);
    return (data?.data || data?.sessions || data || []) as any[];
  },
  reconciliationSession: async (workspaceId: string, sessionId: string) => {
    const res = await api.get(`/workspaces/${workspaceId}/finance/reconciliation/sessions/${sessionId}`);
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },
  createReconciliationSession: async (workspaceId: string, payload: Record<string, any>) => {
    const res = await api.post(`/workspaces/${workspaceId}/finance/reconciliation/sessions`, payload);
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },
  addReconciliationLines: async (workspaceId: string, sessionId: string, lines: Record<string, any>[]) => {
    const res = await api.post(`/workspaces/${workspaceId}/finance/reconciliation/sessions/${sessionId}/lines`, { lines });
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },
  autoMatchReconciliation: async (workspaceId: string, sessionId: string) => {
    const res = await api.post(`/workspaces/${workspaceId}/finance/reconciliation/sessions/${sessionId}/auto-match`, {});
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },
  ignoreReconciliationLine: async (workspaceId: string, sessionId: string, lineId: string) => {
    const res = await api.post(`/workspaces/${workspaceId}/finance/reconciliation/sessions/${sessionId}/lines/${lineId}/ignore`, {});
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },
  unmatchReconciliationLine: async (workspaceId: string, sessionId: string, lineId: string) => {
    const res = await api.post(`/workspaces/${workspaceId}/finance/reconciliation/sessions/${sessionId}/lines/${lineId}/unmatch`, {});
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },
  completeReconciliationSession: async (workspaceId: string, sessionId: string, force = false) => {
    const res = await api.post(`/workspaces/${workspaceId}/finance/reconciliation/sessions/${sessionId}/complete`, { force });
    const data: any = unwrap(res);
    return (data?.data || data) as any;
  },
};
