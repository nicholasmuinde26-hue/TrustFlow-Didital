import { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from '@/src/settings/haptics';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../src/auth/AuthContext';
import api, { unwrap } from '../src/api/client';
import { Card, formatKes, PrimaryButton, Screen, Title, themedSheet } from '../src/components/ui';
import { useI18n } from '../src/i18n/LanguageContext';
import PaymentSheet, { type PaymentRequest } from '../src/features/payments/PaymentSheet';
import { useMyOwed } from '../src/features/contributions/hooks';
import { contributionsApi, type OwedItem, type ContributionPlan, type OwedView } from '../src/features/contributions/api';
import { ThemeTokens } from '../src/theme/tokens';

type PayTarget =
  | { kind: 'obligation'; obligationId: string; planId: string; name: string; due: number }
  | { kind: 'plan'; planId: string; name: string; due: number | null };

const BUCKET_ORDER = ['overdue', 'due', 'under_dispute', 'upcoming'] as const;

function formatDate(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
}

export default function ContributeScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const params = useLocalSearchParams<{ obligation?: string; plan?: string; name?: string }>();
  const queryClient = useQueryClient();
  const workspaceId = String(workspace?._id || workspace?.id || '');
  const workspaceType = String(workspace?.type || '').toLowerCase();
  const isChama = ['chama', 'burial-chama'].includes(workspaceType);
  const ownerType = isChama ? 'Chama' : 'ContributionGroup';

  const owedQuery = useMyOwed();
  const owed: OwedView | null = isChama ? (owedQuery.data || null) : null;

  const [targets, setTargets] = useState<PayTarget[]>([]);
  const [selected, setSelected] = useState<PayTarget | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [payRequest, setPayRequest] = useState<PaymentRequest | null>(null);

  // Chama workspaces: owed buckets + every active plan as a pay-into target.
  // Contribution groups: legacy per-plan obligation scan.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!workspaceId || !workspace?.membershipId) {
        setError(t('errMembership'));
        setLoading(false);
        return;
      }
      try {
        if (isChama) {
          const [owedData, plansRes] = await Promise.all([
            contributionsApi.getOwed(workspaceId).catch(() => null),
            api.get('/contribution-plans', { params: { owner_id: workspaceId, owner_type: ownerType, status: 'active' } }),
          ]);
          const plansData: any = unwrap(plansRes);
          const planList: ContributionPlan[] = Array.isArray(plansData) ? plansData : plansData?.plans || [];
          if (cancelled) return;

          const list: PayTarget[] = [];
          if (owedData?.buckets) {
            for (const bucket of BUCKET_ORDER) {
              for (const item of owedData.buckets[bucket] || []) {
                list.push({
                  kind: 'obligation',
                  obligationId: item.obligation_id,
                  planId: item.plan_id,
                  name: item.name,
                  due: Number(item.outstanding || 0),
                });
              }
            }
          }
          for (const plan of planList) {
            const pid = String(plan._id || plan.id);
            if (!list.some((t2) => t2.planId === pid && t2.kind === 'plan')) {
              list.push({ kind: 'plan', planId: pid, name: plan.name || 'Contribution', due: null });
            }
          }
          setTargets(list);

          const wanted = params.obligation ? String(params.obligation) : '';
          const match = wanted ? list.find((t2) => t2.kind === 'obligation' && t2.obligationId === wanted) : null;
          const preselect = match || list.find((t2) => t2.kind === 'obligation') || list[0] || null;
          setSelected(preselect);
        } else {
          const planResponse = await api.get('/contribution-plans', { params: { owner_id: workspaceId, owner_type: ownerType, status: 'active' } });
          const plans = unwrap<any>(planResponse);
          const planList = Array.isArray(plans) ? plans : plans?.plans || [];
          const perPlan = await Promise.all(planList.map(async (plan: any) => {
            const planId = String(plan._id || plan.id);
            try {
              const response = await api.get(`/contribution-plans/${planId}/obligations`, { params: { owner_id: workspaceId, owner_type: ownerType, participant_id: workspace.membershipId, status: 'pending,partially_paid,overdue' } });
              const result = unwrap<any>(response);
              return (Array.isArray(result) ? result : result?.obligations || []).map((entry: any) => ({
                kind: 'obligation' as const,
                obligationId: String(entry._id || entry.id),
                planId,
                name: plan.name || plan.title || 'Contribution',
                due: Math.max(0, Number(entry.expected_amount ?? entry.amount ?? 0) - Number(entry.paid_amount ?? 0)),
              }));
            } catch { return []; }
          }));
          const list = perPlan.flat().filter((t2) => t2.due > 0);
          if (cancelled) return;
          setTargets(list);
          const wanted = params.obligation ? String(params.obligation) : '';
          const match = wanted ? list.find((t2) => t2.obligationId === wanted) : null;
          setSelected(match || list[0] || null);
        }
      } catch (err: any) {
        if (!cancelled) setError(err?.response?.data?.message || t('errLoadDue'));
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [workspaceId, workspace?.membershipId, isChama, ownerType, t, params.obligation]);

  const outstandingTotal = owed?.totals?.outstanding ?? 0;
  const dueNowTotal = owed?.totals?.due_now ?? 0;

  const selectTarget = (target: PayTarget) => {
    setSelected(target);
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
  };

  const openPayment = () => {
    if (!selected || !workspaceId) return;
    setPayRequest({
      product: 'contribution',
      title: selected.name || workspace?.name || t('makePayment'),
      workspaceId,
      ownerType,
      amount: selected.due && selected.due > 0 ? selected.due : undefined,
      maxAmount: selected.due && selected.due > 0 ? selected.due : undefined,
      obligationId: selected.kind === 'obligation' ? selected.obligationId : undefined,
      planId: selected.planId,
      accountReference: workspace?.name || 'Contribution',
      transactionDescription: `Contribution to ${workspace?.name || 'chama'}`,
      receiptTitle: t('receiptTitle', { name: workspace?.name || t('fallbackChamaShort') }),
    });
  };

  const owedItems = useMemo(() => {
    if (!owed?.buckets) return [] as { bucket: string; item: OwedItem }[];
    return BUCKET_ORDER.flatMap((bucket) =>
      (owed.buckets[bucket] || []).map((item) => ({ bucket, item }))
    );
  }, [owed]);

  const planTargets = useMemo(() => targets.filter((t2) => t2.kind === 'plan'), [targets]);

  const refreshing = loading || owedQuery.isRefetching;

  return (
    <Screen style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              owedQuery.refetch();
              queryClient.invalidateQueries({ queryKey: ['my-owed', workspaceId] });
            }}
            tintColor="#16a34a"
          />
        }
      >
        <Text onPress={() => router.back()} style={styles.back}>‹  {t('backLabel')}</Text>
        <Title eyebrow={t('eyebrowContribute')}>{t('makePayment')}</Title>
        <Text style={styles.subheading}>{t('contributeSubheading')}</Text>

        {owed && outstandingTotal > 0 && (
          <Card style={styles.summaryCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryLabel}>{t('totalOutstanding')}</Text>
              <Text style={styles.summaryAmount}>{formatKes(outstandingTotal)}</Text>
            </View>
            {dueNowTotal > 0 && (
              <View style={styles.summaryBadge}>
                <Text style={styles.summaryBadgeText}>{formatKes(dueNowTotal)} {t('dueNowBadge')}</Text>
              </View>
            )}
          </Card>
        )}

        {loading ? (
          <Card><Text style={styles.description}>{t('loadingContributions')}</Text></Card>
        ) : targets.length === 0 ? (
          <Card style={styles.stateCard}>
            <Text style={styles.stateTitle}>{t('caughtUp')}</Text>
            <Text style={styles.description}>{error || t('noUnpaid')}</Text>
          </Card>
        ) : (
          <>
            {owedItems.length > 0 && (
              <>
                <Text style={styles.section}>{t('whatsDue')}</Text>
                {owedItems.map(({ bucket, item }) => {
                  const isSelected = selected?.kind === 'obligation' && selected.obligationId === item.obligation_id;
                  const overdue = bucket === 'overdue';
                  const disputed = bucket === 'under_dispute';
                  const partial = Number(item.paid || 0) > 0 && Number(item.outstanding || 0) > 0;
                  return (
                    <Pressable key={item.obligation_id} onPress={() => selectTarget({ kind: 'obligation', obligationId: item.obligation_id, planId: item.plan_id, name: item.name, due: Number(item.outstanding || 0) })}>
                      <Card style={[styles.obligation, isSelected && styles.selected]}>
                        <View style={{ flex: 1, gap: 3 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={styles.obligationName} numberOfLines={1}>{item.name}</Text>
                            {overdue && <Text style={styles.flagOverdue}>{t('oweOverdue')}</Text>}
                            {disputed && <Text style={styles.flagDisputed}>{t('oweDisputed')}</Text>}
                          </View>
                          <Text style={styles.obligationSub} numberOfLines={1}>
                            {item.due_date ? `${t('dueDate', { date: formatDate(item.due_date) })} · ` : ''}
                            {partial ? t('owePaidOf', { paid: formatKes(item.paid), expected: formatKes(item.expected) }) : t('outstandingContribution')}
                          </Text>
                          {partial && (
                            <View style={styles.miniTrack}>
                              <View style={[styles.miniFill, { width: `${Math.min(100, Math.round((Number(item.paid) / Math.max(1, Number(item.expected))) * 100))}%` }]} />
                            </View>
                          )}
                        </View>
                        <Text style={[styles.due, overdue && { color: '#d97706' }]}>{formatKes(item.outstanding)}</Text>
                      </Card>
                    </Pressable>
                  );
                })}
              </>
            )}

            {planTargets.length > 0 && (
              <>
                <Text style={styles.section}>{t('otherContributions')}</Text>
                {planTargets.map((target) => {
                  const isSelected = selected?.kind === 'plan' && selected.planId === target.planId;
                  return (
                    <Pressable key={target.planId} onPress={() => selectTarget(target)}>
                      <Card style={[styles.obligation, isSelected && styles.selected]}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.obligationName} numberOfLines={1}>{target.name}</Text>
                          <Text style={styles.obligationSub}>{t('payIntoPlan')}</Text>
                        </View>
                        <Ionicons name={isSelected ? 'checkmark-circle' : 'add-circle-outline'} size={22} color={isSelected ? '#16a34a' : '#98a8a0'} />
                      </Card>
                    </Pressable>
                  );
                })}
              </>
            )}
          </>
        )}

        {owed?.recent_payments && owed.recent_payments.length > 0 && (
          <View style={styles.recentWrap}>
            <Text style={styles.section}>{t('recentPayments')}</Text>
            <Card style={{ paddingVertical: 6 }}>
              {owed.recent_payments.slice(0, 4).map((p, idx) => (
                <View key={`${p.obligation_id}-${idx}`} style={[styles.recentRow, idx > 0 && { borderTopWidth: 1, borderTopColor: '#eef2ef' }]}>
                  <Ionicons name="checkmark-circle" size={16} color="#16a34a" />
                  <Text style={styles.recentName} numberOfLines={1}>{p.plan_name}</Text>
                  <Text style={styles.recentAmount}>{formatKes(p.amount)}</Text>
                  <Text style={styles.recentDate}>{formatDate(p.paid_at)}</Text>
                </View>
              ))}
            </Card>
          </View>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {selected && targets.length > 0 && (
          <PrimaryButton title={t('continueToPayment')} onPress={openPayment} />
        )}
      </ScrollView>

      <PaymentSheet
        request={payRequest}
        onClose={() => setPayRequest(null)}
        onDone={() => {
          setPayRequest(null);
          setSelected(null);
          owedQuery.refetch();
          queryClient.invalidateQueries({ queryKey: ['my-owed', workspaceId] });
        }}
      />
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  screen: { paddingHorizontal: 16, paddingTop: 8 },
  content: { gap: 14, paddingBottom: 30 },
  back: { color: c.green, fontSize: 16, fontWeight: '800', paddingVertical: 10 },
  subheading: { color: c.muted, fontSize: 16, lineHeight: 22, marginTop: -7 },
  summaryCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  summaryLabel: { color: c.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  summaryAmount: { color: c.ink, fontSize: 26, fontWeight: '900', marginTop: 2 },
  summaryBadge: { backgroundColor: '#fef3c7', borderRadius: 100, paddingVertical: 6, paddingHorizontal: 10 },
  summaryBadgeText: { color: '#b45309', fontSize: 12, fontWeight: '800' },
  section: { color: c.muted, fontWeight: '900', letterSpacing: 1, fontSize: 12 },
  obligation: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  selected: { borderColor: c.green, backgroundColor: '#f0f8f3' },
  obligationName: { color: c.ink, fontWeight: '800', fontSize: 15, flexShrink: 1 },
  obligationSub: { color: c.muted, fontSize: 12 },
  flagOverdue: { color: '#d97706', fontSize: 10, fontWeight: '900', backgroundColor: '#fef3c7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  flagDisputed: { color: '#2563eb', fontSize: 10, fontWeight: '900', backgroundColor: '#dbeafe', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  miniTrack: { height: 4, borderRadius: 4, backgroundColor: '#e5e7eb', overflow: 'hidden', marginTop: 4 },
  miniFill: { height: '100%', backgroundColor: c.green, borderRadius: 4 },
  due: { color: c.green, fontWeight: '900', fontSize: 15 },
  stateCard: { alignItems: 'center', paddingVertical: 28, gap: 10 },
  stateTitle: { color: c.ink, fontSize: 20, fontWeight: '900', textAlign: 'center' },
  description: { color: c.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  recentWrap: { gap: 8 },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 4 },
  recentName: { flex: 1, color: c.ink, fontSize: 13, fontWeight: '600' },
  recentAmount: { color: c.ink, fontSize: 13, fontWeight: '900' },
  recentDate: { color: c.muted, fontSize: 11 },
  error: { color: c.red, fontSize: 14, lineHeight: 20 },
}));
