import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import PersonalSpaceHeader from '../../src/features/personal/components/PersonalSpaceHeader';
import { Card, colors, Screen, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import QuickAddSheet from '../../src/features/personal/components/QuickAddSheet';
import {
  usePersonalInsights, usePersonalSuggestions, useClickSuggestion, useDismissSuggestion, usePersonalSummary,
} from '../../src/features/personal/hooks';
import type { PersonalGoal, PersonalNudge } from '../../src/features/personal/types';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

const money = (n: number, currency: string, signed = false) =>
  `${signed && n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n), currency)}`;

export default function PersonalTodayScreen() {
  const styles = useThemedStyles(makeStyles);
  const [quickAdd, setQuickAdd] = useState(false);

  const summaryQ = usePersonalSummary();
  const insightsQ = usePersonalInsights();
  const s = summaryQ.data;
  const currency = s?.currency || 'KES';

  // Summary already returns upcoming obligations sorted by due date —
  // the strip just takes the nearest few, no client-side clock needed.
  const billsNext7d = (s?.obligations?.upcoming || []).slice(0, 4);

  const topInsights = (insightsQ.data?.insights || []).slice(0, 2);
  const goals: PersonalGoal[] = (s?.goals || []).slice(0, 4);

  const loading = summaryQ.isLoading;

  return (
    <Screen padBottom={false}>
      <PersonalSpaceHeader
        title="My Money"
        subtitle="Your private money records"
        showBack={false}
      />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {loading ? (
          <Text style={styles.muted}>Loading…</Text>
        ) : (
          <>
            {/* Headline: this month's net + wallet */}
            <Card style={styles.hero}>
              <Text style={styles.heroLabel}>This month</Text>
              <Text style={[styles.heroValue, { color: (s?.recorded?.monthIncome || 0) - (s?.recorded?.monthExpense || 0) >= 0 ? colors.positive : colors.red }]}>
                {money((s?.recorded?.monthIncome || 0) - (s?.recorded?.monthExpense || 0), currency, true)}
              </Text>
              <View style={styles.heroRow}>
                <Text style={styles.heroSub}>In {fmt(s?.recorded?.monthIncome, currency)}</Text>
                <Text style={styles.heroSub}>Out {fmt(s?.recorded?.monthExpense, currency)}</Text>
              </View>
              {s?.wallet?.exists ? (
                <View style={styles.walletRow}>
                  <Ionicons name="shield-checkmark" size={14} color={colors.green} />
                  <Text style={styles.walletText}>
                    Wallet {fmt(s.wallet.availableBalance, currency)} · held by VeriCircle
                  </Text>
                </View>
              ) : null}
              <Text style={styles.available}>
                Available to spend: <Text style={styles.availableValue}>{fmt(s?.availableToSpend, currency)}</Text>
              </Text>
            </Card>

            {/* Solo→group bridge nudge (at most one, server-capped) */}
            <NudgeCard />

            {/* Upcoming bills — next 7 days */}
            <Text style={styles.section}>Upcoming bills</Text>
            {billsNext7d.length === 0 ? (
              <Card style={styles.flat}><Text style={styles.muted}>Nothing due in the next 7 days.</Text></Card>
            ) : (
              billsNext7d.map((b) => (
                <Card key={b._id} style={styles.rowCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{b.title}</Text>
                    <Text style={styles.itemSub}>Due {new Date(b.dueDate).toLocaleDateString()}</Text>
                  </View>
                  <Text style={styles.itemAmount}>{fmt(b.amount, b.currency || currency)}</Text>
                </Card>
              ))
            )}
            {(s?.obligations?.overdueCount || 0) > 0 && (
              <Pressable onPress={() => router.push('/personal/bills' as any)} style={styles.overdueLink}>
                <Ionicons name="alert-circle" size={14} color={colors.red} />
                <Text style={styles.overdueText}>{s?.obligations?.overdueCount} overdue bill{s?.obligations?.overdueCount === 1 ? '' : 's'}</Text>
              </Pressable>
            )}

            {/* Goal strip */}
            {goals.length > 0 && (
              <>
                <Text style={styles.section}>Goals</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.goalStrip}>
                  {goals.map((g) => {
                    const gid = String(g.id || g._id);
                    const pct = Math.min(100, Number(g.progress ?? Math.round(((Number(g.savedAmount) || 0) / Math.max(Number(g.targetAmount), 1)) * 100)));
                    return (
                      <Pressable key={gid} onPress={() => router.push('/personal/goals' as any)} style={styles.goalCard}>
                        <Text style={styles.goalName} numberOfLines={1}>{g.name}</Text>
                        <View style={styles.progressTrack}>
                          <View style={[styles.progressFill, { width: `${pct}%` }]} />
                        </View>
                        <Text style={styles.goalPct}>{pct}%</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </>
            )}

            {/* Insights */}
            {topInsights.length > 0 && (
              <>
                <Text style={styles.section}>Insights</Text>
                {topInsights.map((ins) => (
                  <Card key={ins.id} style={styles.insightCard}>
                    <View style={styles.insightHead}>
                      <Ionicons
                        name={ins.tone === 'good' ? 'trending-up' : ins.tone === 'bad' ? 'trending-down' : ins.tone === 'warn' ? 'warning' : 'information-circle'}
                        size={16}
                        color={ins.tone === 'good' ? colors.positive : ins.tone === 'bad' ? colors.red : colors.muted}
                      />
                      <Text style={styles.insightTitle}>{ins.title}</Text>
                    </View>
                    {ins.detail ? <Text style={styles.insightDetail}>{ins.detail}</Text> : null}
                  </Card>
                ))}
              </>
            )}

            {s?.disclaimer ? <Text style={styles.disclaimer}>{s.disclaimer}</Text> : null}
          </>
        )}
      </ScrollView>

      {/* Prominent add button */}
      <Pressable style={styles.fab} onPress={() => setQuickAdd(true)} accessibilityRole="button">
        <Ionicons name="add" size={22} color="#fff" />
        <Text style={styles.fabText}>Add</Text>
      </Pressable>

      <QuickAddSheet visible={quickAdd} onClose={() => setQuickAdd(false)} />
    </Screen>
  );
}

// Web CTA routes → mobile screens. Personal records never leave My Money;
// the nudge only points at the existing group flows.
const MOBILE_ROUTES: Record<string, string> = {
  '/chamas/new': '/create-group',
  '/chamas/join': '/join',
  '/contribution-groups/new': '/create-group',
};

function NudgeCard() {
  const styles = useThemedStyles(makeStyles);
  const suggestionsQ = usePersonalSuggestions();
  const click = useClickSuggestion();
  const dismiss = useDismissSuggestion();
  const nudge: PersonalNudge | undefined = suggestionsQ.data?.nudges?.[0];
  if (!nudge) return null;

  const onCta = () => {
    click.mutate(nudge.key);
    router.push((MOBILE_ROUTES[nudge.ctaRoute] || '/browse-chamas') as any);
  };

  return (
    <Card style={styles.nudgeCard}>
      <View style={styles.nudgeHead}>
        <Ionicons name="people" size={18} color={colors.green} />
        <Text style={styles.nudgeTitle}>{nudge.title}</Text>
        <Pressable onPress={() => dismiss.mutate(nudge.key)} hitSlop={8}>
          <Ionicons name="close" size={16} color={colors.muted} />
        </Pressable>
      </View>
      <Text style={styles.nudgeBody}>{nudge.body}</Text>
      <Pressable onPress={onCta} style={styles.nudgeBtn}>
        <Text style={styles.nudgeBtnText}>{nudge.ctaLabel}</Text>
      </Pressable>
    </Card>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  scroll: { padding: 16, gap: 10, paddingBottom: 96 },
  muted: { color: c.muted, fontSize: 13 },
  hero: { padding: 18, gap: 6 },
  heroLabel: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  heroValue: { fontSize: 32, fontWeight: '900' },
  heroRow: { flexDirection: 'row', gap: 14 },
  heroSub: { fontSize: 12, color: c.muted, fontWeight: '600' },
  walletRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  walletText: { fontSize: 12, color: c.muted },
  available: { fontSize: 13, color: c.muted, marginTop: 8 },
  availableValue: { fontWeight: '800', color: c.ink },
  section: { fontSize: 12, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 10 },
  flat: { padding: 14 },
  rowCard: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 },
  itemTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  itemSub: { fontSize: 11, color: c.muted, marginTop: 2 },
  itemAmount: { fontSize: 14, fontWeight: '900', color: c.ink },
  overdueLink: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  overdueText: { fontSize: 12, fontWeight: '700', color: c.red },
  goalStrip: { gap: 10, paddingVertical: 4 },
  goalCard: { width: 140, backgroundColor: c.white, borderRadius: 14, borderWidth: 1, borderColor: c.line, padding: 12, gap: 8 },
  goalName: { fontSize: 13, fontWeight: '800', color: c.ink },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: c.mint, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.positive, borderRadius: 3 },
  goalPct: { fontSize: 11, fontWeight: '800', color: c.muted },
  insightCard: { padding: 12, gap: 6 },
  insightHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  insightTitle: { fontSize: 13, fontWeight: '700', color: c.ink, flex: 1 },
  insightDetail: { fontSize: 12, color: c.muted },
  disclaimer: { fontSize: 11, color: c.muted, fontStyle: 'italic', marginTop: 8 },
  fab: {
    position: 'absolute', right: 20, bottom: 24,
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: colors.green, borderRadius: 28, paddingHorizontal: 20, paddingVertical: 14,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  fabText: { color: '#fff', fontWeight: '900', fontSize: 15 },
  nudgeCard: { borderColor: colors.green, borderWidth: 1, marginBottom: 4 },
  nudgeHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nudgeTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: c.ink },
  nudgeBody: { fontSize: 12, color: c.muted, marginTop: 6, lineHeight: 17 },
  nudgeBtn: { alignSelf: 'flex-start', backgroundColor: colors.green, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, marginTop: 10 },
  nudgeBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});
