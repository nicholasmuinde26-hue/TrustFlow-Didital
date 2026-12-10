import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PersonalSpaceHeader from '../../src/features/personal/components/PersonalSpaceHeader';
import { Card, Screen, colors, useAppColors, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import { useMicroSaves, useScheduleMicroSave, useUpdateMicroSave, useDeleteMicroSave, usePersonalGoals } from '../../src/features/personal/hooks';
import { appConfirm, toastApi } from '../../src/components/DialogHost';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

export default function PersonalMicroSavesScreen() {
  const styles = useThemedStyles(makeStyles);
  const appColors = useAppColors();
  const insets = useSafeAreaInsets();

  const microSavesQ = useMicroSaves();
  const goalsQ = usePersonalGoals('active');
  const scheduleMicroSave = useScheduleMicroSave();
  const updateMicroSave = useUpdateMicroSave();
  const deleteMicroSave = useDeleteMicroSave();

  const [showForm, setShowForm] = useState(false);
  const [editFor, setEditFor] = useState<any>(null);
  const [form, setForm] = useState({ goalId: '', amount: '50', frequency: 'daily' });

  const microSaves = microSavesQ.data || [];
  const activeGoals = goalsQ.data || [];

  const submitMicroSave = async () => {
    const amt = Number(form.amount);
    if (!Number.isFinite(amt) || amt < 1) { toastApi.error('Enter an amount'); return; }
    if (!form.goalId) { toastApi.error('Select a goal'); return; }
    try {
      if (editFor) {
        await updateMicroSave.mutateAsync({ id: editFor._id, payload: { amount: amt, frequency: form.frequency } });
        toastApi.success('Schedule updated');
      } else {
        await scheduleMicroSave.mutateAsync({ goalId: form.goalId, amount: amt, frequency: form.frequency as any });
        toastApi.success('Schedule created');
      }
      setShowForm(false);
      setEditFor(null);
      setForm({ goalId: '', amount: '50', frequency: 'daily' });
    } catch {
      toastApi.error('Could not save schedule');
    }
  };

  const remove = async (id: string) => {
    const ok = await appConfirm('Delete schedule', 'Remove this micro-save schedule?');
    if (!ok) return;
    deleteMicroSave.mutate(id);
  };

  const toggleActive = async (ms: any) => {
    await updateMicroSave.mutateAsync({ id: ms._id, payload: { active: !ms.active } });
  };

  return (
    <Screen padBottom={false}>
      <PersonalSpaceHeader title="Micro-Saves" subtitle="Recurring small savings" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Pressable style={styles.newBtn} onPress={() => setShowForm(true)}>
          <Ionicons name="add-circle-outline" size={18} color={colors.green} />
          <Text style={styles.newBtnText}>New schedule</Text>
        </Pressable>

        {microSavesQ.isLoading && <Text style={styles.muted}>Loading…</Text>}
        {!microSavesQ.isLoading && microSaves.length === 0 && (
          <Card style={styles.empty}><Text style={styles.muted}>No micro-save schedules. Set up automatic small daily or weekly savings.</Text></Card>
        )}

        {microSaves.map((ms) => {
          const goal = activeGoals.find((g) => String(g._id) === String(ms.goalId));
          return (
            <Card key={ms._id} style={[styles.microCard, !ms.active && styles.inactiveCard]}>
              <View style={styles.microHead}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.microGoal}>{goal?.name || 'Unknown goal'}</Text>
                  <Text style={styles.microMeta}>
                    KES {fmt(ms.amount)} / {ms.frequency} · Next: {new Date(ms.nextRunDate).toLocaleDateString()}
                  </Text>
                  {ms.pausedReason && <Text style={styles.pausedText}>Paused: {ms.pausedReason}</Text>}
                </View>
                <Pressable onPress={() => toggleActive(ms)} style={styles.statusToggle}>
                  <Ionicons name={ms.active ? 'checkbox' : 'square-outline'} size={20} color={ms.active ? colors.green : appColors.muted} />
                </Pressable>
              </View>
              <View style={styles.microActions}>
                <Pressable onPress={() => { setEditFor(ms); setForm({ goalId: String(ms.goalId), amount: String(ms.amount), frequency: ms.frequency }); setShowForm(true); }} style={styles.miniBtn}>
                  <Ionicons name="create-outline" size={14} color={appColors.muted} />
                </Pressable>
                <Pressable onPress={() => remove(ms._id)} style={styles.miniBtn}>
                  <Ionicons name="trash-outline" size={14} color={appColors.muted} />
                </Pressable>
              </View>
            </Card>
          );
        })}
      </ScrollView>

      {/* Create/Edit sheet */}
      <Modal visible={showForm} transparent animationType="slide" onRequestClose={() => setShowForm(false)}>
        <Pressable style={styles.backdrop} onPress={() => setShowForm(false)} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>{editFor ? 'Edit schedule' : 'New micro-save'}</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Goal</Text>
              <View style={styles.chipWrap}>
                {activeGoals.map((g) => (
                  <Pressable key={g._id} onPress={() => setForm({ ...form, goalId: String(g._id) })} style={[styles.chip, form.goalId === String(g._id) && styles.chipActive]}>
                    <Text style={[styles.chipText, form.goalId === String(g._id) && styles.chipTextActive]}>{g.name}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Amount (KES)</Text>
              <TextInput style={styles.input} placeholder="50" keyboardType="decimal-pad" value={form.amount} onChangeText={(v) => setForm({ ...form, amount: v })} />
              <Text style={styles.fieldLabel}>Frequency</Text>
              <View style={styles.chipWrap}>
                {['daily', 'weekly'].map((freq) => (
                  <Pressable key={freq} onPress={() => setForm({ ...form, frequency: freq })} style={[styles.chip, form.frequency === freq && styles.chipActive]}>
                    <Text style={[styles.chipText, form.frequency === freq && styles.chipTextActive]}>{freq}</Text>
                  </Pressable>
                ))}
              </View>
              <Pressable style={[styles.primaryBtn, scheduleMicroSave.isPending && { opacity: 0.6 }]} onPress={submitMicroSave} disabled={scheduleMicroSave.isPending}>
                <Text style={styles.primaryBtnText}>{scheduleMicroSave.isPending ? 'Saving…' : editFor ? 'Update' : 'Create'}</Text>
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
  microCard: { padding: 14, gap: 10 },
  inactiveCard: { opacity: 0.6 },
  microHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  microGoal: { fontSize: 15, fontWeight: '800', color: c.ink },
  microMeta: { fontSize: 11, color: c.muted, marginTop: 2 },
  pausedText: { fontSize: 10, color: colors.red, fontWeight: '700', marginTop: 2 },
  statusToggle: { padding: 4 },
  microActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  miniBtn: { padding: 6 },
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
