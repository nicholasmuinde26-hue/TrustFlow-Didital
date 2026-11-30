import api, { unwrap } from '../../api/client';

export type Withdrawal = {
  _id: string;
  id?: string;
  contribution_plan_id?: string | { _id?: string; name?: string };
  amount: number;
  reason?: string;
  status: string;
  member_id?: { _id?: string; name?: string } | string;
  decided_by?: { name?: string } | string;
  disbursement_method?: string;
  external_reference?: string;
  created_at?: string;
  createdAt?: string;
  decided_at?: string;
  paid_at?: string;
  [key: string]: any;
};

export type Payout = {
  _id: string;
  id?: string;
  amount: number;
  status: string;
  title?: string;
  description?: string;
  type?: string;
  approvals?: { role?: string; status?: string; user_id?: any }[];
  required_roles?: string[];
  required_approvals?: number;
  created_at?: string;
  createdAt?: string;
  paid_at?: string;
  [key: string]: any;
};

const wbase = (workspaceId: string) => `/chamas/${workspaceId}/withdrawals`;
const pbase = (workspaceId: string) => `/chamas/${workspaceId}/payouts`;

function listOf<T>(res: any): T[] {
  if (Array.isArray(res)) return res as T[];
  if (Array.isArray(res?.withdrawals)) return res.withdrawals as T[];
  if (Array.isArray(res?.payouts)) return res.payouts as T[];
  if (Array.isArray(res?.data)) return res.data as T[];
  if (Array.isArray(res?.items)) return res.items as T[];
  return [];
}

export const payoutsApi = {
  // ---- Withdrawals (member-initiated) ----
  listWithdrawals: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(wbase(workspaceId)));
    return listOf<Withdrawal>(res);
  },
  myWithdrawals: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${wbase(workspaceId)}/mine`));
    return listOf<Withdrawal>(res);
  },
  requestWithdrawal: async (
    workspaceId: string,
    payload: { contributionPlanId: string; amount: number; reason?: string }
  ) => unwrap<any>(await api.post(wbase(workspaceId), payload)),
  decideWithdrawal: async (workspaceId: string, id: string, decision: 'approved' | 'rejected', comment?: string) =>
    unwrap<any>(await api.patch(`${wbase(workspaceId)}/${id}/decide`, { decision, comment })),
  settleWithdrawal: async (workspaceId: string, id: string, disbursement_method?: string, external_reference?: string) =>
    unwrap<any>(await api.patch(`${wbase(workspaceId)}/${id}/pay`, { disbursement_method, external_reference })),
  cancelWithdrawal: async (workspaceId: string, id: string, reason?: string) =>
    unwrap<any>(await api.patch(`${wbase(workspaceId)}/${id}/cancel`, { reason })),

  // ---- Payouts (multi-signoff disbursements) ----
  listPayouts: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(pbase(workspaceId)));
    return listOf<Payout>(res);
  },
  currentPayout: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${pbase(workspaceId)}/current`));
    if (Array.isArray(res)) return res[0] as Payout | null;
    return (res?.payout || res?.data || res) as Payout | null;
  },
  startPayout: async (workspaceId: string) =>
    unwrap<any>(await api.post(`${pbase(workspaceId)}/start`)),
  approvePayout: async (workspaceId: string, id: string, payload?: any) =>
    unwrap<any>(await api.patch(`${pbase(workspaceId)}/${id}/approve`, payload)),
  payPayout: async (workspaceId: string, id: string, payload?: any) =>
    unwrap<any>(await api.patch(`${pbase(workspaceId)}/${id}/pay`, payload)),
  cancelPayout: async (workspaceId: string, id: string, payload?: { reason?: string }) =>
    unwrap<any>(await api.patch(`${pbase(workspaceId)}/${id}/cancel`, payload)),
};
