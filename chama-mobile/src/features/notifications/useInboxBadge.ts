import { useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import api, { unwrap } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { useAnnouncements } from '../announcements/hooks';
import { useNotifications } from './useNotifications';
import { isAnnouncementNotice, isChatNotice, isNotifUnread } from './meta';

export type InboxBadgeCounts = {
  notices: number;
  messages: number;
  announcements: number;
  total: number;
};

/**
 * Single source of truth for the Inbox badge — unread notices + unread
 * workspace messages + announcements newer than the member's seen
 * watermark. Used by the tab bar so the count is correct even when the
 * Inbox screen has never been opened this session.
 */
export function useInboxBadge(): InboxBadgeCounts {
  const { workspace, user } = useAuth();
  const workspaceId = workspace?._id || workspace?.id;
  const userId = String((user as any)?.id || (user as any)?._id || '');
  const workspaceType = workspace?.type === 'contribution-group' ? 'contribution-group' : 'chama';

  const notifQuery = useNotifications(workspaceId);
  const announceQuery = useAnnouncements();

  // Same query key/fn as the inbox chat section — shared cache.
  const chatQuery = useQuery({
    queryKey: ['workspace-chat', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/chat/workspace/${workspaceId}`, { params: { workspaceType } }));
      if (Array.isArray(res)) return res;
      if (Array.isArray(res?.messages)) return res.messages;
      if (Array.isArray(res?.data)) return res.data;
      return [];
    },
    staleTime: 30_000,
    refetchInterval: 30_000,
  });

  // The announcements "seen" watermark lives in AsyncStorage (written by
  // the inbox when the section is viewed). First run with no stored value
  // means the archive counts as seen — the badge is for *new* posts only.
  const seenQuery = useQuery({
    queryKey: ['announce-seen', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => AsyncStorage.getItem(`announcements:lastSeen:${workspaceId}`),
    staleTime: 0,
  });

  const notices = useMemo(() => {
    const list = Array.isArray(notifQuery.data) ? notifQuery.data : [];
    return list.filter((n: any) => !isChatNotice(n) && !isAnnouncementNotice(n) && isNotifUnread(n)).length;
  }, [notifQuery.data]);

  const messages = useMemo(() => {
    const list = Array.isArray(chatQuery.data) ? chatQuery.data : [];
    const senderId = (m: any) => String(m.sender_id?.id || m.sender_id || m.sender?.id || m.user_id || m.user?.id || '');
    return list.filter((m: any) => {
      if (senderId(m) === userId) return false;
      return Array.isArray(m.read_by) && !(m.read_by as string[]).includes(userId);
    }).length;
  }, [chatQuery.data, userId]);

  const announcements = useMemo(() => {
    if (seenQuery.data === undefined) return 0; // watermark still loading
    const list = Array.isArray(announceQuery.data) ? announceQuery.data : [];
    let seenAt: number;
    if (seenQuery.data === null) {
      // Never opened the section — treat the existing archive as seen.
      seenAt = Math.max(0, ...list.map((a: any) => new Date(a.createdAt || a.created_at || 0).getTime()));
    } else {
      seenAt = Number(seenQuery.data) || 0;
    }
    return list.filter((a: any) => {
      const status = String(a.status || 'approved').toLowerCase();
      if (status === 'pending' || status === 'rejected') return false;
      return new Date(a.createdAt || a.created_at || 0).getTime() > seenAt;
    }).length;
  }, [announceQuery.data, seenQuery.data]);

  return { notices, messages, announcements, total: notices + messages + announcements };
}
