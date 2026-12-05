import React, { useState } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../src/components/ScreenHeader';
import { Card, Screen, colors, useAppColors, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import { GOAL_TEMPLATES, prettyCategory } from '../../src/features/personal/categories';
import {
  useAdjustPersonalGoal, useChallengeTemplates, useCreatePersonalGoal,
  useDeletePersonalGoal, useGoalSchedule, usePersonalGoals,
} from '../../src/features/personal/hooks';
import { syncGoalReminder } from '../../src/features/personal/reminders';
import type { ChallengeTemplate, GoalType, PersonalGoal } from '../../src/features/personal/types';
import { appConfirm, toastApi } from '../../src/components/DialogHost';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

const goalId = (g: PersonalGoal) => String(g.id || g._id);

export default function PersonalGoalsScreen() {
  const styles = useThemedStyles(makeStyles);
  const colors = useAppColors();
  const insets = useSafeAreaInsets();

  const goalsQ = usePersonalGoals();
  const templatesQ = useChallengeTemplates();
  const createGoal = useCreatePersonalGoal();
  const adjustGoal = useAdjustPersonalGoal();
  const deleteGoal = useDeletePersonalGoal();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'general' as GoalType | string, targetAmount: '', targetDate: '' });
  const [adjustFor, setAdjustFor] = useState<PersonalGoal | null>(null);
  const [adjustAmount, setAdjustAmount] = useState('');
  const [scheduleFor, setScheduleFor] = useState<PersonalGoal | null>(null);

  const goals = goalsQ.data || [];
  const currency = 'KES';

  const submitGoal = async (presetType?: string) => {
    const name = form.name.trim() || (presetType ? prettyCategory(presetType) : '');
    const target = Number(form.targetAmount);
    if (!name) { toastApi.error('Give the goal a name'); return; }
    if (!Number.isFinite(target) || target <= 0) { toastApi.error('Enter a target amount'); return; }
    try {
      await createGoal.mutateAsync({
        name,
        type: presetType || form.type,
        targetAmount: target,
        targetDate: form.targetDate || undefined,
      });
      toastApi.success('Goal created');
      setShowForm(false);
      setForm({ name: '', type: 'general', targetAmount: '', targetDate: '' });
    } catch {
      toastApi.error('Could not create goal');
    }
  };

  const startChallenge = async (t: ChallengeTemplate) => {
    try {
      await createGoal.mutateAsync({
        name: t.name,
        type: t.goalType,
        targetAmount: t.suggestedTarget,
        plan: { ...t.plan, startDate: new Date().toISOString() },
      });
      toastApi.success(`"${t.name}" started — reminders on`);
    } catch {
      toastApi.error('Could not start challenge');
    }
  };

  const submitAdjust = async (sign: 1 | -1) => {
    if (!adjustFor) return;
    const amt = Number(adjustAmount);
    if (!Number.isFinite(amt) || amt <= 0) { toastApi.error('Enter an amount'); return; }
    try {
      await adjustGoal.mutateAsync({ goalId: goalId(adjustFor), delta: sign * amt });
      toastApi.success(sign > 0 ? 'Progress added' : 'Progress reduced');
      setAdjustFor(null);
      setAdjustAmount('');
    } catch {
      toastApi.error('Adjustment failed');
    }
  };

  const remove = async (g: PersonalGoal) => {
    const ok = await appConfirm('Delete goal', `Delete "${g.name}"? Linked money records are kept.`);
    if (ok) deleteGoal.mutate(goalId(g));
  };

  return (
    <Screen padBottom={false}>
      <ScreenHeader title="Goals" subtitle="What you're saving toward" showBack={false} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Challenges — recurring savings plans with streaks */}
        <Text style={styles.section}>Challenges</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.templateRow}>
          {(templatesQ.data || []).map((t) => (
            <Pressable key={t.key} onPress={() => startChallenge(t)} style={styles.challengeCard}>
              <Ionicons name="flame" size={16} color={colors.green} />
              <View style={{ flex: 1 }}>
                <Text style={styles.challengeName}>{t.name}</Text>
                <Text style={styles.challengeSub} numberOfLines={1}>{t.description}</Text>
              </View>
            </Pressable>
          ))}
          {templatesQ.isLoading && <Text style={styles.muted}>Loading…</Text>}
        </ScrollView>

        {/* Templates — one tap starts a typed goal */}
        <Text style={styles.section}>Start from a template</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.templateRow}>
          {GOAL_TEMPLATES.map((t) => (
            <Pressable key={t.type} onPress={() => { setForm({ ...form, type: t.type }); setShowForm(true); }} style={styles.template}>
              <Ionicons name={t.icon as any} size={18} color={colors.green} />
              <Text style={styles.templateText}>{t.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Pressable style={styles.newBtn} onPress={() => setShowForm(true)}>
          <Ionicons name="add-circle-outline" size={18} color={colors.green} />
          <Text style={styles.newBtnText}>New goal</Text>
        </Pressable>

        {goalsQ.isLoading && <Text style={styles.muted}>Loading…</Text>}
        {!goalsQ.isLoading && goals.length === 0 && (
          <Card style={styles.empty}><Text style={styles.muted}>No goals yet. Pick a template above or create a custom one.</Text></Card>
        )}

        {goals.map((g) => {
          const pct = Math.min(100, Number(g.progress ?? Math.round(((Number(g.savedAmount) || 0) / Math.max(Number(g.targetAmount), 1)) * 100)));
          const done = g.status === 'completed';
          return (
            <Card key={goalId(g)} style={styles.goalCard}>
              <View style={styles.goalHead}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.goalName}>{g.name}</Text>
                  <Text style={styles.goalMeta}>
                    {prettyCategory(g.type)}{g.targetDate ? ` · due ${new Date(g.targetDate).toLocaleDateString()}` : ''}
                  </Text>
                  {g.plan && (
                    <Pressable onPress={() => setScheduleFor(g)} style={styles.streakChip}>
                      <Ionicons name="flame" size={12} color={colors.green} />
                      <Text style={styles.streakChipText}>Challenge · tap for schedule</Text>
                    </Pressable>
                  )}
                </View>
                <Text style={styles.goalPct}>{pct}%</Text>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${pct}%` }, done && { backgroundColor: colors.positive }]} />
              </View>
              <View style={styles.goalFoot}>
                <Text style={styles.goalAmounts}>{fmt(g.savedAmount, g.currency || currency)} of {fmt(g.targetAmount, g.currency || currency)}</Text>
                {!done && (
                  <View style={styles.goalActions}>
                    <Pressable onPress={() => setAdjustFor(g)} style={styles.miniBtn}>
                      <Ionicons name="add" size={14} color={colors.green} />
                      <Text style={styles.miniBtnText}>Add</Text>
                    </Pressable>
                    <Pressable onPress={() => remove(g)} style={styles.miniBtn}>
                      <Ionicons name="trash-outline" size={14} color={colors.muted} />
                    </Pressable>
                  </View>
                )}
              </View>
            </Card>
          );
        })}
      </ScrollView>

      {/* Create-goal sheet */}
      <Modal visible={showForm} transparent animationType="slide" onRequestClose={() => setShowForm(false)}>
        <Pressable style={styles.backdrop} onPress={() => setShowForm(false)} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
          <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>New goal</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Name</Text>
              <TextInput style={styles.input} placeholder="e.g. School fees 2027" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} />
              <Text style={styles.fieldLabel}>Type</Text>
              <View style={styles.chipWrap}>
                {GOAL_TEMPLATES.map((t) => (
                  <Pressable key={t.type} onPress={() => setForm({ ...form, type: t.type })} style={[styles.chip, form.type === t.type && styles.chipActive]}>
                    <Text style={[styles.chipText, form.type === t.type && styles.chipTextActive]}>{t.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Target amount (KES)</Text>
              <TextInput style={styles.input} placeholder="50000" keyboardType="decimal-pad" value={form.targetAmount} onChangeText={(v) => setForm({ ...form, targetAmount: v })} />
              <Text style={styles.fieldLabel}>Target date (optional, YYYY-MM-DD)</Text>
              <TextInput style={styles.input} placeholder="2027-01-31" value={form.targetDate} onChangeText={(v) => setForm({ ...form, targetDate: v })} autoCapitalize="none" />
              <Pressable style={[styles.primaryBtn, createGoal.isPending && { opacity: 0.6 }]} onPress={() => submitGoal()} disabled={createGoal.isPending}>
                <Text style={styles.primaryBtnText}>{createGoal.isPending ? 'Creating…' : 'Create goal'}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Adjust progress sheet */}
      <Modal visible={Boolean(adjustFor)} transparent animationType="slide" onRequestClose={() => setAdjustFor(null)}>
        <Pressable style={styles.backdrop} onPress={() => setAdjustFor(null)} />
        <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>Adjust: {adjustFor?.name}</Text>
          <Text style={styles.muted}>Record money moved into (or out of) this goal. This does not create a money entry.</Text>
          <TextInput style={styles.input} placeholder="Amount (KES)" keyboardType="decimal-pad" value={adjustAmount} onChangeText={setAdjustAmount} autoFocus />
          <View style={styles.adjustRow}>
            <Pressable style={[styles.adjustBtn, { backgroundColor: colors.positive }]} onPress={() => submitAdjust(1)}>
              <Text style={styles.adjustBtnText}>+ Add</Text>
            </Pressable>
            <Pressable style={[styles.adjustBtn, { backgroundColor: colors.red }]} onPress={() => submitAdjust(-1)}>
              <Text style={styles.adjustBtnText}>− Remove</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Challenge schedule sheet */}
      <ScheduleSheet goal={scheduleFor} onClose={() => setScheduleFor(null)} />
    </Screen>
  );
}

function ScheduleSheet({ goal, onClose }: { goal: PersonalGoal | null; onClose: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const appColors = useAppColors();
  const insets = useSafeAreaInsets();
  const gid = goal ? goalId(goal) : null;
  const scheduleQ = useGoalSchedule(gid);
  const schedule = scheduleQ.data;

  // Keep the on-device reminder in sync with the current period whenever the
  // schedule refreshes — one local notification per period, zero server cost.
  React.useEffect(() => {
    if (gid && schedule) void syncGoalReminder(gid, schedule);
  }, [gid, schedule]);

  const current = schedule?.periods?.find((p) => p.current);
  const periodPct = current
    ? Math.min(100, Math.round((current.actual / Math.max(current.required, 1)) * 100))
    : 0;

  return (
    <Modal visible={Boolean(goal)} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
        <View style={styles.handle} />
        <Text style={styles.sheetTitle}>{goal?.name}</Text>
        {scheduleQ.isLoading && <Text style={styles.muted}>Loading schedule…</Text>}
        {scheduleQ.isError && <Text style={styles.muted}>Couldn&apos;t load the challenge schedule.</Text>}
        {schedule && (
          <>
            <View style={styles.streakRow}>
              <Ionicons name="flame" size={22} color={colors.green} />
              <Text style={styles.streakBig}>{schedule.summary.currentStreak}</Text>
              <Text style={styles.streakLabel}>
                period streak{schedule.summary.freezesUsed > 0 ? ` · ${schedule.summary.freezesUsed} freeze${schedule.summary.freezesUsed > 1 ? 's' : ''} used` : ''}
              </Text>
            </View>
            {current && (
              <Card style={styles.periodCard}>
                <View style={styles.periodHead}>
                  <Text style={styles.periodTitle}>
                    {schedule.plan.kind === 'week_52'
                      ? `Week ${current.index + 1} of 52`
                      : `${schedule.plan.frequency === 'weekly' ? 'This week' : 'This month'}`}
                  </Text>
                  <Text style={styles.periodDue}>due {new Date(current.end).toLocaleDateString()}</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${periodPct}%` }]} />
                </View>
                <Text style={styles.periodAmounts}>
                  {fmt(current.actual)} of {fmt(current.required)}
                  {schedule.plan.kind === 'percent_of_income' ? ` (${schedule.plan.percent}% of income)` : ''}
                </Text>
                {current.met
                  ? <Text style={styles.metText}>Period met — streak intact.</Text>
                  : <Text style={styles.muted}>Save {fmt(Math.max(0, current.required - current.actual))} more by the due date.</Text>}
              </Card>
            )}
            <Text style={styles.reminderNote}>
              <Ionicons name="notifications-outline" size={13} color={appColors.muted} /> A reminder is scheduled on this device for each period — no SMS needed.
            </Text>
          </>
        )}
        <Pressable onPress={onClose} style={styles.closeBtn}>
          <Text style={styles.closeBtnText}>Close</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  muted: { color: c.muted, fontSize: 13 },
  section: { fontSize: 12, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  templateRow: { gap: 10 },
  template: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.white, borderWidth: 1, borderColor: c.line, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 },
  templateText: { fontSize: 12, fontWeight: '700', color: c.ink },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  newBtnText: { color: colors.green, fontWeight: '800', fontSize: 13 },
  empty: { padding: 16 },
  goalCard: { padding: 14, gap: 10 },
  goalHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  goalName: { fontSize: 15, fontWeight: '800', color: c.ink },
  goalMeta: { fontSize: 11, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  goalPct: { fontSize: 14, fontWeight: '900', color: colors.green },
  progressTrack: { height: 7, borderRadius: 4, backgroundColor: c.mint, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.green, borderRadius: 4 },
  goalFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  goalAmounts: { fontSize: 12, fontWeight: '700', color: c.muted },
  goalActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  miniBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, backgroundColor: c.mint },
  miniBtnText: { fontSize: 12, fontWeight: '800', color: colors.green },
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
  adjustRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  adjustBtn: { flex: 1, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  adjustBtnText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  challengeCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: c.mint, borderRadius: 16, padding: 12, width: 220,
  },
  challengeName: { fontSize: 13, fontWeight: '800', color: c.ink },
  challengeSub: { fontSize: 11, color: c.muted, marginTop: 2 },
  streakChip: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 4 },
  streakChipText: { fontSize: 11, fontWeight: '700', color: colors.green },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 12 },
  streakBig: { fontSize: 26, fontWeight: '900', color: colors.green },
  streakLabel: { fontSize: 13, fontWeight: '700', color: c.muted, flex: 1 },
  periodCard: { padding: 14, gap: 10 },
  periodHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  periodTitle: { fontSize: 14, fontWeight: '800', color: c.ink },
  periodDue: { fontSize: 12, fontWeight: '700', color: c.muted },
  periodAmounts: { fontSize: 12, fontWeight: '700', color: c.muted },
  metText: { fontSize: 13, fontWeight: '800', color: colors.positive },
  reminderNote: { flexDirection: 'row', alignItems: 'center', gap: 6, fontSize: 12, color: c.muted, marginTop: 12 },
  closeBtn: { alignItems: 'center', paddingVertical: 12, marginTop: 8 },
  closeBtnText: { color: colors.green, fontWeight: '800', fontSize: 14 },
});
