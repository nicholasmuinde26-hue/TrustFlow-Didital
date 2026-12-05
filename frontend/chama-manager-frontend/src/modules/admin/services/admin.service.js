import api from '@/app/services/api';

const adminService = {
  async getPublicGivingReports() { const { data } = await api.get('/admin/public-giving/reports'); return data.data || []; },
  async reviewPublicGivingReports(groupId, action, notes = '') { const { data } = await api.post(`/admin/public-giving/${groupId}/review`, { action, notes }); return data.data; },
  async getMyProfile() {
    const { data } = await api.get('/admin/me');
    return data.data || null;
  },

  // Stats overview
  async getOverview() {
    const { data } = await api.get('/admin/overview');
    return data.data || {};
  },

  // Cross-workspace executive snapshot: groups, members, transactions,
  // money processed, verified %, risk alerts, pending approvals
  async getExecutiveOverview() {
    const { data } = await api.get('/admin/overview/executive');
    return data.data || {};
  },

  // Users
  async getUsers(params = {}) {
    const { data } = await api.get('/admin/users', { params });
    return data.data || { users: [], total: 0 };
  },

  // Sub-admins
  async getSubAdmins() {
    const { data } = await api.get('/admin/sub-admins');
    return data.data || [];
  },
  async getAdminActivity(params = {}) {
    const { data } = await api.get('/admin/activity', { params });
    return data.data || { logs: [] };
  },
  async requestStepUp(password) {
    const { data } = await api.post('/admin/step-up', { password });
    const token = data.data?.token;
    if (token) sessionStorage.setItem('adminStepUpToken', token);
    return token;
  },
  async getSessions() { const { data } = await api.get('/admin/sessions'); return data.data || []; },
  async revokeSession(sessionId) { const { data } = await api.delete(`/admin/sessions/${sessionId}`); return data.data; },

  stepUpConfig() { return { headers: { 'X-Admin-Step-Up': sessionStorage.getItem('adminStepUpToken') || '' } }; },

  async updateWorkspaceStatus(type, id, status, reason = '') {
    const { data } = await api.patch(`/admin/entities/${type}/${id}/status`, { status, reason }, this.stepUpConfig());
    return data;
  },

  async broadcast(payload) {
    const { data } = await api.post('/admin/broadcast', payload, this.stepUpConfig());
    return data;
  },

  async updateUserStatus(userId, status, reason = '') {
    const { data } = await api.patch(`/admin/users/${userId}/status`, { status, reason }, this.stepUpConfig());
    return data.data;
  },

  async promoteSubAdmin(userId, permissions = {}, category = 'operations', notes = '') {
    const { data } = await api.post('/admin/sub-admins', { userId, permissions, category, notes }, this.stepUpConfig());
    return data;
  },

  async updateSubAdminPermissions(userId, permissions) {
    const { data } = await api.patch(`/admin/sub-admins/${userId}`, { permissions }, this.stepUpConfig());
    return data;
  },

  async demoteSubAdmin(userId) {
    const { data } = await api.delete(`/admin/sub-admins/${userId}`, this.stepUpConfig());
    return data;
  },

  // Workspace requests
  async getWorkspaceRequests(status = '') {
    const params = status ? { status } : {};
    const { data } = await api.get('/admin/workspace-requests', { params });
    return data.data || [];
  },

  async getWorkspaceRequest(requestId) {
    const { data } = await api.get(`/admin/workspace-requests/${requestId}`);
    return data.data || null;
  },

  async updateWorkspaceRequest(requestId, edits) {
    const { data } = await api.patch(`/admin/workspace-requests/${requestId}`, edits);
    return data;
  },

  async approveWorkspaceRequest(requestId, edits = {}) {
    const { data } = await api.post(`/admin/workspace-requests/${requestId}/approve`, edits);
    return data;
  },

  async rejectWorkspaceRequest(requestId, adminNotes) {
    const { data } = await api.post(`/admin/workspace-requests/${requestId}/reject`, { adminNotes });
    return data;
  },

  // Feature changes (turn chama modules on/off) requested from the Leadership Desk
  async getModuleChangeRequests(status = 'pending') {
    const { data } = await api.get('/admin/workspace-module-requests', { params: { status } });
    return data.data || [];
  },

  async decideModuleChange(requestId, decision, note = '') {
    const path = decision === 'approved' ? 'approve' : 'reject';
    const { data } = await api.post(`/admin/workspace-module-requests/${requestId}/${path}`, { note });
    return data.data;
  },

  async getFeatureManagedChamas() {
    const { data } = await api.get('/admin/workspace-modules/chamas');
    return data.data || [];
  },

  async configureChamaFeatures(chamaId, { modules, preset, note = '' }) {
    const { data } = await api.put(`/admin/workspace-modules/chamas/${chamaId}`, { modules, preset, note });
    return data.data;
  },

  // Entity directory drill-down (chama / business / contribution_group detail)
  async getEntityDetail(type, id) {
    const { data } = await api.get(`/admin/entities/${type}/${id}`);
    return data.data || null;
  },

  // Admin override of a chama membership — role change (incl. chairperson
  // handover) and/or status change (suspend/reactivate)
  async updateChamaMember(chamaId, membershipId, payload) {
    const { data } = await api.patch(`/admin/chamas/${chamaId}/members/${membershipId}`, payload);
    return data;
  },

  // Global "who is who where" people search
  async searchPeople(params = {}) {
    const { data } = await api.get('/admin/people', { params });
    return data.data || { people: [], total: 0 };
  },

  // Chama (organisation) KYC queue
  async listChamaKyc(status = 'pending') {
    const { data } = await api.get('/admin/chama-kyc', { params: { status } });
    return data.data || [];
  },
  async getChamaKyc(chamaId) {
    const { data } = await api.get(`/admin/chama-kyc/${chamaId}`);
    return data.data;
  },
  async reviewChamaKyc(chamaId, status, reason) {
    const { data } = await api.post(`/admin/chama-kyc/${chamaId}/review`, { status, reason });
    return data.data;
  },

  // Platform settings (Super Admin read/write)
  async getPlatformSettings() {
    const { data } = await api.get('/admin/platform-settings');
    return data.data;
  },
  async updatePlatformSettings(payload) {
    const { data } = await api.put('/admin/platform-settings', payload, this.stepUpConfig());
    return data.data;
  },

  // Read-only "view as user" — returns a 15-minute impersonation token.
  async impersonate(userId) {
    const { data } = await api.post(`/admin/users/${userId}/impersonate`, {}, this.stepUpConfig());
    return data.data;
  },

  // Dispute mediation queue
  async listDisputes(params = {}) {
    const { data } = await api.get('/admin/disputes', { params });
    return data.data;
  },
  async updateDispute(disputeId, payload) {
    const { data } = await api.patch(`/admin/disputes/${disputeId}`, payload);
    return data.data;
  },

  // Compliance console — AML alerts, SARs, ODPC breach register
  async listComplianceAlerts(params = {}) {
    const { data } = await api.get('/admin/compliance/alerts', { params });
    return data.data;
  },
  async getComplianceAlert(id) {
    const { data } = await api.get(`/admin/compliance/alerts/${id}`);
    return data.data;
  },
  async updateComplianceAlert(id, payload) {
    const { data } = await api.patch(`/admin/compliance/alerts/${id}`, payload);
    return data.data;
  },
  async createComplianceAlert(payload) {
    const { data } = await api.post('/admin/compliance/alerts', payload);
    return data.data;
  },
  async listSars(params = {}) {
    const { data } = await api.get('/admin/compliance/sars', { params });
    return data.data;
  },
  async createSar(payload) {
    const { data } = await api.post('/admin/compliance/sars', payload);
    return data.data;
  },
  async updateSar(id, payload) {
    const { data } = await api.patch(`/admin/compliance/sars/${id}`, payload);
    return data.data;
  },
  async listBreaches(params = {}) {
    const { data } = await api.get('/admin/compliance/breaches', { params });
    return data.data;
  },
  async createBreach(payload) {
    const { data } = await api.post('/admin/compliance/breaches', payload);
    return data.data;
  },
  async updateBreach(id, payload) {
    const { data } = await api.patch(`/admin/compliance/breaches/${id}`, payload);
    return data.data;
  },

  // CSV exports — download via blob so the auth header is sent.
  async downloadCsv(path, filename) {
    const { data } = await api.get(path, { responseType: 'blob' });
    const url = URL.createObjectURL(new Blob([data], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  },
};

export default adminService;
