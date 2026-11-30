import api, { unwrap } from '../../api/client';

export type GroupExpense = {
  _id: string;
  title: string;
  description?: string;
  amount: string | number;
  currency?: string;
  category?: string;
  receipt_url?: string | null;
  receipt_name?: string | null;
  status?: string;
  recorded_by?: { _id?: string; name?: string } | string | null;
  approved_by?: { _id?: string; name?: string } | string | null;
  createdAt?: string;
  [key: string]: any;
};

export type GroupFinanceSummary = {
  cashIn: number;
  totalContributed: number;
  cashOut: number;
  totalExpenses: number;
  paidCount: number;
};

const base = (groupId: string) => `/contribution-groups/${groupId}`;

export const groupExpensesApi = {
  list: async (groupId: string) => {
    const res = unwrap<any>(await api.get(`${base(groupId)}/expenses`));
    const data = res?.data || res;
    return (Array.isArray(data) ? data : []) as GroupExpense[];
  },

  create: async (
    groupId: string,
    payload: { title: string; amount: number; category?: string; description?: string; receipt_name?: string; receipt_url?: string }
  ) => unwrap<GroupExpense>(await api.post(`${base(groupId)}/expenses`, payload)),

  summary: async (groupId: string) => {
    const res = unwrap<any>(await api.get(`${base(groupId)}/finance-summary`));
    return (res?.data || res) as GroupFinanceSummary;
  },
};
