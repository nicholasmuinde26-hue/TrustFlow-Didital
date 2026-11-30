import api, { unwrap } from '../../api/client';

// Leadership Desk API — every call here runs behind the desk PIN session
// (X-Leadership-Token attached by the axios client). Mutations that the
// backend marks high-risk will additionally trigger the step-up PIN modal
// via the leadershipBridge interceptor.

const cal = (chamaId: string) => `/chamas/${chamaId}/contribution-calendar`;
const wsDisputes = (workspaceId: string) => `/workspaces/${workspaceId}`;

export const leadershipApi = {
  // ── Contribution calendar oversight ──────────────────────────────
  getCalendarOverview: async (chamaId: string, yearId?: string | null) =>
    unwrap<any>(await api.get(`${cal(chamaId)}/overview`, { params: { year: yearId || undefined } })),

  getCalendarDashboard: async (chamaId: string, yearId?: string | null) =>
    unwrap<any>(await api.get(`${cal(chamaId)}/dashboard`, { params: { year: yearId || undefined } })),

  getMemberContributions: async (chamaId: string, params: Record<string, any> = {}) =>
    unwrap<any>(await api.get(`${cal(chamaId)}/members`, { params })),

  getPlanGrid: async (chamaId: string, planId: string, yearId?: string | null) =>
    unwrap<any>(await api.get(`${cal(chamaId)}/plans/${planId}/grid`, { params: { year: yearId || undefined } })),

  getObligationsReport: async (chamaId: string, params: Record<string, any> = {}) =>
    unwrap<any>(await api.get(`${cal(chamaId)}/report`, { params })),

  listTemplates: async (chamaId: string) =>
    unwrap<any>(await api.get(`${cal(chamaId)}/templates`)),

  createPlan: async (chamaId: string, payload: any) =>
    unwrap<any>(await api.post(`${cal(chamaId)}/plans`, payload)),

  updatePlanDetails: async (chamaId: string, planId: string, payload: any) =>
    unwrap<any>(await api.patch(`${cal(chamaId)}/plans/${planId}/details`, payload)),

  // Schedule/timing fields (due day, grace, months, category) live on the
  // contribution-plans router, separate from the calendar details route.
  configurePlanSchedule: async (chamaId: string, planId: string, payload: any) =>
    unwrap<any>(await api.patch(`/contribution-plans/${planId}/configure-schedule`, payload)),

  previewPlan: async (chamaId: string, planId: string, payload: any = {}) =>
    unwrap<any>(await api.post(`${cal(chamaId)}/plans/${planId}/preview`, payload)),

  requestPlanChange: async (chamaId: string, planId: string, payload: any) =>
    unwrap<any>(await api.post(`${cal(chamaId)}/plans/${planId}/change-request`, payload)),

  pausePlan: async (chamaId: string, planId: string, reason?: string) =>
    unwrap<any>(await api.patch(`${cal(chamaId)}/plans/${planId}/pause`, { reason })),

  resumePlan: async (chamaId: string, planId: string) =>
    unwrap<any>(await api.patch(`${cal(chamaId)}/plans/${planId}/resume`)),

  archivePlan: async (chamaId: string, planId: string, reason?: string) =>
    unwrap<any>(await api.patch(`${cal(chamaId)}/plans/${planId}/archive`, { reason })),

  restorePlan: async (chamaId: string, planId: string) =>
    unwrap<any>(await api.patch(`${cal(chamaId)}/plans/${planId}/restore`)),

  runCalendarNow: async (chamaId: string) =>
    unwrap<any>(await api.post(`${cal(chamaId)}/run`)),

  // ── Obligation disputes ──────────────────────────────────────────
  listObligationDisputes: async (workspaceId: string, params: Record<string, any> = {}) => {
    const res = unwrap<any>(await api.get(`${wsDisputes(workspaceId)}/disputes`, { params }));
    const list = res?.disputes || res?.data?.disputes || (Array.isArray(res) ? res : []);
    return { disputes: Array.isArray(list) ? list : [], ...res };
  },

  resolveObligationDispute: async (
    workspaceId: string,
    disputeId: string,
    payload: { outcome: 'upheld' | 'adjusted' | 'waived'; adjustedAmount?: number; resolutionNote: string }
  ) => unwrap<any>(await api.post(`${wsDisputes(workspaceId)}/disputes/${disputeId}/resolve`, payload)),

  // ── Fines ────────────────────────────────────────────────────────
  listFines: async (workspaceId: string) =>
    unwrap<any>(await api.get(`${wsDisputes(workspaceId)}/fines`)),

  createFine: async (workspaceId: string, payload: any) =>
    unwrap<any>(await api.post(`${wsDisputes(workspaceId)}/fines`, payload)),

  remindFine: async (workspaceId: string, fineId: string) =>
    unwrap<any>(await api.post(`${wsDisputes(workspaceId)}/fines/${fineId}/remind`)),

  listFineShareouts: async (chamaId: string) =>
    unwrap<any>(await api.get(`/chamas/${chamaId}/fine-shareouts`)),

  createFineShareout: async (chamaId: string, payload: any) =>
    unwrap<any>(await api.post(`/chamas/${chamaId}/fine-shareouts`, payload)),

  approveFineShareout: async (chamaId: string, shareoutId: string) =>
    unwrap<any>(await api.patch(`/chamas/${chamaId}/fine-shareouts/${shareoutId}/approve`)),

  payFineShareoutItem: async (chamaId: string, shareoutId: string, itemId: string, method: string) =>
    unwrap<any>(await api.patch(`/chamas/${chamaId}/fine-shareouts/${shareoutId}/items/${itemId}/pay`, { method })),

  cancelFineShareout: async (chamaId: string, shareoutId: string) =>
    unwrap<any>(await api.patch(`/chamas/${chamaId}/fine-shareouts/${shareoutId}/cancel`)),

  listPenaltyWaivers: async (chamaId: string) =>
    unwrap<any>(await api.get(`/burial-chama/chama/${chamaId}/penalty-waivers`)),

  // Backend validates `status` ('approved'|'rejected'), not `decision`.
  approvePenaltyWaiver: async (waiverId: string, payload: { status: 'approved' | 'rejected'; rejection_reason?: string }) =>
    unwrap<any>(await api.put(`/burial-chama/penalty-waivers/${waiverId}/approve`, payload)),

  // ── Approvals (sign-off requests) ────────────────────────────────
  getApprovalRequests: async (chamaId: string, status = 'pending') =>
    unwrap<any>(await api.get(`/approvals/chama/${chamaId}`, { params: { status } })),

  signoffApproval: async (requestId: string, payload: { status: 'approved' | 'rejected'; comment?: string }) =>
    unwrap<any>(await api.post(`/approvals/${requestId}/signoff`, payload)),

  // ── Members & exits ──────────────────────────────────────────────
  getMembers: async (chamaId: string) =>
    unwrap<any>(await api.get(`/chamas/${chamaId}/members`)),

  getMembersOverview: async (chamaId: string) =>
    unwrap<any>(await api.get(`/chamas/${chamaId}/members-overview`)),

  setMemberRole: async (chamaId: string, memberId: string, role: string) =>
    unwrap<any>(await api.patch(`/chamas/${chamaId}/members/${memberId}/role`, { role })),

  // Backend accepts `status` only — extra fields are rejected with 400.
  setMemberStatus: async (chamaId: string, memberId: string, status: string) =>
    unwrap<any>(await api.patch(`/chamas/${chamaId}/members/${memberId}/status`, { status })),

  listExitRequests: async (chamaId: string, scope = 'open') =>
    unwrap<any>(await api.get(`/chamas/${chamaId}/member-exits`, { params: { scope } })),

  decideExit: async (chamaId: string, exitRequestId: string, payload: { decision: string; comment?: string }) =>
    unwrap<any>(await api.post(`/chamas/${chamaId}/member-exits/${exitRequestId}/decision`, payload)),

  disburseExit: async (chamaId: string, exitRequestId: string, payload: any) =>
    unwrap<any>(await api.post(`/chamas/${chamaId}/member-exits/${exitRequestId}/disburse`, payload)),

  getExitAssessment: async (chamaId: string, memberId: string) =>
    unwrap<any>(await api.get(`/chamas/${chamaId}/members/${memberId}/exit-assessment`)),

  // ── Treasury ─────────────────────────────────────────────────────
  getFinanceSummary: async (workspaceId: string) =>
    unwrap<any>(await api.get(`/workspaces/${workspaceId}/finance/summary`)),

  listWithdrawals: async (chamaId: string, params: Record<string, any> = {}) => {
    const res = unwrap<any>(await api.get(`/chamas/${chamaId}/withdrawals`, { params }));
    const list = res?.withdrawals || res?.data?.withdrawals || (Array.isArray(res) ? res : []);
    return { withdrawals: Array.isArray(list) ? list : [], ...res };
  },

  decideWithdrawal: async (chamaId: string, withdrawalId: string, payload: { decision: string; comment?: string }) =>
    unwrap<any>(await api.patch(`/chamas/${chamaId}/withdrawals/${withdrawalId}/decide`, payload)),

  payWithdrawal: async (chamaId: string, withdrawalId: string, payload: { disbursement_method?: string; external_reference?: string }) =>
    unwrap<any>(await api.patch(`/chamas/${chamaId}/withdrawals/${withdrawalId}/pay`, payload)),

  cancelWithdrawal: async (chamaId: string, withdrawalId: string, reason?: string) =>
    unwrap<any>(await api.patch(`/chamas/${chamaId}/withdrawals/${withdrawalId}/cancel`, { reason })),

  // ── KYC review ───────────────────────────────────────────────────
  // Command center carries the pending-KYC queue (chairperson/treasurer
  // only, images stripped); documents are fetched per member on demand.
  getCommandCenter: async (chamaId: string) =>
    unwrap<any>(await api.get(`/chamas/${chamaId}/command-center`)),

  // Chama profile carries kyc_requirements — the extra fields a member
  // must fill in beyond ID number + photos.
  getChamaProfile: async (chamaId: string) =>
    unwrap<any>(await api.get(`/chamas/${chamaId}/profile`)),

  // Member submits their own identity documents. Images are sent as
  // base64 data URIs (the backend rejects plain URLs).
  submitKyc: async (chamaId: string, payload: {
    id_number: string;
    selfie_url: string;
    id_document_url: string;
    additional_details?: Record<string, string>;
  }) => unwrap<any>(await api.post(`/chamas/${chamaId}/kyc`, payload)),

  getKycDocuments: async (chamaId: string, membershipId: string) =>
    unwrap<any>(await api.get(`/chamas/${chamaId}/kyc/${membershipId}/documents`)),

  verifyKyc: async (chamaId: string, membershipId: string, status: string, reason?: string) =>
    unwrap<any>(await api.put(`/chamas/${chamaId}/kyc/${membershipId}`, { status, reason })),
};
