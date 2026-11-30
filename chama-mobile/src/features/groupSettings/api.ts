import api, { unwrap } from '../../api/client';

export type GroupType =
  | 'party' | 'wedding' | 'graduation' | 'funeral'
  | 'birthday' | 'emergency' | 'fundraiser' | 'community' | 'other';

export type GroupVisibility = 'private' | 'invite_only' | 'public';

export type ContributionGroupDetails = {
  _id: string;
  name?: string;
  description?: string | null;
  type?: GroupType | string;
  event_date?: string | null;
  location?: string | null;
  visibility?: GroupVisibility | string;
  status?: string;
  join_code?: string;
  [key: string]: any;
};

export type UpdateGroupPayload = {
  name?: string;
  description?: string | null;
  type?: GroupType;
  event_date?: string | null;
  location?: string | null;
  visibility?: GroupVisibility;
};

const base = (groupId: string) => `/contribution-groups/${groupId}`;

export const groupSettingsApi = {
  get: async (groupId: string) => {
    const res = unwrap<any>(await api.get(base(groupId)));
    const data = res?.data || res;
    return (data?.group || data) as ContributionGroupDetails;
  },

  update: async (groupId: string, payload: UpdateGroupPayload) =>
    unwrap<any>(await api.patch(base(groupId), payload)),
};
