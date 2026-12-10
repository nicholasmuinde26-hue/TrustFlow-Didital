import * as service from './externalLoans.service.js';
import * as memberService from './memberDisbursement.service.js';
import * as catalogService from './externalLoanCatalog.service.js';
import * as reportingService from './externalLoanReporting.service.js';
import * as itemRegistry from './externalLoanItemRegistry.service.js';

const send = (handler, status = 200) => async (req, res, next) => {
  try {
    const data = await handler(req);
    res.status(status).json({ success: true, data });
  } catch (error) { next(error); }
};

export const createRequest = send((req) => service.createRequest({ chamaId: req.params.chamaId, userId: req.user._id, body: req.body }), 201);
export const listForChama = send((req) => service.listForChama(req.params.chamaId));
export const getForChama = send((req) => service.getRequest(req.params.requestId, req.params.chamaId));
export const listQueue = send((req) => service.listQueue(req.query.status || 'pending'));
export const getForAdmin = send((req) => service.getRequest(req.params.requestId));
export const decideRequest = send((req) => service.decideRequest({ requestId: req.params.requestId, userId: req.user._id, decision: req.params.decision, body: req.body }));
export const recordDisbursement = send((req) => service.recordDisbursement({ requestId: req.params.requestId, userId: req.user._id, body: req.body }));
export const recordRepayment = send((req) => service.recordRepayment({ requestId: req.params.requestId, userId: req.user._id, body: req.body }));
export const getMemberPolicy = send((req) => memberService.getPolicy(req.params.chamaId));
export const updateMemberPolicy = send((req) => memberService.updatePolicy(req.params.chamaId, req.body, req.user._id));
export const assessMember = send((req) => memberService.assessMember({ chamaId: req.params.chamaId, externalLoanId: req.params.requestId, membershipId: req.params.membershipId, userId: req.user._id, body: req.body }), 201);
export const listAssessments = send((req) => memberService.listAssessments(req.params.chamaId, req.params.requestId));
export const approveMemberDisbursement = send((req) => memberService.approveMemberDisbursement({ chamaId: req.params.chamaId, externalLoanId: req.params.requestId, assessmentId: req.params.assessmentId, userId: req.user._id, body: req.body }), 201);
export const bulkApproveMemberDisbursements = send((req) => memberService.bulkApproveMemberDisbursements({ chamaId: req.params.chamaId, externalLoanId: req.params.requestId, userId: req.user._id, body: req.body }), 201);
export const handoverMemberDisbursement = send((req) => memberService.recordHandover({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, userId: req.user._id, body: req.body }));
export const confirmMemberReceipt = send((req) => memberService.confirmMemberReceipt({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, membershipId: req.membership._id, userId: req.user._id, body: req.body }));
export const resolveMemberReceiptDispute = send((req) => memberService.resolveMemberReceiptDispute({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, userId: req.user._id, body: req.body }));
export const updateItemInsurance = send((req) => memberService.updateItemInsurance({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, userId: req.user._id, body: req.body }));
export const recordPhysicalInventoryCheck = send((req) => memberService.recordPhysicalInventoryCheck({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, userId: req.user._id, body: req.body }), 201);
export const listPhysicalInventoryChecks = send((req) => memberService.listPhysicalInventoryChecks({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId }));
export const listMemberDisbursements = send((req) => memberService.listMemberDisbursements(req.params.chamaId));
export const listMyDisbursements = send((req) => memberService.listMemberDisbursements(req.params.chamaId, req.membership._id));
export const recordMemberRepayment = send((req) => memberService.recordMemberRepayment({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, userId: req.user._id, body: req.body }));
export const listEligibleCatalog = send((req) => catalogService.listEligibleItems({ category: req.query.category, search: req.query.search, limit: req.query.limit }));
export const listManageableCatalog = send((req) => catalogService.listEligibleItems({ category: req.query.category, search: req.query.search, limit: req.query.limit, includeIneligible: true }));
export const configureCatalogListing = send((req) => catalogService.configureListing({ listingId: req.params.listingId, userId: req.user._id, body: req.body }));
export const walletMemberRepayment = send((req) => memberService.initiateMemberWalletRepayment({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, membershipId: req.membership._id, userId: req.user._id, body: req.body }));
export const updateSweepAuthorization = send((req) => memberService.updateSweepAuthorization({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, membershipId: req.membership._id, userId: req.user._id, body: req.body }));
export const updateContributionOffsetAuthorization = send((req) => memberService.updateContributionOffsetAuthorization({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, membershipId: req.membership._id, userId: req.user._id, body: req.body }));
export const requestDifficultySupport = send((req) => memberService.requestDifficultySupport({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, membershipId: req.membership._id, userId: req.user._id, reason: req.body.reason }));
export const requestRestructuring = send((req) => memberService.requestRestructuring({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, membershipId: req.membership._id, userId: req.user._id, body: req.body }), 201);
export const decideRestructuring = send((req) => memberService.decideRestructuring({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, userId: req.user._id, body: { ...req.body, requestId: req.params.requestId } }));
export const updateCollateralRecovery = send((req) => memberService.updateCollateralRecovery({ chamaId: req.params.chamaId, disbursementId: req.params.disbursementId, userId: req.user._id, body: req.body }));
export const assessChamaRisk = send((req) => reportingService.assessChamaRisk({ externalLoanId: req.params.requestId, assessedBy: req.user._id }), 201);
export const getRequestAssessments = send((req) => reportingService.listRequestAssessments(req.params.requestId));
export const getPortfolioReport = send(() => reportingService.getPortfolioReport());
export const getAgingReport = send(() => reportingService.getAgingReport());
export const getChamaReport = send((req) => reportingService.getChamaReport(req.params.chamaId));
export const getMyLoanSummary = send((req) => reportingService.getMyLoanSummary({ chamaId: req.params.chamaId, membershipId: req.membership._id }));
export const getAllocationReconciliation = send((req) => reportingService.getAllocationReconciliation(req.params.requestId, req.params.chamaId || null));
export const listChamaItemRegistry = send((req) => itemRegistry.listRegistry({ chamaId: req.params.chamaId, currentLocation: req.query.location || null, externalLoanId: req.query.externalLoanId || null }));
export const listAdminItemRegistry = send((req) => itemRegistry.listRegistry({ currentLocation: req.query.location || null, externalLoanId: req.query.externalLoanId || null, chamaId: req.query.chamaId || null }));
