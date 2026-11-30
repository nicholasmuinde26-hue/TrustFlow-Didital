import api, { unwrap } from '../../api/client';

export type GroupAuditLog = {
  _id: string;
  action: string;
  resourceType?: string;
  resourceId?: string;
  actorUserId?: { _id?: string; name?: string; phone?: string; email?: string } | string | null;
  description?: string;
  metadata?: Record<string, any>;
  createdAt?: string;
  [key: string]: any;
};

export type GroupAuditVerification = {
  valid: boolean;
  totalEntries?: number;
  expectedTotalEntries?: number;
  brokenAtSequence?: number | null;
  tipMatchesChainState?: boolean;
  [key: string]: any;
};

const base = (groupId: string) => `/contribution-groups/${groupId}`;

export const groupActivityApi = {
  auditLogs: async (groupId: string, page = 1, limit = 50) => {
    const res = unwrap<any>(
      await api.get(`${base(groupId)}/group-audit-logs`, { params: { page, limit } })
    );
    const data = res?.data || res;
    return {
      logs: (Array.isArray(data?.logs) ? data.logs : []) as GroupAuditLog[],
      pagination: data?.pagination || null,
    };
  },

  verifyChain: async (groupId: string) => {
    const res = unwrap<any>(await api.get(`${base(groupId)}/group-audit-logs/verify`));
    return (res?.data || res) as GroupAuditVerification;
  },
};
