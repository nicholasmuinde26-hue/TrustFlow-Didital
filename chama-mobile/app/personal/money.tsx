import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import PersonalSpaceHeader from '../../src/features/personal/components/PersonalSpaceHeader';
import { Card, Screen, colors, useAppColors, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import { router } from 'expo-router';
import QuickAddSheet from '../../src/features/personal/components/QuickAddSheet';
import PasteMpesaSheet from '../../src/features/personal/components/PasteMpesaSheet';
import {
  useAcceptSmartSuggestion, useChipIn, useDeletePersonalEntry,
  usePersonalDrafts, usePersonalEntries, useRespondSmartNudge,
  useRoundUpConfig, useSmartNudges, useUpdateRoundUpConfig,
} from '../../src/features/personal/hooks';
import { prettyCategory } from '../../src/features/personal/categories';
import type { PersonalEntry } from '../../src/features/personal/types';
import { appConfirm, toastApi } from '../../src/components/DialogHost';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

const CHIP_PRESETS = [50, 100, 200, 500];

type Filter = 'all' | 'income' | 'expense';

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}
function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yest = new Date(today); yest.setDate(yest.getDate() - 1);
  if (dayKey(iso) === dayKey(today.toISOString())) return 'Today';
  if (dayKey(iso) === dayKey(yest.toISOString())) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export default function PersonalMoneyScreen() {
  const styles = useThemedStyles(makeStyles);
  const appColors = useAppColors();
  const [filter, setFilter] = useState<Filter>('all');
  const [quickAdd, setQuickAdd] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [tipDismissed, setTipDismissed] = useState(false);

  const entriesQ = usePersonalEntries({ limit: 100, ...(filter !== 'all' ? { entryType: filter } : {}) });
  const draftsQ = usePersonalDrafts('pending');
  const roundUpQ = useRoundUpConfig();
  const nudgesQ = useSmartNudges();

  const updateRoundUp = useUpdateRoundUpConfig();
  const chipInMut = useChipIn();
  const respondNudge = useRespondSmartNudge();
  const acceptSuggestion = useAcceptSmartSuggestion();
  const deleteEntry = useDeletePersonalEntry();

  const pendingDrafts = draftsQ.data?.drafts?.length || 0;
  const roundUp = roundUpQ.data;
  const activeNudge = !tipDismissed ? nudgesQ.data?.nudges?.[0] : undefined;
  const topSuggestion = !tipDismissed && !activeNudge ? nudgesQ.data?.suggestions?.[0] : undefined;

  const grouped = useMemo(() => {
    const entries = entriesQ.data?.entries || [];
    const map = new Map<string, { label: string; items: PersonalEntry[] }>();
    for (const e of entries) {
      const key = dayKey(e.occurredAt);
      if (!map.has(key)) map.set(key, { label: dayLabel(e.occurredAt), items: [] });
      map.get(key)!.items.push(e);
    }
    return [...map.entries()];
  }, [entriesQ.data]);

  const handleChipIn = async (amount: number) => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
    try {
      const res = await chipInMut.mutateAsync({ amount });
      const badgeNote = res.newBadges?.length ? ` · Badge unlocked: ${res.newBadges[0].name}!` : '';
      toastApi.success(
        res.justCompleted
          ? `Goal "${res.goal.name}" completed!${badgeNote}`
          : `Chipped in KES ${amount} → ${res.goal.name}${badgeNote}`
      );
    } catch (e: any) {
      toastApi.error(e?.response?.data?.message || 'Create an active goal first');
    }
  };

  const handleAcceptTip = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    if (activeNudge) {
      try {
        const res = await respondNudge.mutateAsync({
          nudgeId: activeNudge._id,
          payload: { action: 'saved', amount: activeNudge.suggestedAmount },
        });
        setTipDismissed(true);
        toastApi.success(res.chipIn ? `Saved KES ${res.chipIn.amount} → ${res.chipIn.goal.name}` : 'Saved!');
      } catch {
        toastApi.error('Could not apply tip');
      }
      return;
    }
    if (topSuggestion) {
      try {
        const res = await acceptSuggestion.mutateAsync({
          goalId: topSuggestion.goalId,
          amount: topSuggestion.suggestedAmount,
          title: topSuggestion.title,
        });
        setTipDismissed(true);
        toastApi.success(`Saved KES ${res.amount} → ${res.goal.name}`);
      } catch {
        toastApi.error('Could not apply suggestion');
      }
    }
  };

  const handleDismissTip = async () => {
    setTipDismissed(true);
    if (activeNudge) {
      respondNudge.mutate({ nudgeId: activeNudge._id, payload: { action: 'dismissed' } });
    }
  };

  const remove = async (entry: PersonalEntry) => {
    const ok = await appConfirm('Delete record', `Remove this ${entry.entryType} of ${fmt(entry.amount, entry.currency)}?`);
    if (!ok) return;
    deleteEntry.mutate(entry._id);
  };

  const tipTitle = activeNudge?.title || topSuggestion?.title;
  const tipBody = activeNudge?.body || topSuggestion?.body;
  const tipAmount = activeNudge?.suggestedAmount || topSuggestion?.suggestedAmount;

  return (
    <Screen padBottom={false}>
      <PersonalSpaceHeader title="Money" subtitle="Every record you logged" />

      <View style={styles.actionRow}>
        <Pressable onPress={() => setPasteOpen(true)} style={styles.importBtn}>
          <Ionicons name="chatbox-ellipses-outline" size={15} color={colors.green} />
          <Text style={styles.importBtnText}>Paste M-Pesa SMS</Text>
        </Pressable>
        {pendingDrafts > 0 && (
          <Pressable onPress={() => router.push('/personal/review' as any)} style={styles.reviewBtn}>
            <View style={styles.reviewBadge}><Text style={styles.reviewBadgeText}>{pendingDrafts}</Text></View>
            <Text style={styles.importBtnText}>Review imports</Text>
          </Pressable>
        )}
      </View>

      {/* Round-Up Quick Toggle */}
      <View style={styles.roundUpBar}>
        <Ionicons name="swap-vertical-outline" size={16} color={colors.green} />
        <View style={{ flex: 1 }}>
          <Text style={styles.roundUpTitle}>
            Round-up {roundUp?.enabled ? `ON (nearest KES ${roundUp.roundTo})` : 'OFF'}
          </Text>
          <Text style={styles.roundUpSub}>
            {roundUp?.monthSaved ? `KES ${roundUp.monthSaved.toLocaleString()} saved this month` : 'Route spare change automatically to goals'}
          </Text>
        </View>
        <Switch
          value={Boolean(roundUp?.enabled)}
          onValueChange={(enabled) => updateRoundUp.mutate({ enabled })}
          trackColor={{ false: appColors.line, true: colors.green }}
        />
      </View>

      {/* Today's Smart Tip Card */}
      {tipTitle && (
        <Card style={styles.tipCard}>
          <View style={styles.tipHead}>
            <Ionicons name="sparkles" size={16} color={colors.green} />
            <Text style={styles.tipEyebrow}>Today&apos;s tip</Text>
            <Pressable onPress={handleDismissTip} hitSlop={8}>
              <Ionicons name="close" size={16} color={appColors.muted} />
            </Pressable>
          </View>
          <Text style={styles.tipTitle}>{tipTitle}</Text>
          {tipBody ? <Text style={styles.tipBody}>{tipBody}</Text> : null}
          {tipAmount ? (
            <Pressable onPress={handleAcceptTip} style={styles.tipBtn}>
              <Text style={styles.tipBtnText}>Save KES {tipAmount} now</Text>
            </Pressable>
          ) : null}
        </Card>
      )}

      {/* Filter pills */}
      <View style={styles.filterRow}>
        {(['all', 'income', 'expense'] as Filter[]).map((f) => (
          <Pressable key={f} onPress={() => setFilter(f)} style={[styles.filterChip, filter === f && styles.filterActive]}>
            <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>
              {f === 'all' ? 'All' : f === 'income' ? 'Money in' : 'Money out'}
            </Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        data={grouped}
        keyExtractor={([key]) => key}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={styles.muted}>{entriesQ.isLoading ? 'Loading…' : 'No records yet — tap + Add to log your first one.'}</Text>
        }
        renderItem={({ item: [key, group] }) => (
          <View key={key} style={styles.dayGroup}>
            <Text style={styles.dayLabel}>{group.label}</Text>
            {group.items.map((e) => (
              <Card key={e._id} style={styles.rowCard}>
                <View style={[styles.dot, { backgroundColor: e.entryType === 'income' ? colors.positive : colors.red }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{prettyCategory(e.category)}</Text>
                  <Text style={styles.itemSub}>
                    {e.source}{e.note ? ` · ${e.note}` : ''}
                  </Text>
                  {((e.allocatedToGoals?.length || 0) > 0 || e.roundUpSource) && (
                    <View style={styles.allocRow}>
                      {e.roundUpSource && (
                        <View style={styles.allocPill}>
                          <Text style={styles.allocText}>Round-up change</Text>
                        </View>
                      )}
                      {(e.allocatedToGoals || []).map((a, idx) => (
                        <View key={`${e._id}-alloc-${idx}`} style={styles.allocPill}>
                          <Text style={styles.allocText}>
                            → {a.goalName || 'Goal'}: {fmt(a.amount, e.currency)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
                <Text style={[styles.itemAmount, { color: e.entryType === 'income' ? colors.positive : colors.red }]}>
                  {e.entryType === 'income' ? '+' : '−'}{fmt(e.amount, e.currency)}
                </Text>
                <Pressable onPress={() => remove(e)} hitSlop={8} style={styles.deleteBtn}>
                  <Ionicons name="trash-outline" size={16} color={appColors.muted} />
                </Pressable>
              </Card>
            ))}
          </View>
        )}
      />

      {/* Quick Chip-In Bar */}
      <View style={styles.chipInDock}>
        <Text style={styles.chipInLabel}>Chip in</Text>
        {CHIP_PRESETS.map((amt) => (
          <Pressable
            key={amt}
            onPress={() => handleChipIn(amt)}
            style={styles.chipInBtn}
            disabled={chipInMut.isPending}
          >
            <Text style={styles.chipInText}>+{amt}</Text>
          </Pressable>
        ))}
      </View>

      <Pressable style={styles.fab} onPress={() => setQuickAdd(true)} accessibilityRole="button">
        <Ionicons name="add" size={22} color="#fff" />
      </Pressable>
      <QuickAddSheet visible={quickAdd} onClose={() => setQuickAdd(false)} />
      <PasteMpesaSheet visible={pasteOpen} onClose={() => setPasteOpen(false)} />
    </Screen>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  actionRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 8 },
  importBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: c.mint, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9,
  },
  importBtnText: { fontSize: 13, fontWeight: '800', color: colors.green },
  reviewBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  reviewBadge: {
    minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.green,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5,
  },
  reviewBadgeText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  roundUpBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    marginHorizontal: 16, marginTop: 8, paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: c.white, borderRadius: 14, borderWidth: 1, borderColor: c.line,
  },
  roundUpTitle: { fontSize: 12, fontWeight: '800', color: c.ink },
  roundUpSub: { fontSize: 11, color: c.muted },
  tipCard: { marginHorizontal: 16, marginTop: 8, padding: 12, gap: 4, borderColor: colors.green, borderWidth: 1 },
  tipHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tipEyebrow: { flex: 1, fontSize: 11, fontWeight: '800', color: colors.green, textTransform: 'uppercase' },
  tipTitle: { fontSize: 14, fontWeight: '800', color: c.ink },
  tipBody: { fontSize: 12, color: c.muted },
  tipBtn: { alignSelf: 'flex-start', backgroundColor: colors.green, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, marginTop: 6 },
  tipBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: c.mint },
  filterActive: { backgroundColor: c.green },
  filterText: { fontSize: 12, fontWeight: '700', color: c.muted },
  filterTextActive: { color: '#fff' },
  list: { padding: 16, gap: 14, paddingBottom: 140 },
  muted: { color: c.muted, fontSize: 13, textAlign: 'center', marginTop: 32 },
  dayGroup: { gap: 8 },
  dayLabel: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  rowCard: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  itemTitle: { fontSize: 14, fontWeight: '700', color: c.ink, textTransform: 'capitalize' },
  itemSub: { fontSize: 11, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  allocRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 5 },
  allocPill: { backgroundColor: c.mint, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  allocText: { fontSize: 10, fontWeight: '700', color: colors.green },
  itemAmount: { fontSize: 14, fontWeight: '900' },
  deleteBtn: { padding: 6 },
  chipInDock: {
    position: 'absolute', left: 16, right: 84, bottom: 26,
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: c.white, borderWidth: 1, borderColor: c.line,
    borderRadius: 24, paddingHorizontal: 10, paddingVertical: 8,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
  chipInLabel: { fontSize: 11, fontWeight: '800', color: c.muted, marginRight: 2 },
  chipInBtn: { flex: 1, backgroundColor: c.mint, borderRadius: 14, paddingVertical: 6, alignItems: 'center' },
  chipInText: { fontSize: 12, fontWeight: '900', color: colors.green },
  fab: {
    position: 'absolute', right: 20, bottom: 24,
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
});
