import api, { unwrap } from '../../api/client';

export type RsvpStatus = 'going' | 'not_going';

export type Meeting = {
  id: string;
  _id?: string;
  title: string;
  startsAt: string;
  scheduled_at?: string; // legacy alias tolerated by screens during migration
  link?: string | null;
  createdAt?: string;
  createdBy?: string;
  createdByName?: string | null;
  going?: number;
  notGoing?: number;
  myRsvp?: RsvpStatus | null;
  cancelled_at?: string | null;
};

const base = (workspaceId: string) => `/workspaces/${workspaceId}/meetings`;

function toMeeting(raw: any): Meeting {
  return {
    ...raw,
    id: raw.id || raw._id,
    _id: raw._id || raw.id,
    startsAt: raw.startsAt || raw.starts_at || raw.scheduled_at,
    scheduled_at: raw.scheduled_at || raw.starts_at || raw.startsAt,
    myRsvp: raw.myRsvp ?? raw.my_rsvp ?? null,
    going: raw.going ?? 0,
    notGoing: raw.notGoing ?? raw.not_going ?? 0,
  };
}

export const meetingsApi = {
  getMeetings: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(base(workspaceId)));
    const list = Array.isArray(res) ? res : res?.meetings || res?.data || [];
    return (Array.isArray(list) ? list : []).map(toMeeting);
  },

  getMeeting: async (workspaceId: string, meetingId: string) => {
    const res = unwrap<any>(await api.get(`${base(workspaceId)}/${meetingId}`));
    const raw = res?.meeting || res;
    return toMeeting(raw);
  },

  createMeeting: async (
    workspaceId: string,
    payload: { title: string; startsAt: string; link?: string }
  ) => {
    const res = unwrap<any>(await api.post(base(workspaceId), payload));
    return toMeeting(res?.meeting || res);
  },

  rsvp: async (workspaceId: string, meetingId: string, status: RsvpStatus) => {
    const res = unwrap<any>(await api.post(`${base(workspaceId)}/${meetingId}/rsvp`, { status }));
    return toMeeting(res?.meeting || res);
  },

  cancelMeeting: async (workspaceId: string, meetingId: string) => {
    const res = unwrap<any>(await api.delete(`${base(workspaceId)}/${meetingId}`));
    return res;
  },
};
