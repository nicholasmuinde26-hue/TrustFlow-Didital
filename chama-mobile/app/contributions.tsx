import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { router } from 'expo-router';
import { useContributionPlans, useMyObligations, useMyOwed } from '../src/features/contributions/hooks';
import { planCategory, categoryMeta, categoryLabelKey, ContributionCategory } from '../src/features/contributions/categories';
import { ContributionPlan, OwedItem } from '../src/features/contributions/api';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, formatKes, Screen, themedSheet } from '../src/components/ui';
import DisputeChargeSheet from '../src/components/DisputeChargeSheet';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

function formatDate(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
}

function planAmount(plan: ContributionPlan): number {
  return Number(plan.expected_amount ?? plan.amount ?? 0);
}

const BUCKET_ORDER = ['overdue', 'due', 'under_dispute', 'upcoming'] as const;
const BUCKET_LABEL_KEY = {
  overdue: 'oweOverdue',
  due: 'dueNow',
  under_dispute: 'oweDisputed',
  upcoming: 'oweUpcoming',
} as const;

function OwedRow({ item, onPress, onDispute }: { item: OwedItem; onPress: () => void; onDispute?: () => void }) {
  const { t } = useI18n();
  const overdue = item.bucket === 'overdue';
  const disputed = item.bucket === 'under_dispute';
  return (
    <Pressable style={({ pressed }) => [styles.owedRow, pressed && styles.rowPressed]} onPress={onPress} accessibilityRole="button">
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={styles.owedName} numberOfLines={1}>{item.name}</Text>
          {disputed ? (
            <View style={styles.disputeChip}>
              <Ionicons name="alert-circle" size={10} color={colors.green} />
              <Text style={styles.disputeChipText}>{t('oweDisputed')}</Text>
            </View>
          ) : overdue ? (
            <View style={styles.overdueChip}>
              <Text style={styles.overdueChipText}>{t('oweOverdue')}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.owedSub} numberOfLines={1}>
          {item.purpose || item.period_key || item.frequency || ''}
          {item.due_date ? ` · ${t('oweDueOn', { date: formatDate(item.due_date) })}` : ''}
        </Text>
        {item.dispute?.status === 'open' && item.dispute.reason ? (
          <Text style={styles.owedDispute} numberOfLines={2}>{t('oweDisputeReason', { reason: item.dispute.reason })}</Text>
        ) : null}
        {item.last_rule_change?.at ? (
          <Text style={styles.owedRule}>{t('oweRuleChanged', { date: formatDate(item.last_rule_change.at) })}</Text>
        ) : null}
        {item.paid > 0 ? (
          <Text style={styles.owedPaid}>{t('owePaidOf', { paid: formatKes(item.paid), expected: formatKes(item.expected) })}</Text>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[styles.owedAmount, overdue && { color: colors.orange }]}>{formatKes(item.outstanding)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {onDispute ? (
            <Pressable onPress={onDispute} hitSlop={8} accessibilityRole="button" accessibilityLabel="report problem">
              <Ionicons name="flag-outline" size={15} color={colors.muted} />
            </Pressable>
          ) : null}
          <Ionicons name="chevron-forward" size={14} color={colors.muted} />
        </View>
      </View>
    </Pressable>
  );
}

export default function ContributionsScreen() {
  const { t } = useI18n();
  const plansQuery = useContributionPlans();
  const obligationsQuery = useMyObligations();
  const owedQuery = useMyOwed();

  const livePlans = useMemo<ContributionPlan[]>(
    () => (Array.isArray(plansQuery.data) ? plansQuery.data : []),
    [plansQuery.data]
  );

  const obligations = useMemo(
    () => (Array.isArray(obligationsQuery.data) ? obligationsQuery.data : []),
    [obligationsQuery.data]
  );

  // Outstanding balance + next due date per plan
  const planStats = useMemo(() => {
    const map = new Map<string, { due: number; nextDue?: string; count: number }>();
    obligations.forEach((o) => {
      const planId = String(o.__plan?._id || o.__plan?.id || o.plan_id || '');
      if (!planId) return;
      const balance = Math.max(0, Number(o.expected_amount ?? 0) - Number(o.paid_amount ?? 0));
      const entry = map.get(planId) || { due: 0, nextDue: undefined, count: 0 };
      entry.due += balance;
      entry.count += 1;
      const dueDate = o.due_date;
      if (dueDate && (!entry.nextDue || new Date(dueDate) < new Date(entry.nextDue))) {
        entry.nextDue = dueDate;
      }
      map.set(planId, entry);
    });
    return map;
  }, [obligations]);

  const groups = useMemo(() => {
    const byCategory = new Map<ContributionCategory, ContributionPlan[]>();
    livePlans.forEach((plan) => {
      const category = planCategory(plan);
      const bucket = byCategory.get(category) || [];
      bucket.push(plan);
      byCategory.set(category, bucket);
    });
    return Array.from(byCategory.entries())
      .map(([category, plans]) => ({ category, meta: categoryMeta(category), plans }))
      .sort((a, b) => b.plans.length - a.plans.length);
  }, [livePlans]);

  const totals = useMemo(() => {
    let due = 0;
    let nextDue: string | undefined;
    planStats.forEach((stat) => {
      due += stat.due;
      if (stat.nextDue && (!nextDue || new Date(stat.nextDue) < new Date(nextDue))) {
        nextDue = stat.nextDue;
      }
    });
    return { due, nextDue, planCount: livePlans.length };
  }, [planStats, livePlans.length]);

  const isLoading = plansQuery.isLoading || obligationsQuery.isLoading;
  const owedView = owedQuery.data && owedQuery.data.buckets ? owedQuery.data : null;
  const forecastItems = owedView?.forecast?.items ?? [];
  const [disputeItem, setDisputeItem] = useState<OwedItem | null>(null);

  const handlePlanPress = async (plan: ContributionPlan) => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    const category = planCategory(plan);
    router.push((category === 'rotation' ? '/mgr' : '/contribute') as any);
  };

  return (
    <Screen>
      <ScreenHeader title={t('svcContributions')} subtitle={t('contribSub')} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={plansQuery.isRefetching || obligationsQuery.isRefetching}
            onRefresh={() => {
              plansQuery.refetch();
              obligationsQuery.refetch();
              owedQuery.refetch();
            }}
            tintColor={colors.green}
          />
        }
      >
        {isLoading ? (
          <>
            <Card><LoadingSkeleton width="100%" height={90} /></Card>
            <Card><LoadingSkeleton width="100%" height={160} /></Card>
          </>
        ) : livePlans.length === 0 ? (
          <EmptyState
            icon="cash-outline"
            title={t('noContribPlans')}
            description={t('noPlansDesc')}
          />
        ) : (
          <>
            {/* Summary */}
            <Card style={styles.summaryCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.summaryLabel}>{t('totalOutstanding')}</Text>
                <Text style={styles.summaryAmount}>{formatKes(totals.due)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.summaryMeta}>{t('activePlans', { count: totals.planCount })}</Text>
                {totals.nextDue ? (
                  <Text style={styles.summaryMeta}>{t('nextDueLabel', { date: formatDate(totals.nextDue) })}</Text>
                ) : null}
              </View>
            </Card>

            {/* What I owe - aggregated dues across every plan (chama workspaces) */}
            {owedView && BUCKET_ORDER.some((b) => owedView.buckets[b].length > 0) && (
              <View style={styles.owedSection}>
                <Text style={styles.owedHeader}>{t('oweActionNeeded')}</Text>
                {BUCKET_ORDER.map((bucket) => {
                  const items = owedView.buckets[bucket];
                  if (!items.length) return null;
                  const bucketTotal = items.reduce((a, i) => a + Number(i.outstanding || 0), 0);
                  return (
                    <View key={bucket} style={styles.owedGroup}>
                      <View style={styles.owedGroupHeader}>
                        <Text style={[styles.owedGroupLabel, bucket === 'overdue' && { color: colors.orange }]}>
                          {t(BUCKET_LABEL_KEY[bucket])}
                        </Text>
                        <Text style={styles.owedGroupTotal}>{formatKes(bucketTotal)}</Text>
                      </View>
                      <View style={styles.listCard}>
                        {items.map((item, idx) => (
                          <View key={item.obligation_id}>
                            <OwedRow
                              item={item}
                              onDispute={item.dispute?.status === 'open' ? undefined : () => setDisputeItem(item)}
                              onPress={() =>
                                router.push({
                                  pathname: '/contribute',
                                  params: { obligation: item.obligation_id, plan: item.plan_id, name: item.name },
                                } as any)
                              }
                            />
                            {idx < items.length - 1 && <View style={styles.divider} />}
                          </View>
                        ))}
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
            {owedView && !BUCKET_ORDER.some((b) => owedView.buckets[b].length > 0) && livePlans.length > 0 && (
              <Card>
                <Text style={styles.owedSettled}>{t('oweAllSettled')}</Text>
              </Card>
            )}

            {/* Forecast: what the schedule will bill over the next periods */}
            {forecastItems.length ? (
              <View style={styles.owedGroup}>
                <View style={styles.owedGroupHeader}>
                  <Text style={styles.owedGroupLabel}>{t('oweForecastTitle')}</Text>
                  <Text style={styles.owedGroupTotal}>{formatKes(owedView?.forecast?.total ?? 0)}</Text>
                </View>
                <View style={styles.listCard}>
                  {forecastItems.map((item, idx) => (
                    <View key={`${item.plan_id}-${item.period_key}-${idx}`}>
                      <View style={styles.owedRow}>
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text style={styles.owedName} numberOfLines={1}>{item.name}</Text>
                          <Text style={styles.owedSub} numberOfLines={1}>
                            {item.period_label || ''}
                            {item.due_date ? ` · ${t('oweDueOn', { date: formatDate(item.due_date) })}` : ''}
                          </Text>
                        </View>
                        <Text style={styles.owedAmount}>{formatKes(item.amount)}</Text>
                      </View>
                      {idx < forecastItems.length - 1 && <View style={styles.divider} />}
                    </View>
                  ))}
                </View>
                <Text style={styles.forecastNote}>{t('oweForecastNote')}</Text>
              </View>
            ) : null}

            {/* Plans grouped by category */}
            {groups.map((group) => (
              <View key={group.category} style={styles.group}>
                <View style={styles.groupHeader}>
                  <Ionicons name={group.meta.icon as any} size={14} color={colors.green} />
                  <Text style={styles.groupLabel}>{t(categoryLabelKey(group.category)).toUpperCase()}</Text>
                </View>
                <View style={styles.listCard}>
                  {group.plans.map((plan, idx) => {
                    const planId = String(plan._id || plan.id);
                    const stat = planStats.get(planId);
                    const due = stat?.due ?? 0;
                    return (
                      <View key={planId}>
                        <Pressable
                          style={({ pressed }) => [styles.planRow, pressed && styles.rowPressed]}
                          onPress={() => handlePlanPress(plan)}
                          accessibilityRole="button"
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={styles.planName} numberOfLines={1}>{plan.name}</Text>
                            <Text style={styles.planSub} numberOfLines={1}>
                              {planAmount(plan) > 0 ? formatKes(planAmount(plan)) : t('flexible')}
                              {plan.frequency ? ` · ${plan.frequency}` : ''}
                              {stat?.nextDue ? ` · ${t('dueShort', { date: formatDate(stat.nextDue) })}` : ''}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end', gap: 2 }}>
                            {due > 0 ? (
                              <Text style={styles.planDue}>{formatKes(due)}</Text>
                            ) : (
                              <Text style={styles.planClear}>{t('upToDate')}</Text>
                            )}
                            <Ionicons name="chevron-forward" size={14} color={colors.muted} />
                          </View>
                        </Pressable>
                        {idx < group.plans.length - 1 && <View style={styles.divider} />}
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      <DisputeChargeSheet
        visible={Boolean(disputeItem)}
        item={disputeItem}
        onClose={() => setDisputeItem(null)}
      />
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  summaryCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  summaryLabel: {
    color: c.muted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  summaryAmount: { color: c.ink, fontSize: 26, fontWeight: '900', marginTop: 4 },
  summaryMeta: { color: c.muted, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  group: { gap: 6 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 2,
  },
  groupLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: c.muted,
  },
  listCard: {
    backgroundColor: c.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.line,
    overflow: 'hidden',
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    minHeight: 60,
  },
  rowPressed: { backgroundColor: c.paper },
  planName: { color: c.ink, fontSize: 15, fontWeight: '800' },
  planSub: { color: c.muted, fontSize: 12, marginTop: 2 },
  planDue: { color: c.orange, fontSize: 14, fontWeight: '900' },
  planClear: { color: c.green, fontSize: 12, fontWeight: '800' },
  owedSection: { gap: 12 },
  owedHeader: {
    color: c.orange,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    paddingLeft: 2,
  },
  owedGroup: { gap: 6 },
  owedGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  owedGroupLabel: { color: c.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  owedGroupTotal: { color: c.ink, fontSize: 12, fontWeight: '800' },
  owedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    minHeight: 56,
  },
  owedName: { color: c.ink, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  owedSub: { color: c.muted, fontSize: 11 },
  owedAmount: { color: c.ink, fontSize: 14, fontWeight: '900' },
  owedPaid: { color: c.muted, fontSize: 11, fontWeight: '600' },
  owedDispute: { color: c.green, fontSize: 11, fontStyle: 'italic' },
  owedRule: { color: c.muted, fontSize: 10, fontStyle: 'italic' },
  overdueChip: {
    backgroundColor: c.mint,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  overdueChipText: { color: c.orange, fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  disputeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: c.mint,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  disputeChipText: { color: c.green, fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  owedSettled: { color: c.positive, fontSize: 13, fontWeight: '700', textAlign: 'center', paddingVertical: 6 },
  forecastNote: { color: c.muted, fontSize: 10, fontStyle: 'italic', paddingLeft: 2 },
  divider: { height: 1, backgroundColor: c.line, marginLeft: 16 },
}));
