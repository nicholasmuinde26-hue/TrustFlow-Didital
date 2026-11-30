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
import { NOTIF_ICONS, isAnnouncementNotice, isChatNotice, isNotifUnread, notifId, timeAgo } from '../../src/features/notifications/meta';
import { ThemeTokens } from '../../src/theme/tokens';

type Segment = 'notifications' | 'announcements' | 'chat';

type Notification = {
  _id?: string; id?: string;
  title?: string; body?: string; message?: string;
  createdAt?: string; created_at?: string; read?: boolean; state?: string; type?: string;
};

function SegmentPill({ label, icon, active, onPress, badge }: { label: string; icon: keyof typeof Ionicons.glyphMap; active: boolean; onPress: () => void; badge?: number }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.seg, active && styles.segActive]}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
    >
      <Ionicons name={icon} size={15} color={active ? colors.white : colors.muted} />
      <Text style={[styles.segText, active && styles.segTextActive]} numberOfLines={1}>{label}</Text>
      {badge && badge > 0 ? (
        <View style={[styles.segBadge, active && styles.segBadgeActive]}>
          <Text style={styles.segBadgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

// Chat/announcement notice predicates live in
// src/features/notifications/meta — shared with the realtime listener
// and the app-wide inbox badge.

function NotificationCard({ item, onPress, onArchive, onDelete }: { item: Notification; onPress?: () => void; onArchive?: () => void; onDelete?: () => void }) {
  const { t } = useI18n();
  const isUnread = isNotifUnread(item);
  // Collapsed cards show only the headline; tapping opens the read-only
  // detail screen (which also marks the notice read). The trailing icon
  // shows an unread chevron until viewed, then a double-check mark.
  const category = String((item as any).category || 'system');
  const icon = NOTIF_ICONS[category] || 'notifications-outline';
  const stamp = item.createdAt || item.created_at;
  const trailing = isUnread
    ? { name: 'chevron-forward' as const, color: colors.orange }
    : { name: 'checkmark-done' as const, color: colors.positive };
  const handlePress = () => {
    onPress?.();
    const id = notifId(item);
    if (id) router.push({ pathname: '/notification', params: { id } } as any);
  };
  return (
    <Pressable onPress={handlePress}>
    <Card style={[styles.notifCard, isUnread && styles.notifUnread]}>
      <View style={styles.notifRow}>
        <View style={[styles.notifIcon, isUnread && styles.notifIconUnread]}>
          <Ionicons name={icon} size={18} color={isUnread ? colors.white : colors.green} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.notifTitleRow}>
            <Text style={[styles.notifTitle, isUnread && styles.notifTitleUnread]} numberOfLines={1}>{item.title || item.type || t('notifFallback')}</Text>
            {stamp ? <Text style={styles.notifTime}>{timeAgo(stamp)}</Text> : null}
          </View>
          <View style={styles.notifMetaRow}>
            {isUnread && <View style={styles.dot} />}
            <Text style={styles.notifCategory}>{category}</Text>
          </View>
        </View>
        <Ionicons name={trailing.name} size={16} color={trailing.color} />
      </View>
      {(onArchive || onDelete) && (
        <View style={styles.notifActions}>
          {onArchive && (
            <Pressable onPress={onArchive} hitSlop={8} style={styles.notifActionBtn} accessibilityRole="button" accessibilityLabel={t('archive')}>
              <Ionicons name="archive-outline" size={15} color={colors.muted} />
            </Pressable>
          )}
          {onDelete && (
            <Pressable onPress={onDelete} hitSlop={8} style={styles.notifActionBtn} accessibilityRole="button" accessibilityLabel={t('delete')}>
              <Ionicons name="trash-outline" size={15} color={colors.red} />
            </Pressable>
          )}
        </View>
      )}
    </Card>
    </Pressable>
  );
}

export default function InboxScreen() {
  const { t } = useI18n();
  const { workspace, user } = useAuth();
  const queryClient = useQueryClient();

  const workspaceId = workspace?._id || workspace?.id;
  const announceSeenKey = `announcements:lastSeen:${workspaceId || 'none'}`;
  const [segment, setSegment] = useState<Segment>('notifications');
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
  const notifQuery = useNotifications(workspaceId);

  const announceQuery = useAnnouncements();
  const announceActions = useAnnouncementActions();
  const [composeOpen, setComposeOpen] = useState(false);
  const [announceTitle, setAnnounceTitle] = useState('');
  const [announceBody, setAnnounceBody] = useState('');
  const [announceReason, setAnnounceReason] = useState('');
  const [announceError, setAnnounceError] = useState('');

  const wsRole = String(workspace?.role || 'member').toLowerCase().replace(' ', '_');
  const wsType = String(workspace?.type || 'chama');
  const canSubmitAnnounce = canSubmitAnnouncements(wsRole, wsType);
  const canApproveAnnounce = canApproveAnnouncement(wsRole, wsType);
  const canPinAnnounce = canPinAnnouncement(wsRole, wsType);
  const canDeleteAnnounce = canDeleteAnnouncement(wsRole, wsType);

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
    staleTime: 15_000,
    refetchInterval: segment === 'chat' ? 15_000 : 30_000,
  });

  // The bell feed only carries platform/system notices — chat messages and
  // announcements live in their own sections with their own badges.
  const notificationsList: Notification[] = (Array.isArray(notifQuery.data) ? notifQuery.data : [])
    .filter((n: any) => !isChatNotice(n) && !isAnnouncementNotice(n));

  // Unread first, read archive below — the list reads top-down like every
  // other inbox (Gmail/WhatsApp) instead of one undifferentiated stream.
  const { unreadNotifs, readNotifs } = useMemo(() => {
    const unread: Notification[] = [];
    const read: Notification[] = [];
    notificationsList.forEach((n: any) => (isNotifUnread(n) ? unread : read).push(n));
    return { unreadNotifs: unread, readNotifs: read };
  }, [notificationsList]);
  const unreadCount = unreadNotifs.length;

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

  const markAllNotificationsRead = () => {
    api.patch('/notifications/read-all', { workspaceId })
      .then(() => queryClient.invalidateQueries({ queryKey: ['notifications'] }))
      .catch(() => {});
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

  const isRefreshing = segment === 'notifications' ? notifQuery.isRefetching
    : segment === 'announcements' ? announceQuery.isRefetching
    : segment === 'chat' ? chatQuery.isRefetching : false;

  const onRefresh = () => {
    if (segment === 'notifications') notifQuery.refetch();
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

  const renderNotification = (item: any, i: number) => {
    const id = item._id || item.id;
    return (
      <NotificationCard
        key={id || i}
        item={item}
        onPress={() => {
          if (id && !item.read && item.state !== 'read') {
            api.patch(`/notifications/${id}/read`)
              .then(() => queryClient.invalidateQueries({ queryKey: ['notifications'] }))
              .catch(() => {});
          }
        }}
        onArchive={id ? () => api.patch(`/notifications/${id}/archive`).then(() => notifQuery.refetch()).catch(() => {}) : undefined}
        onDelete={id ? () => api.delete(`/notifications/${id}`).then(() => notifQuery.refetch()).catch(() => {}) : undefined}
      />
    );
  };

  return (
    <Screen padBottom={false}>
      {/* Workspace header — group identity + quick actions */}
      <View style={styles.topBar}>
        <View style={styles.wsAvatar}>
          <Text style={styles.wsAvatarText}>{(workspace?.name || 'C').trim().slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={styles.wsMeta}>
          <Text style={styles.eyebrow}>{t('keepConnected')}</Text>
          <Text style={styles.title} numberOfLines={1}>{workspace?.name || t('inbox')}</Text>
        </View>
        <Pressable
          style={styles.assistantBtn}
          onPress={() => router.push({
            pathname: '/call',
            params: {
              room: `${workspaceType === 'chama' ? 'chama' : 'group'}-${workspaceId}`,
              name: workspace?.name || 'Group',
              mode: 'video',
            },
          } as any)}
          accessibilityRole="button"
          accessibilityLabel={t('groupCall')}
        >
          <Ionicons name="videocam" size={18} color={colors.white} />
        </Pressable>
        <Pressable
          style={[styles.assistantBtn, styles.dmBtn]}
          onPress={() => router.push('/dm' as any)}
          accessibilityRole="button"
          accessibilityLabel={t('directMessages')}
        >
          <Ionicons name="chatbubbles" size={18} color={colors.white} />
        </Pressable>
      </View>

      {/* Segment control */}
      <View style={styles.segWrap}>
        <SegmentPill icon="notifications-outline" label={t('segNotifications')} active={segment === 'notifications'} onPress={() => setSegment('notifications')} badge={unreadCount} />
        <SegmentPill icon="megaphone-outline" label={t('segAnnouncements')} active={segment === 'announcements'} onPress={() => { markAnnouncementsSeen(); setSegment('announcements'); }} badge={announceBadge} />
        <SegmentPill icon="chatbubbles-outline" label={t('segMessages')} active={segment === 'chat'} onPress={() => setSegment('chat')} badge={segment === 'chat' ? 0 : msgUnreadCount} />
      </View>

      {segment === 'chat' ? (
        <KeyboardAvoidingView style={styles.chatWrap} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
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
        <ScrollView
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.green} />
          }
        >
          {/* Notifications — unread group on top, read archive below */}
          {segment === 'notifications' && (
            <>
              {notifQuery.isLoading && [1,2,3].map(i => (
                <Card key={i} style={{ gap: 10 }}>
                  <View style={{ height: 14, backgroundColor: colors.line, borderRadius: 7, width: '50%' }} />
                  <View style={{ height: 12, backgroundColor: colors.line, borderRadius: 6, width: '75%' }} />
                </Card>
              ))}
              {!notifQuery.isLoading && notificationsList.length === 0 && (
                <EmptyState icon="notifications-off-outline" title={t('allCaughtUp')} description={t('notifDesc')} />
              )}
              {unreadNotifs.length > 0 && (
                <View style={styles.groupHeader}>
                  <Text style={styles.groupTitle}>{t('unreadNotices', { count: unreadNotifs.length })}</Text>
                  <Pressable onPress={markAllNotificationsRead} hitSlop={8}>
                    <Text style={styles.markAllRead}>{t('markAllRead')}</Text>
                  </Pressable>
                </View>
              )}
              {unreadNotifs.map(renderNotification)}
              {readNotifs.length > 0 && (
                <Text style={[styles.groupTitle, styles.groupTitleSpaced]}>{t('earlierNotices')}</Text>
              )}
              {readNotifs.map(renderNotification)}
              {notifQuery.isError && (
                <Card>
                  <Text style={styles.error}>{t('notifLoadError')}</Text>
                  <Pressable onPress={() => notifQuery.refetch()}>
                    <Text style={styles.retry}>{t('tapToRetry')}</Text>
                  </Pressable>
                </Card>
              )}
            </>
          )}

          {/* Announcements */}
          {segment === 'announcements' && (
            <>
              {canSubmitAnnounce && (
                <Pressable
                  style={({ pressed }) => [styles.composeBtn, pressed && { opacity: 0.85 }]}
                  onPress={() => { setAnnounceError(''); setComposeOpen(true); }}
                  accessibilityRole="button"
                >
                  <Ionicons name="add" size={18} color={colors.white} />
                  <Text style={styles.composeBtnText}>{t('newAnnouncement')}</Text>
                </Pressable>
              )}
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
                return (
                  <Card key={id || i}>
                    <View style={styles.announceHeader}>
                      {pinned && <Ionicons name="pin" size={14} color={colors.green} />}
                      <Text style={styles.announceTitle}>{item.title || t('announcementFallback')}</Text>
                      {isFresh && (
                        <View style={styles.newPill}>
                          <Text style={styles.newPillText}>{t('newPill')}</Text>
                        </View>
                      )}
                      {isPending && (
                        <View style={styles.pendingPill}>
                          <Text style={styles.pendingPillText}>{t('pending')}</Text>
                        </View>
                      )}
                    </View>
                    {item.content || item.body ? (
                      <Text style={styles.announceBody}>{item.content || item.body}</Text>
                    ) : null}
                    <Text style={styles.notifDate}>
                      {item.created_by?.name ? `${item.created_by.name} · ` : ''}
                      {item.createdAt || item.created_at
                        ? new Date(item.createdAt || item.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' })
                        : ''}
                    </Text>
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
                            <Ionicons name={pinned ? 'pin-outline' : 'pin'} size={14} color={colors.green} />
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
                  </Card>
                );
              })}
            </>
          )}
        </ScrollView>
      )}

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
    marginBottom: 10,
  },
  wsAvatar: {
    width: 46, height: 46, borderRadius: 15,
    backgroundColor: c.green,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  wsAvatarText: { color: '#fff', fontSize: 19, fontWeight: '900' },
  wsMeta: { flex: 1, minWidth: 0 },
  eyebrow: { color: c.green, fontWeight: '800', letterSpacing: 1.4, fontSize: 11 },
  title: { color: c.ink, fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  assistantBtn: {
    width: 42, height: 42, borderRadius: 21,
    backgroundColor: c.green,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  dmBtn: { backgroundColor: c.deepGreen },
  segWrap: {
    flexDirection: 'row',
    backgroundColor: c.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.line,
    padding: 4,
    gap: 4,
    marginBottom: 12,
  },
  seg: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    borderRadius: 12, paddingVertical: 9, minHeight: 40,
  },
  segActive: { backgroundColor: c.green },
  segText: { color: c.muted, fontSize: 12, fontWeight: '800' },
  segTextActive: { color: c.white },
  segBadge: {
    backgroundColor: c.red, borderRadius: 20,
    minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 4, marginLeft: 2,
  },
  segBadgeActive: { backgroundColor: 'rgba(255,255,255,0.28)' },
  segBadgeText: { color: c.white, fontSize: 10, fontWeight: '800' },
  list: { gap: 12, paddingBottom: 28 },
  notifCard: { gap: 0 },
  notifUnread: { borderColor: `${c.green}40` },
  notifRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  notifIcon: {
    width: 38, height: 38, borderRadius: 13,
    backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  notifIconUnread: { backgroundColor: c.green },
  notifTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  notifTime: { color: c.muted, fontSize: 11, fontWeight: '700', flexShrink: 0 },
  notifMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  notifCategory: {
    color: c.muted, fontSize: 10, fontWeight: '800',
    textTransform: 'uppercase', letterSpacing: 0.6,
  },
  groupHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  groupTitle: { color: c.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.4 },
  groupTitleSpaced: { marginTop: 10 },
  sectionHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 4, marginBottom: -4,
  },
  sectionHeaderText: { color: c.muted, fontSize: 12, fontWeight: '800' },
  markAllRead: { color: c.green, fontSize: 12, fontWeight: '800' },
  notifActions: { flexDirection: 'row', gap: 4, marginTop: 8, justifyContent: 'flex-end' },
  notifActionBtn: { padding: 6, borderRadius: 10, backgroundColor: c.paper },
  dot: {
    width: 8, height: 8, borderRadius: 4, backgroundColor: c.green,
    marginTop: 5, flexShrink: 0,
  },
  notifTitle: { color: c.ink, fontSize: 15, fontWeight: '800', marginBottom: 3 },
  notifTitleUnread: { fontWeight: '900' },
  notifBody: { color: c.muted, fontSize: 14, lineHeight: 20 },
  notifDate: { color: c.muted, fontSize: 12, marginTop: 6 },
  announceTitle: { color: c.ink, fontSize: 16, fontWeight: '800' },
  announceBody: { color: c.muted, fontSize: 14, lineHeight: 21 },
  announceHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  pendingPill: { backgroundColor: `${c.orange}18`, borderRadius: 100, paddingVertical: 3, paddingHorizontal: 8 },
  pendingPillText: { color: c.orange, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  newPill: { backgroundColor: c.green, borderRadius: 100, paddingVertical: 3, paddingHorizontal: 8 },
  newPillText: { color: c.white, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  announceActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  announceAction: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderRadius: 100, borderWidth: 1, borderColor: c.line,
    paddingVertical: 7, paddingHorizontal: 12, backgroundColor: c.white,
  },
  announceApprove: { borderColor: c.green, backgroundColor: c.mint },
  announceApproveText: { color: c.green, fontSize: 12, fontWeight: '800' },
  announceReject: { borderColor: `${c.red}40` },
  announceRejectText: { color: c.red, fontSize: 12, fontWeight: '800' },
  announceManageText: { color: c.green, fontSize: 12, fontWeight: '800' },
  composeBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: c.green, borderRadius: 14,
    paddingVertical: 12, marginBottom: 4,
  },
  composeBtnText: { color: c.white, fontSize: 14, fontWeight: '800' },
  composeOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  composeSheet: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, paddingBottom: 32,
  },
  composeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  composeTitle: { color: c.ink, fontSize: 18, fontWeight: '900' },
  composeLabel: { color: c.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.5, marginBottom: 6, marginTop: 10 },
  composeInput: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, color: c.ink,
    fontSize: 15, backgroundColor: c.paper,
  },
  composeTextarea: { minHeight: 90, textAlignVertical: 'top' },
  composeError: { color: c.red, fontSize: 13, fontWeight: '700', marginTop: 10 },
  error: { color: c.red, fontSize: 14, textAlign: 'center' },
  retry: { color: c.green, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 6 },
  chatWrap: {
    flex: 1,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 20,
    backgroundColor: c.paper,
    overflow: 'hidden',
  },
  chatScroll: { flex: 1 },
  chatList: { gap: 10, paddingVertical: 8, paddingHorizontal: 10, paddingBottom: 12, flexGrow: 1 },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 4 },
  bubbleRowContinuation: { marginTop: -6 },
  dateRow: { alignItems: 'center', marginVertical: 8 },
  dateChip: {
    backgroundColor: c.mint,
    borderRadius: 100,
    paddingVertical: 5,
    paddingHorizontal: 14,
  },
  dateChipText: { color: c.green, fontSize: 12, fontWeight: '800' },
  senderAvatarSlot: { width: 30, alignItems: 'center' },
  bubbleMineCont: { borderTopRightRadius: 6 },
  bubbleOtherCont: { borderTopLeftRadius: 6 },
  bubbleRowUser: { justifyContent: 'flex-end' },
  bubbleRowOther: { justifyContent: 'flex-start' },
  senderAvatar: {
    width: 30, height: 30, borderRadius: 15,
    backgroundColor: c.green,
    alignItems: 'center', justifyContent: 'center',
  },
  senderAvatarText: { color: c.white, fontSize: 13, fontWeight: '800' },
  senderAvatarImg: { width: 30, height: 30, borderRadius: 15 },
  bubble: {
    maxWidth: '78%',
    borderRadius: 18,
    paddingVertical: 9,
    paddingHorizontal: 13,
  },
  bubbleMine: {
    backgroundColor: c.green,
    borderWidth: 1,
    borderColor: '#0d4a36',
    borderBottomRightRadius: 6,
  },
  bubbleOther: {
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    borderBottomLeftRadius: 6,
  },
  bubbleText: { color: c.ink, fontSize: 14, lineHeight: 20 },
  bubbleTextMine: { color: c.white },
  senderName: { color: c.green, fontSize: 11, fontWeight: '800', marginBottom: 2 },
  bubbleTime: { color: c.muted, fontSize: 10, marginTop: 4, alignSelf: 'flex-end' },
  bubbleTimeMine: { color: 'rgba(255,255,255,0.75)' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: c.line,
    paddingBottom: 4,
  },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: c.white,
    color: c.ink,
    fontSize: 15,
  },
  sendBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: c.green,
    alignItems: 'center', justifyContent: 'center',
  },
  scrollDownWrap: {
    position: 'absolute',
    bottom: 72,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  scrollDownBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: c.ink,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
}));
