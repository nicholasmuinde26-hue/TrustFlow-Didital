import { useWorkspaceActivity } from './useWorkspaceActivity';

export type InboxBadgeCounts = {
  notices: number;
  messages: number;
  announcements: number;
  total: number;
};

/**
 * Single source of truth for the Inbox badge — unread notices + unread
 * workspace messages + fresh announcements, summed across EVERY workspace
 * the member belongs to (not just the active one), so activity in another
 * chama still surfaces. Used by the tab bar so the count is correct even
 * when the Inbox screen has never been opened this session.
 */
export function useInboxBadge(): InboxBadgeCounts {
  const { byWorkspace } = useWorkspaceActivity();
  return byWorkspace.reduce<InboxBadgeCounts>(
    (acc, w) => ({
      notices: acc.notices + w.notices,
      messages: acc.messages + w.messages,
      announcements: acc.announcements + w.announcements,
      total: acc.total + w.total,
    }),
    { notices: 0, messages: 0, announcements: 0, total: 0 }
  );
}
