import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { appAlert } from '@/src/components/DialogHost';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { leadershipApi } from '@/src/features/leadership/api';
import { DeskScreen, Field, Pill, money } from '@/src/features/leadership/components';
import { Card, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { ThemeTokens } from '@/src/theme/tokens';

const AMOUNT_MODES = [
  { value: 'fixed', labelKey: 'modeFixed' },
  { value: 'minimum', labelKey: 'modeMinimum' },
  { value: 'member_chooses', labelKey: 'modeMemberChooses' },
] as const;

const FREQUENCIES = ['monthly', 'quarterly', 'yearly'] as const;
const PENALTY_TYPES = ['fixed', 'percentage_of_due'] as const;
const PENALTY_INTERVALS = ['once', 'weekly', 'monthly'] as const;

const num = (v: string) => {
  const n = Number(String(v).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export default function LeadershipPlanEditorScreen() {
  const { t } = useI18n();
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const { planId } = useLocalSearchParams<{ planId?: string }>();
  const isEdit = Boolean(planId);
  const queryClient = useQueryClient();

  const overviewQuery = useQuery({
    queryKey: ['leadership-cal-overview', workspaceId, null],
    enabled: Boolean(workspaceId),
    queryFn: () => leadershipApi.getCalendarOverview(workspaceId!),
  });
  const membersQuery = useQuery({
    queryKey: ['leadership-members', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => leadershipApi.getMembers(workspaceId!),
  });

  const overview = overviewQuery.data;
  const behaviors: any[] = overview?.behaviors || [];
  const plan: any = useMemo(
    () => (isEdit ? (overview?.plans || []).find((p: any) => String(p.id) === String(planId)) || null : null),
    [overview, isEdit, planId]
  );
  const members: any[] = useMemo(() => {
    const raw = membersQuery.data;
    const list = Array.isArray(raw) ? raw : raw?.members || [];
    return list.filter((m: any) => m.status !== 'removed' && m.status !== 'suspended');
  }, [membersQuery.data]);

  // ── form state ──────────────────────────────────────────────────
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [behavior, setBehavior] = useState('dues');
  const [amountMode, setAmountMode] = useState('fixed');
  const [amount, setAmount] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [frequency, setFrequency] = useState('monthly');
  const [dueDay, setDueDay] = useState('5');
  const [graceDays, setGraceDays] = useState('0');
  const [reminderDays, setReminderDays] = useState('3');
  const [startMonth, setStartMonth] = useState('');
  const [endMonth, setEndMonth] = useState('');
  const [appliesMode, setAppliesMode] = useState<'all' | 'selected'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [overrideAmounts, setOverrideAmounts] = useState<Record<string, string>>({});
  const [penaltyOn, setPenaltyOn] = useState(false);
  const [penaltyType, setPenaltyType] = useState('fixed');
  const [penaltyAmount, setPenaltyAmount] = useState('');
  const [penaltyInterval, setPenaltyInterval] = useState('once');
  const [penaltyMax, setPenaltyMax] = useState('0');
  const [sendForApproval, setSendForApproval] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);

  // Hydrate the form once when editing (planHeader gives us everything
  // the form needs; late_penalty arrives as the view object). Adjusted
  // during render rather than in an effect, per React guidance.
  const hydrateKey = overviewQuery.isSuccess
    ? isEdit
      ? plan
        ? `edit:${String(plan.id)}`
        : null
      : 'create'
    : null;
  if (hydrateKey && hydratedKey !== hydrateKey) {
    setHydratedKey(hydrateKey);
    if (isEdit && plan) {
      setName(plan.name || '');
      setDescription(plan.description || '');
      setBehavior(plan.behavior || 'dues');
      setAmountMode(plan.amount_mode || 'fixed');
      setAmount(plan.amount != null ? String(plan.amount) : '');
      setFrequency(plan.frequency || 'monthly');
      setDueDay(String(plan.schedule?.due_day ?? 5));
      setGraceDays(String(plan.schedule?.grace_days ?? 0));
      setReminderDays(String(plan.schedule?.reminder_days_before ?? 3));
      setStartMonth(plan.start_month || '');
      setEndMonth(plan.end_month || '');
      setAppliesMode(plan.applies_to?.mode === 'selected' ? 'selected' : 'all');
      setSelectedIds((plan.applies_to?.participant_ids || []).map(String));
      const ov: Record<string, string> = {};
      for (const o of plan.member_amount_overrides || []) {
        ov[String(o.participant_id)] = o.amount != null ? String(o.amount) : '';
      }
      setOverrideAmounts(ov);
      const lp = plan.late_penalty;
      if (lp && lp.enabled) {
        setPenaltyOn(true);
        setPenaltyType(lp.type || 'fixed');
        setPenaltyAmount(lp.amount != null ? String(lp.amount) : '');
        setPenaltyInterval(lp.interval || 'once');
        setPenaltyMax(lp.max_amount != null ? String(lp.max_amount) : '0');
      }
    }
  }

  const memberName = (id: string) => {
    const m = members.find((x: any) => String(x._id || x.id) === String(id));
    return m?.name || m?.user_id?.name || 'Member';
  };

  const toggleMember = (id: string) => {
    setSelectedIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const overridesPayload = () => {
    // Include an override row for any member with a typed amount — empty
    // means "no custom amount". Zero is meaningful (exempt).
    return Object.entries(overrideAmounts)
      .filter(([, v]) => v.trim() !== '')
      .map(([participant_id, v]) => ({ participant_id, amount: num(v) }));
  };

  const rulePatch = () => {
    const patch: any = {};
    if (isEdit) {
      // On edit only send fields that actually changed vs the loaded plan.
      if (name.trim() !== (plan?.name || '')) patch.name = name.trim();
      if (description.trim() !== (plan?.description || '')) patch.description = description.trim();
      if (behavior !== plan?.behavior) patch.behavior = behavior;
      if (amountMode !== (plan?.amount_mode || 'fixed')) patch.amount_mode = amountMode;
      if (num(amount) !== num(plan?.amount)) patch.amount = num(amount);
      if (appliesMode !== (plan?.applies_to?.mode === 'selected' ? 'selected' : 'all')
        || JSON.stringify([...selectedIds].sort()) !== JSON.stringify([...(plan?.applies_to?.participant_ids || [])].map(String).sort())) {
        patch.applies_to = appliesMode === 'all' ? { mode: 'all', participant_ids: [] } : { mode: 'selected', participant_ids: selectedIds };
      }
      const ov = overridesPayload();
      const beforeOv = (plan?.member_amount_overrides || []).map((o: any) => ({ participant_id: String(o.participant_id), amount: Number(o.amount) }));
      const canon = (rows: any[]) =>
        JSON.stringify(
          rows
            .map((o: any) => ({ participant_id: String(o.participant_id), amount: Number(o.amount) }))
            .sort((a: any, b: any) => a.participant_id.localeCompare(b.participant_id))
        );
      if (canon(ov) !== canon(beforeOv)) {
        patch.member_amount_overrides = ov;
      }
      if (penaltyOn !== Boolean(plan?.late_penalty?.enabled)
        || (penaltyOn && (penaltyType !== plan?.late_penalty?.type || num(penaltyAmount) !== num(plan?.late_penalty?.amount) || penaltyInterval !== plan?.late_penalty?.interval || num(penaltyMax) !== num(plan?.late_penalty?.max_amount)))) {
        patch.late_penalty = penaltyOn
          ? { enabled: true, type: penaltyType, amount: num(penaltyAmount), interval: penaltyInterval, max_amount: num(penaltyMax) }
          : { enabled: false };
      }
      // Schedule fields
      const sched: any = {};
      if (num(dueDay) !== num(plan?.schedule?.due_day)) sched.due_day = num(dueDay);
      if (num(graceDays) !== num(plan?.schedule?.grace_days)) sched.grace_days = num(graceDays);
      if (num(reminderDays) !== num(plan?.schedule?.reminder_days_before)) sched.reminder_days_before = num(reminderDays);
      if ((startMonth || '') !== (plan?.start_month || '')) sched.start_month = startMonth || undefined;
      if ((endMonth || '') !== (plan?.end_month || '')) sched.end_month = endMonth || undefined;
      if (Object.keys(sched).length) patch.__schedule = sched;
    } else {
      patch.name = name.trim();
      patch.description = description.trim();
      patch.behavior = behavior;
      patch.amount_mode = amountMode;
      patch.amount = num(amount);
      patch.frequency = frequency;
      if (behavior === 'target' && targetAmount) patch.target_amount = num(targetAmount);
      patch.due_day = num(dueDay);
      patch.grace_days = num(graceDays);
      patch.reminder_days_before = num(reminderDays);
      if (startMonth) patch.start_month = startMonth;
      if (endMonth) patch.end_month = endMonth;
      patch.applies_to = appliesMode === 'all' ? { mode: 'all', participant_ids: [] } : { mode: 'selected', participant_ids: selectedIds };
      const ov = overridesPayload();
      if (ov.length) patch.member_amount_overrides = ov;
      if (penaltyOn) {
        patch.late_penalty = { enabled: true, type: penaltyType, amount: num(penaltyAmount), interval: penaltyInterval, max_amount: num(penaltyMax) };
      }
    }
    return patch;
  };

  const validate = (): string | null => {
    if (!name.trim() || name.trim().length < 2) return t('errName');
    if (!isEdit && (!amount || num(amount) <= 0)) return t('errAmount');
    if (isEdit && num(amount) <= 0) return t('errAmount');
    if (appliesMode === 'selected' && selectedIds.length === 0) return t('errPickMembers');
    if (penaltyOn && (!penaltyAmount || num(penaltyAmount) <= 0)) return t('errPenaltyAmount');
    if (startMonth && !/^\d{4}-\d{2}$/.test(startMonth)) return t('errMonthFormat');
    if (endMonth && !/^\d{4}-\d{2}$/.test(endMonth)) return t('errMonthFormat');
    return null;
  };

  const runPreview = async () => {
    if (!isEdit || !planId) return;
    setBusy(true);
    try {
      const patch = rulePatch();
      const { __schedule, name: _n, description: _d, ...rest } = patch;
      const res = await leadershipApi.previewPlan(workspaceId!, planId, { ...rest, ...(__schedule || {}) });
      setPreview(res);
    } catch (e: any) {
      appAlert(t('error'), e?.response?.data?.message || t('previewFailed'));
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    const err = validate();
    if (err) { appAlert(t('error'), err); return; }
    setBusy(true);
    try {
      const patch = rulePatch();
      const schedulePatch = patch.__schedule || {};
      delete patch.__schedule;

      if (!isEdit) {
        await leadershipApi.createPlan(workspaceId!, patch);
        appAlert(t('success'), t('planCreated'));
      } else if (sendForApproval) {
        // Only truly cosmetic fields (name/description) apply now;
        // behavior, money, audience and schedule wait for sign-off.
        const cosmetic: any = {};
        const approvable: any = {};
        for (const [k, v] of Object.entries({ ...patch, ...schedulePatch })) {
          if (['name', 'description'].includes(k)) cosmetic[k] = v;
          else approvable[k] = v;
        }
        if (Object.keys(cosmetic).length) {
          await leadershipApi.updatePlanDetails(workspaceId!, planId!, cosmetic);
        }
        if (Object.keys(approvable).length) {
          await leadershipApi.requestPlanChange(workspaceId!, planId!, approvable);
        }
        appAlert(t('success'), Object.keys(approvable).length ? t('ruleChangeSent') : t('planSaved'));
      } else {
        const detailsPatch: any = {};
        const schedPatch: any = { ...schedulePatch };
        for (const [k, v] of Object.entries(patch)) {
          if (['name', 'description', 'behavior', 'amount_mode', 'amount', 'applies_to', 'member_amount_overrides', 'late_penalty'].includes(k)) detailsPatch[k] = v;
        }
        if (Object.keys(detailsPatch).length) {
          await leadershipApi.updatePlanDetails(workspaceId!, planId!, detailsPatch);
        }
        if (Object.keys(schedPatch).length) {
          await leadershipApi.configurePlanSchedule(workspaceId!, planId!, schedPatch);
        }
        appAlert(t('success'), t('planSaved'));
      }
      queryClient.invalidateQueries({ queryKey: ['leadership-cal-overview', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['leadership-plan-grid', workspaceId, planId] });
      router.back();
    } catch (e: any) {
      appAlert(t('error'), e?.response?.data?.message || t('saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const chips = (options: readonly { value: string; labelKey?: string; label?: string }[], value: string, onPick: (v: string) => void) => (
    <View style={styles.chipWrap}>
      {options.map((o) => {
        const active = value === o.value;
        const label = o.labelKey ? t(o.labelKey as any) : o.label || o.value;
        return (
          <Pressable key={o.value} style={[styles.chip, active && styles.chipActive]} onPress={() => onPick(o.value)}>
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  if (isEdit && overviewQuery.isSuccess && !plan) {
    return (
      <DeskScreen title={t('editPlan')} subtitle={workspaceId}>
        <Card><Text style={styles.muted}>{t('planNotFound')}</Text></Card>
      </DeskScreen>
    );
  }

  return (
    <DeskScreen
      title={isEdit ? t('editPlan') : t('newPlan')}
      subtitle={isEdit ? plan?.name : t('newPlanSub')}
      refreshing={overviewQuery.isRefetching}
      onRefresh={() => overviewQuery.refetch()}
    >
      {/* Basics */}
      <Section>{t('secBasics')}</Section>
      <Field label={t('planName')} value={name} onChangeText={(v) => { setName(v); setPreview(null); }} placeholder={t('planNamePh')} />
      <Field label={t('descriptionOptional')} value={description} onChangeText={(v) => { setDescription(v); setPreview(null); }} placeholder={t('descriptionPh')} multiline />
      <Text style={styles.fieldLabel}>{t('behavior')}</Text>
      {chips(behaviors.map((b: any) => ({ value: b.value, label: b.label })), behavior, (v) => { setBehavior(v); setPreview(null); })}
      {behaviors.find((b: any) => b.value === behavior)?.description ? (
        <Text style={styles.hint}>{behaviors.find((b: any) => b.value === behavior)?.description}</Text>
      ) : null}

      {/* Money */}
      <Section>{t('secMoney')}</Section>
      <Text style={styles.fieldLabel}>{t('amountMode')}</Text>
      {chips(AMOUNT_MODES.map((m) => ({ value: m.value, labelKey: m.labelKey })), amountMode, (v) => { setAmountMode(v); setPreview(null); })}
      <Field label={t('amountPerPeriod')} value={amount} onChangeText={(v) => { setAmount(v); setPreview(null); }} placeholder="e.g. 500" keyboardType="numeric" />
      {behavior === 'target' && (
        <Field label={t('targetAmountOpt')} value={targetAmount} onChangeText={setTargetAmount} placeholder="e.g. 100000" keyboardType="numeric" />
      )}
      {!isEdit && (
        <>
          <Text style={styles.fieldLabel}>{t('frequency')}</Text>
          {chips(FREQUENCIES.map((f) => ({ value: f, label: f })), frequency, setFrequency)}
        </>
      )}

      {/* Schedule */}
      <Section>{t('secSchedule')}</Section>
      <View style={styles.twoCol}>
        <View style={{ flex: 1 }}><Field label={t('dueDay')} value={dueDay} onChangeText={setDueDay} keyboardType="numeric" /></View>
        <View style={{ flex: 1 }}><Field label={t('graceDays')} value={graceDays} onChangeText={setGraceDays} keyboardType="numeric" /></View>
      </View>
      <Field label={t('reminderDaysBefore')} value={reminderDays} onChangeText={setReminderDays} keyboardType="numeric" />
      <View style={styles.twoCol}>
        <View style={{ flex: 1 }}><Field label={t('startMonth')} value={startMonth} onChangeText={setStartMonth} placeholder="YYYY-MM" /></View>
        <View style={{ flex: 1 }}><Field label={t('endMonthOpt')} value={endMonth} onChangeText={setEndMonth} placeholder="YYYY-MM" /></View>
      </View>
      <Text style={styles.hint}>{t('monthHint')}</Text>

      {/* Audience */}
      <Section>{t('secAudience')}</Section>
      {chips([
        { value: 'all', label: t('allMembers') },
        { value: 'selected', label: t('selectedMembers') },
      ], appliesMode, (v) => { setAppliesMode(v as any); setPreview(null); })}
      {appliesMode === 'selected' && (
        <Card style={{ gap: 6 }}>
          {members.length === 0 && <Text style={styles.muted}>{t('noMembers')}</Text>}
          {members.map((m: any) => {
            const id = String(m._id || m.id);
            const active = selectedIds.includes(id);
            return (
              <Pressable key={id} style={styles.memberRow} onPress={() => { toggleMember(id); setPreview(null); }}>
                <View style={[styles.checkBox, active && styles.checkBoxActive]}>
                  {active && <Ionicons name="checkmark" size={12} color="#fff" />}
                </View>
                <Text style={styles.memberName} numberOfLines={1}>{m.name || m.user_id?.name || 'Member'}</Text>
                {!!overrideAmounts[id] && <Pill label={money(num(overrideAmounts[id]))} tone="sky" />}
              </Pressable>
            );
          })}
        </Card>
      )}

      {/* Custom amounts */}
      <Section>{t('secCustomAmounts')}</Section>
      <Text style={styles.hint}>{t('customAmountsHint')}</Text>
      <Card style={{ gap: 8 }}>
        {(appliesMode === 'selected' ? selectedIds : members.map((m: any) => String(m._id || m.id))).slice(0, 40).map((id) => (
          <View key={id} style={styles.overrideRow}>
            <Text style={styles.memberName} numberOfLines={1}>{memberName(id)}</Text>
            <View style={{ width: 110 }}>
              <Field
                label=""
                value={overrideAmounts[id] || ''}
                onChangeText={(v) => { setOverrideAmounts((cur) => ({ ...cur, [id]: v })); setPreview(null); }}
                placeholder={amount || '—'}
                keyboardType="numeric"
              />
            </View>
          </View>
        ))}
      </Card>

      {/* Late penalty */}
      <Section>{t('secLatePenalty')}</Section>
      <Pressable style={styles.toggleRow} onPress={() => { setPenaltyOn(!penaltyOn); setPreview(null); }}>
        <View style={[styles.checkBox, penaltyOn && styles.checkBoxActive]}>
          {penaltyOn && <Ionicons name="checkmark" size={12} color="#fff" />}
        </View>
        <Text style={styles.memberName}>{t('enableLatePenalty')}</Text>
      </Pressable>
      {penaltyOn && (
        <Card style={{ gap: 10 }}>
          {chips(PENALTY_TYPES.map((p) => ({ value: p, label: p === 'fixed' ? t('penaltyFixed') : t('penaltyPercent') })), penaltyType, (v) => { setPenaltyType(v); setPreview(null); })}
          <Field label={penaltyType === 'percentage_of_due' ? t('penaltyPct') : t('penaltyAmount')} value={penaltyAmount} onChangeText={(v) => { setPenaltyAmount(v); setPreview(null); }} keyboardType="numeric" />
          {chips(PENALTY_INTERVALS.map((p) => ({ value: p, label: p })), penaltyInterval, (v) => { setPenaltyInterval(v); setPreview(null); })}
          <Field label={t('penaltyCap')} value={penaltyMax} onChangeText={setPenaltyMax} keyboardType="numeric" />
          <Text style={styles.hint}>{t('penaltyHint')}</Text>
        </Card>
      )}

      {/* Approval toggle (edit only) */}
      {isEdit && (
        <>
          <Section>{t('secApproval')}</Section>
          <Pressable style={styles.toggleRow} onPress={() => setSendForApproval(!sendForApproval)}>
            <View style={[styles.checkBox, sendForApproval && styles.checkBoxViolet]}>
              {sendForApproval && <Ionicons name="checkmark" size={12} color="#fff" />}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.memberName}>{t('sendForApproval')}</Text>
              <Text style={styles.hint}>{t('sendForApprovalHint')}</Text>
            </View>
          </Pressable>
        </>
      )}

      {/* Preview (edit only) */}
      {isEdit && (
        <>
          <Pressable style={styles.previewBtn} onPress={runPreview} disabled={busy}>
            <Ionicons name="eye-outline" size={15} color="#0369a1" />
            <Text style={styles.previewBtnText}>{busy ? t('loading') : t('previewImpact')}</Text>
          </Pressable>
          {preview && (
            <Card style={{ gap: 8 }}>
              <View style={styles.previewHead}>
                <Text style={styles.previewTitle}>{t('previewTitle')}</Text>
                <Pill label={t('hypothetical')} tone="sky" />
              </View>
              <Text style={styles.hint}>
                {preview.totals?.members ?? (preview.members || []).length} {t('membersLower')} · {preview.totals?.periods ?? '—'} {t('periodsLower')} · {money(preview.totals?.grand_total)}
              </Text>
              {(preview.members || []).length === 0 && <Text style={styles.muted}>{t('previewEmpty')}</Text>}
              {(preview.members || []).slice(0, 20).map((m: any) => (
                <View key={m.membership_id} style={styles.previewRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberName} numberOfLines={1}>{m.name}</Text>
                    <Text style={styles.hint} numberOfLines={1}>
                      {(m.periods || []).map((p: any) => `${p.label}:${money(p.amount)}`).join(' · ')}
                    </Text>
                  </View>
                  <Text style={styles.previewTotal}>{money(m.total)}</Text>
                </View>
              ))}
              {(preview.members || []).length > 20 && (
                <Text style={styles.hint}>+{(preview.members || []).length - 20} {t('moreMembers')}</Text>
              )}
            </Card>
          )}
        </>
      )}

      {/* Submit */}
      <Pressable style={[styles.submitBtn, busy && { opacity: 0.6 }]} onPress={submit} disabled={busy}>
        <Text style={styles.submitBtnText}>
          {busy ? t('saving') : isEdit ? (sendForApproval ? t('submitForApproval') : t('saveChanges')) : t('createPlan')}
        </Text>
      </Pressable>
      <Text style={styles.hint}>{t('futureOnlyNote')}</Text>
    </DeskScreen>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  return <Text style={styles.section}>{children}</Text>;
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  section: {
    color: c.muted, fontSize: 11, fontWeight: '800',
    letterSpacing: 1, paddingLeft: 4, marginTop: 6,
  },
  fieldLabel: { color: c.muted, fontSize: 11, fontWeight: '800', paddingLeft: 4, marginBottom: 6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  chip: {
    borderRadius: 100, paddingVertical: 8, paddingHorizontal: 14,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  chipActive: { backgroundColor: '#7c3aed', borderColor: '#7c3aed' },
  chipText: { fontSize: 12, fontWeight: '800', color: c.muted },
  chipTextActive: { color: '#fff' },
  hint: { color: c.muted, fontSize: 11, lineHeight: 15, paddingHorizontal: 4 },
  muted: { color: c.muted, fontSize: 13, fontWeight: '600' },
  twoCol: { flexDirection: 'row', gap: 10 },
  memberRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 7, paddingHorizontal: 4,
  },
  memberName: { color: c.ink, fontSize: 13, fontWeight: '700', flex: 1 },
  checkBox: {
    width: 20, height: 20, borderRadius: 6,
    borderWidth: 1.5, borderColor: c.line, backgroundColor: c.white,
    alignItems: 'center', justifyContent: 'center',
  },
  checkBoxActive: { backgroundColor: '#7c3aed', borderColor: '#7c3aed' },
  checkBoxViolet: { backgroundColor: '#7c3aed', borderColor: '#7c3aed' },
  overrideRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  previewBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderRadius: 12, paddingVertical: 12,
    borderWidth: 1, borderColor: '#bae6fd', backgroundColor: '#f0f9ff',
  },
  previewBtnText: { color: '#0369a1', fontSize: 13, fontWeight: '800' },
  previewHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  previewTitle: { fontSize: 13, fontWeight: '900', color: c.ink },
  previewRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: `${c.line}55`,
  },
  previewTotal: { fontSize: 12, fontWeight: '900', color: c.ink, fontVariant: ['tabular-nums'] },
  submitBtn: {
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#7c3aed', borderRadius: 14, paddingVertical: 15, marginTop: 6,
  },
  submitBtnText: { color: '#fff', fontSize: 15, fontWeight: '900' },
}));
