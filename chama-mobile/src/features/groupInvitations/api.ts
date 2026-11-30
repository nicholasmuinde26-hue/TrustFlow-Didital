import api, { unwrap } from '../../api/client';

export type GroupInvitation = {
  _id: string;
  status?: string;
  message?: string;
  expires_at?: string;
  createdAt?: string;
  contribution_group_id?: {
    _id?: string;
    name?: string;
    description?: string;
    type?: string;
    event_date?: string;
    location?: string;
  } | string | null;
  invited_by?: { _id?: string; name?: string; phone?: string } | string | null;
  [key: string]: any;
};

const base = '/contribution-groups/invitations';

export const groupInvitationsApi = {
  mine: async (status = 'pending') => {
    const res = unwrap<any>(await api.get(base, { params: { status } }));
    const data = res?.data || res;
    if (Array.isArray(data)) return data as GroupInvitation[];
    if (Array.isArray(data?.invitations)) return data.invitations as GroupInvitation[];
    return [] as GroupInvitation[];
  },

  accept: async (invitationId: string) =>
    unwrap<any>(await api.patch(`${base}/${invitationId}/accept`)),

  decline: async (invitationId: string) =>
    unwrap<any>(await api.patch(`${base}/${invitationId}/decline`)),
};
