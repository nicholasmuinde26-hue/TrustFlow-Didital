import api, { unwrap } from '../../api/client';

export type ReportType = 'INCOME_STATEMENT' | 'BALANCE_SHEET' | 'CASH_FLOW' | 'RECEIPTS_PAYMENTS' | 'TRIAL_BALANCE';
export type ReportScope = 'chama' | 'business';

export interface ReportQuery {
  reportType: ReportType;
  from?: string;   // YYYY-MM-DD
  to?: string;     // YYYY-MM-DD
  asAtDate?: string;
  scope?: ReportScope;
}

export const reportsApi = {
  getReport: async (workspaceId: string, q: ReportQuery) => {
    const params: Record<string, string> = { reportType: q.reportType };
    if (q.from) params.from = q.from;
    if (q.to) params.to = q.to;
    if (q.asAtDate) params.asAtDate = q.asAtDate;
    if (q.scope) params.scope = q.scope;
    return unwrap<any>(await api.get(`/workspaces/${workspaceId}/finance/reports`, { params }));
  },
};
