import loansApi from '../api/loans.api';

const data = async (request) => (await request).data.data;
const loanService = {
  getDashboard: async (chamaId, { includePortfolio = false } = {}) => {
    const [summary, loans] = await Promise.all([data(loansApi.summary(chamaId)), data(loansApi.mine(chamaId))]);
    let portfolio = null;
    // /loans/portfolio is officials-only — members get a 403, so only
    // fetch it when the caller is allowed to see the loan book.
    if (includePortfolio) {
      try { portfolio = await data(loansApi.portfolio(chamaId)); } catch { /* portfolio is official-only */ }
    }
    return { summary, loans: loans || [], portfolio };
  },
  getPolicy: (chamaId) => data(loansApi.policy(chamaId)),
  updatePolicy: (chamaId, payload) => data(loansApi.updatePolicy(chamaId, payload)),
  getRepayments: (chamaId, loanId) => data(loansApi.repayments(chamaId, loanId)),
  checkEligibility: (chamaId, params) => data(loansApi.checkEligibility(chamaId, params)),
  getMyGuarantees: (chamaId) => data(loansApi.myGuarantees(chamaId)),
  apply: (chamaId, payload) => data(loansApi.apply(chamaId, payload)),
  respondToGuarantee: (chamaId, loanId, decision) => data(loansApi.respondGuarantee(chamaId, loanId, decision)),
  decide: (chamaId, loanId, decision, comment, versionToken) => data(loansApi.decide(chamaId, loanId, decision, comment, versionToken)),
  initiateDisbursement: (chamaId, loanId) => data(loansApi.disburse(chamaId, loanId)),
  confirmDisbursement: (chamaId, loanId, payload) => data(loansApi.confirmDisbursement(chamaId, loanId, payload)),
  startMpesaRepayment: (chamaId, loanId, payload) => data(loansApi.payByMpesa(chamaId, loanId, payload)),
  repayWithWallet: (chamaId, loanId, payload) => data(loansApi.payByWallet(chamaId, loanId, payload)),
};
export default loanService;
