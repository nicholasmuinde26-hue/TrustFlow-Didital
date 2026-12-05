import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from '@/src/settings/haptics';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api, { unwrap } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
// Realtime socket events (workspace chat, DMs, notifications) are handled
// app-wide by <RealtimeEvents /> in the root layout — no per-screen socket.
import { useAnnouncements, useAnnouncementActions } from '../../src/features/announcements/hooks';
import {
  canApproveAnnouncement,
  canDeleteAnnouncement,
  canPinAnnouncement,
  canSubmitAnnouncements,
} from '../../src/permissions/permissions';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import ChatComposer, { ChatAttachments } from '../../src/components/ChatComposer';
import EmptyState from '../../src/components/EmptyState';
import { useI18n } from '../../src/i18n/LanguageContext';
import { useNotifications } from '../../src/features/notifications/useNotifications';
import { useWorkspaceActivity } from '../../src/features/notifications/useWorkspaceActivity';
import { enqueueAction } from '../../src/offline/actionQueue';
import { NOTIF_ICONS, isAnnouncementNotice, isChatNotice, isNotifUnread, notifId, timeAgo } from '../../src/features/notifications/meta';
import { ThemeTokens } from '../../src/theme/tokens';

type Segment = 'notifications' | 'announcements' | 'chat';

type Notification = {
  _id?: string; id?: string;
  title?: string; body?: string; message?: string;
  createdAt?: string; created_at?: string; read?: boolean; state?: string; type?: string;
};

// Chat/announcement notice predicates live in
// src/features/notifications/meta — shared with the realtime listener
// and the app-wide inbox badge.

// Alert-row icon chip colors — green family for info, amber for approvals,
// red tint for alerts/warnings, matching the inbox mockup palette.
const ALERT_TONES: Record<string, { bg: string; fg: string }> = {
  financial: { bg: '#E3F6E7', fg: '#0F7A2E' },
  approval: { bg: '#FFF1E2', fg: '#B45309' },
  alert: { bg: '#FBE3DC', fg: '#A3330F' },
};
const ALERT_TONE_DEFAULT = { bg: '#DDF1E1', fg: '#0F6B26' };

function NotificationRow({ item, onPress, onMenu, selected, selectionMode, onToggleSelect }: {
  item: Notification;
  onPress?: () => void;
  onMenu?: () => void;
  selected?: boolean;
  selectionMode?: boolean;
  onToggleSelect?: () => void;
}) {
  const { t } = useI18n();
  const isUnread = isNotifUnread(item);
  const category = String((item as any).category || 'system');
  const icon = NOTIF_ICONS[category] || 'notifications-outline';
  const tone = ALERT_TONES[category] || ALERT_TONE_DEFAULT;
  const stamp = item.createdAt || item.created_at;
  const preview = item.body || item.message || '';
  // The feed aggregates every workspace — label each row so a payment or
  // approval alert is never ambiguous about which chama it belongs to.
  const wsName = String((item as any)?.chama_id?.name || '');
  const handlePress = () => {
    if (selectionMode) {
      onToggleSelect?.();
      return;
    }
    onPress?.();
    const id = notifId(item);
    if (id) router.push({ pathname: '/notification', params: { id } } as any);
  };
  return (
    <Pressable
      onPress={handlePress}
      onLongPress={onToggleSelect}
      delayLongPress={350}
      style={({ pressed }) => [
        styles.notifRow,
        pressed && { backgroundColor: colors.paper },
        selected && styles.notifRowSelected,
      ]}
    >
      <View style={[styles.notifIcon, { backgroundColor: tone.bg }]}>
        <Ionicons name={icon} size={20} color={tone.fg} />
      </View>
      <View style={styles.notifMid}>
        <View style={styles.notifTitleRow}>
          <Text style={[styles.notifTitle, isUnread && styles.notifTitleUnread]} numberOfLines={1}>{item.title || item.type || t('notifFallback')}</Text>
          {stamp ? <Text style={styles.notifTime}>{timeAgo(stamp)}</Text> : null}
        </View>
        {preview ? <Text style={styles.notifPreview} numberOfLines={1}>{preview}</Text> : null}
        {wsName ? <Text style={styles.notifWs} numberOfLines={1}>{wsName}</Text> : null}
      </View>
      {selectionMode ? (
        <View style={[styles.notifCheck, selected && styles.notifCheckOn]}>
          {selected ? <Ionicons name="checkmark" size={14} color={colors.white} /> : null}
        </View>
      ) : (
        <>
          {isUnread && <View style={styles.notifDot} />}
          {onMenu ? (
            <Pressable
              onPress={onMenu}
              hitSlop={10}
              style={styles.notifMenuBtn}
              accessibilityRole="button"
              accessibilityLabel={t('notifActions')}
            >
              <Ionicons name="ellipsis-vertical" size={17} color={colors.muted} />
            </Pressable>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

export default function InboxScreen() {
  const { t } = useI18n();
  const { workspace, user } = useAuth();
  const queryClient = useQueryClient();

  const workspaceId = workspace?._id || workspace?.id;
  const announceSeenKey = `announcements:lastSeen:${workspaceId || 'none'}`;
  const [segment, setSegment] = useState<Segment>('chat');
  const [alertFilter, setAlertFilter] = useState<'all' | 'money' | 'approvals' | 'group'>('all');
  const [composeSheetOpen, setComposeSheetOpen] = useState(false);
  const [chatThreadOpen, setChatThreadOpen] = useState(false);
  const chatScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const stickToBottom = useRef(true);
  const itemOffsets = useRef<Record<string, number>>({});
  const didInitialScroll = useRef(false);
  const positionedRef = useRef(false);
  const prevMsgCount = useRef(0);
  const userId = String((user as any)?.id || (user as any)?._id || '');
  const msgSenderId = (m: any) => String(m.sender_id?.id || m.sender_id || m.sender?.id || m.user_id || m.user?.id || '');
  const workspaceType = workspace?.type === 'contribution-group' ? 'contribution-group' : 'chama';
  const avatarUri = (u?: string) => {
    if (!u) return undefined;
    if (u.startsWith('http')) return u;
    const origin = (api.defaults.baseURL || '').replace(/\/api(\/v\d+)?\/?$/, '');
    return `${origin}${u.startsWith('/') ? '' : '/'}${u}`;
  };
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [atBottom, setAtBottom] = useState(true);

  // The inbox keeps every notice — read ones stay until the member
  // archives or deletes them. Chat messages and announcements are filtered
  // out below; they live in their own sections.
  const [notifView, setNotifView] = useState<'active' | 'archived'>('active');
  const notifQuery = useNotifications(workspaceId);
  const archivedQuery = useNotifications(workspaceId, { archived: true, enabled: notifView === 'archived' });

  const announceQuery = useAnnouncements();
  const announceActions = useAnnouncementActions();
  const [composeOpen, setComposeOpen] = useState(false);
  const [announceTitle, setAnnounceTitle] = useState('');
  const [announceBody, setAnnounceBody] = useState('');
  const [announceReason, setAnnounceReason] = useState('');
  const [announceError, setAnnounceError] = useState('');

  const wsRole = String(workspace?.role || 'member').toLowerCase().replace(' ', '_');
  const wsType = String(workspace?.type || 'chama');
  // Workspace chat only exists for chama-family + contribution-group
  // workspaces with the chat module enabled — anything else 403s.
  const chatSupported = wsType !== 'business'
    && (!Array.isArray(workspace?.modules) || workspace.modules.includes('chat'));
  const canSubmitAnnounce = canSubmitAnnouncements(wsRole, wsType);
  const canApproveAnnounce = canApproveAnnouncement(wsRole, wsType);
  const canPinAnnounce = canPinAnnouncement(wsRole, wsType);
  const canDeleteAnnounce = canDeleteAnnouncement(wsRole, wsType);

  const chatQuery = useQuery({
    queryKey: ['workspace-chat', workspaceId],
    enabled: Boolean(workspaceId) && chatSupported,
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/chat/workspace/${workspaceId}`, { params: { workspaceType } }));
      if (Array.isArray(res)) return res;
      if (Array.isArray(res?.messages)) return res.messages;
      if (Array.isArray(res?.data)) return res.data;
      return [];
    },
    staleTime: 15_000,
    refetchInterval: segment === 'chat' ? 15_000 : 30_000,
  });

  // The bell feed only carries platform/system notices — chat messages and
  // announcements live in their own sections with their own badges.
  const notificationsList: Notification[] = (Array.isArray(notifQuery.data) ? notifQuery.data : [])
    .filter((n: any) => !isChatNotice(n) && !isAnnouncementNotice(n));

  const unreadCount = notificationsList.filter(isNotifUnread).length;

  // Archived notices — fetched lazily only while the Archived view is open.
  const archivedList: Notification[] = (Array.isArray(archivedQuery.data) ? archivedQuery.data : [])
    .filter((n: any) => !isChatNotice(n) && !isAnnouncementNotice(n));

  // Multi-select for bulk archive/delete/unarchive — entered via long-press.
  const [selectedNotifs, setSelectedNotifs] = useState<Set<string>>(new Set());
  const notifSelecting = selectedNotifs.size > 0;
  const [notifMenuId, setNotifMenuId] = useState<string | null>(null);
  const toggleNotifSelect = useCallback((id: string) => {
    setSelectedNotifs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);
  const exitNotifSelect = useCallback(() => setSelectedNotifs(new Set()), []);
  // Selection/menu state resets happen in the segment + view switch handlers.

  // Pinned announcements float to the top; everything else stays in
  // the backend's newest-first order.
  const announcementsList: any[] = useMemo(() => {
    const arr = Array.isArray(announceQuery.data) ? [...announceQuery.data] : [];
    const isPinned = (a: any) => Boolean(a.is_pinned ?? a.isPinned ?? a.pinned);
    return arr.sort((a, b) => Number(isPinned(b)) - Number(isPinned(a)));
  }, [announceQuery.data]);

  // Backend returns newest-first; WhatsApp-style chat shows oldest at top,
  // newest pinned to the bottom. Deduped by id so optimistic/socket copies
  // never render twice.
  const seenMsgIds = new Set<string>();
  const chatMessages = (Array.isArray(chatQuery.data) ? chatQuery.data : [])
    .filter((m: any) => {
      const id = String(m._id || m.id || '');
      if (!id || seenMsgIds.has(id)) return false;
      seenMsgIds.add(id);
      return true;
    })
    .slice()
    .sort((a: any, b: any) => new Date(a.createdAt || a.created_at || 0).getTime() - new Date(b.createdAt || b.created_at || 0).getTime());
  // Alert chips — Money / Approvals / Group split the bell feed by category.
  const filteredNotifs = useMemo(() => {
    const source = notifView === 'archived' ? archivedList : notificationsList;
    if (alertFilter === 'all' || notifView === 'archived') return source;
    return source.filter((n: any) => {
      const cat = String(n?.category || 'system');
      if (alertFilter === 'money') return cat === 'financial';
      if (alertFilter === 'approvals') return cat === 'approval';
      return cat !== 'financial' && cat !== 'approval';
    });
  }, [notificationsList, archivedList, alertFilter, notifView]);

  const isTodayStamp = (v?: string) => {
    if (!v) return false;
    const d = new Date(v);
    return !Number.isNaN(d.getTime()) && d.toDateString() === new Date().toDateString();
  };
  const todayNotifs = filteredNotifs.filter((n: any) => isTodayStamp(n.createdAt || n.created_at));
  const earlierNotifs = filteredNotifs.filter((n: any) => !isTodayStamp(n.createdAt || n.created_at));

  // Cross-workspace activity — the Chats tab only shows the ACTIVE
  // workspace's conversation; other chamas surface their unread counts on
  // the workspace switcher instead of here.
  const workspaceActivity = useWorkspaceActivity();
  const activeConversation = workspaceActivity.active;

  const openConversation = () => {
    setChatThreadOpen(true);
  };

  // ---- Cross-section badges & alerts ----
  // Unread chat messages: others' messages not yet in my read_by list.
  const msgUnreadCount = chatMessages.filter((m: any) => {
    if (msgSenderId(m) === userId) return false;
    return Array.isArray(m.read_by) && !(m.read_by as string[]).includes(userId);
  }).length;

  // Announcements newer than the last time this workspace's list was opened.
  const [announceSeenAt, setAnnounceSeenAt] = useState<number>(0);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(announceSeenKey).then((raw) => {
      if (!active) return;
      const seen = raw ? Number(raw) : 0;
      setAnnounceSeenAt(seen);
      // First run: everything already posted counts as seen — the badge is
      // for *new* announcements, not the archive.
      if (!raw && announcementsList.length) {
        const newest = Math.max(...announcementsList.map((a: any) => new Date(a.createdAt || a.created_at || 0).getTime()));
        AsyncStorage.setItem(announceSeenKey, String(newest)).catch(() => {});
        setAnnounceSeenAt(newest);
      }
    }).catch(() => {});
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [announceSeenKey]);

  const announceIsFresh = (a: any) => {
    const status = String(a.status || 'approved').toLowerCase();
    if (status === 'pending' || status === 'rejected') return false;
    return new Date(a.createdAt || a.created_at || 0).getTime() > announceSeenAt;
  };
  const announceBadge = useMemo(
    () => (segment === 'announcements' ? 0 : announcementsList.filter(announceIsFresh).length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [announcementsList, announceSeenAt, segment]
  );

  // Mark announcements seen when their section is opened (event handler,
  // not an effect — keeps renders clean).
  const markAnnouncementsSeen = useCallback(() => {
    const now = Date.now();
    setAnnounceSeenAt(now);
    AsyncStorage.setItem(announceSeenKey, String(now)).catch(() => {});
    // Let the app-wide badge hook re-read the watermark instantly.
    queryClient.invalidateQueries({ queryKey: ['announce-seen', workspaceId] });
  }, [announceSeenKey, workspaceId, queryClient]);

  // Keep the "seen" watermark current the whole time the announcements
  // section is open — a post that arrives while you're looking at the
  // list shouldn't badge again after you leave. Deferred so the state
  // update doesn't run synchronously inside the effect body.
  useEffect(() => {
    if (segment !== 'announcements') return;
    const timer = setTimeout(markAnnouncementsSeen, 0);
    return () => clearTimeout(timer);
  }, [segment, announcementsList.length, markAnnouncementsSeen]);

  // Toasts for new messages/announcements/notices are fired globally by
  // <RealtimeEvents /> — the tab badge is owned by the tabs layout via
  // useInboxBadge, so both always move together.

  // Offline-safe: a failed call with NO server response means we're offline —
  // queue the idempotent action instead of dropping it. HTTP errors are real
  // failures and stay dropped.
  const queueIfOffline = (label: string, method: 'post' | 'patch' | 'delete', url: string, body?: unknown) =>
    (err: any) => { if (!err?.response) void enqueueAction({ label, method, url, body }); };

  const markAllNotificationsRead = () => {
    api.patch('/notifications/read-all', { workspaceId })
      .then(() => queryClient.invalidateQueries({ queryKey: ['notifications'] }))
      .catch(queueIfOffline('Mark all notifications read', 'patch', '/notifications/read-all', { workspaceId }));
  };

  const msgTime = (m: any) => new Date(m.createdAt || m.created_at || 0).getTime();
  const sameDay = (a: any, b: any) => {
    const da = new Date(a.createdAt || a.created_at || 0);
    const db = new Date(b.createdAt || b.created_at || 0);
    return da.toDateString() === db.toDateString();
  };
  const dayLabel = (m: any) => {
    const d = new Date(m.createdAt || m.created_at || 0);
    const today = new Date();
    const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return t('today');
    if (d.toDateString() === yesterday.toDateString()) return t('yesterday');
    return d.toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined });
  };

  // Build render items: date separators + messages grouped by sender.
  type ChatItem =
    | { kind: 'date'; key: string; label: string }
    | { kind: 'msg'; key: string; msg: any; mine: boolean; sender: string; avatar?: string; showHeader: boolean; continuation: boolean };
  const chatItems: ChatItem[] = [];
  chatMessages.forEach((msg: any, i: number) => {
    const prev = chatMessages[i - 1];
    if (!prev || !sameDay(prev, msg)) {
      chatItems.push({ kind: 'date', key: `d-${i}`, label: dayLabel(msg) });
    }
    const mine = msgSenderId(msg) === userId;
    const sender = msg.sender?.name || msg.user?.name || msg.sender_name || '';
    const avatar = msg.sender?.avatar || msg.user?.avatar || undefined;
    const continuation = Boolean(prev)
      && sameDay(prev, msg)
      && !mine === !(msgSenderId(prev) === userId)
      && msgSenderId(prev) === msgSenderId(msg)
      && Math.abs(msgTime(msg) - msgTime(prev)) < 5 * 60 * 1000;
    chatItems.push({
      kind: 'msg',
      key: msg._id || msg.id || `m-${i}`,
      msg,
      mine,
      sender,
      avatar,
      showHeader: !mine && !continuation,
      continuation,
    });
  });

  // First message from someone else that I haven't read yet — the chat
  // opens scrolled to it (like WhatsApp's unread position). If everything
  // is read, it opens at the latest message instead.
  const firstUnreadItem = chatItems.find(
    (item) =>
      item.kind === 'msg' &&
      !item.mine &&
      // Only trust read_by when the backend actually returns it — otherwise
      // every message would look unread and the chat would open at the top.
      Array.isArray(item.msg.read_by) &&
      !(item.msg.read_by as string[]).includes(userId)
  );

  useEffect(() => {
    didInitialScroll.current = false;
    positionedRef.current = false;
    prevMsgCount.current = 0;
    itemOffsets.current = {};
  }, [workspaceId]);

  useEffect(() => {
    if (segment !== 'chat' || didInitialScroll.current || chatMessages.length === 0 || !workspaceId) return;
    didInitialScroll.current = true;
    setTimeout(() => {
      const target = firstUnreadItem ? itemOffsets.current[firstUnreadItem.key] : undefined;
      if (target != null) {
        chatScrollRef.current?.scrollTo({ y: Math.max(0, target - 70), animated: false });
        stickToBottom.current = false;
      } else {
        chatScrollRef.current?.scrollToEnd({ animated: false });
        stickToBottom.current = true;
      }
      positionedRef.current = true;
    }, 350);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segment, chatMessages.length]);

  // Mark the conversation read for as long as the chat section is open —
  // not just on first open — so the badge only counts messages the member
  // hasn't actually seen. Debounced so a burst of arrivals is one call.
  useEffect(() => {
    if (segment !== 'chat' || !workspaceId || !msgUnreadCount) return;
    const timer = setTimeout(() => {
      api.post(`/chat/workspace/${workspaceId}/read`, {
        workspaceType,
        conversationType: 'workspace',
      })
        .then(() => queryClient.invalidateQueries({ queryKey: ['workspace-chat', workspaceId] }))
        .catch(() => {});
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segment, msgUnreadCount, workspaceId]);

  // Notifications stay unread until each one is opened — the badge only
  // drops by the number the member actually viewed.

  // When the keyboard opens, keep the newest message visible above the
  // composer — same as WhatsApp.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      setTimeout(() => {
        chatScrollRef.current?.scrollToEnd({ animated: true });
        stickToBottom.current = true;
      }, 250);
    });
    return () => sub.remove();
  }, []);

  // Every new message (sent or received via socket) pops into view —
  // scrolls to the bottom automatically once the chat has been positioned.
  useEffect(() => {
    const grew = chatMessages.length > prevMsgCount.current;
    prevMsgCount.current = chatMessages.length;
    if (!grew || segment !== 'chat' || !positionedRef.current) return;
    const t = setTimeout(() => {
      chatScrollRef.current?.scrollToEnd({ animated: true });
      stickToBottom.current = true;
    }, 80);
    return () => clearTimeout(t);
  }, [chatMessages.length, segment]);

  const sendChatMessage = async (payload: { message: string; attachments: any[] }) => {
    const { message, attachments } = payload;
    if ((!message && !(attachments?.length)) || !workspaceId || chatSending) return;
    setChatInput('');
    stickToBottom.current = true;
    setChatSending(true);

    // Optimistic bubble — appears instantly, replaced by the real message
    // once the server responds and the query refetches.
    const tempId = `opt-${Date.now()}`;
    const optimistic = {
      _id: tempId,
      id: tempId,
      message,
      attachments: attachments?.length ? attachments : undefined,
      sender: { id: userId, name: (user as any)?.name || t('you') },
      created_at: new Date().toISOString(),
      read_by: [userId],
    };
    queryClient.setQueryData(['workspace-chat', workspaceId], (old: any) =>
      [optimistic, ...(Array.isArray(old) ? old : [])]
    );

    try {
      await api.post(`/chat/workspace/${workspaceId}`, {
        workspaceType,
        message,
        attachments: attachments?.length ? attachments : undefined,
      });
      chatQuery.refetch();
    } catch {
      setChatInput(message);
      queryClient.setQueryData(['workspace-chat', workspaceId], (old: any) =>
        (Array.isArray(old) ? old : []).filter((m: any) => String(m._id || m.id) !== tempId)
      );
    } finally {
      setChatSending(false);
    }
  };

  const notifViewQuery = notifView === 'archived' ? archivedQuery : notifQuery;

  const isRefreshing = segment === 'notifications' ? notifViewQuery.isRefetching
    : segment === 'announcements' ? announceQuery.isRefetching
    : segment === 'chat' ? chatQuery.isRefetching : false;

  const onRefresh = () => {
    if (segment === 'notifications') notifViewQuery.refetch();
    if (segment === 'announcements') announceQuery.refetch();
    if (segment === 'chat') chatQuery.refetch();
  };

  const chatList = (
    <>
      {chatQuery.isLoading && (
        <Card><Text style={styles.notifBody}>{t('loadingMessages')}</Text></Card>
      )}
      {!chatQuery.isLoading && chatMessages.length === 0 && (
        <EmptyState
          icon="chatbubbles-outline"
          title={t('noMessages')}
          description={t('noMessagesDesc')}
        />
      )}
      {chatItems.map((item) => {
        if (item.kind === 'date') {
          return (
            <View key={item.key} style={styles.dateRow}>
              <View style={styles.dateChip}>
                <Text style={styles.dateChipText}>{item.label}</Text>
              </View>
            </View>
          );
        }
        const { msg, mine, sender, avatar, showHeader, continuation } = item;
        const text = msg.message || msg.content || msg.text || '';
        const time = msg.createdAt || msg.created_at;
        return (
          <View
            key={item.key}
            onLayout={(e) => { itemOffsets.current[item.key] = e.nativeEvent.layout.y; }}
            style={[styles.bubbleRow, mine ? styles.bubbleRowUser : styles.bubbleRowOther, continuation && styles.bubbleRowContinuation]}
          >
            {!mine && (
              <View style={styles.senderAvatarSlot}>
                {!continuation && (
                  <View style={styles.senderAvatar}>
                    {avatarUri(avatar) ? (
                      <Image source={{ uri: avatarUri(avatar) }} style={styles.senderAvatarImg} />
                    ) : (
                      <Text style={styles.senderAvatarText}>{(sender || '?').slice(0, 1).toUpperCase()}</Text>
                    )}
                  </View>
                )}
              </View>
            )}
            <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther, continuation && (mine ? styles.bubbleMineCont : styles.bubbleOtherCont)]}>
              {showHeader && sender ? <Text style={styles.senderName}>{sender}</Text> : null}
              <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>{text}</Text>
              <ChatAttachments attachments={msg.attachments} />
              {time ? (
                <Text style={[styles.bubbleTime, mine && styles.bubbleTimeMine]}>
                  {new Date(time).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </>
  );

  const singleNotifAction = (id: string, action: 'archive' | 'unarchive' | 'delete') => {
    const path = action === 'delete' ? `/notifications/${id}` : `/notifications/${id}/${action}`;
    const request = action === 'delete' ? api.delete(path) : api.patch(path);
    return request
      .then(() => { void notifQuery.refetch(); void archivedQuery.refetch(); })
      .catch(queueIfOffline(`${action} notification`, action === 'delete' ? 'delete' : 'patch', path));
  };

  const runBulkNotifAction = (action: 'archive' | 'unarchive' | 'delete') => {
    const ids = [...selectedNotifs];
    if (!ids.length) return;
    setSelectedNotifs(new Set());
    void Promise.all(ids.map((id) => singleNotifAction(id, action)));
  };

  const renderNotification = (item: any, i: number) => {
    const id = notifId(item);
    return (
      <NotificationRow
        key={id || i}
        item={item}
        selected={Boolean(id && selectedNotifs.has(id))}
        selectionMode={notifSelecting}
        onToggleSelect={id ? () => toggleNotifSelect(id) : undefined}
        onMenu={id ? () => setNotifMenuId(id) : undefined}
        onPress={() => {
          if (id && !item.read && item.state !== 'read') {
            api.patch(`/notifications/${id}/read`)
              .then(() => queryClient.invalidateQueries({ queryKey: ['notifications'] }))
              .catch(queueIfOffline('Mark notification read', 'patch', `/notifications/${id}/read`));
          }
        }}
      />
    );
  };

  const inboxTabs: { key: Segment; label: string; badge: number }[] = [
    { key: 'chat', label: t('inboxTabChats'), badge: msgUnreadCount },
    { key: 'announcements', label: t('segAnnouncements'), badge: announceBadge },
    { key: 'notifications', label: t('inboxTabAlerts'), badge: unreadCount },
  ];

  const alertChips: { key: typeof alertFilter; label: string }[] = [
    { key: 'all', label: t('filterAll') },
    { key: 'money', label: t('chipMoney') },
    { key: 'approvals', label: t('chipApprovals') },
    { key: 'group', label: t('chipGroup') },
  ];

  const openComposeSheet = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    setComposeSheetOpen(true);
  };

  const memberCountLabel = (() => {
    const count = (workspace as any)?.member_count ?? (workspace as any)?.memberCount ?? (workspace as any)?.members?.length;
    return typeof count === 'number' && count > 0 ? `${count} ${t('membersLower')}` : t('groupChat');
  })();

  return (
    <Screen padBottom={false}>
      {/* Header — title + workspace, search + compose actions */}
      <View style={styles.topBar}>
        <View style={styles.topMeta}>
          <Text style={styles.title}>{t('inbox')}</Text>
          <Text style={styles.wsSub} numberOfLines={1}>{workspace?.name || ''}</Text>
        </View>
        <Pressable
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.85 }]}
          onPress={() => router.push('/search' as any)}
          accessibilityRole="button"
          accessibilityLabel={t('a11ySearch')}
        >
          <Ionicons name="search" size={19} color={colors.ink} />
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.plusBtn, pressed && { opacity: 0.85 }]}
          onPress={openComposeSheet}
          accessibilityRole="button"
          accessibilityLabel={t('a11yMoreOptions')}
        >
          <Ionicons name="add" size={22} color="#fff" />
        </Pressable>
      </View>

      {/* Underline tabs — Chats / Announcements / Alerts with count pills */}
      <View style={styles.tabsRow}>
        {inboxTabs.map((tb) => {
          const on = segment === tb.key;
          return (
            <Pressable
              key={tb.key}
              style={styles.tab}
              onPress={() => {
                if (tb.key === 'announcements') markAnnouncementsSeen();
                if (tb.key === 'chat') setChatThreadOpen(false);
                setSelectedNotifs(new Set());
                setNotifMenuId(null);
                setSegment(tb.key);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <View style={styles.tabLabelRow}>
                <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>{tb.label}</Text>
                {tb.badge > 0 && (
                  <View style={styles.tabPill}>
                    <Text style={styles.tabPillText}>{tb.badge > 9 ? '9+' : tb.badge}</Text>
                  </View>
                )}
              </View>
              {on && <View style={styles.tabIndicator} />}
            </Pressable>
          );
        })}
      </View>

      {segment === 'chat' ? (
        chatThreadOpen ? (
          <KeyboardAvoidingView style={styles.chatWrap} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            {/* Thread sub-header — back to the conversation list */}
            <View style={styles.threadBar}>
              <Pressable
                onPress={() => setChatThreadOpen(false)}
                style={styles.threadBack}
                accessibilityRole="button"
                accessibilityLabel={t('a11yGoBack')}
                hitSlop={8}
              >
                <Ionicons name="chevron-back" size={22} color={colors.ink} />
              </Pressable>
              <View style={styles.threadAvatar}>
                <Ionicons name="people" size={18} color="#0F7A2E" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.threadName} numberOfLines={1}>{workspace?.name || t('groupChat')}</Text>
                <Text style={styles.threadSub} numberOfLines={1}>{memberCountLabel}</Text>
              </View>
            </View>
            <ScrollView
              ref={chatScrollRef}
              style={styles.chatScroll}
              contentContainerStyle={styles.chatList}
              showsVerticalScrollIndicator={false}
              onScroll={(e) => {
                const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
                const nearBottom = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80;
                stickToBottom.current = nearBottom;
                setAtBottom((prev) => (prev === nearBottom ? prev : nearBottom));
              }}
              scrollEventThrottle={100}
              onContentSizeChange={() => {
                if (stickToBottom.current) chatScrollRef.current?.scrollToEnd({ animated: false });
              }}
            >
              {chatList}
            </ScrollView>
            <ChatComposer
              value={chatInput}
              onChangeText={setChatInput}
              onSend={sendChatMessage}
              sending={chatSending}
              placeholder={t('messagePlaceholder')}
            />
            {!atBottom && chatMessages.length > 0 && (
              <View style={styles.scrollDownWrap} pointerEvents="box-none">
                <Pressable
                  style={styles.scrollDownBtn}
                  onPress={() => {
                    chatScrollRef.current?.scrollToEnd({ animated: true });
                    stickToBottom.current = true;
                    setAtBottom(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t('scrollLatest')}
                >
                  <Ionicons name="chevron-down" size={22} color={colors.white} />
                </Pressable>
              </View>
            )}
          </KeyboardAvoidingView>
        ) : (
          /* Chats tab — conversation list (group + direct messages) */
          <ScrollView
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={'#0F7A2A'} />
            }
          >
            {/* Chats tab — the active workspace's group chat + DMs only.
                Switching groups happens exclusively in the workspace
                switcher, never from inside a conversation. */}
            <Pressable
              style={({ pressed }) => [styles.convRow, pressed && { backgroundColor: colors.paper }]}
              onPress={openConversation}
              accessibilityRole="button"
            >
              <View style={styles.convAvatarGroup}>
                <Text style={styles.convAvatarText}>{(workspace?.name || 'G').trim().slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={styles.convMid}>
                <View style={styles.convTopRow}>
                  <Text style={[styles.convName, (activeConversation?.messages ?? 0) > 0 && styles.convNameUnread]} numberOfLines={1}>
                    {workspace?.name || t('groupChat')}
                  </Text>
                  {activeConversation?.lastTime ? <Text style={styles.convTime}>{timeAgo(activeConversation.lastTime)}</Text> : null}
                </View>
                <View style={styles.convBottomRow}>
                  <Text style={[styles.convPreview, (activeConversation?.messages ?? 0) > 0 && styles.convPreviewUnread]} numberOfLines={1}>
                    {activeConversation?.lastText
                      ? `${activeConversation.lastSender ? `${activeConversation.lastSender}: ` : ''}${activeConversation.lastText}`
                      : t('noMessagesYet')}
                  </Text>
                  {(activeConversation?.messages ?? 0) > 0 && (
                    <View style={styles.convBadge}>
                      <Text style={styles.convBadgeText}>{(activeConversation?.messages ?? 0) > 9 ? '9+' : activeConversation?.messages}</Text>
                    </View>
                  )}
                </View>
              </View>
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.convRow, pressed && { backgroundColor: colors.paper }]}
              onPress={() => router.push('/dm' as any)}
              accessibilityRole="button"
            >
              <View style={styles.convAvatarDm}>
                <Ionicons name="chatbubbles" size={20} color="#0F7A2E" />
              </View>
              <View style={styles.convMid}>
                <View style={styles.convTopRow}>
                  <Text style={styles.convName} numberOfLines={1}>{t('directMessages')}</Text>
                </View>
                <View style={styles.convBottomRow}>
                  <Text style={styles.convPreview} numberOfLines={1}>{t('directMessagesSub')}</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                </View>
              </View>
            </Pressable>
          </ScrollView>
        )
      ) : (
        <View style={styles.alertsWrap}>
          {/* Filter chips — alerts only, hidden while multi-selecting or viewing archive */}
          {segment === 'notifications' && !notifSelecting && notifView === 'active' && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
              keyboardShouldPersistTaps="handled"
            >
              {alertChips.map((chip) => {
                const on = alertFilter === chip.key;
                return (
                  <Pressable
                    key={chip.key}
                    onPress={() => setAlertFilter(chip.key)}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{chip.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {/* Multi-select action bar — replaces the chips row while selecting */}
          {segment === 'notifications' && notifSelecting && (
            <View style={styles.selectBar}>
              <Pressable onPress={exitNotifSelect} hitSlop={8} style={styles.selectBarBtn} accessibilityRole="button">
                <Ionicons name="close" size={18} color={colors.ink} />
              </Pressable>
              <Text style={styles.selectBarCount}>{t('selectedCount', { count: selectedNotifs.size })}</Text>
              <View style={{ flex: 1 }} />
              <Pressable
                onPress={() => runBulkNotifAction(notifView === 'archived' ? 'unarchive' : 'archive')}
                style={styles.selectBarBtn}
                accessibilityRole="button"
              >
                <Ionicons name={notifView === 'archived' ? 'archive-outline' : 'archive'} size={17} color={colors.ink} />
                <Text style={styles.selectBarText}>{notifView === 'archived' ? t('unarchive') : t('archive')}</Text>
              </Pressable>
              <Pressable onPress={() => runBulkNotifAction('delete')} style={styles.selectBarBtn} accessibilityRole="button">
                <Ionicons name="trash-outline" size={17} color={colors.red} />
                <Text style={[styles.selectBarText, { color: colors.red }]}>{t('delete')}</Text>
              </Pressable>
            </View>
          )}

          {/* Archive toggle — only when not multi-selecting */}
          {segment === 'notifications' && !notifSelecting && (
            <Pressable
              style={styles.archivedRow}
              onPress={() => {
                setSelectedNotifs(new Set());
                setNotifMenuId(null);
                setNotifView((v) => (v === 'active' ? 'archived' : 'active'));
              }}
              accessibilityRole="button"
            >
              {notifView === 'archived' ? (
                <Ionicons name="arrow-back" size={16} color={colors.green} />
              ) : (
                <Ionicons name="archive-outline" size={16} color={colors.green} />
              )}
              <Text style={styles.archivedRowText}>
                {notifView === 'archived' ? t('backToAlerts') : t('archivedNotices')}
              </Text>
              {notifView === 'active' ? (
                <Ionicons name="chevron-forward" size={15} color={colors.muted} />
              ) : null}
            </Pressable>
          )}

          <ScrollView
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={'#0F7A2A'} />
            }
          >
            {/* Alerts — Today / Earlier groups */}
            {segment === 'notifications' && (
              <>
                {notifViewQuery.isLoading && [1,2,3].map(i => (
                  <Card key={i} style={{ gap: 10 }}>
                    <View style={{ height: 14, backgroundColor: colors.line, borderRadius: 7, width: '50%' }} />
                    <View style={{ height: 12, backgroundColor: colors.line, borderRadius: 6, width: '75%' }} />
                  </Card>
                ))}
                {!notifViewQuery.isLoading && filteredNotifs.length === 0 && (
                  <EmptyState
                    icon={notifView === 'archived' ? 'archive-outline' : 'notifications-off-outline'}
                    title={notifView === 'archived' ? t('archivedEmpty') : t('allCaughtUp')}
                    description={notifView === 'archived' ? t('archivedEmptyDesc') : t('notifDesc')}
                  />
                )}
                {notifView === 'active' && unreadCount > 0 && !notifSelecting && (
                  <View style={styles.groupHeader}>
                    <Text style={styles.groupTitle}>{t('unreadNotices', { count: unreadCount })}</Text>
                    <Pressable onPress={markAllNotificationsRead} hitSlop={8}>
                      <Text style={styles.markAllRead}>{t('markAllRead')}</Text>
                    </Pressable>
                  </View>
                )}
                {todayNotifs.length > 0 && (
                  <>
                    <Text style={styles.dayLabel}>{t('today')}</Text>
                    {todayNotifs.map(renderNotification)}
                  </>
                )}
                {earlierNotifs.length > 0 && (
                  <>
                    <Text style={styles.dayLabel}>{t('earlierNotices')}</Text>
                    {earlierNotifs.map(renderNotification)}
                  </>
                )}
                {notifViewQuery.isError && (
                  <Card>
                    <Text style={styles.error}>{t('notifLoadError')}</Text>
                    <Pressable onPress={() => notifViewQuery.refetch()}>
                      <Text style={styles.retry}>{t('tapToRetry')}</Text>
                    </Pressable>
                  </Card>
                )}
              </>
            )}

            {/* Announcements — mockup cards: meta tags, title, body, actions */}
            {segment === 'announcements' && (
              <>
                {announceQuery.isLoading && [1,2].map(i => (
                  <Card key={i} style={{ gap: 10 }}>
                    <View style={{ height: 14, backgroundColor: colors.line, borderRadius: 7, width: '55%' }} />
                    <View style={{ height: 40, backgroundColor: colors.line, borderRadius: 8 }} />
                  </Card>
                ))}
                {!announceQuery.isLoading && announcementsList.length === 0 && (
                  <EmptyState icon="megaphone-outline" title={t('noAnnouncements')} description={t('announceDesc')} />
                )}
                {announcementsList.map((item: any, i: number) => {
                  const id = String(item._id || item.id || '');
                  const pinned = Boolean(item.is_pinned ?? item.isPinned ?? item.pinned);
                  const status = String(item.status || 'approved').toLowerCase();
                  const isPending = status === 'pending';
                  const isFresh = announceIsFresh(item);
                  const author = item.created_by?.name || '';
                  const stamp = item.createdAt || item.created_at;
                  return (
                    <View
                      key={id || i}
                      style={[styles.annCard, pinned && styles.annCardPinned]}
                    >
                      <View style={styles.annMetaRow}>
                        <View style={styles.annTags}>
                          {pinned && <Ionicons name="pin" size={13} color="#0F7A2E" />}
                          {isFresh && (
                            <View style={styles.tagGreen}>
                              <Text style={styles.tagGreenText}>{t('newPill')}</Text>
                            </View>
                          )}
                          {isPending && (
                            <View style={styles.tagAmber}>
                              <Text style={styles.tagAmberText}>{t('pending')}</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.annMeta} numberOfLines={1}>
                          {[author, stamp ? new Date(stamp).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }) : ''].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <Text style={styles.annTitle}>{item.title || t('announcementFallback')}</Text>
                      {item.content || item.body ? (
                        <Text style={styles.annBody}>{item.content || item.body}</Text>
                      ) : null}
                      {/* Approval actions for approvers */}
                      {isPending && canApproveAnnounce && (
                        <View style={styles.announceActions}>
                          <Pressable
                            style={[styles.announceAction, styles.announceReject]}
                            onPress={() => announceActions.reject.mutate({ id })}
                          >
                            <Text style={styles.announceRejectText}>{t('reject')}</Text>
                          </Pressable>
                          <Pressable
                            style={[styles.announceAction, styles.announceApprove]}
                            onPress={() => announceActions.approve.mutate(id)}
                          >
                            <Text style={styles.announceApproveText}>{t('approve')}</Text>
                          </Pressable>
                        </View>
                      )}
                      {/* Manage actions */}
                      {!isPending && (canPinAnnounce || canDeleteAnnounce) && (
                        <View style={styles.announceActions}>
                          {canPinAnnounce && (
                            <Pressable
                              style={styles.announceAction}
                              onPress={() => announceActions.setPinned.mutate({ id, pinned: !pinned })}
                            >
                              <Ionicons name={pinned ? 'pin-outline' : 'pin'} size={14} color={'#0F7A2A'} />
                              <Text style={styles.announceManageText}>{pinned ? t('unpin') : t('pin')}</Text>
                            </Pressable>
                          )}
                          {canDeleteAnnounce && (
                            <Pressable
                              style={styles.announceAction}
                              onPress={() => announceActions.remove.mutate(id)}
                            >
                              <Ionicons name="trash-outline" size={14} color={colors.red} />
                              <Text style={[styles.announceManageText, { color: colors.red }]}>{t('delete')}</Text>
                            </Pressable>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })}
              </>
            )}
          </ScrollView>
        </View>
      )}

      {/* Compose sheet — "+" action menu */}
      <Modal visible={composeSheetOpen} transparent animationType="fade" onRequestClose={() => setComposeSheetOpen(false)}>
        <Pressable style={styles.sheetScrim} onPress={() => setComposeSheetOpen(false)}>
          <Pressable style={styles.sheetCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <Pressable
              style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: colors.paper }]}
              onPress={() => { setComposeSheetOpen(false); setChatThreadOpen(true); }}
            >
              <View style={[styles.sheetIcon, { backgroundColor: '#DDF1E1' }]}>
                <Ionicons name="people" size={20} color="#0F7A2E" />
              </View>
              <View style={styles.sheetMid}>
                <Text style={styles.sheetTitle}>{t('groupChat')}</Text>
                <Text style={styles.sheetSub}>{t('composeGroupSub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: colors.paper }]}
              onPress={() => { setComposeSheetOpen(false); router.push('/dm' as any); }}
            >
              <View style={[styles.sheetIcon, { backgroundColor: '#E8F3FF' }]}>
                <Ionicons name="chatbubbles" size={20} color="#1D4ED8" />
              </View>
              <View style={styles.sheetMid}>
                <Text style={styles.sheetTitle}>{t('directMessage')}</Text>
                <Text style={styles.sheetSub}>{t('directMessagesSub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: colors.paper }]}
              onPress={() => {
                setComposeSheetOpen(false);
                router.push({
                  pathname: '/call',
                  params: {
                    room: `${workspaceType === 'chama' ? 'chama' : 'group'}-${workspaceId}`,
                    name: workspace?.name || 'Group',
                    mode: 'video',
                  },
                } as any);
              }}
            >
              <View style={[styles.sheetIcon, { backgroundColor: '#FFF1E2' }]}>
                <Ionicons name="videocam" size={20} color="#B45309" />
              </View>
              <View style={styles.sheetMid}>
                <Text style={styles.sheetTitle}>{t('videoCall')}</Text>
                <Text style={styles.sheetSub}>{t('composeCallSub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
            {canSubmitAnnounce && (
              <Pressable
                style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: colors.paper }]}
                onPress={() => { setComposeSheetOpen(false); setAnnounceError(''); setComposeOpen(true); }}
              >
                <View style={[styles.sheetIcon, { backgroundColor: '#EFE7FF' }]}>
                  <Ionicons name="megaphone" size={20} color="#6D28D9" />
                </View>
                <View style={styles.sheetMid}>
                  <Text style={styles.sheetTitle}>{t('newAnnouncement')}</Text>
                  <Text style={styles.sheetSub}>{t('composeAnnounceSub')}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.muted} />
              </Pressable>
            )}
            <Pressable
              style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: colors.paper }]}
              onPress={() => { setComposeSheetOpen(false); router.push('/assistant' as any); }}
            >
              <View style={[styles.sheetIcon, { backgroundColor: '#E3F6E7' }]}>
                <Ionicons name="sparkles" size={20} color="#0F7A2E" />
              </View>
              <View style={styles.sheetMid}>
                <Text style={styles.sheetTitle}>{t('assistant')}</Text>
                <Text style={styles.sheetSub}>{t('composeAssistantSub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Notification action menu — opened from the "..." on each alert row */}
      <Modal visible={notifMenuId !== null} transparent animationType="fade" onRequestClose={() => setNotifMenuId(null)}>
        <Pressable style={styles.sheetScrim} onPress={() => setNotifMenuId(null)}>
          <Pressable style={styles.sheetCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            {notifView === 'archived' ? (
              <Pressable
                style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: colors.paper }]}
                onPress={() => { const id = notifMenuId; setNotifMenuId(null); if (id) void singleNotifAction(id, 'unarchive'); }}
              >
                <View style={[styles.sheetIcon, { backgroundColor: '#DDF1E1' }]}>
                  <Ionicons name="archive-outline" size={20} color="#0F7A2E" />
                </View>
                <View style={styles.sheetMid}>
                  <Text style={styles.sheetTitle}>{t('unarchive')}</Text>
                  <Text style={styles.sheetSub}>{t('unarchiveSub')}</Text>
                </View>
              </Pressable>
            ) : (
              <Pressable
                style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: colors.paper }]}
                onPress={() => { const id = notifMenuId; setNotifMenuId(null); if (id) void singleNotifAction(id, 'archive'); }}
              >
                <View style={[styles.sheetIcon, { backgroundColor: '#D9F3EF' }]}>
                  <Ionicons name="archive" size={20} color="#0B6B63" />
                </View>
                <View style={styles.sheetMid}>
                  <Text style={styles.sheetTitle}>{t('archive')}</Text>
                  <Text style={styles.sheetSub}>{t('archiveSub')}</Text>
                </View>
              </Pressable>
            )}
            <Pressable
              style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: colors.paper }]}
              onPress={() => { const id = notifMenuId; setNotifMenuId(null); if (id) void singleNotifAction(id, 'delete'); }}
            >
              <View style={[styles.sheetIcon, { backgroundColor: '#FBE3DC' }]}>
                <Ionicons name="trash-outline" size={20} color="#A3330F" />
              </View>
              <View style={styles.sheetMid}>
                <Text style={styles.sheetTitle}>{t('delete')}</Text>
                <Text style={styles.sheetSub}>{t('deleteNotifSub')}</Text>
              </View>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.sheetRow, pressed && { backgroundColor: colors.paper }]}
              onPress={() => setNotifMenuId(null)}
            >
              <View style={[styles.sheetMid, { alignItems: 'center' }]}>
                <Text style={[styles.sheetTitle, { color: colors.muted }]}>{t('cancel')}</Text>
              </View>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Announcement composer */}
      <Modal visible={composeOpen} animationType="slide" transparent onRequestClose={() => setComposeOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={styles.composeOverlay}>
            <View style={styles.composeSheet}>
              <View style={styles.composeHeader}>
                <Text style={styles.composeTitle}>{t('newAnnouncement')}</Text>
                <Pressable onPress={() => setComposeOpen(false)} hitSlop={10}>
                  <Ionicons name="close" size={22} color={colors.ink} />
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 420 }}>
                <Text style={styles.composeLabel}>{t('titleField')}</Text>
                <TextInput
                  style={styles.composeInput}
                  value={announceTitle}
                  onChangeText={setAnnounceTitle}
                  placeholder={t('announceTitlePlaceholder')}
                  maxLength={150}
                />
                <Text style={styles.composeLabel}>{t('messageLabel')}</Text>
                <TextInput
                  style={[styles.composeInput, styles.composeTextarea]}
                  value={announceBody}
                  onChangeText={setAnnounceBody}
                  placeholder={t('announceBodyPlaceholder')}
                  multiline
                  maxLength={5000}
                />
                {wsType === 'chama' ? (
                  <>
                    <Text style={styles.composeLabel}>{t('transparencyReason')}</Text>
                    <TextInput
                      style={styles.composeInput}
                      value={announceReason}
                      onChangeText={setAnnounceReason}
                      placeholder={t('transparencyPlaceholder')}
                    />
                  </>
                ) : (
                  <>
                    <Text style={styles.composeLabel}>{t('penaltyDetails')}</Text>
                    <TextInput
                      style={styles.composeInput}
                      value={announceReason}
                      onChangeText={setAnnounceReason}
                      placeholder={t('penaltyPlaceholder')}
                    />
                  </>
                )}
                {announceError ? <Text style={styles.composeError}>{announceError}</Text> : null}
                <View style={{ height: 12 }} />
                <PrimaryButton
                  title={announceActions.create.isPending ? t('posting') : t('postAnnouncement')}
                  onPress={async () => {
                    setAnnounceError('');
                    if (announceTitle.trim().length < 3) return setAnnounceError(t('errTitleShort'));
                    if (announceBody.trim().length < 3) return setAnnounceError(t('errMessageShort'));
                    if (!announceReason.trim()) return setAnnounceError(t('errReasonRequired'));
                    try {
                      await announceActions.create.mutateAsync({
                        title: announceTitle.trim(),
                        content: announceBody.trim(),
                        ...(wsType === 'chama'
                          ? { chamaDetails: { transparencyReason: announceReason.trim() } }
                          : { contributionDetails: { penaltyDetails: announceReason.trim() } }),
                      });
                      setComposeOpen(false);
                      setAnnounceTitle(''); setAnnounceBody(''); setAnnounceReason('');
                    } catch (err: any) {
                      setAnnounceError(err?.response?.data?.message || t('errPost'));
                    }
                  }}
                />
                <View style={{ height: 24 }} />
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 4,
  },
  topMeta: { flex: 1, minWidth: 0 },
  title: { color: '#0A3F22', fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  wsSub: { color: c.muted, fontSize: 12, marginTop: 1 },
  iconBtn: {
    width: 38, height: 38, borderRadius: 19,
    borderWidth: 1, borderColor: c.line,
    backgroundColor: c.white,
    alignItems: 'center', justifyContent: 'center',
  },
  plusBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: '#0F7A2A',
    alignItems: 'center', justifyContent: 'center',
  },
  // Underline tabs
  tabsRow: {
    flexDirection: 'row',
    borderBottomWidth: 1, borderBottomColor: c.line,
    marginTop: 8, marginBottom: 4,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10 },
  tabLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabLabel: { color: c.muted, fontSize: 13, fontWeight: '600' },
  tabLabelOn: { color: c.ink, fontWeight: '700' },
  tabPill: {
    minWidth: 18, height: 18, borderRadius: 9,
    backgroundColor: '#0F7A2A',
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 5,
  },
  tabPillText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  tabIndicator: {
    position: 'absolute', bottom: -1, left: '12%', right: '12%',
    height: 3, borderRadius: 3, backgroundColor: '#0F7A2A',
  },
  // Filter chips
  alertsWrap: { flex: 1 },
  chipsRow: { gap: 8, paddingHorizontal: 4, paddingVertical: 10 },
  chip: {
    paddingVertical: 6, paddingHorizontal: 13,
    borderRadius: 999, borderWidth: 1, borderColor: c.line,
    backgroundColor: c.white,
  },
  chipOn: { backgroundColor: '#DDF1E1', borderColor: '#0F7A2A' },
  chipText: { color: c.muted, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: '#0F7A2A' },
  // Conversation rows (Chats tab)
  list: { gap: 2, paddingBottom: 16 },
  convRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 11, paddingHorizontal: 4,
  },
  convAvatarGroup: {
    width: 46, height: 46, borderRadius: 15,
    backgroundColor: '#0F7A2A',
    alignItems: 'center', justifyContent: 'center',
  },
  convAvatarText: { color: '#fff', fontSize: 19, fontWeight: '800' },
  convAvatarDm: {
    width: 46, height: 46, borderRadius: 23,
    backgroundColor: '#DDF1E1',
    alignItems: 'center', justifyContent: 'center',
  },
  convMid: { flex: 1, minWidth: 0 },
  convTopRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  convName: { color: c.ink, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  convNameUnread: { fontWeight: '800' },
  convTime: { color: c.muted, fontSize: 12, fontWeight: '500' },
  convBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 },
  convPreview: { color: c.muted, fontSize: 13, flexShrink: 1 },
  convPreviewUnread: { color: c.ink, fontWeight: '600' },
  convBadge: {
    minWidth: 18, height: 18, borderRadius: 9,
    backgroundColor: '#0F7A2A',
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 5,
  },
  convBadgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  // Alert rows
  groupHeader: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 12,
    paddingTop: 12, paddingBottom: 4,
  },
  groupTitle: { color: c.muted, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  markAllRead: { color: '#0F7A2A', fontSize: 12, fontWeight: '700' },
  dayLabel: {
    color: c.muted, fontSize: 12, fontWeight: '700',
    paddingTop: 14, paddingBottom: 2, paddingHorizontal: 4,
  },
  notifRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12, paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line,
  },
  notifIcon: {
    width: 40, height: 40, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center',
  },
  notifMid: { flex: 1, minWidth: 0 },
  notifTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  notifTitle: { color: c.ink, fontSize: 14, fontWeight: '600', flex: 1, minWidth: 0 },
  notifTitleUnread: { fontWeight: '800' },
  notifTime: { color: c.muted, fontSize: 12, fontWeight: '500', flexShrink: 0, marginLeft: 8 },
  notifPreview: { color: c.muted, fontSize: 13, marginTop: 2 },
  notifWs: { color: '#0F7A2A', fontSize: 11, fontWeight: '700', marginTop: 3 },
  notifBody: { color: c.muted, fontSize: 14 },
  notifDot: {
    width: 9, height: 9, borderRadius: 5,
    backgroundColor: '#0F7A2A',
  },
  notifMenuBtn: { padding: 4, marginLeft: 2 },
  notifRowSelected: { backgroundColor: c.surfaceAlt },
  notifCheck: {
    width: 22, height: 22, borderRadius: 11,
    borderWidth: 1.5, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.white,
  },
  notifCheckOn: { backgroundColor: '#0F7A2A', borderColor: '#0F7A2A' },
  // Multi-select action bar
  selectBar: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 4, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line,
  },
  selectBarBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, padding: 6 },
  selectBarCount: { color: c.ink, fontSize: 14, fontWeight: '800' },
  selectBarText: { color: c.ink, fontSize: 13, fontWeight: '700' },
  // Archived toggle row
  archivedRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 4, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line,
  },
  archivedRowText: { flex: 1, color: '#0F7A2A', fontSize: 13, fontWeight: '700' },
  // Announcement cards
  annCard: {
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line,
    padding: 14, marginBottom: 10,
  },
  annCardPinned: {
    borderColor: '#0F7A2A',
    backgroundColor: 'rgba(221,241,225,0.5)',
  },
  annMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
  annTags: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tagGreen: {
    backgroundColor: '#0F7A2A', borderRadius: 999,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  tagGreenText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  tagAmber: {
    backgroundColor: '#FDEBD3', borderRadius: 999,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  tagAmberText: { color: '#9A4A0B', fontSize: 11, fontWeight: '700' },
  annMeta: { color: c.muted, fontSize: 12 },
  annTitle: { color: '#0A3F22', fontSize: 15, fontWeight: '700' },
  annBody: { color: c.muted, fontSize: 13, marginTop: 4, lineHeight: 19 },
  announceActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  announceAction: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  announceReject: { borderColor: '#F3D9B8' },
  announceRejectText: { color: '#9A4A0B', fontSize: 13, fontWeight: '700' },
  announceApprove: { backgroundColor: '#0F7A2A', borderColor: '#0F7A2A' },
  announceApproveText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  announceManageText: { color: '#0F7A2A', fontSize: 13, fontWeight: '700' },
  // Thread sub-header
  chatWrap: { flex: 1 },
  threadBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 8, paddingHorizontal: 4,
    borderBottomWidth: 1, borderBottomColor: c.line,
    backgroundColor: c.paper,
  },
  threadBack: { padding: 4 },
  threadAvatar: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: '#DDF1E1',
    alignItems: 'center', justifyContent: 'center',
  },
  threadName: { color: '#0A3F22', fontSize: 15, fontWeight: '800' },
  threadSub: { color: c.muted, fontSize: 12, marginTop: 1 },
  chatScroll: { flex: 1 },
  chatList: { paddingVertical: 12, gap: 4 },
  dateRow: { alignItems: 'center', marginVertical: 8 },
  dateChip: {
    backgroundColor: c.white, borderRadius: 999,
    paddingVertical: 4, paddingHorizontal: 12,
    borderWidth: 1, borderColor: c.line,
  },
  dateChipText: { color: c.muted, fontSize: 11, fontWeight: '700' },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 4 },
  bubbleRowUser: { justifyContent: 'flex-end' },
  bubbleRowOther: { justifyContent: 'flex-start' },
  bubbleRowContinuation: { marginTop: -2 },
  senderAvatarSlot: { width: 28 },
  senderAvatar: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: '#DDF1E1',
    alignItems: 'center', justifyContent: 'center',
  },
  senderAvatarImg: { width: 28, height: 28, borderRadius: 14 },
  senderAvatarText: { color: '#0F6B26', fontSize: 12, fontWeight: '800' },
  bubble: {
    maxWidth: '78%', borderRadius: 16,
    paddingVertical: 8, paddingHorizontal: 12,
  },
  bubbleMine: { backgroundColor: '#0F7A2A', borderBottomRightRadius: 5 },
  bubbleOther: {
    backgroundColor: c.white, borderWidth: 1, borderColor: c.line,
    borderBottomLeftRadius: 5,
  },
  bubbleMineCont: { borderTopRightRadius: 10 },
  bubbleOtherCont: { borderTopLeftRadius: 10 },
  bubbleText: { color: c.ink, fontSize: 14, lineHeight: 20 },
  bubbleTextMine: { color: '#fff' },
  senderName: { color: '#0F7A2A', fontSize: 11, fontWeight: '800', marginBottom: 2 },
  bubbleTime: { color: c.muted, fontSize: 10, marginTop: 3, alignSelf: 'flex-end' },
  bubbleTimeMine: { color: 'rgba(255,255,255,0.75)' },
  scrollDownWrap: {
    position: 'absolute', right: 16, bottom: 76,
  },
  scrollDownBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#0A3F22',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#0A3F22', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
  // Compose sheet
  sheetScrim: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: c.white, borderRadius: 26,
    paddingTop: 10, paddingBottom: 24, paddingHorizontal: 8,
  },
  sheetHandle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: c.line, alignSelf: 'center', marginBottom: 10,
  },
  sheetRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 11, paddingHorizontal: 12, borderRadius: 14,
  },
  sheetIcon: {
    width: 40, height: 40, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center',
  },
  sheetMid: { flex: 1, minWidth: 0 },
  sheetTitle: { color: c.ink, fontSize: 14, fontWeight: '700' },
  sheetSub: { color: c.muted, fontSize: 12, marginTop: 1 },
  // Announcement composer (unchanged)
  composeOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  composeSheet: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, paddingBottom: 34,
  },
  composeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  composeTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  composeLabel: { fontSize: 13, fontWeight: '700', color: c.muted, marginBottom: 6, marginTop: 10 },
  composeInput: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: c.ink,
    backgroundColor: c.paper,
  },
  composeTextarea: { minHeight: 110, textAlignVertical: 'top' },
  composeError: { color: colors.red, fontSize: 13, marginTop: 10, fontWeight: '600' },
  error: { color: colors.red, fontSize: 14 },
  retry: { color: '#0F7A2A', fontSize: 14, fontWeight: '700', marginTop: 6 },
}));
