import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api, { unwrap } from '../src/api/client';
import ScreenHeader from '../src/components/ScreenHeader';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { ThemeTokens } from '../src/theme/tokens';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

type Summary = {
  currency: string;
  recorded: { net: number; monthIncome: number; monthExpense: number; bySource: any[] };
  obligations: { unpaidTotal: number; dueNext30Days: number; overdueCount: number };
  goals: { id: string; name: string; savedAmount: number; targetAmount: number; progress: number }[];
  availableToSpend: number;
  wallet?: { exists: boolean; availableBalance: number; balance: number; owner: string; heldBy: string };
  disclaimer: string;
};

export default function PersonalScreen() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'overview' | 'entries' | 'goals' | 'bills'>('overview');
  const [showEntry, setShowEntry] = useState(false);
  const [entry, setEntry] = useState({ entryType: 'expense', category: 'food', amount: '', note: '' });

  const summaryQ = useQuery({
    queryKey: ['personal-summary'],
    queryFn: async () => unwrap<Summary>(await api.get('/personal/summary')),
  });
  const entriesQ = useQuery({
    queryKey: ['personal-entries'],
    enabled: tab === 'entries',
    queryFn: async () => unwrap<any>(await api.get('/personal/entries', { params: { limit: 50 } })),
  });
  const goalsQ = useQuery({
    queryKey: ['personal-goals'],
    enabled: tab === 'goals',
    queryFn: async () => unwrap<any[]>(await api.get('/personal/goals')),
  });
  const billsQ = useQuery({
    queryKey: ['personal-bills'],
    enabled: tab === 'bills',
    queryFn: async () => unwrap<any[]>(await api.get('/personal/obligations', { params: { upcoming: true } })),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['personal-summary'] });
    qc.invalidateQueries({ queryKey: ['personal-entries'] });
    qc.invalidateQueries({ queryKey: ['personal-goals'] });
    qc.invalidateQueries({ queryKey: ['personal-bills'] });
  };

  const addEntry = async () => {
    const amt = Number(entry.amount);
    if (!amt || amt <= 0) return;
    try {
      await api.post('/personal/entries', {
        entryType: entry.entryType,
        category: entry.category || 'other',
        amount: amt,
        source: 'cash',
        note: entry.note || undefined,
      });
      setEntry({ ...entry, amount: '', note: '' });
      setShowEntry(false);
      refresh();
    } catch { /* silent — query will surface state */ }
  };

  const markBillPaid = async (id: string) => {
    try { await api.post(`/personal/obligations/${id}/paid`); refresh(); } catch {}
  };

  const s = summaryQ.data;
  const currency = s?.currency || 'KES';

  return (
    <Screen>
      <ScreenHeader title="Personal Space" subtitle="Your private money records" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {summaryQ.isLoading ? (
          <Text style={styles.muted}>Loading…</Text>
        ) : (
          <>
            <View style={styles.statRow}>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>Your wallet</Text>
                <Text style={styles.statValue}>{fmt(s?.wallet?.availableBalance, currency)}</Text>
                <Text style={styles.walletSub}>Held by ChamaManager</Text>
              </Card>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>Recorded net</Text>
                <Text style={styles.statValue}>{fmt(s?.recorded?.net, currency)}</Text>
              </Card>
            </View>
            <View style={styles.statRow}>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>Available</Text>
                <Text style={styles.statValue}>{fmt(s?.availableToSpend, currency)}</Text>
              </Card>
            </View>
            <View style={styles.statRow}>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>Income (mo)</Text>
                <Text style={[styles.statValue, { color: colors.positive }]}>{fmt(s?.recorded?.monthIncome, currency)}</Text>
              </Card>
              <Card style={styles.statCard}>
                <Text style={styles.statLabel}>Spent (mo)</Text>
                <Text style={[styles.statValue, { color: colors.red }]}>{fmt(s?.recorded?.monthExpense, currency)}</Text>
              </Card>
            </View>
            {!!s?.disclaimer && <Text style={styles.disclaimer}>{s.disclaimer}</Text>}

            <View style={styles.tabs}>
              {(['overview', 'entries', 'goals', 'bills'] as const).map((t) => (
                <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabActive]}>
                  <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
                    {t === 'entries' ? 'Money' : t === 'bills' ? 'Bills' : t[0].toUpperCase() + t.slice(1)}
                  </Text>
                </Pressable>
              ))}
            </View>

            {tab === 'entries' && (
              <View style={styles.section}>
                <Pressable onPress={() => setShowEntry(!showEntry)} style={styles.addBtn}>
                  <Ionicons name={showEntry ? 'close' : 'add'} size={18} color={colors.green} />
                  <Text style={styles.addBtnText}>{showEntry ? 'Cancel' : 'Add record'}</Text>
                </Pressable>
                {showEntry && (
                  <Card style={styles.formCard}>
                    <View style={styles.row}>
                      {(['income', 'expense'] as const).map((t) => (
                        <Pressable key={t} onPress={() => setEntry({ ...entry, entryType: t })} style={[styles.chip, entry.entryType === t && styles.chipActive]}>
                          <Text style={[styles.chipText, entry.entryType === t && styles.chipTextActive]}>{t === 'income' ? 'Money in' : 'Money out'}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <TextInput style={styles.input} placeholder="Amount (KES)" keyboardType="decimal-pad" value={entry.amount} onChangeText={(v) => setEntry({ ...entry, amount: v })} />
                    <TextInput style={styles.input} placeholder="Category (e.g. food, transport, salary)" value={entry.category} onChangeText={(v) => setEntry({ ...entry, category: v })} />
                    <TextInput style={styles.input} placeholder="Note (optional)" value={entry.note} onChangeText={(v) => setEntry({ ...entry, note: v })} />
                    <PrimaryButton title="Save record" onPress={addEntry} />
                  </Card>
                )}
                {(entriesQ.data?.entries || []).slice(0, 30).map((e: any) => (
                  <Card key={e._id} style={styles.listItem}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{String(e.category || '').replace(/_/g, ' ')}</Text>
                      <Text style={styles.itemSub}>{new Date(e.occurredAt).toLocaleDateString()} · {e.source}</Text>
                    </View>
                    <Text style={[styles.itemAmount, { color: e.entryType === 'income' ? colors.positive : colors.red }]}>
                      {e.entryType === 'income' ? '+' : '−'}{fmt(e.amount, e.currency)}
                    </Text>
                  </Card>
                ))}
              </View>
            )}

            {tab === 'goals' && (
              <View style={styles.section}>
                {(goalsQ.data || []).length === 0 && <Text style={styles.muted}>No goals yet — create them on the web app.</Text>}
                {(goalsQ.data || []).map((g: any) => (
                  <Card key={g.id || g._id} style={styles.goalCard}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.itemTitle}>{g.name}</Text>
                      <Text style={styles.itemSub}>{g.progress}%</Text>
                    </View>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${Math.min(100, Number(g.progress) || 0)}%` }]} />
                    </View>
                    <Text style={styles.itemSub}>{fmt(g.savedAmount, currency)} of {fmt(g.targetAmount, currency)}</Text>
                  </Card>
                ))}
              </View>
            )}

            {tab === 'bills' && (
              <View style={styles.section}>
                {(billsQ.data || []).length === 0 && <Text style={styles.muted}>No upcoming bills.</Text>}
                {(billsQ.data || []).map((o: any) => (
                  <Card key={o._id} style={styles.listItem}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{o.title}</Text>
                      <Text style={styles.itemSub}>Due {new Date(o.dueDate).toLocaleDateString()}</Text>
                    </View>
                    <Text style={styles.itemAmount}>{fmt(o.amount, o.currency || currency)}</Text>
                    <Pressable onPress={() => markBillPaid(o._id)} style={styles.paidBtn}>
                      <Ionicons name="checkmark-circle" size={22} color={colors.positive} />
                    </Pressable>
                  </Card>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  scroll: { padding: 16, gap: 12 },
  muted: { color: c.muted, textAlign: 'center', marginTop: 24 },
  disclaimer: { color: c.muted, fontSize: 11, fontStyle: 'italic' },
  statRow: { flexDirection: 'row', gap: 12 },
  statCard: { flex: 1, padding: 14 },
  statLabel: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', color: c.muted, letterSpacing: 0.5 },
  statValue: { fontSize: 18, fontWeight: '900', color: c.ink, marginTop: 4 },
  walletSub: { fontSize: 9, color: c.muted, marginTop: 2 },
  tabs: { flexDirection: 'row', backgroundColor: c.mint, borderRadius: 14, padding: 4, gap: 4 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  tabActive: { backgroundColor: c.white },
  tabText: { fontSize: 12, fontWeight: '700', color: c.muted },
  tabTextActive: { color: c.green },
  section: { gap: 8 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6 },
  addBtnText: { color: c.green, fontWeight: '800', fontSize: 13 },
  formCard: { padding: 14, gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: c.mint },
  chipActive: { backgroundColor: c.green },
  chipText: { fontSize: 12, fontWeight: '700', color: c.muted },
  chipTextActive: { color: '#fff' },
  input: { borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 12, color: c.ink, backgroundColor: c.white, fontSize: 14 },
  listItem: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 },
  itemTitle: { fontSize: 14, fontWeight: '700', color: c.ink, textTransform: 'capitalize' },
  itemSub: { fontSize: 11, color: c.muted, marginTop: 2 },
  itemAmount: { fontSize: 14, fontWeight: '900' },
  goalCard: { padding: 14, gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: c.mint, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: c.positive, borderRadius: 3 },
  paidBtn: { padding: 4 },
}));
