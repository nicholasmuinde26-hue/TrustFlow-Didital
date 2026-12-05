import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../src/api/client';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { savingsApi } from '../src/features/savings/api';
import { useSavingsOverview } from '../src/features/savings/hooks';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { IconChip, SectionHeader, StatusPill } from '../src/components/kit';
import { useI18n } from '../src/i18n/LanguageContext';
import PaymentSheet, { type PaymentRequest } from '../src/features/payments/PaymentSheet';
import { useWalletVisibility, walletActivity } from '../src/features/finance/walletVisibility';
import { usePreventScreenCaptureSafe } from '../src/hooks/usePreventScreenCaptureSafe';
import { ThemeTokens } from '../src/theme/tokens';

const WD_STATUS_LABELS: Record<string, any> = {
  pending: 'statusPending',
  approved: 'statusApproved',
  paid: 'statusPaid',
  rejected: 'statusRejected',
  cancelled: 'statusCancelled',
  processing: 'statusProcessing',
};

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function SavingsScreen() {
  const { t } = useI18n();
  usePreventScreenCaptureSafe('savings-balances');
  const { membershipId, hasModule, isReadOnly, activeWorkspace, type } = useWorkspace();
  const overviewQuery = useSavingsOverview();
  const queryClient = useQueryClient();
  const [payRequest, setPayRequest] = useState<PaymentRequest | null>(null);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [withdrawError, setWithdrawError] = useState('');
  const [withdrawDone, setWithdrawDone] = useState('');
  const balanceHidden = !useWalletVisibility();
  const fmt = (n: number) => (balanceHidden ? '••••••' : formatKes(n));
  const overview = overviewQuery.data;

  const me = useMemo(() => {
    const members = overview?.members || [];
    return members.find((m) => String(m.membership_id) === String(membershipId));
  }, [overview?.members, membershipId]);

  const myRank = useMemo(() => {
    const members = overview?.members || [];
    const idx = members.findIndex((m) => String(m.membership_id) === String(membershipId));
    return idx >= 0 ? idx + 1 : null;
  }, [overview?.members, membershipId]);

  const growthWindow = useMemo(() => {
    return (overview?.growth || []).slice(-6);
  }, [overview?.growth]);

  const maxGrowth = useMemo(() => {
    return Math.max(1, ...growthWindow.map((g) => g.balance));
  }, [growthWindow]);

  const workspaceId = String(activeWorkspace?._id || activeWorkspace?.id || '');
  const isChamaBacked = ['chama', 'burial-chama'].includes(String(type || '').toLowerCase());
  const ownerType = isChamaBacked ? 'Chama' : 'ContributionGroup';
  const canWithdraw = hasModule('withdrawals');
  const myBalance = Number(me?.balance ?? 0);

  // Savings contribution plan id — withdrawals are scoped to it.
  const savingsPlanQuery = useQuery({
    queryKey: ['savings-plan', workspaceId, ownerType],
    enabled: Boolean(workspaceId && canWithdraw),
    staleTime: 120_000,
    queryFn: async () => {
      const res = await api.get('/contribution-plans', { params: { owner_id: workspaceId, owner_type: ownerType, status: 'active' } });
      const data: any = unwrap(res);
      const list = Array.isArray(data) ? data : data?.plans || [];
      const match = list.find((p: any) => p?.system_key === 'savings' || p?.behavior === 'savings');
      return match ? String(match._id || match.id) : null;
    },
  });

  const myWithdrawalsQuery = useQuery({
    queryKey: ['my-withdrawals', workspaceId],
    enabled: Boolean(workspaceId && canWithdraw && isChamaBacked),
    staleTime: 60_000,
    queryFn: () => savingsApi.getMyWithdrawals(workspaceId),
  });

  const activityQuery = useQuery({
    queryKey: ['savings-activity', workspaceId],
    enabled: Boolean(workspaceId && isChamaBacked),
    staleTime: 60_000,
    queryFn: () => savingsApi.getActivity(workspaceId),
  });
  const activityItems = (activityQuery.data?.items || []).slice(0, 8);

  const topSavers = useMemo(() => {
    return [...(overview?.members || [])]
      .filter((m) => m.is_active_member !== false)
      .sort((a, b) => Number(b.balance || 0) - Number(a.balance || 0))
      .slice(0, 5);
  }, [overview?.members]);

  const myWithdrawals = (myWithdrawalsQuery.data || []).slice(0, 5);

  const submitWithdrawal = async () => {
    setWithdrawError('');
    const value = Number(withdrawAmount);
    if (!Number.isInteger(value) || value <= 0) return setWithdrawError(t('errWholeAmount'));
    if (value > myBalance) return setWithdrawError(t('errExceedsSavings', { amount: formatKes(myBalance) }));
    setWithdrawBusy(true);
    try {
      await savingsApi.requestWithdrawal(workspaceId, {
        contributionPlanId: savingsPlanQuery.data || null,
        amount: value,
        reason: withdrawReason.trim() || undefined,
      });
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
      setWithdrawDone(t('withdrawalRequested'));
      setWithdrawAmount('');
      setWithdrawReason('');
      queryClient.invalidateQueries({ queryKey: ['my-withdrawals', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['savings-overview', workspaceId] });
      setTimeout(() => setWithdrawDone(''), 4000);
    } catch (err: any) {
      setWithdrawError(err?.response?.data?.message || t('errWithdrawalRequest'));
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
    } finally {
      setWithdrawBusy(false);
    }
  };

  const handleDeposit = () => {
    if (!workspaceId) return;
    setPayRequest({
      product: 'savings',
      title: t('addToSavings'),
      workspaceId,
      ownerType: isChamaBacked ? 'Chama' : 'ContributionGroup',
      accountReference: activeWorkspace?.name || t('svcSavings'),
      transactionDescription: `Savings deposit to ${activeWorkspace?.name || 'chama'}`,
    });
  };

  const savingsEnabled = hasModule('savings');

  return (
    <Screen>
      <ScreenHeader title={t('svcSavings')} subtitle={t('savingsSub')} assistant />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        onTouchStart={walletActivity}
        refreshControl={
          <RefreshControl
            refreshing={overviewQuery.isRefetching}
            onRefresh={() => { overviewQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {!savingsEnabled ? (
          <EmptyState
            icon="save-outline"
            title={t('savingsNotEnabled')}
            description={t('savingsDisabledDesc')}
          />
        ) : overviewQuery.isLoading ? (
          <>
            <Card><LoadingSkeleton width="100%" height={150} /></Card>
            <Card><LoadingSkeleton width="100%" height={120} /></Card>
          </>
        ) : overviewQuery.isError ? (
          <Card style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
            <Text style={styles.errorText}>{t('savingsLoadError')}</Text>
          </Card>
        ) : (
          <>
            {/* Hero: my balance */}
            <View style={styles.heroCard}>
              <View style={styles.heroRow}>
                <IconChip icon="wallet" tone="green" size={22} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroLabel}>{t('yourSavingsBalance').toUpperCase()}</Text>
                  <Text style={styles.heroAmount}>{fmt(me?.balance ?? 0)}</Text>
                </View>
              </View>
              <View style={styles.heroMeta}>
                {myRank ? (
                  <Text style={styles.heroMetaText}>
                    {t('rankOf', { rank: myRank, total: overview?.members?.length ?? 0 })}
                  </Text>
                ) : null}
                <Text style={styles.heroMetaText}>
                  {t('groupPool', { amount: fmt(overview?.totals?.total_savings ?? 0) })}
                </Text>
              </View>
            </View>

            {/* Activity stats */}
            <Card>
              <SectionHeader title={t('last30Days')} />
              <View style={styles.statGrid}>
                <View style={styles.statCell}>
                  <Text style={styles.statValue}>{fmt(me?.recent_deposits_30d ?? 0)}</Text>
                  <Text style={styles.statLabel}>{t('deposited')}</Text>
                </View>
                <View style={styles.statCell}>
                  <Text style={styles.statValue}>{me?.deposit_count ?? 0}</Text>
                  <Text style={styles.statLabel}>{t('deposits')}</Text>
                </View>
                <View style={styles.statCell}>
                  <Text style={styles.statValue}>{formatDate(me?.last_activity)}</Text>
                  <Text style={styles.statLabel}>{t('lastActivity')}</Text>
                </View>
              </View>
            </Card>

            {/* Growth trend */}
            {growthWindow.length > 0 && (
              <Card>
                <SectionHeader title={t('groupSavings6m')} />
                <View style={styles.barsRow}>
                  {growthWindow.map((point) => (
                    <View key={point.period} style={styles.barCol}>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            { height: `${Math.max(4, Math.round((point.balance / maxGrowth) * 100))}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.barLabel} numberOfLines={1}>{point.period}</Text>
                    </View>
                  ))}
                </View>
              </Card>
            )}

            {/* Top savers leaderboard */}
            {topSavers.length > 0 && (
              <Card>
                <SectionHeader title={t('topSavers')} />
                {topSavers.map((member, idx) => {
                  const isMe = String(member.membership_id) === String(membershipId);
                  return (
                    <View key={member.membership_id} style={styles.saverRow}>
                      <View style={[styles.rankBadge, idx === 0 && styles.rankBadgeFirst]}>
                        <Text style={[styles.rankText, idx === 0 && styles.rankTextFirst]}>{idx + 1}</Text>
                      </View>
                      <Text style={[styles.saverName, isMe && { color: colors.green, fontWeight: '900' }]} numberOfLines={1}>
                        {member.name}{isMe ? ` · ${t('you')}` : ''}
                      </Text>
                      <Text style={styles.saverAmount}>{balanceHidden ? '••••' : formatKes(member.balance)}</Text>
                    </View>
                  );
                })}
              </Card>
            )}

            {/* Recent savings activity */}
            {activityItems.length > 0 && (
              <Card>
                <SectionHeader title={t('savingsActivity')} />
                {activityItems.map((item, idx) => {
                  const pending = ['pending', 'processing'].includes(String(item.status || '').toLowerCase());
                  return (
                    <View key={item.id} style={[styles.saverRow, idx > 0 && { borderTopWidth: 1, borderTopColor: '#eef2ef', paddingTop: 10 }]}>
                      <Ionicons
                        name={pending ? 'time-outline' : 'arrow-down-circle-outline'}
                        size={18}
                        color={pending ? colors.orange : colors.green}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.saverName}>
                          {formatKes(item.amount)}
                          <Text style={styles.saverSub}> · {String(item.method || 'mpesa').toUpperCase()}</Text>
                        </Text>
                        <Text style={styles.saverSub}>{formatDate(item.paid_at)}</Text>
                      </View>
                      {pending && <StatusPill label={t('statusProcessing')} tone="amber" />}
                    </View>
                  );
                })}
              </Card>
            )}

            {/* My withdrawal requests */}
            {canWithdraw && isChamaBacked && myWithdrawals.length > 0 && (
              <Card>
                <SectionHeader title={t('myWithdrawals')} />
                {myWithdrawals.map((w, idx) => (
                  <View key={w._id} style={[styles.saverRow, idx > 0 && { borderTopWidth: 1, borderTopColor: '#eef2ef', paddingTop: 10 }]}>
                    <Ionicons name="arrow-up-circle-outline" size={18} color={colors.muted} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.saverName}>{formatKes(Number(w.amount || 0))}</Text>
                      <Text style={styles.saverSub}>
                        {formatDate(w.requested_at || w.created_at || w.createdAt)}
                        {w.reason ? ` · ${w.reason}` : ''}
                      </Text>
                    </View>
                    <StatusPill
                      label={t(WD_STATUS_LABELS[String(w.status || 'pending').toLowerCase()] || 'statusPending')}
                      tone={
                        w.status === 'approved' || w.status === 'paid' ? 'green'
                        : w.status === 'rejected' || w.status === 'cancelled' ? 'red'
                        : 'amber'
                      }
                    />
                  </View>
                ))}
              </Card>
            )}

            {!isReadOnly && (
              <View style={styles.actionsRow}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton title={t('addToSavings')} onPress={handleDeposit} />
                </View>
                {canWithdraw && isChamaBacked && myBalance > 0 && (
                  <Pressable
                    style={styles.withdrawBtn}
                    onPress={() => { setWithdrawOpen(true); setWithdrawError(''); setWithdrawDone(''); }}
                    accessibilityRole="button"
                  >
                    <Ionicons name="arrow-up-outline" size={18} color={colors.green} />
                    <Text style={styles.withdrawBtnText}>{t('requestWithdrawal')}</Text>
                  </Pressable>
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Withdrawal request sheet */}
      <Modal transparent visible={withdrawOpen} animationType="slide" onRequestClose={() => setWithdrawOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('requestWithdrawal')}</Text>
            <Text style={styles.modalSub}>{t('withdrawalSub', { balance: fmt(myBalance) })}</Text>
            <Text style={styles.fieldLabel}>{t('amountKes')}</Text>
            <TextInput
              style={styles.input}
              placeholder="0"
              placeholderTextColor="#98a8a0"
              keyboardType="number-pad"
              inputMode="numeric"
              value={withdrawAmount}
              onChangeText={setWithdrawAmount}
            />
            <Text style={styles.fieldLabel}>{t('reasonOptional')}</Text>
            <TextInput
              style={[styles.input, styles.inputMultiline]}
              placeholder={t('withdrawalReasonPlaceholder')}
              placeholderTextColor="#98a8a0"
              value={withdrawReason}
              onChangeText={setWithdrawReason}
              multiline
            />
            {withdrawError ? <Text style={styles.errorText}>{withdrawError}</Text> : null}
            {withdrawDone ? <Text style={styles.successText}>{withdrawDone}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable style={styles.modalCancel} onPress={() => setWithdrawOpen(false)}>
                <Text style={styles.modalCancelText}>{t('cancel')}</Text>
              </Pressable>
              <PrimaryButton
                title={withdrawBusy ? t('submitting') : t('submitRequest')}
                onPress={() => { void submitWithdrawal(); }}
              />
            </View>
          </View>
        </View>
      </Modal>

      <PaymentSheet
        request={payRequest}
        onClose={() => setPayRequest(null)}
        onDone={() => { setPayRequest(null); overviewQuery.refetch(); }}
      />
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  errorCard: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  errorText: { color: c.red, fontSize: 14, textAlign: 'center' },
  heroCard: { backgroundColor: '#0A3F22', borderRadius: 20, padding: 22, gap: 8 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroLabel: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  heroAmount: { color: '#fff', fontSize: 30, fontWeight: '900', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  heroMeta: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 8,
  },
  heroMetaText: { color: 'rgba(255,255,255,0.65)', fontSize: 12, fontWeight: '700' },
  statGrid: { flexDirection: 'row', gap: 12 },
  statCell: { flex: 1, gap: 4 },
  statValue: { color: c.ink, fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLabel: { color: c.muted, fontSize: 11, fontWeight: '700' },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    height: 120,
  },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' },
  barTrack: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
  },
  barFill: {
    width: '100%',
    borderRadius: 6,
    backgroundColor: c.green,
    minHeight: 4,
  },
  barLabel: { color: c.muted, fontSize: 10, fontWeight: '700' },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  withdrawBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: c.green,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  withdrawBtnText: { color: c.green, fontWeight: '800', fontSize: 14 },
  saverRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  rankBadge: {
    width: 24, height: 24, borderRadius: 8,
    backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center',
  },
  rankBadgeFirst: { backgroundColor: c.green },
  rankText: { color: c.green, fontSize: 11, fontWeight: '900' },
  rankTextFirst: { color: '#fff' },
  saverName: { flex: 1, color: c.ink, fontSize: 14, fontWeight: '700' },
  saverSub: { color: c.muted, fontSize: 11 },
  saverAmount: { color: c.ink, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: c.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 8,
  },
  modalTitle: { color: c.ink, fontSize: 18, fontWeight: '900' },
  modalSub: { color: c.muted, fontSize: 13, marginBottom: 6 },
  fieldLabel: { color: c.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.5, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  inputMultiline: { minHeight: 70, textAlignVertical: 'top' },
  successText: { color: c.green, fontSize: 13, fontWeight: '700' },
  modalActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  modalCancel: { paddingHorizontal: 18, paddingVertical: 12 },
  modalCancelText: { color: c.muted, fontWeight: '800', fontSize: 14 },
}));
