import api, { unwrap } from '../../api/client';

export const auditApi = {
  verifyAuditChain: async (workspaceId: string) => {
    return unwrap<any>(await api.get(`/chamas/${workspaceId}/trust-timeline/verify`));
  },
  getTrustTimeline: async (workspaceId: string) => {
    return unwrap<any>(await api.get(`/chamas/${workspaceId}/trust-timeline`));
  },
};
