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
  getStatements: async (workspaceId: string) => {
    return unwrap<any>(await api.get(`/workspaces/${workspaceId}/finance/statements`));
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
};
