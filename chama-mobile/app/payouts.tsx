import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import ContinueOnWebCard from '../src/components/ContinueOnWebCard';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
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

function statusColor(status: string) {
  switch (status) {
    case 'paid':
    case 'completed': return colors.positive;
    case 'approved': return colors.green;
    case 'cancelled':
    case 'rejected': return colors.red;
    default: return colors.orange;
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
            <View style={[styles.chip, { backgroundColor: statusColor(p.status) + '22' }]}>
              <Text style={[styles.chipText, { color: statusColor(p.status) }]}>{p.status}</Text>
            </View>
          </View>
        </View>
        {busy ? (
          <ActivityIndicator color={colors.green} style={{ marginTop: 8 }} />
        ) : actionable ? (
          <View style={styles.actions}>
            {['pending', 'awaiting_approval', 'in_progress'].includes(p.status) && (
              <Pressable style={[styles.actionBtn, { backgroundColor: colors.green + '18' }]} onPress={() => approve(p)}>
                <Text style={[styles.actionText, { color: colors.green }]}>{t('signOff')}</Text>
              </Pressable>
            )}
            {(p.status === 'approved' || required > 0) && canSettle && (
              <Pressable style={[styles.actionBtn, { backgroundColor: colors.positive + '18' }]} onPress={() => pay(p)}>
                <Text style={[styles.actionText, { color: colors.positive }]}>{t('markPaid')}</Text>
              </Pressable>
            )}
            {canCancel && (
              <Pressable style={[styles.actionBtn, { backgroundColor: colors.red + '18' }]} onPress={() => cancel(p)}>
                <Text style={[styles.actionText, { color: colors.red }]}>{t('cancel')}</Text>
              </Pressable>
            )}
          </View>
        ) : null}
      </Card>
    );
  };

  return (
    <Screen>
      <ScreenHeader title={t('poTitle')} subtitle={t('poSubtitle')} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={payoutsQuery.isRefetching} onRefresh={refresh} tintColor={colors.green} />}
      >
        {current && (
          <Card style={styles.heroCard}>
            <Ionicons name="cash-outline" size={22} color={colors.green} />
            <View style={{ flex: 1 }}>
              <Text style={styles.heroLabel}>{t('currentPayout')}</Text>
              <Text style={styles.heroAmount}>{formatKes(current.amount)}</Text>
              <Text style={styles.heroSub}>
                {t('approvalsCount', { approved: approvalProgress(current).approved, required: approvalProgress(current).required || '?' })} · {current.status}
              </Text>
            </View>
          </Card>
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
                <Text style={styles.sectionTitle}>{t('poNeedsAttention')}</Text>
                {pending.map(renderPayout)}
              </>
            )}
            {past.length > 0 && (
              <>
                <Text style={styles.sectionTitle}>{t('history')}</Text>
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
  heroCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroLabel: { fontSize: 12, fontWeight: '600', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  heroAmount: { fontSize: 24, fontWeight: '800', color: c.ink, marginTop: 2 },
  heroSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 8 },
  rowCard: { gap: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start' },
  rowTitle: { fontSize: 15, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  progressText: { fontSize: 12, fontWeight: '600', color: c.green, marginTop: 4 },
  rowRight: { alignItems: 'flex-end', gap: 4 },
  rowAmount: { fontSize: 15, fontWeight: '800', color: c.ink },
  chip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  chipText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  actionBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, minHeight: 40, justifyContent: 'center' },
  actionText: { fontSize: 13, fontWeight: '700' },
}));
