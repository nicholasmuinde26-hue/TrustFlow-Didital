import api, { unwrap } from '../../api/client';

export type GroupFundDashboard = {
  group: any;
  totals: {
    target: number;
    pledged: number;
    collected: number;
    outstanding: number;
    target_balance: number;
  };
  pending_payments: number;
  my_pledge: any | null;
};

export type GroupPledge = {
  _id: string;
  pledged_amount: number;
  paid_amount?: string | number;
  balance?: string | number;
  payment_status?: string;
  status?: string;
  member_id?: { user_id?: { name?: string; phone?: string } } | string;
  obligation_id?: any;
  [key: string]: any;
};

const base = (groupId: string) => `/contribution-groups/${groupId}/fund`;

export const groupFundApi = {
  dashboard: async (groupId: string) => {
    const res = unwrap<any>(await api.get(`${base(groupId)}/dashboard`));
    return (res?.totals ? res : res?.data) as GroupFundDashboard;
  },

  pledges: async (groupId: string) => {
    const res = unwrap<any>(await api.get(`${base(groupId)}/pledges`));
    const raw = res?.pledges || res?.data?.pledges || (Array.isArray(res) ? res : []);
    return (Array.isArray(raw) ? raw : []) as GroupPledge[];
  },

  setMyPledge: async (groupId: string, amount: number, reason?: string) =>
    unwrap<any>(await api.post(`${base(groupId)}/pledges`, { amount, reason })),

  payPledgeStk: async (
    groupId: string,
    pledgeId: string,
    payload: { amount: number; phoneNumber: string; idempotencyKey: string }
  ) => unwrap<any>(await api.post(`${base(groupId)}/pledges/${pledgeId}/payments/stk`, payload)),
};
