import React from 'react';
import { Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import PersonalSpaceHeader from '../../src/features/personal/components/PersonalSpaceHeader';
import { Card, Screen, colors, useAppColors, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import { prettyCategory } from '../../src/features/personal/categories';
import { usePersonalBadges, useSmartInsights } from '../../src/features/personal/hooks';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

export default function PersonalInsightsScreen() {
  const styles = useThemedStyles(makeStyles);
  const appColors = useAppColors();

  const insightsQ = useSmartInsights();
  const badgesQ = usePersonalBadges();

  const data = insightsQ.data;
  const currency = data?.currency || 'KES';
  const maxDaily = Math.max(1, ...(data?.dailySavings || []).map((d) => d.amount));
  const badges = badgesQ.data;

  const shareAchievements = async () => {
    const earnedCount = badges?.stats?.earnedCount || 0;
    const streak = badges?.stats?.longestStreak || 0;
    await Share.share({
      message: `VeriCircle Personal Space: ${earnedCount} savings badges unlocked and a ${streak}-day best saving streak!`,
    });
  };

  return (
    <Screen padBottom={false}>
      <PersonalSpaceHeader title="Insights" subtitle="Patterns, money flow & milestones" />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={insightsQ.isRefetching || badgesQ.isRefetching}
            onRefresh={() => { void insightsQ.refetch(); void badgesQ.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {insightsQ.isLoading && <Text style={styles.muted}>Analysing your records…</Text>}

        {data && (
          <>
            {/* 1. Savings Rate & Frequency */}
            <View style={styles.statGrid}>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>30d Savings Rate</Text>
                <Text style={[styles.statValue, { color: data.savingsRate >= 15 ? colors.positive : colors.ink }]}>
                  {data.savingsRate}%
                </Text>
                <Text style={styles.statHint}>{data.incomeFrequency} income</Text>
              </Card>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>Best Cash Day</Text>
                <Text style={styles.statValue}>{data.bestSavingsDay}</Text>
                <Text style={styles.statHint}>
                  {data.bestDayNet > 0 ? `+${fmt(data.bestDayNet, currency)} avg net` : 'Keep logging'}
                </Text>
              </Card>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>Saved (7d)</Text>
                <Text style={[styles.statValue, { color: colors.green }]}>
                  {fmt(data.flowSummary.savedLast7d, currency)}
                </Text>
                <Text style={styles.statHint}>30d: {fmt(data.flowSummary.totalSaved30d, currency)}</Text>
              </Card>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>Leakage (30d)</Text>
                <Text style={[styles.statValue, { color: data.leakage.amount > 0 ? colors.orange : colors.ink }]}>
                  {fmt(data.leakage.amount, currency)}
                </Text>
                <Text style={styles.statHint}>{data.leakage.count} small/misc items</Text>
              </Card>
            </View>

            {/* 2. Money → Goal Flow Visualization */}
            <Text style={styles.section}>Money → Goal flow (30 days)</Text>
            <Card style={styles.card}>
              <View style={styles.flowRow}>
                <View style={styles.flowNode}>
                  <Ionicons name="wallet-outline" size={18} color={colors.green} />
                  <Text style={styles.flowNum}>{fmt(data.income30d, currency)}</Text>
                  <Text style={styles.flowCap}>Income</Text>
                </View>
                <Ionicons name="arrow-forward" size={16} color={appColors.muted} />
                <View style={styles.flowNode}>
                  <Ionicons name="flash-outline" size={18} color={colors.green} />
                  <Text style={styles.flowNum}>{fmt(data.flowSummary.totalAutoAllocated + data.flowSummary.totalRoundUp + data.flowSummary.totalMicroSave, currency)}</Text>
                  <Text style={styles.flowCap}>Smart Saved</Text>
                </View>
                <Ionicons name="arrow-forward" size={16} color={appColors.muted} />
                <View style={styles.flowNode}>
                  <Ionicons name="flag-outline" size={18} color={colors.green} />
                  <Text style={styles.flowNum}>{fmt(data.flowSummary.totalSaved30d, currency)}</Text>
                  <Text style={styles.flowCap}>Into Goals</Text>
                </View>
              </View>
              <View style={styles.pillRow}>
                <View style={styles.pill}><Text style={styles.pillText}>Auto rules: {fmt(data.flowSummary.totalAutoAllocated, currency)}</Text></View>
                <View style={styles.pill}><Text style={styles.pillText}>Round-ups: {fmt(data.flowSummary.totalRoundUp, currency)}</Text></View>
                <View style={styles.pill}><Text style={styles.pillText}>Micro-save: {fmt(data.flowSummary.totalMicroSave, currency)}</Text></View>
              </View>

              {/* Daily savings 14-day bars */}
              <Text style={styles.subLabel}>14-day savings momentum</Text>
              <View style={styles.chart}>
                {data.dailySavings.map((d) => (
                  <View key={d.date} style={styles.barWrap}>
                    <View
                      style={[
                        styles.bar,
                        {
                          height: Math.max(4, Math.round((d.amount / maxDaily) * 56)),
                          backgroundColor: d.amount > 0 ? colors.green : appColors.mint,
                        },
                      ]}
                    />
                    <Text style={styles.barLabel}>{d.date.slice(8)}</Text>
                  </View>
                ))}
              </View>
            </Card>

            {/* 3. Goal Completion Predictions */}
            {data.predictions.length > 0 && (
              <>
                <Text style={styles.section}>Goal predictions</Text>
                {data.predictions.map((p) => (
                  <Card key={p.goalId} style={styles.predCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.predTitle}>{p.goalName}</Text>
                      <Text style={styles.predSub}>
                        {p.dailyRate > 0
                          ? `Saving ${fmt(p.dailyRate, currency)}/day · completes in ~${p.daysToComplete}d (${p.estimatedCompletionDate ? new Date(p.estimatedCompletionDate).toLocaleDateString() : ''})`
                          : `${fmt(p.remaining, currency)} left — add a micro-save or rule to project completion`}
                      </Text>
                    </View>
                    {p.onTrack !== null && (
                      <View style={[styles.statusPill, { backgroundColor: p.onTrack ? '#DDF1E1' : '#FFF1E2' }]}>
                        <Text style={[styles.statusText, { color: p.onTrack ? '#0F6B26' : '#B45309' }]}>
                          {p.onTrack ? 'On track' : 'Behind'}
                        </Text>
                      </View>
                    )}
                  </Card>
                ))}
              </>
            )}

            {/* 4. Spending Pattern Breakdown */}
            {data.spendingByCategory.length > 0 && (
              <>
                <Text style={styles.section}>Spending breakdown (30d)</Text>
                <Card style={styles.card}>
                  {data.spendingByCategory.slice(0, 6).map((c) => (
                    <View key={c.category} style={styles.catRow}>
                      <View style={styles.catHead}>
                        <Text style={styles.catName}>{prettyCategory(c.category)}</Text>
                        <Text style={styles.catAmt}>{fmt(c.total, currency)} ({c.sharePct}%)</Text>
                      </View>
                      <View style={styles.track}>
                        <View style={[styles.fill, { width: `${Math.min(100, c.sharePct)}%` }]} />
                      </View>
                    </View>
                  ))}
                </Card>
              </>
            )}

            {/* 5. Flow Timeline */}
            {data.flowTimeline.length > 0 && (
              <>
                <Text style={styles.section}>Recent goal inflows</Text>
                <Card style={styles.card}>
                  {data.flowTimeline.slice(0, 6).map((item) => (
                    <View key={item.id} style={styles.timelineRow}>
                      <Ionicons name="arrow-up-circle" size={16} color={colors.positive} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.timelineTitle}>{fmt(item.amount, currency)} → {item.goalName}</Text>
                        <Text style={styles.timelineSub}>
                          {prettyCategory(item.source)}{item.note ? ` · ${item.note}` : ''} · {new Date(item.at).toLocaleDateString()}
                        </Text>
                      </View>
                    </View>
                  ))}
                </Card>
              </>
            )}
          </>
        )}

        {/* 6. Gamification Badges Showcase */}
        {badges && (
          <>
            <View style={styles.badgeHeader}>
              <Text style={styles.section}>Achievements & Badges ({badges.stats.earnedCount}/{badges.stats.totalCatalog})</Text>
              <Pressable onPress={shareAchievements} style={styles.shareBtn}>
                <Ionicons name="share-social-outline" size={14} color={colors.green} />
                <Text style={styles.shareText}>Share</Text>
              </Pressable>
            </View>
            <View style={styles.badgeGrid}>
              {badges.catalog.map((b) => (
                <Card key={b.badgeType} style={[styles.badgeCard, !b.earned && styles.badgeLocked]}>
                  <Ionicons
                    name={b.icon as any}
                    size={22}
                    color={b.earned ? colors.green : appColors.muted}
                  />
                  <Text style={styles.badgeName}>{b.name}</Text>
                  <Text style={styles.badgeDesc} numberOfLines={2}>{b.description}</Text>
                </Card>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  muted: { color: c.muted, fontSize: 13 },
  section: { fontSize: 12, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 6 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { flexGrow: 1, flexBasis: '46%', padding: 14, gap: 4 },
  statLabel: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase' },
  statValue: { fontSize: 20, fontWeight: '900', color: c.ink },
  statHint: { fontSize: 11, color: c.muted },
  card: { padding: 14, gap: 12 },
  flowRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  flowNode: { alignItems: 'center', gap: 3, flex: 1 },
  flowNum: { fontSize: 13, fontWeight: '900', color: c.ink },
  flowCap: { fontSize: 11, color: c.muted },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { backgroundColor: c.mint, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  pillText: { fontSize: 11, fontWeight: '700', color: c.ink },
  subLabel: { fontSize: 11, fontWeight: '800', color: c.muted, marginTop: 4 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 76, paddingTop: 6 },
  barWrap: { alignItems: 'center', flex: 1, gap: 4 },
  bar: { width: 10, borderRadius: 4 },
  barLabel: { fontSize: 9, color: c.muted },
  predCard: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 },
  predTitle: { fontSize: 14, fontWeight: '800', color: c.ink },
  predSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  statusPill: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  statusText: { fontSize: 11, fontWeight: '800' },
  catRow: { gap: 4 },
  catHead: { flexDirection: 'row', justifyContent: 'space-between' },
  catName: { fontSize: 13, fontWeight: '700', color: c.ink, textTransform: 'capitalize' },
  catAmt: { fontSize: 12, fontWeight: '700', color: c.muted },
  track: { height: 6, borderRadius: 3, backgroundColor: c.mint, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.green, borderRadius: 3 },
  timelineRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  timelineTitle: { fontSize: 13, fontWeight: '800', color: c.ink },
  timelineSub: { fontSize: 11, color: c.muted, textTransform: 'capitalize' },
  badgeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  shareBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.mint, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  shareText: { fontSize: 12, fontWeight: '800', color: colors.green },
  badgeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badgeCard: { flexBasis: '47%', flexGrow: 1, padding: 12, gap: 5 },
  badgeLocked: { opacity: 0.45 },
  badgeName: { fontSize: 13, fontWeight: '800', color: c.ink },
  badgeDesc: { fontSize: 11, color: c.muted },
});
