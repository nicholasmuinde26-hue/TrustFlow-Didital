import api, { unwrap } from '../../api/client';

const base = (groupId: string) => `/contribution-groups/${groupId}`;

export const groupManageApi = {
  // Manager adds a registered user directly as an active member.
  addByPhone: async (groupId: string, phone: string) =>
    unwrap<any>(await api.post(`${base(groupId)}/members`, { phone })),

  // Manager invites a registered user — they join after accepting.
  inviteByPhone: async (groupId: string, phone: string, message?: string) =>
    unwrap<any>(await api.post(`${base(groupId)}/invitations`, { phone, message })),

  // member <-> co_organizer only; the organizer role can't be reassigned here.
  setRole: async (groupId: string, memberId: string, role: 'member' | 'co_organizer') =>
    unwrap<any>(await api.patch(`${base(groupId)}/members/${memberId}/role`, { role })),

  removeMember: async (groupId: string, memberId: string) =>
    unwrap<any>(await api.delete(`${base(groupId)}/members/${memberId}`)),

  updateFundDetails: async (groupId: string, payload: { target_amount?: number }) =>
    unwrap<any>(await api.patch(`${base(groupId)}/fund/details`, payload)),

  extendFund: async (groupId: string, contribution_end_date: string) =>
    unwrap<any>(await api.post(`${base(groupId)}/fund/extend`, { contribution_end_date })),

  sendReminders: async (groupId: string) =>
    unwrap<any>(await api.post(`${base(groupId)}/fund/reminders`)),
};
