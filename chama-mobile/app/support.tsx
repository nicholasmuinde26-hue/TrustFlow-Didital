import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../src/api/client';
import { useAuth } from '../src/auth/AuthContext';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { appAlert, toastApi } from '../src/components/DialogHost';
import ScreenHeader from '../src/components/ScreenHeader';
import { useI18n } from '../src/i18n/LanguageContext';
import { Card, colors, Field, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { ThemeTokens } from '../src/theme/tokens';

type Inquiry = {
  _id: string;
  inquiryNumber?: string;
  subject: string;
  category?: string;
  message: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  workspaceName?: string;
  workspaceType?: string | null;
  priority?: string;
  createdAt: string;
  responses?: {
    sender?: string;
    senderName?: string;
    isAdmin?: boolean;
    message: string;
    createdAt: string;
  }[];
};

const CATEGORIES = [
  ['general_inquiry', 'supCatGeneral'],
  ['account_help', 'supCatAccount'],
  ['technical_issue', 'supCatTechnical'],
  ['discrepancy_report', 'supCatDiscrepancy'],
  ['other', 'supCatOther'],
] as const;

const STATUS_COLORS: Record<string, string> = {
  OPEN: '#d97706', IN_PROGRESS: '#2563eb', RESOLVED: '#16a34a', CLOSED: '#6b7280',
};

const WS_TYPES = ['chama', 'business', 'contribution_group'];

export default function SupportScreen() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { activeWorkspace, type: wsType } = useWorkspace();
  const queryClient = useQueryClient();

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<string>('general_inquiry');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);

  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const workspaceType = WS_TYPES.includes(wsType) ? wsType : null;

  const ticketsQuery = useQuery({
    queryKey: ['my-inquiries'],
    queryFn: async () => unwrap<Inquiry[]>(await api.get('/inquiries/mine')) || [],
    enabled: Boolean(user),
  });
  const tickets = ticketsQuery.data || [];
  const openTicket = tickets.find((i) => i._id === openId) || null;

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['my-inquiries'] });

  const submit = async () => {
    if (!subject.trim()) return appAlert(t('regErrTitle'), t('supSubjectRequired'));
    if (!message.trim()) return appAlert(t('regErrTitle'), t('supMessageRequired'));
    setBusy(true);
    try {
      await api.post('/inquiries', {
        subject: subject.trim(),
        category,
        message: message.trim(),
        // Workspace context is attached automatically when the member is in one;
        // otherwise it becomes a platform/account-level ticket.
        ...(workspaceId && workspaceType ? { workspaceId, workspaceType } : {}),
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastApi.success(t('supSentToast'));
      setSubject(''); setMessage(''); setCategory('general_inquiry');
      refresh();
    } catch (error: any) {
      appAlert(t('onbErrTitle'), error?.response?.data?.message || t('loginErrSigninFallback'));
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async () => {
    if (!openTicket || !reply.trim()) return;
    setReplyBusy(true);
    try {
      await api.post(`/inquiries/${openTicket._id}/reply`, { message: reply.trim() });
      setReply('');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      refresh();
    } catch (error: any) {
      appAlert(t('onbErrTitle'), error?.response?.data?.message || t('loginErrSigninFallback'));
    } finally {
      setReplyBusy(false);
    }
  };

  const statusLabel = (s: string) =>
    s === 'OPEN' ? t('supStatusOpen') : s === 'IN_PROGRESS' ? t('supStatusProgress')
    : s === 'RESOLVED' ? t('supStatusResolved') : t('supStatusClosed');

  return (
    <Screen>
      <ScreenHeader title={t('supTitle')} subtitle={t('supSubtitle')} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Compose */}
        <Card style={styles.card}>
          <Text style={styles.section}>{t('supNewTicket')}</Text>
          {workspaceId && workspaceType ? (
            <Text style={styles.scopeNote}>
              {t('supScopedTo', { workspace: activeWorkspace?.name || '' })}
            </Text>
          ) : (
            <Text style={styles.scopeNote}>{t('supPlatformScope')}</Text>
          )}
          <Text style={styles.fieldLabel}>{t('supCategory')}</Text>
          <View style={styles.chipWrap}>
            {CATEGORIES.map(([key, labelKey]) => (
              <Pressable
                key={key}
                style={[styles.miniChip, category === key && styles.miniChipActive]}
                onPress={() => setCategory(key)}
              >
                <Text style={[styles.miniChipText, category === key && styles.miniChipTextActive]}>{t(labelKey)}</Text>
              </Pressable>
            ))}
          </View>
          <Field label={t('supSubject')} value={subject} onChangeText={setSubject} placeholder={t('supSubjectPh')} maxLength={200} />
          <Field
            label={t('supMessage')}
            value={message}
            onChangeText={setMessage}
            placeholder={t('supMessagePh')}
            multiline
            numberOfLines={4}
          />
          <PrimaryButton title={t('supSend')} onPress={submit} loading={busy} />
        </Card>

        {/* My tickets */}
        <Text style={styles.section}>{t('supMyTickets')}</Text>
        {ticketsQuery.isLoading ? (
          <Card style={styles.card}><Text style={styles.emptyText}>{t('loading')}</Text></Card>
        ) : tickets.length === 0 ? (
          <Card style={styles.card}>
            <Ionicons name="chatbubbles-outline" size={26} color={colors.muted} />
            <Text style={styles.emptyText}>{t('supNoTickets')}</Text>
          </Card>
        ) : (
          tickets.map((ticket) => {
            const open = openId === ticket._id;
            return (
              <Card key={ticket._id} style={styles.card}>
                <Pressable onPress={() => setOpenId(open ? null : ticket._id)} style={styles.ticketHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ticketSubject}>{ticket.subject}</Text>
                    <Text style={styles.ticketMeta}>
                      {ticket.inquiryNumber || ''} · {ticket.workspaceName || ''} ·{' '}
                      {new Date(ticket.createdAt).toLocaleDateString()}
                    </Text>
                  </View>
                  <View style={[styles.statusChip, { backgroundColor: `${STATUS_COLORS[ticket.status] || '#6b7280'}18` }]}>
                    <Text style={[styles.statusText, { color: STATUS_COLORS[ticket.status] || '#6b7280' }]}>
                      {statusLabel(ticket.status)}
                    </Text>
                  </View>
                  <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
                </Pressable>

                {open && (
                  <View style={styles.thread}>
                    <Text style={styles.threadMsg}>{ticket.message}</Text>
                    {(ticket.responses || []).map((r, idx) => (
                      <View key={idx} style={[styles.bubble, r.isAdmin ? styles.bubbleAdmin : styles.bubbleUser]}>
                        <Text style={styles.bubbleName}>{r.isAdmin ? t('supSupportTeam') : (r.senderName || t('supYou'))}</Text>
                        <Text style={styles.bubbleText}>{r.message}</Text>
                        <Text style={styles.bubbleTime}>
                          {new Date(r.createdAt).toLocaleString()}
                        </Text>
                      </View>
                    ))}
                    <Field
                      label={t('supReply')}
                      value={reply}
                      onChangeText={setReply}
                      placeholder={t('supReplyPh')}
                      multiline
                      numberOfLines={2}
                    />
                    <PrimaryButton title={t('supSendReply')} onPress={sendReply} loading={replyBusy} />
                  </View>
                )}
              </Card>
            );
          })
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 30 },
  section: { color: c.muted, fontSize: 12, fontWeight: '900', letterSpacing: 1, marginTop: 7 },
  card: { padding: 16, gap: 12 },
  scopeNote: { color: c.muted, fontSize: 12, lineHeight: 18 },
  fieldLabel: { color: c.muted, fontSize: 12, fontWeight: '800', marginTop: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  miniChip: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  miniChipActive: { borderColor: c.green, backgroundColor: c.mint },
  miniChipText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  miniChipTextActive: { color: c.green },
  emptyText: { color: c.muted, fontSize: 13, textAlign: 'center' },
  ticketHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ticketSubject: { color: c.ink, fontSize: 14, fontWeight: '800' },
  ticketMeta: { color: c.muted, fontSize: 11, marginTop: 3 },
  statusChip: { borderRadius: 100, paddingVertical: 4, paddingHorizontal: 10 },
  statusText: { fontSize: 11, fontWeight: '800' },
  thread: { gap: 10, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12 },
  threadMsg: { color: c.ink, fontSize: 13, lineHeight: 19, backgroundColor: c.mint, borderRadius: 12, padding: 12 },
  bubble: { borderRadius: 12, padding: 10, maxWidth: '85%' },
  bubbleAdmin: { backgroundColor: c.mint, alignSelf: 'flex-start' },
  bubbleUser: { backgroundColor: c.white, borderWidth: 1, borderColor: c.line, alignSelf: 'flex-end' },
  bubbleName: { fontSize: 11, fontWeight: '800', color: c.green, marginBottom: 2 },
  bubbleText: { fontSize: 13, color: c.ink, lineHeight: 18 },
  bubbleTime: { fontSize: 10, color: c.muted, marginTop: 4 },
}));
