import api, { unwrap } from '../../api/client';

export type TrustScoreData = {
  score: number;
  grade?: string;
  categoryScores?: Record<string, number>;
  generatedAt?: string;
};

export const trustScoreApi = {
  getLatest: async (workspaceId: string) => {
    return unwrap<TrustScoreData>(await api.get(`/chamas/${workspaceId}/trust-score`));
  },
};
