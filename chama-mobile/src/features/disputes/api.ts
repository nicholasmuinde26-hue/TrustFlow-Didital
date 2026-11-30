import api, { unwrap } from '../../api/client';

export type DisputeStatus = 'open' | 'investigating' | 'resolved' | 'dismissed';
export type DisputeSubjectType = 'loan' | 'contribution' | 'withdrawal' | 'payout' | 'official_conduct' | 'other';

export type Dispute = {
  id: string;
  subjectType: DisputeSubjectType;
  title: string;
  description: string;
  status: DisputeStatus;
  raisedBy: string;
  resolutionNotes?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
};

export type DisputeListResponse = {
  disputes: Dispute[];
  pagination?: { page: number; total: number; totalPages: number };
};

const base = (workspaceId: string) => `/chamas/${workspaceId}/disputes`;

export const disputesApi = {
  list: async (workspaceId: string, status?: DisputeStatus) => {
    const res = unwrap<any>(await api.get(base(workspaceId), { params: { status, limit: 50 } }));
    const raw = res?.disputes || res?.data?.disputes || (Array.isArray(res) ? res : []);
    return { disputes: (Array.isArray(raw) ? raw : []) as Dispute[], pagination: res?.pagination || res?.data?.pagination };
  },

  raise: async (
    workspaceId: string,
    payload: { subjectType: DisputeSubjectType; title: string; description: string }
  ) => unwrap<any>(await api.post(base(workspaceId), payload)),

  updateStatus: async (
    workspaceId: string,
    disputeId: string,
    payload: { status: 'investigating' | 'resolved' | 'dismissed'; resolutionNotes?: string }
  ) => unwrap<any>(await api.patch(`${base(workspaceId)}/${disputeId}`, payload)),
};
