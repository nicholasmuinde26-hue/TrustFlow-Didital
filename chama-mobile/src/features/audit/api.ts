import api, { unwrap } from '../../api/client';

export const auditApi = {
  verifyAuditChain: async (workspaceId: string) => {
    return unwrap<any>(await api.get(`/chamas/${workspaceId}/trust-timeline/verify`));
  },
  getTrustTimeline: async (workspaceId: string) => {
    return unwrap<any>(await api.get(`/chamas/${workspaceId}/trust-timeline`));
  },
  getAuditLogs: async (workspaceId: string, params: { page?: number; limit?: number; action?: string } = {}) => {
    const res = await api.get(`/chamas/${workspaceId}/audit-logs`, { params });
    const data: any = unwrap(res);
    return {
      logs: (data?.logs || data?.data?.logs || data?.auditLogs || data?.data || []) as any[],
      pagination: data?.pagination || data?.data?.pagination || data?.meta || {},
    };
  },
};
