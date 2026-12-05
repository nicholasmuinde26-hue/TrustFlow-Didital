import api, { unwrap } from '../../api/client';

export type Loan = {
  _id: string;
  id?: string;
  amount: number;
  balance?: number;
  outstanding_amount?: number;
  status: string;
  purpose?: string;
  interest_rate?: number;
  duration_months?: number;
  updatedAt?: string;
  createdAt?: string;
  [key: string]: any;
};

export type LoanPortfolio = {
  loans?: Loan[];
  summary?: Record<string, any>;
};

export const loansApi = {
  getMyLoans: async (workspaceId: string) => {
    return unwrap<Loan[]>(await api.get(`/chamas/${workspaceId}/loans/me`));
  },
  requestLoan: async (workspaceId: string, data: { amount: number; purpose: string; duration_months: number; repayment_frequency?: string }) => {
    // Backend Loanapplication.service expects snake_case fields:
    // repayment_period_months (+ optional repayment_frequency, default monthly).
    return unwrap<Loan>(await api.post(`/chamas/${workspaceId}/loans`, {
      amount: data.amount,
      purpose: data.purpose,
      repayment_period_months: data.duration_months,
      repayment_frequency: data.repayment_frequency || 'monthly',
    }));
  },
  // Officials-only loan book — same endpoint the web Leadership Desk uses.
  getPortfolio: async (workspaceId: string) => {
    return unwrap<LoanPortfolio>(await api.get(`/chamas/${workspaceId}/loans/portfolio`));
  },
  getReviewPacket: async (workspaceId: string, loanId: string) => {
    return unwrap<any>(await api.get(`/chamas/${workspaceId}/loans/${loanId}/review`));
  },
  // Optimistic-concurrency decision: versionToken is the loan's
  // updatedAt so two officials can't decide on stale data.
  decideLoan: async (workspaceId: string, loanId: string, decision: 'approved' | 'rejected', comment?: string, versionToken?: string) => {
    return unwrap<any>(await api.post(`/chamas/${workspaceId}/loans/${loanId}/decision`, {
      decision,
      comment,
      versionToken,
    }));
  },
  getLoanHealth: async (workspaceId: string) => {
    return unwrap<any>(await api.get(`/chamas/${workspaceId}/loans/health`));
  },
  // Manual-channel disbursement confirmation (bank/cash) — the treasurer
  // confirms the payout actually left the group account.
  confirmManualDisbursement: async (workspaceId: string, loanId: string, payload: { disbursement_method: 'bank' | 'cash'; external_reference?: string }) => {
    return unwrap<any>(await api.post(`/chamas/${workspaceId}/loans/${loanId}/confirm-disbursement`, payload));
  },
  disburseLoan: async (workspaceId: string, loanId: string) => {
    return unwrap<any>(await api.post(`/chamas/${workspaceId}/loans/${loanId}/disburse`));
  },
  // Member-facing extras — same endpoints the web Loans page uses.
  checkEligibility: async (workspaceId: string, params: { amount: number; purpose?: string; repaymentPeriodMonths?: number }) => {
    return unwrap<any>(await api.get(`/chamas/${workspaceId}/loans/eligibility-check`, { params }));
  },
  getMyGuarantees: async (workspaceId: string) => {
    return unwrap<any[]>(await api.get(`/chamas/${workspaceId}/loans/my-guarantees`));
  },
  respondGuarantee: async (workspaceId: string, loanId: string, decision: 'accepted' | 'declined') => {
    return unwrap<any>(await api.post(`/chamas/${workspaceId}/loans/${loanId}/guarantee-response`, { decision }));
  },
  getRepayments: async (workspaceId: string, loanId: string) => {
    return unwrap<any[]>(await api.get(`/chamas/${workspaceId}/loans/${loanId}/repayments`));
  },
  stkRepay: async (workspaceId: string, loanId: string, payload: { amount: number; phone_number: string }) => {
    return unwrap<any>(await api.post(`/chamas/${workspaceId}/loans/${loanId}/repayments/stk`, payload));
  },
  // Wallet-balance repayment — settles synchronously, no STK prompt.
  walletRepay: async (workspaceId: string, loanId: string, payload: { amount: number; wallet_pin: string }) => {
    return unwrap<any>(await api.post(`/chamas/${workspaceId}/loans/${loanId}/repayments/wallet`, payload));
  },
};
