import React, { useState } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PersonalSpaceHeader from '../../src/features/personal/components/PersonalSpaceHeader';
import AllocationRulesModal from '../../src/features/personal/components/AllocationRulesModal';
import BillPaymentModal from '../../src/features/personal/components/BillPaymentModal';
import { Card, Screen, colors, useAppColors, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import { GOAL_TEMPLATES, prettyCategory } from '../../src/features/personal/categories';
import {
  useAdjustPersonalGoal, useAllocationRules, useChallengeTemplates, useChipIn,
  useCreatePersonalGoal, useDeleteMicroSave, useDeletePersonalGoal,
  useFreezeGoalStreak, useGoalSchedule, useMicroSaves, usePersonalGoals,
  useRolloverGoal, useScheduleMicroSave, useSmartInsights, useTransferGoalExcess,
  useUpdatePersonalGoal,
} from '../../src/features/personal/hooks';
import { syncGoalReminder } from '../../src/features/personal/reminders';
import type { ChallengeTemplate, GoalType, PersonalBadge, PersonalGoal } from '../../src/features/personal/types';
import { appConfirm, toastApi } from '../../src/components/DialogHost';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

const goalId = (g: PersonalGoal) => String(g.id || g._id);
const CHIP_PRESETS = [50, 100, 200, 500];

export default function PersonalGoalsScreen() {
  const styles = useThemedStyles(makeStyles);
  const appColors = useAppColors();
  const insets = useSafeAreaInsets();

  const goalsQ = usePersonalGoals();
  const templatesQ = useChallengeTemplates();
  const rulesQ = useAllocationRules();
  const microSavesQ = useMicroSaves();
  const smartInsightsQ = useSmartInsights();

  const createGoal = useCreatePersonalGoal();
  const updateGoal = useUpdatePersonalGoal();
  const adjustGoal = useAdjustPersonalGoal();
  const deleteGoal = useDeletePersonalGoal();
  const chipInMut = useChipIn();
  const freezeStreak = useFreezeGoalStreak();
  const scheduleMicroSave = useScheduleMicroSave();
  const deleteMicroSave = useDeleteMicroSave();
  const rolloverGoal = useRolloverGoal();
  const transferExcess = useTransferGoalExcess();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'general' as GoalType | string, targetAmount: '', targetDate: '', onComplete: 'celebrate' });
  const [adjustFor, setAdjustFor] = useState<PersonalGoal | null>(null);
  const [adjustAmount, setAdjustAmount] = useState('');
  const [scheduleFor, setScheduleFor] = useState<PersonalGoal | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [payBillFor, setPayBillFor] = useState<PersonalGoal | null>(null);
  const [microSaveFor, setMicroSaveFor] = useState<PersonalGoal | null>(null);
  const [microForm, setMicroForm] = useState({ amount: '50', frequency: 'daily' as 'daily' | 'weekly' });
  const [celebrate, setCelebrate] = useState<{ goal: PersonalGoal; badges: PersonalBadge[] } | null>(null);

  const goals = goalsQ.data || [];
  const activeGoals = goals.filter((g) => g.status !== 'completed');
  const completedGoals = goals.filter((g) => g.status === 'completed');
  const activeRulesCount = (rulesQ.data || []).filter((r) => r.enabled).length;
  const microSaves = microSavesQ.data || [];
  const predictionsByGoal = new Map((smartInsightsQ.data?.predictions || []).map((p) => [p.goalId, p]));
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
        onComplete: form.onComplete,
      });
      toastApi.success('Goal created');
      setShowForm(false);
      setForm({ name: '', type: 'general', targetAmount: '', targetDate: '', onComplete: 'celebrate' });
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

  const handleChipIn = async (g: PersonalGoal, amount: number) => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
    try {
      const res = await chipInMut.mutateAsync({ goalId: goalId(g), amount });
      if (res.justCompleted || (res.newBadges && res.newBadges.length > 0)) {
        setCelebrate({ goal: res.goal, badges: res.newBadges || [] });
      } else {
        toastApi.success(`Chipped in KES ${amount} → ${g.name}`);
      }
    } catch {
      toastApi.error('Chip-in failed');
    }
  };

  const submitAdjust = async (sign: 1 | -1) => {
    if (!adjustFor) return;
    const amt = Number(adjustAmount);
    if (!Number.isFinite(amt) || amt <= 0) { toastApi.error('Enter an amount'); return; }
    try {
      const updated = await adjustGoal.mutateAsync({ goalId: goalId(adjustFor), delta: sign * amt });
      if (updated.status === 'completed' || (updated.newBadges && updated.newBadges.length > 0)) {
        setCelebrate({ goal: updated, badges: updated.newBadges || [] });
      } else {
        toastApi.success(sign > 0 ? 'Progress added' : 'Progress reduced');
      }
      setAdjustFor(null);
      setAdjustAmount('');
    } catch {
      toastApi.error('Adjustment failed');
    }
  };

  const handleFreeze = async (g: PersonalGoal) => {
    const ok = await appConfirm('Use freeze token', `Use 1 freeze token to protect "${g.name}"'s streak?`);
    if (!ok) return;
    try {
      const res = await freezeStreak.mutateAsync(goalId(g));
      toastApi.success(`Streak protected (${res.freezeTokens} token${res.freezeTokens === 1 ? '' : 's'} left)`);
    } catch (e: any) {
      toastApi.error(e?.response?.data?.message || 'No freeze tokens left');
    }
  };

  const handleSaveMicroSave = async () => {
    if (!microSaveFor) return;
    const amt = Number(microForm.amount);
    if (!Number.isFinite(amt) || amt < 1) { toastApi.error('Enter an amount'); return; }
    try {
      await scheduleMicroSave.mutateAsync({
        goalId: goalId(microSaveFor),
        amount: amt,
        frequency: microForm.frequency,
      });
      toastApi.success(`Savings reminder set: KES ${amt} ${microForm.frequency}`);
      setMicroSaveFor(null);
    } catch {
      toastApi.error('Could not schedule micro-save');
    }
  };

  const handleMoveExcess = async (g: PersonalGoal) => {
    const excess = Math.max(0, Number(g.savedAmount) - Number(g.targetAmount));
    if (excess <= 0) return;
    const otherActive = activeGoals.find((x) => goalId(x) !== goalId(g));
    const ok = await appConfirm(
      'Move excess savings',
      otherActive
        ? `Move KES ${excess.toLocaleString()} surplus to "${otherActive.name}"?`
        : `Create a new surplus goal with KES ${excess.toLocaleString()}?`
    );
    if (!ok) return;
    try {
      await transferExcess.mutateAsync({
        goalId: goalId(g),
        payload: otherActive ? { action: 'move_to_goal', targetGoalId: goalId(otherActive) } : { action: 'create_new' },
      });
      toastApi.success(`Moved KES ${excess.toLocaleString()} surplus`);
    } catch {
      toastApi.error('Could not transfer surplus');
    }
  };

  const remove = async (g: PersonalGoal) => {
    const ok = await appConfirm('Delete goal', `Delete "${g.name}"? Linked money records are kept.`);
    if (ok) deleteGoal.mutate(goalId(g));
  };

  const handleQuickChipIn = async (g: PersonalGoal, amount: number) => {
    try {
      await chipIn.mutateAsync({ goalId: goalId(g), amount });
      toastApi.success(`Added KES ${amount} to ${g.name}`);
    } catch {
      toastApi.error('Could not chip in');
    }
  };

  const renderGoalCard = (g: PersonalGoal) => {
    const id = goalId(g);
    const pct = Math.min(100, Number(g.progress ?? Math.round(((Number(g.savedAmount) || 0) / Math.max(Number(g.targetAmount), 1)) * 100)));
    const done = g.status === 'completed';
    const excess = Math.max(0, Number(g.savedAmount || 0) - Number(g.targetAmount || 0));
    const pred = predictionsByGoal.get(id);
    const activeMicro = microSaves.find((m) => String(m.goalId) === id && m.active);

    return (
      <Card key={id} style={styles.goalCard}>
        <View style={styles.goalHead}>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Text style={styles.goalName}>{g.name}</Text>
              {(g.currentStreak || 0) > 0 && (
                <View style={styles.streakPill}>
                  <Ionicons name="flame" size={12} color={colors.green} />
                  <Text style={styles.streakPillText}>{g.currentStreak}d</Text>
                </View>
              )}
              {(g.freezeTokens || 0) > 0 && (
                <View style={styles.freezePill}>
                  <Ionicons name="snow" size={12} color={colors.muted} />
                  <Text style={styles.freezePillText}>{g.freezeTokens}</Text>
                </View>
              )}
            </View>
            <Text style={styles.goalMeta}>
              {prettyCategory(g.type)}{g.targetDate ? ` · due ${new Date(g.targetDate).toLocaleDateString()}` : ''}
              {activeMicro ? ` · Reminder KES ${activeMicro.amount}/${activeMicro.frequency}` : ''}
            </Text>
            {pred && !done && (
              <Text style={styles.predictionText}>
                {pred.onTrack ? 'On track' : 'Behind'} · Est. {new Date(pred.estimatedCompletionDate).toLocaleDateString()}
              </Text>
            )}
            {pred && pred.dailyRate > 0 && !done && (
              <Text style={styles.predictionText}>
                ~{fmt(pred.dailyRate, currency)}/day · {pred.daysToComplete}d to target
              </Text>
            )}
            {activeMicro?.lastPromptedAt && !done && (
              <Pressable
                onPress={async () => {
                  try {
                    await chipInMut.mutateAsync({ goalId: id, amount: Number(activeMicro.amount), source: 'other', note: 'Scheduled savings reminder' });
                    toastApi.success(`KES ${activeMicro.amount} logged toward ${g.name}`);
                  } catch (e: any) { toastApi.error(e?.response?.data?.message || 'Could not log savings'); }
                }}
                style={styles.streakChip}
              >
                <Ionicons name="add-circle-outline" size={13} color={colors.green} />
                <Text style={styles.streakChipText}>Savings reminder · Log KES {activeMicro.amount} if saved</Text>
              </Pressable>
            )}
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
            <View style={styles.chipInRow}>
              {[50, 100, 200, 500].map((amt) => (
                <Pressable
                  key={amt}
                  onPress={() => handleQuickChipIn(g, amt)}
                  style={styles.chipInBtn}
                >
                  <Text style={styles.chipInBtnText}>{fmt(amt)}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={styles.goalActions}>
            {!done && (
              <>
                <Pressable onPress={() => setAdjustFor(g)} style={styles.miniBtn}>
                  <Ionicons name="add" size={14} color={colors.green} />
                  <Text style={styles.miniBtnText}>Add</Text>
                </Pressable>
                <Pressable onPress={() => setMicroSaveFor(g)} style={styles.miniBtn}>
                  <Ionicons name="repeat-outline" size={14} color={colors.green} />
                </Pressable>
                {(g.freezeTokens ?? 0) > 0 && (g.currentStreak || 0) > 0 && (
                  <Pressable onPress={() => handleFreeze(g)} style={styles.miniBtn}>
                    <Ionicons name="snow-outline" size={14} color={colors.green} />
                  </Pressable>
                )}
              </>
            )}
            <Pressable onPress={() => setPayBillFor(g)} style={styles.miniBtn}>
              <Ionicons name="card-outline" size={14} color={colors.green} />
              <Text style={styles.miniBtnText}>{done ? 'Pay Bill' : 'Payee'}</Text>
            </Pressable>
            {!done && (
              <Pressable onPress={() => remove(g)} style={styles.miniBtn}>
                <Ionicons name="trash-outline" size={14} color={appColors.muted} />
              </Pressable>
            )}
          </View>
        </View>

        {/* Quick Chip-In Presets */}
        {!done && (
          <View style={styles.chipInRow}>
            <Text style={styles.chipInCaption}>Chip in:</Text>
            {CHIP_PRESETS.map((amt) => (
              <Pressable
                key={`${id}-${amt}`}
                onPress={() => handleChipIn(g, amt)}
                style={styles.chipInBtn}
                disabled={chipInMut.isPending}
              >
                <Text style={styles.chipInBtnText}>+{amt}</Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() => updateGoal.mutate({ goalId: id, payload: { roundUpEnabled: !g.roundUpEnabled } })}
              style={[styles.roundUpToggle, g.roundUpEnabled && styles.roundUpToggleOn]}
            >
              <Text style={[styles.roundUpToggleText, g.roundUpEnabled && { color: '#fff' }]}>
                Round-up
              </Text>
            </Pressable>
          </View>
        )}

        {/* Completed Actions: Rollover & Excess */}
        {done && (
          <View style={styles.completedBar}>
            <Pressable
              onPress={() => rolloverGoal.mutate(id, { onSuccess: () => toastApi.success('Next cycle goal created') })}
              style={styles.miniBtn}
            >
              <Ionicons name="refresh-outline" size={14} color={colors.green} />
              <Text style={styles.miniBtnText}>Rollover</Text>
            </Pressable>
            {excess > 0 && (
              <Pressable onPress={() => handleMoveExcess(g)} style={styles.miniBtn}>
                <Ionicons name="arrow-forward-outline" size={14} color={colors.green} />
                <Text style={styles.miniBtnText}>Move {fmt(excess, currency)} excess</Text>
              </Pressable>
            )}
          </View>
        )}
      </Card>
    );
  };

  return (
    <Screen padBottom={false}>
      <PersonalSpaceHeader title="Goals" subtitle="What you're saving toward" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Auto-allocation & Round-up Banner */}
        <Pressable onPress={() => setRulesOpen(true)} style={styles.rulesBanner}>
          <View style={styles.rulesIcon}>
            <Ionicons name="flash" size={18} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rulesTitle}>Smart Rules & Round-Ups</Text>
            <Text style={styles.rulesSub}>
              {activeRulesCount} active auto-allocation rule{activeRulesCount === 1 ? '' : 's'} · tap to configure
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={appColors.muted} />
        </Pressable>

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

        {activeGoals.map(renderGoalCard)}

        {completedGoals.length > 0 && (
          <>
            <Text style={styles.section}>Completed Goals ({completedGoals.length})</Text>
            {completedGoals.map(renderGoalCard)}
          </>
        )}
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
              <Text style={styles.fieldLabel}>When target is reached</Text>
              <View style={styles.chipWrap}>
                {[
                  { k: 'celebrate', l: 'Celebrate' },
                  { k: 'pay_bill', l: 'Pay Bill' },
                  { k: 'rollover', l: 'Rollover monthly' },
                  { k: 'hold', l: 'Hold funds' },
                ].map((opt) => (
                  <Pressable key={opt.k} onPress={() => setForm({ ...form, onComplete: opt.k })} style={[styles.chip, form.onComplete === opt.k && styles.chipActive]}>
                    <Text style={[styles.chipText, form.onComplete === opt.k && styles.chipTextActive]}>{opt.l}</Text>
                  </Pressable>
                ))}
              </View>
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

      {/* Recurring Micro-Save Setup Sheet */}
      <Modal visible={Boolean(microSaveFor)} transparent animationType="slide" onRequestClose={() => setMicroSaveFor(null)}>
        <Pressable style={styles.backdrop} onPress={() => setMicroSaveFor(null)} />
        <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>Micro-Save · {microSaveFor?.name}</Text>
          <Text style={styles.muted}>Get a recurring prompt. Savings are logged only after you confirm you moved the money.</Text>
          <Text style={styles.fieldLabel}>Amount (KES)</Text>
          <TextInput style={styles.input} keyboardType="decimal-pad" value={microForm.amount} onChangeText={(v) => setMicroForm({ ...microForm, amount: v })} />
          <Text style={styles.fieldLabel}>Frequency</Text>
          <View style={styles.chipWrap}>
            {(['daily', 'weekly'] as const).map((f) => (
              <Pressable key={f} onPress={() => setMicroForm({ ...microForm, frequency: f })} style={[styles.chip, microForm.frequency === f && styles.chipActive]}>
                <Text style={[styles.chipText, microForm.frequency === f && styles.chipTextActive]}>{f}</Text>
              </Pressable>
            ))}
          </View>
          {microSaveFor && microSaves.filter((m) => String(m.goalId) === goalId(microSaveFor) && m.active).map((m) => (
            <View key={m._id} style={styles.microRow}>
              <Text style={styles.muted}>Reminder: KES {m.amount} {m.frequency}</Text>
              <Pressable onPress={() => deleteMicroSave.mutate(m._id)}>
                <Text style={{ color: colors.red, fontWeight: '700', fontSize: 12 }}>Remove</Text>
              </Pressable>
            </View>
          ))}
          <Pressable style={styles.primaryBtn} onPress={handleSaveMicroSave}>
            <Text style={styles.primaryBtnText}>Save Schedule</Text>
          </Pressable>
        </View>
      </Modal>

      {/* Celebration Modal */}
      <Modal visible={Boolean(celebrate)} transparent animationType="fade" onRequestClose={() => setCelebrate(null)}>
        <View style={styles.celebrateWrap}>
          <Card style={styles.celebrateCard}>
            <Ionicons name="trophy" size={44} color={colors.green} />
            <Text style={styles.celebrateTitle}>
              {celebrate?.goal?.status === 'completed' ? 'Goal Completed!' : 'Milestone Unlocked!'}
            </Text>
            <Text style={styles.celebrateSub}>
              {celebrate?.goal?.name} · {fmt(celebrate?.goal?.savedAmount, currency)}
            </Text>
            {(celebrate?.badges || []).map((b) => (
              <View key={b.badgeType} style={styles.unlockedPill}>
                <Ionicons name={b.icon as any} size={14} color={colors.green} />
                <Text style={styles.unlockedText}>Badge: {b.name}</Text>
              </View>
            ))}
            <View style={styles.celebrateActions}>
              <Pressable
                style={styles.miniBtn}
                onPress={() => Share.share({ message: `I hit a savings milestone on VeriCircle: "${celebrate?.goal?.name}"!` })}
              >
                <Ionicons name="share-social-outline" size={14} color={colors.green} />
                <Text style={styles.miniBtnText}>Share</Text>
              </Pressable>
              {celebrate?.goal?.status === 'completed' && (
                <Pressable
                  style={styles.miniBtn}
                  onPress={() => { const g = celebrate.goal; setCelebrate(null); setPayBillFor(g); }}
                >
                  <Ionicons name="card-outline" size={14} color={colors.green} />
                  <Text style={styles.miniBtnText}>Pay Bill</Text>
                </Pressable>
              )}
            </View>
            <Pressable onPress={() => setCelebrate(null)} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>Awesome</Text>
            </Pressable>
          </Card>
        </View>
      </Modal>

      <AllocationRulesModal visible={rulesOpen} onClose={() => setRulesOpen(false)} goals={goals} />
      <BillPaymentModal goal={payBillFor} onClose={() => setPayBillFor(null)} />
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
  rulesBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderWidth: 1, borderColor: c.line, borderRadius: 16, padding: 12,
  },
  rulesIcon: {
    width: 36, height: 36, borderRadius: 11, backgroundColor: colors.green,
    alignItems: 'center', justifyContent: 'center',
  },
  rulesTitle: { fontSize: 14, fontWeight: '800', color: c.ink },
  rulesSub: { fontSize: 11, color: c.muted, marginTop: 1 },
  templateRow: { gap: 10 },
  template: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.white, borderWidth: 1, borderColor: c.line, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 },
  templateText: { fontSize: 12, fontWeight: '700', color: c.ink },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  newBtnText: { color: colors.green, fontWeight: '800', fontSize: 13 },
  empty: { padding: 16 },
  goalCard: { padding: 14, gap: 10 },
  goalHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  goalName: { fontSize: 15, fontWeight: '800', color: c.ink },
  streakPill: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: c.mint, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 },
  streakPillText: { fontSize: 10, fontWeight: '800', color: colors.green },
  freezePill: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: c.paper, borderWidth: 1, borderColor: c.line, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 },
  freezePillText: { fontSize: 10, fontWeight: '800', color: c.muted },
  goalMeta: { fontSize: 11, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  predictionText: { fontSize: 11, fontWeight: '700', color: colors.green, marginTop: 2 },
  goalPct: { fontSize: 14, fontWeight: '900', color: colors.green },
  progressTrack: { height: 7, borderRadius: 4, backgroundColor: c.mint, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.green, borderRadius: 4 },
  goalFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  goalAmounts: { fontSize: 12, fontWeight: '700', color: c.muted },
  goalActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, backgroundColor: c.mint },
  miniBtnText: { fontSize: 12, fontWeight: '800', color: colors.green },
  chipInRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  chipInCaption: { fontSize: 11, fontWeight: '700', color: c.muted },
  chipInBtn: { backgroundColor: c.paper, borderWidth: 1, borderColor: c.line, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  chipInBtnText: { fontSize: 11, fontWeight: '800', color: colors.green },
  roundUpToggle: { marginLeft: 'auto', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: c.mint },
  roundUpToggleOn: { backgroundColor: colors.green },
  roundUpToggleText: { fontSize: 10, fontWeight: '800', color: c.muted },
  completedBar: { flexDirection: 'row', gap: 8, paddingTop: 4 },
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
  microRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  celebrateWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  celebrateCard: { width: '100%', padding: 22, alignItems: 'center', gap: 10 },
  celebrateTitle: { fontSize: 20, fontWeight: '900', color: c.ink },
  celebrateSub: { fontSize: 14, fontWeight: '700', color: c.muted },
  unlockedPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.mint, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  unlockedText: { fontSize: 12, fontWeight: '800', color: colors.green },
  celebrateActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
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
