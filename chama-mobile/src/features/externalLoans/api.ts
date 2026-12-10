import api, { unwrap } from '../../api/client';

export const externalLoansApi = {
  apply: async (chamaId: string, payload: any) =>
    unwrap<any>(await api.post(`/chamas/${chamaId}/external-loans`, payload)),
  getCatalog: async (chamaId: string) =>
    unwrap<any[]>(await api.get(`/chamas/${chamaId}/external-loans/catalog`)),
  getMySummary: async (chamaId: string) =>
    unwrap<any>(await api.get(`/chamas/${chamaId}/external-loans/me/summary`)),
  getChamaReport: async (chamaId: string) =>
    unwrap<any>(await api.get(`/chamas/${chamaId}/external-loans/reports/summary`)),
  walletRepay: async (chamaId: string, disbursementId: string, payload: { amount: number; walletPin: string }) =>
    unwrap<any>(await api.post(`/chamas/${chamaId}/external-loans/member-disbursements/${disbursementId}/wallet-repayments`, payload)),
  updateContributionOffsetAuthorization: async (chamaId: string, disbursementId: string, payload: { enabled: boolean; maxPerContribution?: number }) =>
    unwrap<any>(await api.put(`/chamas/${chamaId}/external-loans/member-disbursements/${disbursementId}/contribution-offset-authorization`, payload)),
  confirmReceipt: async (chamaId: string, disbursementId: string, payload: { serialNumbers: string[] }) =>
    unwrap<any>(await api.post(`/chamas/${chamaId}/external-loans/member-disbursements/${disbursementId}/confirm-receipt`, payload)),
  updateInsurance: async (chamaId: string, disbursementId: string, payload: { provider: string; policyNumber: string; coverageAmount: number; expiresAt: string }) =>
    unwrap<any>(await api.put(`/chamas/${chamaId}/external-loans/member-disbursements/${disbursementId}/insurance`, payload)),
  recordInventoryCheck: async (chamaId: string, disbursementId: string, payload: { units: any[]; notes?: string }) =>
    unwrap<any>(await api.post(`/chamas/${chamaId}/external-loans/member-disbursements/${disbursementId}/inventory-checks`, payload)),
  requestRestructuring: async (chamaId: string, disbursementId: string, payload: { proposedDurationMonths: number; reason: string }) =>
    unwrap<any>(await api.post(`/chamas/${chamaId}/external-loans/member-disbursements/${disbursementId}/restructuring-requests`, payload)),
  requestDifficultySupport: async (chamaId: string, disbursementId: string, reason: string) =>
    unwrap<any>(await api.post(`/chamas/${chamaId}/external-loans/member-disbursements/${disbursementId}/difficulty`, { reason })),
};
