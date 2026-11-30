import api from '@/app/services/api';

const securityService = {
  async getCommandCenter() { const { data } = await api.get('/security/command-center'); return data.data; },
  async getRiskSignals() { const { data } = await api.get('/security/risk-signals'); return data.data; },
  async getAlerts(params = {}) { const { data } = await api.get('/security/alerts', { params }); return data.data || []; },
  async respond(alertId, action, note = '') { const { data } = await api.post(`/security/alerts/${alertId}/respond`, { action, note }); return data.data; },
  async getIncidents(params = {}) { const { data } = await api.get('/security/incidents', { params }); return data.data || []; },
  async getIncident(id) { const { data } = await api.get(`/security/incidents/${id}`); return data.data; },
  async updateIncident(id, status, note = '') { const { data } = await api.patch(`/security/incidents/${id}`, { status, note }); return data.data; },
  async getEvents(params = {}) { const { data } = await api.get('/security/events', { params }); return data.data || { events: [], total: 0 }; },
  async getTrustProfiles(params = {}) { const { data } = await api.get('/security/trust-profiles', { params }); return data.data || []; },
  async resetTrustProfile(entityType, entityId) { const { data } = await api.post(`/security/trust-profiles/${entityType}/${encodeURIComponent(entityId)}/reset`); return data.data; },
};
export default securityService;
