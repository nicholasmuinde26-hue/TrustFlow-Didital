import api, { unwrap } from '../../api/client';

export type RateableOfficial = {
  membershipId: string;
  name: string;
  role: string;
  averageRating: number | null;
  ratingCount: number;
  viewerRating: number | null;
  isSelf: boolean;
};

export type RatingPayload = {
  rating: number;
  integrityRating?: number | null;
  transparencyRating?: number | null;
  responsivenessRating?: number | null;
  comment?: string | null;
};

const base = (workspaceId: string) => `/chamas/${workspaceId}/officials`;

export const officialsApi = {
  list: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(base(workspaceId)));
    const raw = res?.officials || res?.data?.officials || (Array.isArray(res) ? res : []);
    return (Array.isArray(raw) ? raw : []) as RateableOfficial[];
  },

  submitRating: async (workspaceId: string, membershipId: string, payload: RatingPayload) =>
    unwrap<any>(await api.post(`${base(workspaceId)}/${membershipId}/ratings`, payload)),
};
