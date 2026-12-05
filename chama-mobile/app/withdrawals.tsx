import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { CHIP_TONES, StatusPill, ChipTone } from '../src/components/kit';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import {
  canCancelAnyWithdrawal,
  canDecideWithdrawal,
  canSettleWithdrawal,
  canViewAllWithdrawals,
} from '../src/permissions/permissions';
import { useContributionPlans } from '../src/features/contributions/hooks';
import { ContributionPlan } from '../src/features/contributions/api';
import {
  useMyWithdrawals,
  useWithdrawalActions,
  useWithdrawals,
} from '../src/features/payouts/hooks';
import { Withdrawal } from '../src/features/payouts/api';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

function statusTone(status: string): ChipTone {
  switch (status) {
    case 'approved': return 'green';
    case 'paid': return 'teal';
    case 'rejected':
    case 'cancelled': return 'red';
    default: return 'amber';
  }
}

function planName(w: Withdrawal, fallback: string): string {
  const p = w.contribution_plan_id;
  if (p && typeof p === 'object') return p.name || fallback;
  return fallback;
}

function fmtDate(v?: string) {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
}

export default function WithdrawalsScreen() {
  const { t } = useI18n();
  const { role, type } = useWorkspace();
  const viewAll = canViewAllWithdrawals(role, type);
  const allQuery = useWithdrawals(viewAll);
  const mineQuery = useMyWithdrawals(!viewAll);
  const plansQuery = useContributionPlans();
  const actions = useWithdrawalActions();

  const [showRequest, setShowRequest] = useState(false);
  const [planId, setPlanId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const canDecide = canDecideWithdrawal(role, type);
  const canSettle = canSettleWithdrawal(role, type);
  const canCancelAny = canCancelAnyWithdrawal(role, type);

  const query = viewAll ? allQuery : mineQuery;
  const withdrawals = useMemo<Withdrawal[]>(
    () => (Array.isArray(query.data) ? query.data : []),
    [query.data]
  );

  const plans = useMemo<ContributionPlan[]>(
    () => (Array.isArray(plansQuery.data) ? plansQuery.data : []),
    [plansQuery.data]
  );

  const pendingCount = withdrawals.filter((w) => w.status === 'pending').length;

  const refresh = () => {
    void query.refetch();
  };

  const submitRequest = () => {
    const value = Number(amount);
    if (!planId || !value || value <= 0) {
      appAlert(t('errMissing'), t('errMissingDesc'));
      return;
    }
    actions.request.mutate(
      { contributionPlanId: planId, amount: value, reason: reason.trim() || undefined },
      {
        onSuccess: () => {
          setShowRequest(false);
          setAmount('');
          setReason('');
          setPlanId('');
        },
        onError: (e: any) =>
          appAlert(t('errRequestFailed'), e?.response?.data?.message || e?.message || t('errSubmit')),
      }
    );
  };

  const decide = (w: Withdrawal, decision: 'approved' | 'rejected') => {
    setBusyId(w._id);
    actions.decide.mutate(
      { id: w._id, decision },
      {
        onSuccess: () => setBusyId(null),
        onError: (e: any) => {
          setBusyId(null);
          appAlert(t('errDecisionFailed'), e?.response?.data?.message || e?.message || t('errRecord'));
        },
      }
    );
  };

  const settle = (w: Withdrawal) => {
    setBusyId(w._id);
    actions.settle.mutate(
      { id: w._id, method: 'mpesa' },
      {
        onSuccess: () => setBusyId(null),
        onError: (e: any) => {
          setBusyId(null);
          appAlert(t('errSettleFailed'), e?.response?.data?.message || e?.message || t('errSettle'));
        },
      }
    );
  };

  const cancel = (w: Withdrawal) => {
    appAlert(t('cancelWdTitle'), t('cancelWdMsg'), [
      { text: t('keep'), style: 'cancel' },
      {
        text: t('cancelRequest'),
        style: 'destructive',
        onPress: () => {
          setBusyId(w._id);
          actions.cancel.mutate(
            { id: w._id },
            {
              onSuccess: () => setBusyId(null),
              onError: (e: any) => {
                setBusyId(null);
                appAlert(t('errCancelFailed'), e?.response?.data?.message || e?.message || t('errCancel'));
              },
            }
          );
        },
      },
    ]);
  };

  const canCancelThis = (w: Withdrawal) => {
    if (canCancelAny) return true;
    // requesters can cancel their own pending/approved requests
    return ['pending', 'approved'].includes(w.status);
  };

  return (
    <Screen>
      <ScreenHeader title={t('wdTitle')} subtitle={t('wdSubtitle')} assistant />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor="#0F7A2A" />}
      >
        {viewAll && pendingCount > 0 && (
          <Card style={styles.heroCard}>
            <View style={styles.heroIcon}><Ionicons name="alert-circle" size={18} color="#9A4A0B" /></View>
            <Text style={styles.heroText}>
              {t('wdAwaiting', { count: pendingCount })}
            </Text>
          </Card>
        )}

        {!viewAll && (
          <PrimaryButton title={t('requestWithdrawal')} onPress={() => setShowRequest(true)} />
        )}

        {query.isLoading ? (
          <LoadingSkeleton />
        ) : query.isError ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t('wdLoadError')}
            description={t('checkConnection')}
            actionLabel={t('retry')}
            onAction={refresh}
          />
        ) : withdrawals.length === 0 ? (
          <EmptyState
            icon="wallet-outline"
            title={t('noWithdrawals')}
            description={viewAll ? t('wdEmptyOfficial') : t('wdEmptyMember')}
            actionLabel={!viewAll ? t('requestWithdrawal') : undefined}
            onAction={!viewAll ? () => setShowRequest(true) : undefined}
          />
        ) : (
          withdrawals.map((w) => {
            const busy = busyId === w._id;
            const showDecide = canDecide && w.status === 'pending';
            const showSettle = canSettle && w.status === 'approved';
            const showCancel = canCancelThis(w) && ['pending', 'approved'].includes(w.status);
            return (
              <Card key={w._id} style={styles.rowCard}>
                <View style={styles.rowTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{planName(w, t('savingsPlanFallback'))}</Text>
                    <Text style={styles.rowSub}>
                      {fmtDate(w.created_at || w.createdAt)}
                      {w.reason ? ` · ${w.reason}` : ''}
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <Text style={styles.rowAmount}>{formatKes(w.amount)}</Text>
                    <StatusPill label={w.status} tone={statusTone(w.status)} />
                  </View>
                </View>
                {busy ? (
                  <ActivityIndicator color={colors.green} style={{ marginTop: 8 }} />
                ) : (showDecide || showSettle || showCancel) ? (
                  <View style={styles.actions}>
                    {showDecide && (
                      <>
                        <Pressable style={[styles.actionBtn, { backgroundColor: CHIP_TONES.green.bg }]} onPress={() => decide(w, 'approved')}>
                          <Text style={[styles.actionText, { color: CHIP_TONES.green.fg }]}>{t('approve')}</Text>
                        </Pressable>
                        <Pressable style={[styles.actionBtn, { backgroundColor: CHIP_TONES.red.bg }]} onPress={() => decide(w, 'rejected')}>
                          <Text style={[styles.actionText, { color: CHIP_TONES.red.fg }]}>{t('reject')}</Text>
                        </Pressable>
                      </>
                    )}
                    {showSettle && (
                      <Pressable style={[styles.actionBtn, { backgroundColor: CHIP_TONES.teal.bg }]} onPress={() => settle(w)}>
                        <Text style={[styles.actionText, { color: CHIP_TONES.teal.fg }]}>{t('markPaid')}</Text>
                      </Pressable>
                    )}
                    {showCancel && (
                      <Pressable style={[styles.actionBtn, { backgroundColor: CHIP_TONES.red.bg }]} onPress={() => cancel(w)}>
                        <Text style={[styles.actionText, { color: CHIP_TONES.red.fg }]}>{t('cancel')}</Text>
                      </Pressable>
                    )}
                  </View>
                ) : null}
              </Card>
            );
          })
        )}
      </ScrollView>

      <Modal visible={showRequest} transparent animationType="slide" onRequestClose={() => setShowRequest(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('requestWithdrawal')}</Text>
            <Text style={styles.modalLabel}>{t('savingsPlan')}</Text>
            <ScrollView style={{ maxHeight: 180 }}>
              {plans.map((p) => {
                const id = String(p._id || p.id);
                const selected = planId === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => setPlanId(id)}
                    style={[styles.planOption, selected && styles.planOptionActive]}
                  >
                    <Text style={[styles.planOptionText, selected && { color: colors.green }]}>
                      {p.name}
                    </Text>
                    <Text style={styles.planOptionSub}>{formatKes(p.expected_amount ?? p.amount)}</Text>
                  </Pressable>
                );
              })}
              {plans.length === 0 && (
                <Text style={styles.modalHint}>{t('noPlans')}</Text>
              )}
            </ScrollView>
            <TextInput
              style={styles.input}
              placeholder={t('amountKes')}
              placeholderTextColor="#98a8a0"
              keyboardType="numeric"
              value={amount}
              onChangeText={setAmount}
            />
            <TextInput
              style={styles.input}
              placeholder={t('reasonOptional')}
              placeholderTextColor="#98a8a0"
              value={reason}
              onChangeText={setReason}
            />
            <PrimaryButton
              title={actions.request.isPending ? t('submitting') : t('submitRequest')}
              onPress={submitRequest}
              disabled={actions.request.isPending}
              loading={actions.request.isPending}
            />
            <Pressable onPress={() => setShowRequest(false)} style={{ marginTop: 12, alignItems: 'center' }}>
              <Text style={styles.modalCancel}>{t('cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  heroCard: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#FDEBD3', alignItems: 'center', justifyContent: 'center' },
  heroText: { flex: 1, fontSize: 14, fontWeight: '600', color: '#9A4A0B' },
  rowCard: { gap: 8, borderRadius: 20 },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start' },
  rowTitle: { fontSize: 15, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 12, color: '#4F6455', marginTop: 2 },
  rowRight: { alignItems: 'flex-end', gap: 4 },
  rowAmount: { fontSize: 15, fontWeight: '800', color: c.ink, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  actionBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, minHeight: 40, justifyContent: 'center' },
  actionText: { fontSize: 13, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(10,63,34,0.45)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 10 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
  modalLabel: { fontSize: 13, fontWeight: '600', color: c.muted },
  modalHint: { fontSize: 13, color: c.muted, paddingVertical: 12 },
  modalCancel: { fontSize: 14, fontWeight: '600', color: c.muted },
  input: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: c.ink,
    backgroundColor: c.surfaceAlt,
  },
  planOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.line,
    marginBottom: 8,
    backgroundColor: c.surface,
  },
  planOptionActive: { borderColor: '#0F7A2A', backgroundColor: '#F3F9F4' },
  planOptionText: { fontSize: 14, fontWeight: '700', color: c.ink },
  planOptionSub: { fontSize: 12, color: c.muted },
}));
