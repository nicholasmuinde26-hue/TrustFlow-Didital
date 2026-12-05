import api, { unwrap } from '../../api/client';

export type WorkspaceMember = {
  _id: string;
  id?: string;
  user_id?: string;
  name?: string;
  phone?: string;
  role: string;
  status: string;
  joined_at?: string;
};

export const membersApi = {
  getMembers: async (workspaceId: string, workspaceType = 'chama') => {
    const base = workspaceType === 'contribution-group' ? '/contribution-groups' : '/chamas';
    // Both endpoints wrap the list: { data: { members: [...] } } (chama)
    // or { data: { group, members, total } } (contribution group).
    const res: any = unwrap(await api.get(`${base}/${workspaceId}/members`));
    if (Array.isArray(res)) return res as WorkspaceMember[];
    if (Array.isArray(res?.members)) return res.members as WorkspaceMember[];
    if (Array.isArray(res?.data?.members)) return res.data.members as WorkspaceMember[];
    return [] as WorkspaceMember[];
  },
  getJoinRequests: async (workspaceId: string) => {
    // Join requests only exist for chamas — pending memberships.
    return unwrap<any[]>(await api.get(`/chamas/${workspaceId}/members/join-requests`));
  },
  // Approve = activate the membership; decline = mark it removed.
  approveJoinRequest: async (workspaceId: string, memberId: string) => {
    return unwrap<any>(await api.patch(`/chamas/${workspaceId}/members/${memberId}/status`, { status: 'active' }));
  },
  rejectJoinRequest: async (workspaceId: string, memberId: string, reason?: string) => {
    return unwrap<any>(await api.patch(`/chamas/${workspaceId}/members/${memberId}/status`, { status: 'removed', reason }));
  },

  // Verification vouching (L2) — chamas only. memberId is the
  // ChamaMembership id.
  attest: async (workspaceId: string, memberId: string, note = '') => {
    return unwrap<any>(await api.post(`/chamas/${workspaceId}/members/${memberId}/attest`, { note }));
  },
  listAttestations: async (workspaceId: string, memberId: string) => {
    return unwrap<any[]>(await api.get(`/chamas/${workspaceId}/members/${memberId}/attestations`));
  },
  revokeAttestation: async (workspaceId: string, attestationId: string) => {
    return unwrap<any>(await api.post(`/chamas/${workspaceId}/attestations/${attestationId}/revoke`, {}));
  },
};
