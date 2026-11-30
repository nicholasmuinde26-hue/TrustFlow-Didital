import React, { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../src/api/client';
import { appAlert, toastApi } from '../src/components/DialogHost';
import ScreenHeader from '../src/components/ScreenHeader';
import { useI18n } from '../src/i18n/LanguageContext';
import { Card, colors, Field, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { ThemeTokens } from '../src/theme/tokens';

type AdminInquiry = {
  _id: string;
  inquiryNumber?: string;
  subject: string;
  category?: string;
  message: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  workspaceName?: string;
  workspaceType?: string | null;
  senderName?: string;
  senderPhone?: string;
  priority?: string;
  createdAt: string;
  responses?: {
    senderName?: string;
    isAdmin?: boolean;
    message: string;
    createdAt: string;
  }[];
};

const STATUS_FILTERS = ['all', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
const STATUS_COLORS: Record<string, string> = {
  OPEN: '#d97706', IN_PROGRESS: '#2563eb', RESOLVED: '#16a34a', CLOSED: '#6b7280',
};
const WEB_ADMIN = 'https://app.chamamanager.co.ke/admin';

export default function AdminInboxScreen() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  const adminQuery = useQuery({
    queryKey: ['admin-me'],
    queryFn: async () => unwrap<any>(await api.get('/admin/me')),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const isAdmin = Boolean(adminQuery.data);

  const listQuery = useQuery({
    queryKey: ['admin-inquiries', status, search],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (status !== 'all') params.set('status', status);
      if (search.trim()) params.set('search', search.trim());
      params.set('limit', '50');
      const res = unwrap<{ inquiries?: AdminInquiry[] }>(
        await api.get(`/admin/inquiries?${params.toString()}`)
      );
      return res?.inquiries || [];
    },
    enabled: isAdmin,
  });
  const inquiries = listQuery.data || [];
  const openInquiry = inquiries.find((i) => i._id === openId) || null;

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['admin-inquiries'] });

  const sendReply = async () => {
    if (!openInquiry || !reply.trim()) return;
    setBusy(true);
    try {
      await api.post(`/admin/inquiries/${openInquiry._id}/reply`, { message: reply.trim() });
      setReply('');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastApi.success(t('admReplySent'));
      refresh();
    } catch (error: any) {
      appAlert(t('onbErrTitle'), error?.response?.data?.message || t('loginErrSigninFallback'));
    } finally {
      setBusy(false);
    }
  };

  const setInquiryStatus = async (next: string) => {
    if (!openInquiry) return;
    setBusy(true);
    try {
      await api.patch(`/admin/inquiries/${openInquiry._id}/status`, { status: next });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastApi.success(t('admStatusUpdated'));
      refresh();
    } catch (error: any) {
      appAlert(t('onbErrTitle'), error?.response?.data?.message || t('loginErrSigninFallback'));
    } finally {
      setBusy(false);
    }
  };

  const statusLabel = (s: string) =>
    s === 'OPEN' ? t('supStatusOpen') : s === 'IN_PROGRESS' ? t('supStatusProgress')
    : s === 'RESOLVED' ? t('supStatusResolved') : t('supStatusClosed');

  return (
    <Screen>
      <ScreenHeader title={t('admInboxTitle')} subtitle={t('admInboxSub')} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Pressable
          style={styles.consoleBtn}
          onPress={() => void Linking.openURL(WEB_ADMIN)}
          accessibilityRole="button"
        >
          <Ionicons name="desktop-outline" size={16} color={colors.white} />
          <Text style={styles.consoleBtnText}>{t('admOpenConsole')}</Text>
        </Pressable>

        {adminQuery.isLoading ? (
          <Card style={styles.card}><Text style={styles.emptyText}>{t('loading')}</Text></Card>
        ) : !isAdmin ? (
          <Card style={styles.card}>
            <Ionicons name="lock-closed-outline" size={26} color={colors.muted} />
            <Text style={styles.emptyText}>{t('admNotAuthorized')}</Text>
          </Card>
        ) : (
          <>
            <Field
              label={t('admSearch')}
              value={search}
              onChangeText={setSearch}
              placeholder={t('admSearchPh')}
              autoCapitalize="none"
            />
            <View style={styles.chipWrap}>
              {STATUS_FILTERS.map((s) => (
                <Pressable
                  key={s}
                  style={[styles.miniChip, status === s && styles.miniChipActive]}
                  onPress={() => setStatus(s)}
                >
                  <Text style={[styles.miniChipText, status === s && styles.miniChipTextActive]}>
                    {s === 'all' ? t('admFilterAll') : statusLabel(s)}
                  </Text>
                </Pressable>
              ))}
            </View>

            {listQuery.isLoading ? (
              <Card style={styles.card}><Text style={styles.emptyText}>{t('loading')}</Text></Card>
            ) : inquiries.length === 0 ? (
              <Card style={styles.card}>
                <Ionicons name="mail-open-outline" size={26} color={colors.muted} />
                <Text style={styles.emptyText}>{t('admEmpty')}</Text>
              </Card>
            ) : (
              inquiries.map((inq) => {
                const open = openId === inq._id;
                return (
                  <Card key={inq._id} style={styles.card}>
                    <Pressable onPress={() => setOpenId(open ? null : inq._id)} style={styles.ticketHead}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.ticketSubject}>{inq.subject}</Text>
                        <Text style={styles.ticketMeta}>
                          {inq.inquiryNumber || ''} · {inq.senderName || ''} · {inq.workspaceName || t('supPlatformScope')}
                        </Text>
                      </View>
                      <View style={[styles.statusChip, { backgroundColor: `${STATUS_COLORS[inq.status] || '#6b7280'}18` }]}>
                        <Text style={[styles.statusText, { color: STATUS_COLORS[inq.status] || '#6b7280' }]}>
                          {statusLabel(inq.status)}
                        </Text>
                      </View>
                      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
                    </Pressable>

                    {open && (
                      <View style={styles.thread}>
                        <Text style={styles.threadMsg}>{inq.message}</Text>
                        <Text style={styles.metaLine}>
                          {inq.senderPhone || ''} {inq.senderPhone ? '·' : ''} {new Date(inq.createdAt).toLocaleString()}
                        </Text>
                        {(inq.responses || []).map((r, idx) => (
                          <View key={idx} style={[styles.bubble, r.isAdmin ? styles.bubbleAdmin : styles.bubbleUser]}>
                            <Text style={styles.bubbleName}>{r.isAdmin ? t('supSupportTeam') : (r.senderName || t('supYou'))}</Text>
                            <Text style={styles.bubbleText}>{r.message}</Text>
                          </View>
                        ))}
                        <View style={styles.actionRow}>
                          {inq.status !== 'RESOLVED' && inq.status !== 'CLOSED' && (
                            <Pressable style={styles.actionBtn} onPress={() => void setInquiryStatus('RESOLVED')} disabled={busy}>
                              <Text style={styles.actionBtnText}>{t('admMarkResolved')}</Text>
                            </Pressable>
                          )}
                          {inq.status !== 'CLOSED' && (
                            <Pressable style={styles.actionBtn} onPress={() => void setInquiryStatus('CLOSED')} disabled={busy}>
                              <Text style={styles.actionBtnText}>{t('admMarkClosed')}</Text>
                            </Pressable>
                          )}
                          {(inq.status === 'RESOLVED' || inq.status === 'CLOSED') && (
                            <Pressable style={styles.actionBtn} onPress={() => void setInquiryStatus('OPEN')} disabled={busy}>
                              <Text style={styles.actionBtnText}>{t('admReopen')}</Text>
                            </Pressable>
                          )}
                        </View>
                        <Field
                          label={t('supReply')}
                          value={reply}
                          onChangeText={setReply}
                          placeholder={t('supReplyPh')}
                          multiline
                          numberOfLines={2}
                        />
                        <PrimaryButton title={t('supSendReply')} onPress={sendReply} loading={busy} />
                      </View>
                    )}
                  </Card>
                );
              })
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 30 },
  card: { padding: 16, gap: 12 },
  consoleBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: c.green, borderRadius: 12, paddingVertical: 12,
  },
  consoleBtnText: { color: colors.white, fontSize: 13, fontWeight: '800' },
  emptyText: { color: c.muted, fontSize: 13, textAlign: 'center' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  miniChip: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  miniChipActive: { borderColor: c.green, backgroundColor: c.mint },
  miniChipText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  miniChipTextActive: { color: c.green },
  ticketHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ticketSubject: { color: c.ink, fontSize: 14, fontWeight: '800' },
  ticketMeta: { color: c.muted, fontSize: 11, marginTop: 3 },
  statusChip: { borderRadius: 100, paddingVertical: 4, paddingHorizontal: 10 },
  statusText: { fontSize: 11, fontWeight: '800' },
  thread: { gap: 10, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12 },
  threadMsg: { color: c.ink, fontSize: 13, lineHeight: 19, backgroundColor: c.mint, borderRadius: 12, padding: 12 },
  metaLine: { color: c.muted, fontSize: 11 },
  bubble: { borderRadius: 12, padding: 10, maxWidth: '85%' },
  bubbleAdmin: { backgroundColor: c.mint, alignSelf: 'flex-start' },
  bubbleUser: { backgroundColor: c.white, borderWidth: 1, borderColor: c.line, alignSelf: 'flex-end' },
  bubbleName: { fontSize: 11, fontWeight: '800', color: c.green, marginBottom: 2 },
  bubbleText: { fontSize: 13, color: c.ink, lineHeight: 18 },
  actionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  actionBtn: {
    borderWidth: 1, borderColor: c.line, borderRadius: 100,
    paddingVertical: 7, paddingHorizontal: 14, backgroundColor: c.white,
  },
  actionBtnText: { color: c.ink, fontSize: 12, fontWeight: '800' },
}));
