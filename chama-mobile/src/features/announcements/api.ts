import api, { unwrap } from '../../api/client';

export type Announcement = {
  _id: string;
  id?: string;
  title: string;
  content: string;
  status?: 'pending' | 'approved' | 'rejected';
  is_pinned?: boolean;
  isPinned?: boolean;
  created_by?: { _id?: string; name?: string } | string;
  createdAt?: string;
  created_at?: string;
  [key: string]: any;
};

export type AnnouncementPayload = {
  title: string;
  content: string;
  pinned?: boolean;
  chamaDetails?: { transparencyReason: string };
  contributionDetails?: { penaltyDetails: string };
};

const base = (workspaceId: string) => `/workspaces/${workspaceId}/announcements`;

export const announcementsApi = {
  list: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(base(workspaceId)));
    if (Array.isArray(res)) return res as Announcement[];
    if (Array.isArray(res?.announcements)) return res.announcements as Announcement[];
    return [] as Announcement[];
  },

  create: async (workspaceId: string, payload: AnnouncementPayload) => {
    const body: any = { title: payload.title, content: payload.content };
    if (payload.chamaDetails) body.chamaDetails = payload.chamaDetails;
    if (payload.contributionDetails) body.contributionDetails = payload.contributionDetails;
    if (payload.pinned) body.pinned = true;
    return unwrap<Announcement>(await api.post(base(workspaceId), body));
  },

  setPinned: async (workspaceId: string, announcementId: string, pinned: boolean) => {
    return unwrap<any>(await api.patch(`${base(workspaceId)}/${announcementId}/pin`, { pinned }));
  },

  approve: async (workspaceId: string, announcementId: string) => {
    return unwrap<any>(await api.patch(`${base(workspaceId)}/${announcementId}/approve`));
  },

  reject: async (workspaceId: string, announcementId: string, reason?: string) => {
    return unwrap<any>(await api.patch(`${base(workspaceId)}/${announcementId}/reject`, { reason }));
  },

  remove: async (workspaceId: string, announcementId: string) => {
    return unwrap<any>(await api.delete(`${base(workspaceId)}/${announcementId}`));
  },
};
