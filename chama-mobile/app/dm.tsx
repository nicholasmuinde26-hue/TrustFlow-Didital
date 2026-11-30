import React, { useEffect, useRef, useState } from 'react';
import {
  FlatList, Image, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api, { unwrap } from '../src/api/client';
import { useAuth } from '../src/auth/AuthContext';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { useMembers } from '../src/features/members/hooks';
import ScreenHeader from '../src/components/ScreenHeader';
import ChatComposer, { ChatAttachments } from '../src/components/ChatComposer';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import EmptyState from '../src/components/EmptyState';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

type Partner = { id: string; name: string; avatar?: string | null };

const newRoom = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export default function DirectMessagesScreen() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const queryClient = useQueryClient();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const workspaceType = activeWorkspace?.type === 'contribution-group' ? 'contribution-group' : 'chama';
  const userId = String((user as any)?.id || (user as any)?._id || '');

  const [partner, setPartner] = useState<Partner | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList>(null);

  const convQuery = useQuery({
    queryKey: ['dm-conversations', workspaceId],
    enabled: Boolean(workspaceId) && !partner,
    queryFn: async () => {
      const res = unwrap<any>(await api.get('/chat/direct', { params: { workspaceId, workspaceType } }));
      return Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
    },
    refetchInterval: 20_000,
  });

  const membersQuery = useMembers();
  const members: any[] = Array.isArray(membersQuery.data) ? membersQuery.data : [];

  const msgQuery = useQuery({
    queryKey: ['dm-thread', partner?.id],
    enabled: Boolean(partner?.id),
    queryFn: async () => {
      const res = unwrap<any>(await api.get(`/chat/direct/${partner!.id}`, { params: { limit: 100 } }));
      const arr = Array.isArray(res) ? res : Array.isArray(res?.messages) ? res.messages : Array.isArray(res?.data) ? res.data : [];
      return arr.slice().sort((a: any, b: any) => new Date(a.createdAt || a.created_at || 0).getTime() - new Date(b.createdAt || b.created_at || 0).getTime());
    },
    refetchInterval: 10_000,
  });
  const messages: any[] = Array.isArray(msgQuery.data) ? msgQuery.data : [];

  useEffect(() => { listRef.current?.scrollToEnd({ animated: false }); }, [messages.length]);

  // When the keyboard opens, keep the newest message visible above the
  // composer — same as the group chat.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 250);
    });
    return () => sub.remove();
  }, []);

  const startCall = (mode: 'voice' | 'video') => {
    if (!partner) return;
    router.push({
      pathname: '/call',
      params: {
        room: newRoom(`dm-${userId.slice(-6)}-${partner.id.slice(-6)}`),
        name: partner.name,
        mode,
      },
    } as any);
  };

  const send = async (payload: { message: string; attachments: any[] }) => {
    const { message, attachments } = payload;
    if ((!message && !(attachments?.length)) || !partner || sending) return;
    setInput(''); setSending(true);
    try {
      await api.post(`/chat/direct/${partner.id}`, {
        message,
        attachments: attachments?.length ? attachments : undefined,
      });
      msgQuery.refetch();
      queryClient.invalidateQueries({ queryKey: ['dm-conversations', workspaceId] });
    } catch {
      setInput(message);
    } finally { setSending(false); }
  };

  const avatarUri = (u?: string | null) => {
    if (!u) return undefined;
    if (u.startsWith('http')) return u;
    const origin = (api.defaults.baseURL || '').replace(/\/api(\/v\d+)?\/?$/, '');
    return `${origin}${u.startsWith('/') ? '' : '/'}${u}`;
  };

  // ---------- Thread view ----------
  if (partner) {
    return (
      <Screen>
        <View style={styles.threadHeader}>
          <Pressable onPress={() => setPartner(null)} hitSlop={10} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={20} color={colors.ink} />
          </Pressable>
          <View style={styles.threadAvatar}>
            {avatarUri(partner.avatar) ? <Image source={{ uri: avatarUri(partner.avatar) }} style={styles.threadAvatarImg} /> : <Text style={styles.threadAvatarText}>{partner.name.slice(0, 1).toUpperCase()}</Text>}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.threadName}>{partner.name}</Text>
            <Text style={styles.threadSub}>{t('directMessage')}</Text>
          </View>
          <Pressable style={styles.callBtn} onPress={() => startCall('voice')} accessibilityRole="button" accessibilityLabel={t('voiceCall')}>
            <Ionicons name="call" size={17} color={colors.white} />
          </Pressable>
          <Pressable style={[styles.callBtn, styles.videoBtn]} onPress={() => startCall('video')} accessibilityRole="button" accessibilityLabel={t('videoCall')}>
            <Ionicons name="videocam" size={18} color={colors.white} />
          </Pressable>
        </View>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <FlatList
            ref={listRef}
            style={{ flex: 1 }}
            data={messages}
            keyExtractor={(m: any, i: number) => String(m._id || m.id || i)}
            contentContainerStyle={styles.msgList}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={<EmptyState icon="chatbubble-ellipses-outline" title={t('noMessages')} description={t('sayHiFirst')} />}
            renderItem={({ item: m }: any) => {
              const mine = String(m.sender_id?._id || m.sender_id || m.sender?.id || '') === userId;
              const text = m.message || m.content || '';
              return (
                <View style={[styles.bubbleRow, mine ? styles.bubbleRowMine : styles.bubbleRowOther]}>
                  <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
                    <Text style={[styles.bubbleText, mine && { color: colors.white }]}>{text}</Text>
                    <ChatAttachments attachments={m.attachments} />
                    <Text style={[styles.bubbleTime, mine && { color: 'rgba(255,255,255,0.7)' }]}>
                      {new Date(m.createdAt || m.created_at || 0).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>
                </View>
              );
            }}
          />

          <ChatComposer
            value={input}
            onChangeText={setInput}
            onSend={send}
            sending={sending}
            placeholder={t('messagePlaceholder')}
          />
        </KeyboardAvoidingView>
      </Screen>
    );
  }

  // ---------- Conversation list ----------
  const conversations: any[] = Array.isArray(convQuery.data) ? convQuery.data : [];
  return (
    <Screen>
      <ScreenHeader title={t('directMessages')} subtitle={t('directMessagesSub')} />
      <PrimaryButton title={t('newDirectMessage')} onPress={() => setPickerOpen(true)} />
      <View style={{ height: 12 }} />
      <FlatList
        data={conversations}
        keyExtractor={(c: any, i: number) => String(c.user?.id || i)}
        contentContainerStyle={{ gap: 10, paddingBottom: 30 }}
        ListEmptyComponent={<EmptyState icon="chatbubbles-outline" title={t('noConversations')} description={t('noConversationsDesc')} />}
        renderItem={({ item: c }: any) => {
          const p: Partner = { id: String(c.user?.id), name: c.user?.name || 'Member', avatar: c.user?.avatar_url };
          const last = c.lastMessage?.message || '';
          const when = c.lastMessage?.created_at || c.updatedAt;
          return (
            <Pressable onPress={() => setPartner(p)}>
              <Card style={styles.convCard}>
                <View style={styles.convAvatar}>
                  {avatarUri(p.avatar) ? <Image source={{ uri: avatarUri(p.avatar) }} style={styles.convAvatarImg} /> : <Text style={styles.convAvatarText}>{p.name.slice(0, 1).toUpperCase()}</Text>}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.convName}>{p.name}</Text>
                  <Text style={styles.convLast} numberOfLines={1}>{last || t('noMessagesYet')}</Text>
                </View>
                {when ? <Text style={styles.convTime}>{new Date(when).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}</Text> : null}
              </Card>
            </Pressable>
          );
        }}
      />

      {/* Member picker */}
      <Modal visible={pickerOpen} animationType="slide" transparent onRequestClose={() => setPickerOpen(false)}>
        <View style={styles.pickerOverlay}>
          <View style={styles.pickerSheet}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>{t('pickMember')}</Text>
              <Pressable onPress={() => setPickerOpen(false)} hitSlop={10}><Ionicons name="close" size={22} color={colors.ink} /></Pressable>
            </View>
            <ScrollView style={{ maxHeight: 400 }}>
              {members
                .map((m: any) => {
                  // Members come back as memberships with a populated
                  // user_id object — fall back to flat fields just in case.
                  const uid = String(m.user_id?._id || m.user_id?.id || (typeof m.user_id === 'string' ? m.user_id : '') || m.user?._id || m._id || '');
                  const name = m.user_id?.name || m.user?.name || m.name || 'Member';
                  const avatar = m.user_id?.avatar_url || m.user?.avatar_url || m.avatar_url || null;
                  const role = m.role || m.user_id?.role || 'member';
                  return { uid, name, avatar, role, raw: m };
                })
                .filter((m) => m.uid && m.uid !== userId)
                // Only active members can receive DMs.
                .filter((m) => !m.raw?.status || m.raw.status === 'active')
                .map((m) => (
                  <Pressable
                    key={m.uid}
                    style={styles.memberRow}
                    onPress={() => { setPartner({ id: m.uid, name: m.name, avatar: m.avatar }); setPickerOpen(false); }}
                  >
                    <View style={styles.convAvatar}>
                      {m.avatar ? (
                        <Image source={{ uri: avatarUri(m.avatar) }} style={styles.convAvatarImg} />
                      ) : (
                        <Text style={styles.convAvatarText}>{m.name.slice(0, 1).toUpperCase()}</Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.convName}>{m.name}</Text>
                      <Text style={styles.convLast}>{String(m.role).replace('_', ' ')}</Text>
                    </View>
                    <Ionicons name="chatbubble-outline" size={18} color={colors.green} />
                  </Pressable>
                ))}
              {membersQuery.isLoading && <Text style={styles.convLast}>{t('loading')}</Text>}
              {!membersQuery.isLoading && members.filter((m: any) => String(m.user_id?._id || m.user_id || m._id) !== userId).length <= 1 && (
                <Text style={styles.convLast}>{t('noMembersToMessage')}</Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  threadHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  backBtn: { padding: 6 },
  threadAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  threadAvatarImg: { width: 38, height: 38 },
  threadAvatarText: { color: c.green, fontWeight: '900', fontSize: 15 },
  threadName: { color: c.ink, fontSize: 16, fontWeight: '900' },
  threadSub: { color: c.muted, fontSize: 11, fontWeight: '700' },
  callBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center' },
  videoBtn: { backgroundColor: '#2563eb' },
  msgList: { gap: 8, paddingVertical: 10, flexGrow: 1 },
  bubbleRow: { flexDirection: 'row' },
  bubbleRowMine: { justifyContent: 'flex-end' },
  bubbleRowOther: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '78%', borderRadius: 16, paddingVertical: 8, paddingHorizontal: 12 },
  bubbleMine: { backgroundColor: c.green, borderBottomRightRadius: 4 },
  bubbleOther: { backgroundColor: c.white, borderWidth: 1, borderColor: c.line, borderBottomLeftRadius: 4 },
  bubbleText: { color: c.ink, fontSize: 14, lineHeight: 20 },
  bubbleTime: { color: c.muted, fontSize: 10, marginTop: 3, alignSelf: 'flex-end' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: c.line, paddingBottom: 4 },
  composerInput: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: c.line, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.white, color: c.ink, fontSize: 15 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center' },
  convCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  convAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  convAvatarImg: { width: 44, height: 44 },
  convAvatarText: { color: c.green, fontWeight: '900', fontSize: 17 },
  convName: { color: c.ink, fontSize: 15, fontWeight: '800' },
  convLast: { color: c.muted, fontSize: 12, marginTop: 2 },
  convTime: { color: c.muted, fontSize: 10, fontWeight: '700' },
  pickerOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  pickerSheet: { backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 32, maxHeight: '70%' },
  pickerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  pickerTitle: { color: c.ink, fontSize: 18, fontWeight: '900' },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.line },
}));
