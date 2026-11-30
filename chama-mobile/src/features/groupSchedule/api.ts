import api, { unwrap } from '../../api/client';

export type RsvpStatus = 'going' | 'maybe' | 'declined';

export const groupScheduleApi = {
  updateRsvp: async (groupId: string, rsvpStatus: RsvpStatus) =>
    unwrap<any>(await api.patch(`/contribution-groups/${groupId}/rsvp`, { rsvp_status: rsvpStatus })),
};
