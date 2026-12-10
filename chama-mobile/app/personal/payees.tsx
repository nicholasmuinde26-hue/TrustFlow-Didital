import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PersonalSpaceHeader from '../../src/features/personal/components/PersonalSpaceHeader';
import { Card, Screen, colors, useAppColors, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import { usePersonalPayees, useCreatePersonalPayee, useDeletePersonalPayee } from '../../src/features/personal/hooks';
import { appConfirm, toastApi } from '../../src/components/DialogHost';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

export default function PersonalPayeesScreen() {
  const styles = useThemedStyles(makeStyles);
  const appColors = useAppColors();
  const insets = useSafeAreaInsets();

  const payeesQ = usePersonalPayees();
  const createPayee = useCreatePersonalPayee();
  const deletePayee = useDeletePersonalPayee();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ payeeName: '', payeeType: 'merchant', payeePhone: '', payeeAccount: '', payeeBank: '' });

  const payees = payeesQ.data || [];

  const submitPayee = async () => {
    const name = form.payeeName.trim();
    if (!name) { toastApi.error('Enter payee name'); return; }
    try {
      await createPayee.mutateAsync(form);
      toastApi.success('Payee added');
      setShowForm(false);
      setForm({ payeeName: '', payeeType: 'merchant', payeePhone: '', payeeAccount: '', payeeBank: '' });
    } catch {
      toastApi.error('Could not add payee');
    }
  };

  const remove = async (payeeId: string, name: string) => {
    const ok = await appConfirm('Delete payee', `Remove "${name}"?`);
    if (!ok) return;
    deletePayee.mutate(payeeId);
  };

  return (
    <Screen padBottom={false}>
      <PersonalSpaceHeader title="Payees" subtitle="Manage bill recipients" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable style={styles.newBtn} onPress={() => setShowForm(true)}>
          <Ionicons name="add-circle-outline" size={18} color={colors.green} />
          <Text style={styles.newBtnText}>Add payee</Text>
        </Pressable>

        {payeesQ.isLoading && <Text style={styles.muted}>Loading…</Text>}
        {!payeesQ.isLoading && payees.length === 0 && (
          <Card style={styles.empty}><Text style={styles.muted}>No payees yet. Add landlords, utilities, or merchants.</Text></Card>
        )}

        {payees.map((p) => (
          <Card key={p._id} style={styles.payeeCard}>
            <View style={styles.payeeHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.payeeName}>{p.payeeName}</Text>
                <Text style={styles.payeeMeta}>
                  {p.payeeType} · {p.payeePhone || 'No phone'} · {p.payeeAccount || 'No account'}
                </Text>
              </View>
              <Pressable onPress={() => remove(p._id, p.payeeName)} hitSlop={8}>
                <Ionicons name="trash-outline" size={16} color={appColors.muted} />
              </Pressable>
            </View>
          </Card>
        ))}
      </ScrollView>

      {/* Create-payee sheet */}
      <Modal visible={showForm} transparent animationType="slide" onRequestClose={() => setShowForm(false)}>
        <Pressable style={styles.backdrop} onPress={() => setShowForm(false)} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>Add payee</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Name</Text>
              <TextInput style={styles.input} placeholder="e.g. ABC Apartments" value={form.payeeName} onChangeText={(v) => setForm({ ...form, payeeName: v })} />
              <Text style={styles.fieldLabel}>Type</Text>
              <View style={styles.chipWrap}>
                {['landlord', 'utility', 'merchant', 'individual'].map((type) => (
                  <Pressable key={type} onPress={() => setForm({ ...form, payeeType: type })} style={[styles.chip, form.payeeType === type && styles.chipActive]}>
                    <Text style={[styles.chipText, form.payeeType === type && styles.chipTextActive]}>{type}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Phone (M-Pesa)</Text>
              <TextInput style={styles.input} placeholder="07..." keyboardType="phone-pad" value={form.payeePhone} onChangeText={(v) => setForm({ ...form, payeePhone: v })} />
              <Text style={styles.fieldLabel}>Account / Paybill / Till</Text>
              <TextInput style={styles.input} placeholder="Account number or business number" value={form.payeeAccount} onChangeText={(v) => setForm({ ...form, payeeAccount: v })} />
              <Text style={styles.fieldLabel}>Bank (optional)</Text>
              <TextInput style={styles.input} placeholder="Bank name" value={form.payeeBank} onChangeText={(v) => setForm({ ...form, payeeBank: v })} />
              <Pressable style={[styles.primaryBtn, createPayee.isPending && { opacity: 0.6 }]} onPress={submitPayee} disabled={createPayee.isPending}>
                <Text style={styles.primaryBtnText}>{createPayee.isPending ? 'Adding…' : 'Add payee'}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  muted: { color: c.muted, fontSize: 13 },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  newBtnText: { color: colors.green, fontWeight: '800', fontSize: 13 },
  empty: { padding: 16 },
  payeeCard: { padding: 14, gap: 8 },
  payeeHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  payeeName: { fontSize: 15, fontWeight: '800', color: c.ink },
  payeeMeta: { fontSize: 11, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.42)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 10, maxHeight: '85%',
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, alignSelf: 'center', marginBottom: 12 },
  sheetTitle: { fontSize: 17, fontWeight: '900', color: c.ink, marginBottom: 12 },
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
