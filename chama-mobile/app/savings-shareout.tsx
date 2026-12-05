import React, { useMemo, useState } from 'react';
import {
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
import { useQuery } from '@tanstack/react-query';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import { Card, colors, formatKes, Screen, themedSheet } from '../src/components/ui';
import { shareoutApi, type SavingsShareout } from '../src/features/savings/api';
import { useShareoutActions, useShareoutPolicies, useShareouts } from '../src/features/savings/hooks';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { appAlert, toastApi } from '../src/components/DialogHost';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

const PAY_METHODS = ['cash', 'mpesa', 'bank', 'wallet'] as const;

const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  draft: { bg: '#F1F5F9', fg: '#64748B' },
  pending_approval: { bg: '#FFF4E0', fg: '#B45309' },
  approved: { bg: '#E0F2FE', fg: '#0369A1' },
  completed: { bg: '#E7F6EC', fg: '#15803D' },
  cancelled: { bg: '#F1F5F9', fg: '#64748B' },
};

function memberName(item: any): string {
  const m = item?.member_id;
  if (m && typeof m === 'object') {
    const u = m.user_id;
    if (u && typeof u === 'object') return u.name || [u.first_name, u.last_name].filter(Boolean).join(' ');
    return m.name || '';
  }
  return '';
}

function ShareoutDetail({ shareoutId, isOfficial, actions }: { shareoutId: string; isOfficial: boolean; actions: ReturnType<typeof useShareoutActions> }) {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const { data, isLoading } = useQuery({
    queryKey: ['shareout-detail', workspaceId, shareoutId],
    queryFn: () => shareoutApi.getShareout(workspaceId!, shareoutId),
    staleTime: 30_000,
  });

  if (isLoading) return <LoadingSkeleton />;
  const items = data?.items || [];
  const status = data?.status;

  return (
    <View style={styles.detailWrap}>
      {items.map((item: any) => (
        <View key={item._id} style={styles.itemRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.itemName}>{memberName(item) || t('memberLabel')}</Text>
            <Text style={styles.itemSub}>
              {item.status === 'paid' && item.paid_at
                ? `${t('paidLabel')} ${String(item.paid_at).slice(0, 10)}`
                : item.status === 'cancelled'
                  ? t('cancelledLabel')
                  : t('pendingLabel')}
            </Text>
          </View>
          <Text style={styles.itemAmount}>{formatKes(item.amount)}</Text>
          {isOfficial && status === 'approved' && item.status === 'pending' && (
            <View style={styles.payMethods}>
              {PAY_METHODS.map((m) => (
                <Pressable
                  key={m}
                  style={({ pressed }) => [styles.payBtn, pressed && { opacity: 0.8 }]}
                  disabled={actions.payItem.isPending}
                  onPress={() =>
                    void actions.payItem
                      .mutateAsync({ shareoutId, itemId: item._id, method: m })
                      .then(() => toastApi.success(t('shareoutItemPaid')))
                      .catch((e: any) => appAlert(t('shareoutPayFailed'), e?.response?.data?.message || e?.message || t('tryAgain')))
                  }
                  accessibilityRole="button"
                >
                  <Text style={styles.payBtnText}>{m === 'mpesa' ? 'M-Pesa' : m}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      ))}
      {items.length === 0 && <Text style={styles.itemSub}>{t('shareoutNoItems')}</Text>}
    </View>
  );
}

export default function SavingsShareoutScreen() {
  const { t } = useI18n();
  const { isOfficial, hasModule } = useWorkspace();
  const { data: shareouts, isLoading, isRefetching, refetch, isError } = useShareouts();
  const actions = useShareoutActions();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const list = useMemo<SavingsShareout[]>(() => (Array.isArray(shareouts) ? shareouts : []), [shareouts]);

  const runAction = async (fn: () => Promise<any>, okMsg: string) => {
    try {
      await fn();
      toastApi.success(okMsg);
    } catch (e: any) {
      appAlert(t('shareoutActionFailed'), e?.response?.data?.message || e?.message || t('tryAgain'));
    }
  };

  return (
    <Screen>
      <ScreenHeader title={t('shareoutTitle')} subtitle={t('shareoutSub')} />

      {!hasModule('savings_shareout') ? (
        <EmptyState icon="lock-closed-outline" title={t('moduleDisabled')} description={t('moduleDisabledDesc')} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.green} />
          }
        >
          {isLoading ? (
            <>
              <LoadingSkeleton />
              <LoadingSkeleton />
            </>
          ) : isError ? (
            <EmptyState icon="cloud-offline-outline" title={t('benefLoadError')} description={t('checkConnection')} actionLabel={t('retry')} onAction={() => void refetch()} />
          ) : list.length === 0 ? (
            <EmptyState icon="exit-outline" title={t('shareoutEmpty')} description={t('shareoutEmptyDesc')} />
          ) : (
            list.map((s) => {
              const status = s.status || 'draft';
              const tone = STATUS_TONE[status] || STATUS_TONE.draft;
              const open = expandedId === s._id;
              const pendingCount = (s.items || []).filter((i) => i.status === 'pending').length;
              const paidCount = (s.items || []).filter((i) => i.status === 'paid').length;
              return (
                <Card key={s._id} style={styles.card}>
                  <Pressable style={styles.cardHead} onPress={() => setExpandedId(open ? null : s._id)} accessibilityRole="button">
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>
                        {s.period_label || s.as_of_date || String(s.createdAt || '').slice(0, 10)}
                      </Text>
                      <Text style={styles.cardSub}>
                        {paidCount}/{(s.items || []).length} {t('shareoutPaidOf')} · {formatKes(s.total_amount)}
                      </Text>
                    </View>
                    <View style={[styles.statusChip, { backgroundColor: tone.bg }]}>
                      <Text style={[styles.statusText, { color: tone.fg }]}>{status.replace(/_/g, ' ')}</Text>
                    </View>
                    <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
                  </Pressable>

                  {open && <ShareoutDetail shareoutId={s._id} isOfficial={isOfficial} actions={actions} />}

                  {isOfficial && (
                    <View style={styles.actionRow}>
                      {status === 'pending_approval' && (
                        <ActionBtn
                          label={t('approveLabel')}
                          icon="checkmark-circle-outline"
                          color={colors.green}
                          loading={actions.approve.isPending}
                          onPress={() => void runAction(() => actions.approve.mutateAsync(s._id), t('shareoutApproved'))}
                        />
                      )}
                      {(status === 'draft' || status === 'pending_approval') && pendingCount === 0 && (
                        <ActionBtn
                          label={t('cancelLabel')}
                          icon="close-circle-outline"
                          color={colors.red}
                          loading={actions.cancel.isPending}
                          onPress={() =>
                            void runAction(() => actions.cancel.mutateAsync(s._id), t('shareoutCancelled'))
                          }
                        />
                      )}
                    </View>
                  )}
                </Card>
              );
            })
          )}

          {isOfficial && !creating && (
            <View style={styles.createRow}>
              <Pressable style={({ pressed }) => [styles.createBtn, { flex: 1 }, pressed && { opacity: 0.9 }]} onPress={() => setCreating(true)} accessibilityRole="button">
                <Ionicons name="add" size={18} color="#fff" />
                <Text style={styles.createBtnText}>{t('shareoutNew')}</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.policyBtn, pressed && { opacity: 0.85 }]}
                onPress={() => router.push('/shareout-policy' as any)}
                accessibilityRole="button"
              >
                <Ionicons name="settings-outline" size={16} color={colors.green} />
                <Text style={styles.policyBtnText}>{t('policyNewBtn')}</Text>
              </Pressable>
            </View>
          )}

          {creating && <NewShareoutForm onClose={() => setCreating(false)} actions={actions} />}
        </ScrollView>
      )}
    </Screen>
  );
}

function ActionBtn({ label, icon, color, loading, onPress }: { label: string; icon: any; color: string; loading?: boolean; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.actionBtn, { borderColor: `${color}40` }, pressed && { opacity: 0.8 }]} onPress={onPress} disabled={loading} accessibilityRole="button">
      <Ionicons name={icon} size={14} color={color} />
      <Text style={[styles.actionBtnText, { color }]}>{loading ? '…' : label}</Text>
    </Pressable>
  );
}

function NewShareoutForm({ onClose, actions }: { onClose: () => void; actions: ReturnType<typeof useShareoutActions> }) {
  const { t } = useI18n();
  const { data: policies } = useShareoutPolicies();
  const [policyId, setPolicyId] = useState<string | null>(null);
  const [periodLabel, setPeriodLabel] = useState('');

  const list = useMemo(() => (Array.isArray(policies) ? policies : []).filter((p: any) => p.status !== 'archived'), [policies]);

  const submit = async () => {
    if (!policyId) return appAlert(t('shareoutPickPolicy'), t('shareoutPickPolicySub'));
    try {
      await actions.create.mutateAsync({ policy_id: policyId, period_label: periodLabel.trim() || undefined });
      toastApi.success(t('shareoutCreated'));
      onClose();
    } catch (e: any) {
      appAlert(t('shareoutActionFailed'), e?.response?.data?.message || e?.message || t('tryAgain'));
    }
  };

  return (
    <Card style={styles.formCard}>
      <Text style={styles.formTitle}>{t('shareoutNew')}</Text>
      {list.length === 0 ? (
        <Text style={styles.itemSub}>{t('shareoutNoPolicies')}</Text>
      ) : (
        <View style={styles.planRow}>
          {list.map((p: any) => {
            const id = String(p._id);
            const active = policyId === id;
            return (
              <Pressable key={id} style={[styles.planChip, active && styles.planChipActive]} onPress={() => setPolicyId(id)} accessibilityRole="button">
                <Text style={[styles.planChipText, active && styles.planChipTextActive]} numberOfLines={1}>
                  {p.name || p.policy_name || id}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={styles.formField}>
        <Text style={styles.formLabel}>{t('shareoutPeriodLabel')}</Text>
        <TextInput
          style={styles.periodInput}
          value={periodLabel}
          onChangeText={setPeriodLabel}
          placeholder={t('shareoutPeriodPh')}
          placeholderTextColor="#98a8a0"
        />
      </View>
      <View style={styles.formActions}>
        <Pressable style={styles.formCancel} onPress={onClose} accessibilityRole="button">
          <Text style={styles.formCancelText}>{t('cancelLabel')}</Text>
        </Pressable>
        <Pressable style={({ pressed }) => [styles.formSubmit, pressed && { opacity: 0.9 }]} onPress={() => void submit()} disabled={actions.create.isPending} accessibilityRole="button">
          <Text style={styles.formSubmitText}>{actions.create.isPending ? '…' : t('createLabel')}</Text>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 10 },
  card: { padding: 14, gap: 8 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: c.ink },
  cardSub: { fontSize: 11, color: c.muted, marginTop: 2 },
  statusChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 100 },
  statusText: { fontSize: 10, fontWeight: '800', textTransform: 'capitalize' },
  detailWrap: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8, gap: 4 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, flexWrap: 'wrap' },
  itemName: { fontSize: 13, fontWeight: '700', color: c.ink },
  itemSub: { fontSize: 11, color: c.muted, marginTop: 1, textTransform: 'capitalize' },
  itemAmount: { fontSize: 13, fontWeight: '800', color: c.green },
  payMethods: { flexDirection: 'row', gap: 4, marginLeft: 'auto' },
  payBtn: {
    paddingVertical: 5, paddingHorizontal: 8, borderRadius: 8,
    backgroundColor: c.mint, borderWidth: 1, borderColor: `${c.green}30`,
  },
  payBtnText: { fontSize: 10, fontWeight: '800', color: c.green, textTransform: 'capitalize' },
  actionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  actionBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 7, paddingHorizontal: 12, borderRadius: 10,
    borderWidth: 1, backgroundColor: c.white,
  },
  actionBtnText: { fontSize: 12, fontWeight: '800' },
  createBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: c.green, borderRadius: 14, paddingVertical: 13,
  },
  createBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  createRow: { flexDirection: 'row', gap: 10 },
  policyBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderColor: c.green, borderRadius: 14, paddingHorizontal: 16,
    backgroundColor: c.mint,
  },
  policyBtnText: { color: c.green, fontSize: 13, fontWeight: '800' },
  formCard: { padding: 16, gap: 12 },
  formTitle: { fontSize: 15, fontWeight: '900', color: c.ink },
  formField: { gap: 4 },
  formLabel: { color: c.muted, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  periodInput: {
    borderWidth: 1, borderColor: c.line, borderRadius: 10, backgroundColor: c.white,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: c.ink,
  },
  formActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  formCancel: {
    flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center',
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  formCancelText: { color: c.ink, fontSize: 14, fontWeight: '800' },
  formSubmit: {
    flex: 2, paddingVertical: 12, borderRadius: 12, alignItems: 'center',
    backgroundColor: c.green,
  },
  formSubmitText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  planRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  planChip: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  planChipActive: { borderColor: c.green, backgroundColor: c.mint },
  planChipText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  planChipTextActive: { color: c.green },
}));
