import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { appAlert } from '@/src/components/DialogHost';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { leadershipApi } from '@/src/features/leadership/api';
import { DeskScreen, EmptyNote, SectionLabel, money, fmtDate } from '@/src/features/leadership/components';
import { Card, colors, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { ThemeTokens } from '@/src/theme/tokens';

function asList(res: any, key: string): any[] {
  const raw = res?.[key] || res?.data?.[key] || (Array.isArray(res) ? res : []);
  return Array.isArray(raw) ? raw : [];
}

// Treasury oversight: cash position + the withdrawal approval queue.
export default function LeadershipTreasuryScreen() {
  const { t } = useI18n();
  const { activeWorkspace, role } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const queryClient = useQueryClient();
  const webBase = `https://app.chamamanager.co.ke/workspace/${workspaceId}`;

  const [payingId, setPayingId] = useState<string | null>(null);

  const summaryQuery = useQuery({
    queryKey: ['leadership-finance-summary', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => leadershipApi.getFinanceSummary(workspaceId!),
    refetchInterval: 60_000,
  });
  const withdrawalsQuery = useQuery({
    queryKey: ['leadership-withdrawals', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => leadershipApi.listWithdrawals(workspaceId!, { limit: 100 }),
  });

  const summary = summaryQuery.data || {};
  const withdrawals: any[] = asList(withdrawalsQuery.data, 'withdrawals');
  const pending = withdrawals.filter((w) => ['pending', 'under_review', 'pending_approval'].includes(w.status));
  const approved = withdrawals.filter((w) => w.status === 'approved');

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['leadership-finance-summary', workspaceId] });
    queryClient.invalidateQueries({ queryKey: ['leadership-withdrawals', workspaceId] });
  };

  const decide = (w: any, decision: 'approved' | 'rejected') => {
    const name = w.memberName || w.member_name || w.member?.name || w.member?.user_id?.name || w.member_id?.user_id?.name || t('memberFallback');
    appAlert(
      decision === 'approved' ? t('approveWithdrawal') : t('rejectWithdrawal'),
      decision === 'approved' ? t('approveWithdrawalQ', { name, amount: money(w.amount) }) : t('rejectWithdrawalQ', { name }),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: decision === 'approved' ? t('approve') : t('reject'),
          style: decision === 'rejected' ? 'destructive' : 'default',
          onPress: async () => {
            try {
              await leadershipApi.decideWithdrawal(workspaceId!, w._id || w.id, { decision });
              refresh();
            } catch (e: any) {
              appAlert(t('error'), e?.response?.data?.message || t('actionFailed'));
            }
          },
        },
      ]
    );
  };

  const markPaid = (w: any, method: 'mpesa' | 'wallet' | 'bank') => {
    setPayingId(w._id || w.id);
    leadershipApi.payWithdrawal(workspaceId!, w._id || w.id, { disbursement_method: method })
      .then(() => refresh())
      .catch((e: any) => appAlert(t('error'), e?.response?.data?.message || t('actionFailed')))
      .finally(() => setPayingId(null));
  };

  const confirmPay = (w: any) => {
    const name = w.memberName || w.member_name || w.member?.user_id?.name || w.member_id?.user_id?.name || t('memberFallback');
    appAlert(t('markWithdrawalPaid'), t('markPaidQ', { name, amount: money(w.amount) }), [
      { text: t('cancel'), style: 'cancel' },
      { text: 'M-Pesa', onPress: () => markPaid(w, 'mpesa') },
      { text: t('wallet'), onPress: () => markPaid(w, 'wallet') },
    ]);
  };

  const wName = (w: any) =>
    w.memberName || w.member_name || w.member?.user_id?.name || w.member?.name ||
    w.member_id?.user_id?.name || w.member_id?.name || t('memberFallback');

  return (
    <DeskScreen
      title={t('treasuryOverview')}
      subtitle={activeWorkspace?.name}
      refreshing={summaryQuery.isRefetching}
      onRefresh={refresh}
    >
      {/* Cash position */}
      <View style={styles.summaryGrid}>
        {[
          [t('cashBalance'), summary.cash_balance],
          [t('totalContributions'), summary.total_contributions],
          [t('outstandingLoans'), summary.outstanding_loans],
          [t('pendingPayouts'), summary.pending_payouts],
        ].map(([label, val]) => (
          <Card key={label as string} style={styles.summaryCell}>
            <Text style={styles.summaryNum} numberOfLines={1}>{money(val as number)}</Text>
            <Text style={styles.summaryLabel}>{label as string}</Text>
          </Card>
        ))}
      </View>
      <Card>
        <View style={styles.kvRow}>
          <Text style={styles.kvLabel}>{t('cashInPeriod')}</Text>
          <Text style={[styles.kvValue, { color: colors.green }]}>{money(summary.cash_in)}</Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={styles.kvLabel}>{t('cashOutPeriod')}</Text>
          <Text style={[styles.kvValue, { color: colors.red }]}>{money(summary.cash_out)}</Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={styles.kvLabel}>{t('assets')}</Text>
          <Text style={styles.kvValue}>{money(summary.assets)}</Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={styles.kvLabel}>{t('liabilities')}</Text>
          <Text style={styles.kvValue}>{money(summary.liabilities)}</Text>
        </View>
      </Card>

      {/* Quick links */}
      <View style={styles.linksRow}>
        <Pressable style={styles.linkChip} onPress={() => router.push('/(tabs)/money' as any)}>
          <Ionicons name="wallet-outline" size={15} color="#7c3aed" />
          <Text style={styles.linkChipText}>{t('memberWallets')}</Text>
        </Pressable>
        <Pressable style={styles.linkChip} onPress={() => void Linking.openURL(`${webBase}/finance/ledger`)}>
          <Ionicons name="book-outline" size={15} color="#7c3aed" />
          <Text style={styles.linkChipText}>{t('fullBooks')}</Text>
        </Pressable>
        <Pressable style={styles.linkChip} onPress={() => router.push('/savings' as any)}>
          <Ionicons name="trending-up-outline" size={15} color="#7c3aed" />
          <Text style={styles.linkChipText}>{t('savings')}</Text>
        </Pressable>
      </View>

      {/* Withdrawal queue */}
      <SectionLabel>{t('withdrawalQueue', { count: pending.length })}</SectionLabel>
      {withdrawalsQuery.isLoading && <EmptyNote text={t('loading')} />}
      {!withdrawalsQuery.isLoading && withdrawals.length === 0 && <EmptyNote text={t('noWithdrawals')} />}
      {pending.map((w) => (
        <Card key={w._id || w.id} style={{ gap: 8 }}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemName} numberOfLines={1}>{wName(w)}</Text>
              <Text style={styles.itemMeta} numberOfLines={1}>
                {w.reason || t('savingsWithdrawal')} · {fmtDate(w.createdAt || w.created_at)}
              </Text>
            </View>
            <Text style={styles.itemAmount}>{money(w.amount)}</Text>
          </View>
          {role !== 'auditor' && (
            <View style={styles.actionRow}>
              <Pressable style={[styles.decisionBtn, styles.rejectBtn]} onPress={() => decide(w, 'rejected')}>
                <Text style={styles.rejectText}>{t('reject')}</Text>
              </Pressable>
              <Pressable style={[styles.decisionBtn, styles.approveBtn]} onPress={() => decide(w, 'approved')}>
                <Text style={styles.approveText}>{t('approve')}</Text>
              </Pressable>
            </View>
          )}
        </Card>
      ))}

      {approved.length > 0 && (
        <>
          <SectionLabel>{t('approvedAwaitingPayout', { count: approved.length })}</SectionLabel>
          {approved.map((w) => (
            <Card key={w._id || w.id} style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName} numberOfLines={1}>{wName(w)}</Text>
                  <Text style={styles.itemMeta}>{fmtDate(w.decided_at || w.updatedAt)}</Text>
                </View>
                <Text style={styles.itemAmount}>{money(w.amount)}</Text>
              </View>
              {role === 'treasurer' && (
                <Pressable
                  style={[styles.decisionBtn, styles.approveBtn, payingId === (w._id || w.id) && { opacity: 0.6 }]}
                  onPress={() => confirmPay(w)}
                  disabled={payingId === (w._id || w.id)}
                >
                  <Text style={styles.approveText}>{payingId === (w._id || w.id) ? t('processing') : t('markPaid')}</Text>
                </Pressable>
              )}
            </Card>
          ))}
        </>
      )}
    </DeskScreen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  summaryCell: { flexGrow: 1, flexBasis: '47%', alignItems: 'center', paddingVertical: 14 },
  summaryNum: { fontSize: 17, fontWeight: '900', color: c.ink, fontVariant: ['tabular-nums'] },
  summaryLabel: { fontSize: 10, fontWeight: '700', color: c.muted, marginTop: 3, textAlign: 'center' },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  kvLabel: { color: c.muted, fontSize: 13, fontWeight: '700' },
  kvValue: { fontSize: 14, fontWeight: '900', color: c.ink },
  linksRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  linkChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 100, paddingVertical: 8, paddingHorizontal: 14,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  linkChipText: { fontSize: 12, fontWeight: '800', color: '#7c3aed' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemName: { fontSize: 14, fontWeight: '800', color: c.ink, flex: 1 },
  itemMeta: { fontSize: 11, fontWeight: '600', color: c.muted, marginTop: 2 },
  itemAmount: { fontSize: 14, fontWeight: '900', color: c.ink, fontVariant: ['tabular-nums'] },
  actionRow: { flexDirection: 'row', gap: 10 },
  decisionBtn: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  approveBtn: { backgroundColor: colors.green },
  rejectBtn: { backgroundColor: `${colors.red}14`, borderWidth: 1, borderColor: `${colors.red}30` },
  approveText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  rejectText: { color: colors.red, fontSize: 13, fontWeight: '800' },
}));
