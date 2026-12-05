import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import ContinueOnWebCard from '../src/components/ContinueOnWebCard';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { CHIP_TONES, SectionHeader, StatusPill, type ChipTone } from '../src/components/kit';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { canCancelPayout, canSettlePayout } from '../src/permissions/permissions';
import {
  useCurrentPayout,
  usePayoutActions,
  usePayouts,
} from '../src/features/payouts/hooks';
import { Payout } from '../src/features/payouts/api';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

function statusTone(status: string): ChipTone {
  switch (status) {
    case 'paid':
    case 'completed': return 'teal';
    case 'approved': return 'green';
    case 'cancelled':
    case 'rejected': return 'red';
    default: return 'amber';
  }
}

function fmtDate(v?: string) {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

function approvalProgress(p: Payout) {
  const approvals = Array.isArray(p.approvals) ? p.approvals : [];
  const approved = approvals.filter((a) => a.status === 'approved' || a.status === 'signed').length;
  const required = p.required_approvals ?? p.required_roles?.length ?? approvals.length ?? 0;
  return { approved, required };
}

export default function PayoutsScreen() {
  const { t } = useI18n();
  const { role, type, activeWorkspace } = useWorkspace();
  const payoutsQuery = usePayouts();
  const currentQuery = useCurrentPayout();
  const actions = usePayoutActions();
  const [busyId, setBusyId] = useState<string | null>(null);

  const canSettle = canSettlePayout(role, type);
  const canCancel = canCancelPayout(role, type);
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const webUrl = workspaceId
    ? `${process.env.EXPO_PUBLIC_WEB_URL || ''}/workspace/${workspaceId}/finance/payouts`
    : '';

  const payouts = useMemo<Payout[]>(
    () => (Array.isArray(payoutsQuery.data) ? payoutsQuery.data : []),
    [payoutsQuery.data]
  );

  const current = currentQuery.data;
  const pending = payouts.filter((p) => ['pending', 'awaiting_approval', 'in_progress'].includes(p.status));
  const past = payouts.filter((p) => !pending.includes(p));

  const refresh = () => {
    payoutsQuery.refetch();
    currentQuery.refetch();
  };

  const run = (
    id: string,
    fn: (done: () => void, fail: (e: any) => void) => void,
    failTitle: string
  ) => {
    setBusyId(id);
    fn(
      () => setBusyId(null),
      (e: any) => {
        setBusyId(null);
        appAlert(failTitle, e?.response?.data?.message || e?.message || t('actionFailed'));
      }
    );
  };

  const approve = (p: Payout) =>
    run(p._id, (done, fail) =>
      actions.approve.mutate(p._id, { onSuccess: done, onError: fail }),
    t('approvalFailed'));

  const pay = (p: Payout) =>
    run(p._id, (done, fail) =>
      actions.pay.mutate({ id: p._id }, { onSuccess: done, onError: fail }),
    t('paymentFailed'));

  const cancel = (p: Payout) =>
    appAlert(t('cancelPoTitle'), t('cancelPoMsg'), [
      { text: t('keep'), style: 'cancel' },
      {
        text: t('cancelPayout'),
        style: 'destructive',
        onPress: () =>
          run(p._id, (done, fail) =>
            actions.cancel.mutate({ id: p._id }, { onSuccess: done, onError: fail }),
          t('errCancelFailed')),
      },
    ]);

  const startPayout = () =>
    run('start', (done, fail) =>
      actions.start.mutate(undefined, { onSuccess: done, onError: fail }),
    t('errStartPayout'));

  const renderPayout = (p: Payout) => {
    const busy = busyId === p._id;
    const { approved, required } = approvalProgress(p);
    const actionable = ['pending', 'awaiting_approval', 'in_progress', 'approved'].includes(p.status);
    return (
      <Card key={p._id} style={styles.rowCard}>
        <View style={styles.rowTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{p.title || p.type || t('payoutFallback')}</Text>
            <Text style={styles.rowSub}>{fmtDate(p.created_at || p.createdAt)}</Text>
            {actionable && required > 0 && (
              <Text style={styles.progressText}>
                {t('approvalsCount', { approved, required })}
              </Text>
            )}
          </View>
          <View style={styles.rowRight}>
            <Text style={styles.rowAmount}>{formatKes(p.amount)}</Text>
            <StatusPill label={p.status.replace(/_/g, ' ')} tone={statusTone(p.status)} />
          </View>
        </View>
        {busy ? (
          <ActivityIndicator color={colors.green} style={{ marginTop: 8 }} />
        ) : actionable ? (
          <View style={styles.actions}>
            {['pending', 'awaiting_approval', 'in_progress'].includes(p.status) && (
              <Pressable style={[styles.actionBtn, { backgroundColor: CHIP_TONES.green.bg }]} onPress={() => approve(p)}>
                <Text style={[styles.actionText, { color: CHIP_TONES.green.fg }]}>{t('signOff')}</Text>
              </Pressable>
            )}
            {(p.status === 'approved' || required > 0) && canSettle && (
              <Pressable style={[styles.actionBtn, { backgroundColor: CHIP_TONES.teal.bg }]} onPress={() => pay(p)}>
                <Text style={[styles.actionText, { color: CHIP_TONES.teal.fg }]}>{t('markPaid')}</Text>
              </Pressable>
            )}
            {canCancel && (
              <Pressable style={[styles.actionBtn, { backgroundColor: CHIP_TONES.red.bg }]} onPress={() => cancel(p)}>
                <Text style={[styles.actionText, { color: CHIP_TONES.red.fg }]}>{t('cancel')}</Text>
              </Pressable>
            )}
          </View>
        ) : null}
      </Card>
    );
  };

  return (
    <Screen>
      <ScreenHeader title={t('poTitle')} subtitle={t('poSubtitle')} assistant />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={payoutsQuery.isRefetching} onRefresh={refresh} tintColor={colors.green} />}
      >
        {current && (
          <View style={styles.heroCard}>
            <View style={styles.heroIcon}>
              <Ionicons name="cash" size={20} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroLabel}>{t('currentPayout').toUpperCase()}</Text>
              <Text style={styles.heroAmount}>{formatKes(current.amount)}</Text>
              <Text style={styles.heroSub}>
                {t('approvalsCount', { approved: approvalProgress(current).approved, required: approvalProgress(current).required || '?' })} · {current.status}
              </Text>
            </View>
          </View>
        )}

        {canSettle && (
          <PrimaryButton
            title={actions.start.isPending ? t('starting') : t('startNewPayout')}
            onPress={startPayout}
            disabled={actions.start.isPending}
            loading={actions.start.isPending}
          />
        )}

        {payoutsQuery.isLoading ? (
          <LoadingSkeleton />
        ) : payoutsQuery.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t('poLoadError')}
            description={t('checkConnection')}
            actionLabel={t('retry')}
            onAction={refresh}
          />
        ) : (
          <>
            {pending.length > 0 && (
              <>
                <SectionHeader title={t('poNeedsAttention')} />
                {pending.map(renderPayout)}
              </>
            )}
            {past.length > 0 && (
              <>
                <SectionHeader title={t('history')} />
                {past.map(renderPayout)}
              </>
            )}
            {payouts.length === 0 && (
              <EmptyState
                icon="cash-outline"
                title={t('noPayouts')}
                description={t('poEmptyDesc')}
              />
            )}
          </>
        )}

        <ContinueOnWebCard
          title={t('fullDesk')}
          description={t('fullDeskDesc')}
          url={webUrl}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  heroCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#0A3F22', borderRadius: 20,
    paddingHorizontal: 16, paddingVertical: 16,
  },
  heroIcon: {
    width: 42, height: 42, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center', justifyContent: 'center',
  },
  heroLabel: { fontSize: 11, fontWeight: '600', color: '#B7DCC0', textTransform: 'uppercase', letterSpacing: 1 },
  heroAmount: { fontSize: 24, fontWeight: '800', color: '#fff', marginTop: 2, fontVariant: ['tabular-nums'] },
  heroSub: { fontSize: 12, color: '#B7DCC0', marginTop: 2 },
  rowCard: { gap: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start' },
  rowTitle: { fontSize: 15, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  progressText: { fontSize: 12, fontWeight: '600', color: c.green, marginTop: 4 },
  rowRight: { alignItems: 'flex-end', gap: 4 },
  rowAmount: { fontSize: 15, fontWeight: '800', color: c.ink, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  actionBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, minHeight: 40, justifyContent: 'center' },
  actionText: { fontSize: 13, fontWeight: '700' },
}));
