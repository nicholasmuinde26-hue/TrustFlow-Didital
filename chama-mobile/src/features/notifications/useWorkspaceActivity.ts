import { useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueries, useQuery } from '@tanstack/react-query';
import api, { unwrap } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { announcementsApi } from '../announcements/api';
import { isAnnouncementNotice, isChatNotice, isNotifUnread } from './meta';

export type WorkspaceActivity = {
  workspaceId: string;
  name: string;
  notices: number;
  messages: number;
  announcements: number;
  total: number;
  lastText?: string;
  lastSender?: string;
  lastTime?: string;
};

const wsKey = (w: any) => String(w?._id || w?.id || '');
const wsType = (w: any) => (w?.type === 'contribution-group' ? 'contribution-group' : 'chama');

// Workspace chat only exists for chama-family + contribution-group
// workspaces — business workspaces have no workspace-chat membership
// model, so polling them is a guaranteed 403.
const CHAT_TYPES = new Set(['chama', 'burial-chama', 'contribution-group']);

// The /workspaces payload carries each workspace's enabled modules;
// polling a switched-off module is a guaranteed MODULE_DISABLED 403.
const hasModule = (w: any, key: string) =>
  !Array.isArray(w?.modules) || w.modules.includes(key);

// Business announcements are creator-only on the backend — staff and
// chama members get 403, so only poll for the 'owner' role.
const canReadAnnouncements = (w: any) =>
  w?.type !== 'business' || String(w?.role || '') === 'owner';

const asArray = (res: any): any[] =>
  Array.isArray(res) ? res : Array.isArray(res?.notifications) ? res.notifications : Array.isArray(res?.data) ? res.data : [];

/**
 * Per-workspace unread activity across ALL of the member's chamas — powers
 * the cross-workspace "new in X — switch?" banner and the all-workspaces
 * inbox badge. Chat/announcement query keys deliberately match the inbox
 * screen's so the active workspace shares its cache; other workspaces get
 * lightweight parallel queries (stale 30–60s).
 */
export function useWorkspaceActivity() {
  const { workspaces = [], workspace, user } = useAuth();
  const userId = String((user as any)?.id || (user as any)?._id || '');
  const activeId = wsKey(workspace);

  const list = useMemo(
    () => (Array.isArray(workspaces) ? workspaces : []).filter((w: any) => wsKey(w)),
    [workspaces]
  );

  // Global unread notices — the backend already aggregates across every
  // workspace the member belongs to; each row carries chama_id.
  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread', 'all-workspaces'],
    enabled: list.length > 0,
    queryFn: async () => asArray(unwrap<any>(await api.get('/notifications/unread', { params: { limit: 200 } }))),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  // Notices grouped by workspace id (chama_id is populated by the API).
  const noticesByWs = useMemo(() => {
    const map = new Map<string, number>();
    for (const n of unreadQuery.data || []) {
      if (isChatNotice(n) || isAnnouncementNotice(n) || !isNotifUnread(n)) continue;
      const cid = String(n?.chama_id?._id || n?.chama_id || '');
      if (!cid) continue;
      map.set(cid, (map.get(cid) || 0) + 1);
    }
    return map;
  }, [unreadQuery.data]);

  // Per-workspace chat unread + fresh announcements + seen watermarks.
  // Queries are gated on workspace type + enabled modules so disabled
  // features and business workspaces don't generate 403 noise.
  const chatQueries = useQueries({
    queries: list.map((w: any) => {
      const id = wsKey(w);
      const chatEnabled = CHAT_TYPES.has(String(w?.type || 'chama')) && hasModule(w, 'chat');
      return {
        queryKey: ['workspace-chat', id],
        enabled: Boolean(id) && chatEnabled,
        queryFn: async () => {
          const res = unwrap<any>(await api.get(`/chat/workspace/${id}`, { params: { workspaceType: wsType(w) } }));
          return asArray(res);
        },
        staleTime: 30_000,
        refetchInterval: 60_000,
      };
    }),
  });

  const announceQueries = useQueries({
    queries: list.map((w: any) => {
      const id = wsKey(w);
      const annEnabled = canReadAnnouncements(w) && hasModule(w, 'announcements');
      return {
        queryKey: ['announcements', id],
        enabled: Boolean(id) && annEnabled,
        queryFn: async () => {
          try {
            return await announcementsApi.list(id);
          } catch {
            return [] as any[];
          }
        },
        staleTime: 60_000,
        refetchInterval: 60_000,
      };
    }),
  });

  const seenQueries = useQueries({
    queries: list.map((w: any) => {
      const id = wsKey(w);
      return {
        queryKey: ['announce-seen', id],
        enabled: Boolean(id),
        queryFn: () => AsyncStorage.getItem(`announcements:lastSeen:${id}`),
        staleTime: 0,
      };
    }),
  });

  const byWorkspace = useMemo<WorkspaceActivity[]>(() => {
    return list.map((w: any, i: number) => {
      const id = wsKey(w);
      // Unread chat messages others sent that I haven't read.
      const msgs = chatQueries[i]?.data || [];
      const senderId = (m: any) => String(m.sender_id?.id || m.sender_id || m.sender?.id || m.user_id || m.user?.id || '');
      const messages = msgs.filter((m: any) => {
        if (senderId(m) === userId) return false;
        return Array.isArray(m.read_by) && !(m.read_by as string[]).includes(userId);
      }).length;

      // Announcements newer than this workspace's seen watermark.
      const anns = announceQueries[i]?.data || [];
      const seenRaw = seenQueries[i]?.data;
      let seenAt = 0;
      if (seenRaw === null || seenRaw === undefined) {
        seenAt = Math.max(0, ...anns.map((a: any) => new Date(a.createdAt || a.created_at || 0).getTime()));
      } else {
        seenAt = Number(seenRaw) || 0;
      }
      const announcements = anns.filter((a: any) => {
        const status = String(a.status || 'approved').toLowerCase();
        if (status === 'pending' || status === 'rejected') return false;
        return new Date(a.createdAt || a.created_at || 0).getTime() > seenAt;
      }).length;

      // Newest message for the conversation-list preview.
      let last: any = null;
      let lastTs = 0;
      for (const m of msgs) {
        const ts = new Date(m.createdAt || m.created_at || 0).getTime();
        if (ts > lastTs) { lastTs = ts; last = m; }
      }
      const lastText = last ? String(last.message || last.content || last.text || '') : '';
      const lastSender = last
        ? String(last.sender?.name || last.user?.name || last.sender_name || '')
        : '';

      const notices = noticesByWs.get(id) || 0;
      return {
        workspaceId: id,
        name: String(w?.name || 'Group'),
        notices,
        messages,
        announcements,
        total: notices + messages + announcements,
        lastText: lastText || undefined,
        lastSender: lastSender || undefined,
        lastTime: lastTs ? new Date(lastTs).toISOString() : undefined,
      };
    });
  }, [list, chatQueries, announceQueries, seenQueries, noticesByWs, userId]);

  const active = byWorkspace.find((a) => a.workspaceId === activeId) || null;
  const others = byWorkspace.filter((a) => a.workspaceId !== activeId && a.total > 0);
  const totalAll = byWorkspace.reduce((s, a) => s + a.total, 0);

  return { byWorkspace, active, others, totalAll };
}
