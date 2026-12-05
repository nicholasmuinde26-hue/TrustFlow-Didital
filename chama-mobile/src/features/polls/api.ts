import api, { unwrap } from '../../api/client';

export type Poll = {
  _id: string;
  id?: string;
  title: string;
  question: string;
  options: { option_id: string; text: string; votes_count: number }[];
  status: 'draft' | 'open' | 'closed';
  expires_at?: string;
};

export const pollsApi = {
  getPolls: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`/workspaces/${workspaceId}/polls`));
    if (Array.isArray(res)) return res;
    if (Array.isArray(res?.polls)) return res.polls;
    return [];
  },
  castVote: async (workspaceId: string, pollId: string, optionId: string) => {
    return unwrap<any>(await api.post(`/workspaces/${workspaceId}/polls/${pollId}/votes`, { optionId }));
  },
  createPoll: async (workspaceId: string, data: {
    title: string;
    description?: string;
    pollType?: string;
    options?: string[];
    closesAt?: string;
    publish?: boolean;
    anonymous?: boolean;
    eligibility?: string;
    category?: string;
  }) => {
    return unwrap<any>(await api.post(`/workspaces/${workspaceId}/polls`, data));
  },
  publishPoll: async (workspaceId: string, pollId: string) => {
    return unwrap<any>(await api.put(`/workspaces/${workspaceId}/polls/${pollId}/publish`));
  },
  closePoll: async (workspaceId: string, pollId: string) => {
    return unwrap<any>(await api.put(`/workspaces/${workspaceId}/polls/${pollId}/close`));
  },
  cancelPoll: async (workspaceId: string, pollId: string) => {
    return unwrap<any>(await api.delete(`/workspaces/${workspaceId}/polls/${pollId}`));
  },
};
