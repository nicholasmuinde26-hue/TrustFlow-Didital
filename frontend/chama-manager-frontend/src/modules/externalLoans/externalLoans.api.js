import api from "@/app/services/api";

const unwrap = (response) => response.data?.data;
const chamaBase = (chamaId) => `/chamas/${chamaId}/external-loans`;
const adminBase = "/admin/external-loans";

const externalLoansApi = {
  chama: {
    async list(chamaId) { return unwrap(await api.get(chamaBase(chamaId))); },
    async catalog(chamaId) { return unwrap(await api.get(`${chamaBase(chamaId)}/catalog`)); },
    async report(chamaId) { return unwrap(await api.get(`${chamaBase(chamaId)}/reports/summary`)); },
    async policy(chamaId) { return unwrap(await api.get(`${chamaBase(chamaId)}/member-policy`)); },
    async updatePolicy(chamaId, payload) { return unwrap(await api.put(`${chamaBase(chamaId)}/member-policy`, payload)); },
    async apply(chamaId, payload) { return unwrap(await api.post(chamaBase(chamaId), payload)); },
    async repay(chamaId, requestId, payload) { return unwrap(await api.post(`${chamaBase(chamaId)}/${requestId}/repayments`, payload)); },
    async assessments(chamaId, requestId) { return unwrap(await api.get(`${chamaBase(chamaId)}/${requestId}/member-assessments`)); },
    async assessMember(chamaId, requestId, membershipId, payload) { return unwrap(await api.post(`${chamaBase(chamaId)}/${requestId}/members/${membershipId}/assessments`, payload)); },
    async approveMember(chamaId, requestId, assessmentId, payload) { return unwrap(await api.post(`${chamaBase(chamaId)}/${requestId}/assessments/${assessmentId}/approve`, payload)); },
    async bulkApproveMembers(chamaId, requestId, assessments) { return unwrap(await api.post(`${chamaBase(chamaId)}/${requestId}/assessments/bulk-approve`, { assessments })); },
    async memberDisbursements(chamaId) { return unwrap(await api.get(`${chamaBase(chamaId)}/member-disbursements`)); },
    async itemRegistry(chamaId, params = {}) { return unwrap(await api.get(`${chamaBase(chamaId)}/item-registry`, { params })); },
    async handover(chamaId, disbursementId, payload) { return unwrap(await api.post(`${chamaBase(chamaId)}/member-disbursements/${disbursementId}/handover`, payload)); },
    async insurance(chamaId, disbursementId, payload) { return unwrap(await api.put(`${chamaBase(chamaId)}/member-disbursements/${disbursementId}/insurance`, payload)); },
  },
  admin: {
    async queue(status = "pending") { return unwrap(await api.get(adminBase, { params: { status } })); },
    async request(requestId) { return unwrap(await api.get(`${adminBase}/${requestId}`)); },
    async assess(requestId) { return unwrap(await api.post(`${adminBase}/${requestId}/assessment`)); },
    async assessments(requestId) { return unwrap(await api.get(`${adminBase}/${requestId}/assessments`)); },
    async decide(requestId, decision, payload) { return unwrap(await api.post(`${adminBase}/${requestId}/${decision}`, payload)); },
    async disburse(requestId, payload) { return unwrap(await api.post(`${adminBase}/${requestId}/disbursement`, payload)); },
    async portfolio() { return unwrap(await api.get(`${adminBase}/reports/portfolio`)); },
    async aging() { return unwrap(await api.get(`${adminBase}/reports/aging`)); },
    async itemRegistry(params = {}) { return unwrap(await api.get(`${adminBase}/item-registry`, { params })); },
    async catalog() { return unwrap(await api.get(`${adminBase}/catalog`)); },
    async updateListing(listingId, payload) { return unwrap(await api.put(`${adminBase}/catalog/${listingId}`, payload)); },
  },
};

export default externalLoansApi;
