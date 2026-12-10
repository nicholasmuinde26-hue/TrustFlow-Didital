import React, { useState } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PersonalSpaceHeader from '../../src/features/personal/components/PersonalSpaceHeader';
import { Card, Screen, colors, useAppColors, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import { OBLIGATION_CATEGORIES, prettyCategory } from '../../src/features/personal/categories';
import {
  useCreatePersonalObligation, useMarkObligationPaid,
  usePersonalObligations,
} from '../../src/features/personal/hooks';
import { appConfirm, toastApi } from '../../src/components/DialogHost';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

const RECURRING = ['none', 'weekly', 'monthly', 'yearly'] as const;

function dueLabel(iso: string) {
  const d = new Date(iso);
  const days = Math.ceil((d.getTime() - Date.now()) / 864e5);
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

export default function PersonalBillsScreen() {
  const styles = useThemedStyles(makeStyles);
  const colors = useAppColors();
  const insets = useSafeAreaInsets();

  const [showPaid, setShowPaid] = useState(false);
  const billsQ = usePersonalObligations(showPaid ? {} : { upcoming: true });
  const markPaid = useMarkObligationPaid();
  const createBill = useCreatePersonalObligation();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: '', category: 'rent', amount: '', dueDate: '', recurring: 'monthly' });

  const bills = billsQ.data || [];
  const unpaid = bills.filter((b) => !['paid', 'waived'].includes(b.status));
  const currency = bills[0]?.currency || 'KES';

  const submit = async () => {
    const amt = Number(form.amount);
    if (!form.title.trim()) { toastApi.error('Give the bill a name'); return; }
    if (!Number.isFinite(amt) || amt <= 0) { toastApi.error('Enter an amount'); return; }
    if (!form.dueDate) { toastApi.error('Pick a due date'); return; }
    try {
      await createBill.mutateAsync({
        title: form.title.trim(),
        category: form.category,
        amount: amt,
        dueDate: new Date(form.dueDate).toISOString(),
        recurring: form.recurring,
      });
      toastApi.success('Bill added');
      setShowForm(false);
      setForm({ title: '', category: 'rent', amount: '', dueDate: '', recurring: 'monthly' });
    } catch {
      toastApi.error('Could not add bill');
    }
  };

  const pay = async (id: string, title: string) => {
    const ok = await appConfirm('Mark paid', `Mark "${title}" as paid?`);
    if (!ok) return;
    markPaid.mutate(id, {
      onSuccess: () => toastApi.success('Marked paid'),
      onError: () => toastApi.error('Could not update'),
    });
  };

  return (
    <Screen padBottom={false}>
      <PersonalSpaceHeader title="Bills" subtitle="Rent, school fees, subscriptions" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.toggleRow}>
          <Pressable onPress={() => setShowPaid(false)} style={[styles.toggleChip, !showPaid && styles.toggleActive]}>
            <Text style={[styles.toggleText, !showPaid && styles.toggleTextActive]}>Upcoming</Text>
          </Pressable>
          <Pressable onPress={() => setShowPaid(true)} style={[styles.toggleChip, showPaid && styles.toggleActive]}>
            <Text style={[styles.toggleText, showPaid && styles.toggleTextActive]}>All</Text>
          </Pressable>
        </View>

        <Pressable style={styles.newBtn} onPress={() => setShowForm(true)}>
          <Ionicons name="add-circle-outline" size={18} color={colors.green} />
          <Text style={styles.newBtnText}>Add bill</Text>
        </Pressable>

        {billsQ.isLoading && <Text style={styles.muted}>Loading…</Text>}
        {!billsQ.isLoading && unpaid.length === 0 && (
          <Card style={styles.empty}><Text style={styles.muted}>No upcoming bills. Add rent, school fees or subscriptions so nothing slips.</Text></Card>
        )}

        {unpaid.map((b) => {
          const overdue = b.status === 'overdue';
          return (
            <Card key={b._id} style={styles.billCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.billTitle}>{b.title}</Text>
                <Text style={[styles.billMeta, overdue && { color: colors.red }]}>
                  {prettyCategory(b.category)} · {dueLabel(b.dueDate)}
                  {b.recurring && b.recurring !== 'none' ? ` · ${b.recurring}` : ''}
                </Text>
              </View>
              <Text style={styles.billAmount}>{fmt(b.amount, b.currency || currency)}</Text>
              {b.status !== 'paid' && (
                <Pressable onPress={() => pay(b._id, b.title)} style={styles.paidBtn}>
                  <Ionicons name="checkmark-circle" size={24} color={colors.positive} />
                </Pressable>
              )}
            </Card>
          );
        })}
      </ScrollView>

      {/* Add-bill sheet */}
      <Modal visible={showForm} transparent animationType="slide" onRequestClose={() => setShowForm(false)}>
        <Pressable style={styles.backdrop} onPress={() => setShowForm(false)} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>Add bill</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Name</Text>
              <TextInput style={styles.input} placeholder="e.g. Rent — January" value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} />
              <Text style={styles.fieldLabel}>Category</Text>
              <View style={styles.chipWrap}>
                {OBLIGATION_CATEGORIES.map((c) => (
                  <Pressable key={c} onPress={() => setForm({ ...form, category: c })} style={[styles.chip, form.category === c && styles.chipActive]}>
                    <Text style={[styles.chipText, form.category === c && styles.chipTextActive]}>{prettyCategory(c)}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Amount (KES)</Text>
              <TextInput style={styles.input} placeholder="25000" keyboardType="decimal-pad" value={form.amount} onChangeText={(v) => setForm({ ...form, amount: v })} />
              <Text style={styles.fieldLabel}>Due date</Text>
              <TextInput style={styles.input} placeholder="YYYY-MM-DD" value={form.dueDate} onChangeText={(v) => setForm({ ...form, dueDate: v })} autoCapitalize="none" />
              <Text style={styles.fieldLabel}>Repeats</Text>
              <View style={styles.chipWrap}>
                {RECURRING.map((r) => (
                  <Pressable key={r} onPress={() => setForm({ ...form, recurring: r })} style={[styles.chip, form.recurring === r && styles.chipActive]}>
                    <Text style={[styles.chipText, form.recurring === r && styles.chipTextActive]}>{r === 'none' ? 'Once' : r}</Text>
                  </Pressable>
                ))}
              </View>
              <Pressable style={[styles.primaryBtn, createBill.isPending && { opacity: 0.6 }]} onPress={submit} disabled={createBill.isPending}>
                <Text style={styles.primaryBtnText}>{createBill.isPending ? 'Adding…' : 'Add bill'}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  scroll: { padding: 16, gap: 10, paddingBottom: 40 },
  muted: { color: c.muted, fontSize: 13 },
  toggleRow: { flexDirection: 'row', gap: 8 },
  toggleChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: c.mint },
  toggleActive: { backgroundColor: colors.green },
  toggleText: { fontSize: 12, fontWeight: '700', color: c.muted },
  toggleTextActive: { color: '#fff' },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  newBtnText: { color: colors.green, fontWeight: '800', fontSize: 13 },
  empty: { padding: 16 },
  billCard: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 },
  billTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  billMeta: { fontSize: 11, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  billAmount: { fontSize: 14, fontWeight: '900', color: c.ink },
  paidBtn: { padding: 4 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.42)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 10, maxHeight: '85%',
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, alignSelf: 'center', marginBottom: 12 },
  sheetTitle: { fontSize: 17, fontWeight: '900', color: c.ink, marginBottom: 8 },
  fieldLabel: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 12, marginBottom: 6 },
  input: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12,
    paddingVertical: 10, color: c.ink, backgroundColor: c.paper, fontSize: 14,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18, backgroundColor: c.mint },
  chipActive: { backgroundColor: colors.green },
  chipText: { fontSize: 12, fontWeight: '700', color: c.muted },
  chipTextActive: { color: '#fff' },
  primaryBtn: { backgroundColor: colors.green, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 18, marginBottom: 8 },
  primaryBtnText: { color: '#fff', fontSize: 15, fontWeight: '900' },
});
