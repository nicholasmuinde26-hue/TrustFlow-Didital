import api from '@/app/services/api';

const base = (chamaId) => `/chamas/${chamaId}/loans`;
export default {
  summary: (chamaId) => api.get(`${base(chamaId)}/me/summary`),
  mine: (chamaId) => api.get(`${base(chamaId)}/me`),
  checkEligibility: (chamaId, params) => api.get(`${base(chamaId)}/eligibility-check`, { params }),
  myGuarantees: (chamaId) => api.get(`${base(chamaId)}/my-guarantees`),
  policy: (chamaId) => api.get(`${base(chamaId)}/policy`),
  updatePolicy: (chamaId, payload) => api.patch(`${base(chamaId)}/policy`, payload),
  apply: (chamaId, payload) => api.post(base(chamaId), payload),
  loan: (chamaId, loanId) => api.get(`${base(chamaId)}/${loanId}`),
  respondGuarantee: (chamaId, loanId, decision) => api.post(`${base(chamaId)}/${loanId}/guarantee-response`, { decision }),
  repayments: (chamaId, loanId) => api.get(`${base(chamaId)}/${loanId}/repayments`),
  payByMpesa: (chamaId, loanId, payload) => api.post(`${base(chamaId)}/${loanId}/repayments/stk`, payload),
  payByWallet: (chamaId, loanId, payload) => api.post(`${base(chamaId)}/${loanId}/repayments/wallet`, payload),
  portfolio: (chamaId) => api.get(`${base(chamaId)}/portfolio`),
  review: (chamaId, loanId) => api.get(`${base(chamaId)}/${loanId}/review`),
  decide: (chamaId, loanId, decision, comment, versionToken) => api.post(`${base(chamaId)}/${loanId}/decision`, { decision, comment, versionToken }),
  disburse: (chamaId, loanId) => api.post(`${base(chamaId)}/${loanId}/disburse`),
  confirmDisbursement: (chamaId, loanId, payload) => api.post(`${base(chamaId)}/${loanId}/confirm-disbursement`, payload),
};
