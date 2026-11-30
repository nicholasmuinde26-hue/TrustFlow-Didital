import api, { unwrap } from '../../api/client';

export type WorkspaceDashboardData = {
  type: string;
  workspace: {
    id: string;
    name: string;
    role: string;
    category?: string;
    currency?: string;
  };
  stats: {
    memberCount: number;
    activePlans: number;
    overdueCount: number;
    totalContributed: number;
    paidCount: number;
  };
  upcoming: { id: string; title: string; startsAt?: string }[];
};

export const workspaceDashboardApi = {
  getDashboard: async (workspaceId: string) => {
    return unwrap<WorkspaceDashboardData>(await api.get(`/workspaces/${workspaceId}/dashboard`));
  },
};
