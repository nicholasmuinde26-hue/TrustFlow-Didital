import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../src/components/ScreenHeader';
import { Card, Screen, colors, useAppColors, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import { router } from 'expo-router';
import QuickAddSheet from '../../src/features/personal/components/QuickAddSheet';
import PasteMpesaSheet from '../../src/features/personal/components/PasteMpesaSheet';
import { useDeletePersonalEntry, usePersonalDrafts, usePersonalEntries } from '../../src/features/personal/hooks';
import { prettyCategory } from '../../src/features/personal/categories';
import type { PersonalEntry } from '../../src/features/personal/types';
import { appConfirm } from '../../src/components/DialogHost';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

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
  const colors = useAppColors();
  const [filter, setFilter] = useState<Filter>('all');
  const [quickAdd, setQuickAdd] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);

  const entriesQ = usePersonalEntries({ limit: 100, ...(filter !== 'all' ? { entryType: filter } : {}) });
  const draftsQ = usePersonalDrafts('pending');
  const pendingDrafts = draftsQ.data?.drafts?.length || 0;
  const deleteEntry = useDeletePersonalEntry();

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

  const remove = async (entry: PersonalEntry) => {
    const ok = await appConfirm('Delete record', `Remove this ${entry.entryType} of ${fmt(entry.amount, entry.currency)}?`);
    if (!ok) return;
    deleteEntry.mutate(entry._id);
  };

  return (
    <Screen padBottom={false}>
      <ScreenHeader title="Money" subtitle="Every record you logged" showBack={false} />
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
                </View>
                <Text style={[styles.itemAmount, { color: e.entryType === 'income' ? colors.positive : colors.red }]}>
                  {e.entryType === 'income' ? '+' : '−'}{fmt(e.amount, e.currency)}
                </Text>
                <Pressable onPress={() => remove(e)} hitSlop={8} style={styles.deleteBtn}>
                  <Ionicons name="trash-outline" size={16} color={colors.muted} />
                </Pressable>
              </Card>
            ))}
          </View>
        )}
      />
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
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: c.mint },
  filterActive: { backgroundColor: c.green },
  filterText: { fontSize: 12, fontWeight: '700', color: c.muted },
  filterTextActive: { color: '#fff' },
  list: { padding: 16, gap: 14, paddingBottom: 96 },
  muted: { color: c.muted, fontSize: 13, textAlign: 'center', marginTop: 32 },
  dayGroup: { gap: 8 },
  dayLabel: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  rowCard: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  itemTitle: { fontSize: 14, fontWeight: '700', color: c.ink, textTransform: 'capitalize' },
  itemSub: { fontSize: 11, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  itemAmount: { fontSize: 14, fontWeight: '900' },
  deleteBtn: { padding: 6 },
  fab: {
    position: 'absolute', right: 20, bottom: 24,
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
});
