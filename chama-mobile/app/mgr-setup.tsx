import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from '@/src/settings/haptics';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import {
  useActivateMgrPolicy,
  useCreateMgrPolicy,
  useMgrMembers,
  useMgrOverview,
  useUpdateMgrPolicy,
} from '../src/features/mgr/hooks';
import ScreenHeader from '../src/components/ScreenHeader';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

const FREQUENCIES = ['monthly', 'weekly', 'biweekly'] as const;
const PAYOUT_CALCS = ['actual_collected', 'expected_pool', 'fixed_amount'] as const;
const UNPAID_OPTIONS = ['carry_forward', 'recover_before_next', 'deduct_from_entitlement', 'committee_decision', 'skip_payout'] as const;
const THRESHOLDS = [50, 75, 100] as const;

function todayIso(): string {
  return new Date().toISOString().split('T')[0];
}

function memberName(member: any): string {
  const u = member?.user_id;
  return typeof u === 'object' ? u?.name || 'Member' : 'Member';
}

function memberIdOf(member: any): string {
  return String(member?._id || member?.id || '');
}

export default function MgrSetupScreen() {
  const { t } = useI18n();
  const { role, isReadOnly } = useWorkspace();
  const overviewQuery = useMgrOverview();
  const membersQuery = useMgrMembers();
  const createPolicy = useCreateMgrPolicy();
  const updatePolicy = useUpdateMgrPolicy();
  const activatePolicy = useActivateMgrPolicy();

  const existing = overviewQuery.data?.policy || null;
  const isDraft = existing && String(existing.status) === 'draft';
  const isEdit = Boolean(isDraft);

  const [name, setName] = useState(String(existing?.name || ''));
  const [description, setDescription] = useState(String(existing?.description || ''));
  const [frequency, setFrequency] = useState<string>(String(existing?.frequency || 'monthly'));
  const [startDate, setStartDate] = useState(
    existing?.start_date ? String(existing.start_date).split('T')[0] : todayIso()
  );
  const [deadlineDay, setDeadlineDay] = useState(String(existing?.contribution_deadline_day ?? 5));
  const [graceDays, setGraceDays] = useState(String(existing?.grace_period_days ?? 3));

  const [order, setOrder] = useState<string[]>(() => {
    const parts = existing?.participants || [];
    if (Array.isArray(parts) && parts.length) {
      return parts.map((p: any) => String(typeof p === 'object' ? p._id || p.id : p));
    }
    return [];
  });

  const [contribType, setContribType] = useState<'uniform' | 'custom'>(
    String(existing?.contribution_rule?.type || 'uniform') === 'custom_member' ? 'custom' : 'uniform'
  );
  const [uniformAmount, setUniformAmount] = useState(String(existing?.contribution_rule?.uniform_amount ?? existing?.uniform_amount ?? 5000));
  const [memberAmounts, setMemberAmounts] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const entry of existing?.contribution_rule?.member_amounts || []) {
      const mid = String(entry.member_id?._id || entry.member_id);
      out[mid] = String(entry.amount ?? '');
    }
    return out;
  });

  const [payoutCalc, setPayoutCalc] = useState<string>(String(existing?.payout_rule?.calculation || 'actual_collected'));
  const [threshold, setThreshold] = useState<number>(Number(existing?.payout_rule?.min_collection_threshold_pct ?? 100));
  const [unpaidHandling, setUnpaidHandling] = useState<string>(String(existing?.payout_rule?.unpaid_handling || 'carry_forward'));
  const [penaltyType, setPenaltyType] = useState<string>(String(existing?.penalty_rule?.penalty_type || 'fixed'));
  const [penaltyAmount, setPenaltyAmount] = useState(String(existing?.penalty_rule?.penalty_amount ?? 100));
  const [checkLoans, setCheckLoans] = useState(Boolean(existing?.eligibility_rule?.check_overdue_loans));
  const [requireFull, setRequireFull] = useState(existing?.eligibility_rule?.require_full_contributions !== false);
  const [approvals, setApprovals] = useState(String(existing?.approval_rule?.required_approvals ?? 2));

  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'save' | 'activate' | null>(null);

  const members = useMemo(() => membersQuery.data || [], [membersQuery.data]);
  const memberById = useMemo(() => {
    const map = new Map<string, any>();
    for (const m of members) map.set(memberIdOf(m), m);
    return map;
  }, [members]);

  const poolPerRound = useMemo(() => {
    const amt = Number(uniformAmount) || 0;
    return contribType === 'uniform' ? amt * order.length : order.reduce((sum, id) => sum + (Number(memberAmounts[id]) || 0), 0);
  }, [contribType, uniformAmount, memberAmounts, order]);

  const toggleParticipant = (id: string) => {
    setOrder((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const move = (idx: number, dir: -1 | 1) => {
    setOrder((prev) => {
      const next = [...prev];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });
  };

  const buildPayload = () => {
    const uniform = Number(uniformAmount);
    const payload: any = {
      name: name.trim(),
      description: description.trim(),
      currency: 'KES',
      frequency,
      start_date: startDate || todayIso(),
      contribution_deadline_day: Math.min(28, Math.max(1, Number(deadlineDay) || 5)),
      grace_period_days: Math.max(0, Number(graceDays) || 0),
      participants: order,
      contribution_rule: contribType === 'uniform'
        ? { type: 'uniform', uniform_amount: uniform }
        : {
            type: 'custom_member',
            member_amounts: order.map((member_id) => ({ member_id, amount: Number(memberAmounts[member_id] || uniform || 0) })),
          },
      rotation_rule: { order_type: 'fixed', lock_on_activation: true },
      payout_rule: {
        calculation: payoutCalc,
        allow_payout_before_100_pct: threshold < 100,
        min_collection_threshold_pct: threshold,
        unpaid_handling: unpaidHandling,
      },
      eligibility_rule: {
        require_active_membership: true,
        require_full_contributions: requireFull,
        check_overdue_loans: checkLoans,
        check_outstanding_penalties: false,
        check_minimum_savings: false,
      },
      penalty_rule: {
        penalty_type: penaltyType,
        penalty_amount: penaltyType === 'none' ? 0 : Number(penaltyAmount) || 0,
        grace_days: Math.max(0, Number(graceDays) || 0),
        default_action: 'keep_schedule',
      },
      approval_rule: {
        required_approvals: Math.min(5, Math.max(1, Number(approvals) || 2)),
        eligible_roles: ['chairperson', 'secretary', 'treasurer'],
        allow_initiator_approval: false,
      },
    };
    return payload;
  };

  const validate = (): string => {
    if (!name.trim()) return t('mgrNameRequired');
    if (order.length < 2) return t('mgrMinParticipants');
    const uni = Number(uniformAmount);
    if (contribType === 'uniform' && (!Number.isFinite(uni) || uni <= 0)) return t('mgrAmountRequired');
    if (contribType === 'custom') {
      for (const id of order) {
        const a = Number(memberAmounts[id]);
        if (!Number.isFinite(a) || a <= 0) return t('mgrCustomAmountsRequired');
      }
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return t('mgrDateInvalid');
    return '';
  };

  const save = async (): Promise<string | null> => {
    const err = validate();
    if (err) { setError(err); return null; }
    const payload = buildPayload();
    setBusy('save');
    setError('');
    try {
      if (isEdit && existing?._id) {
        const res: any = await updatePolicy.mutateAsync([String(existing._id), payload]);
        return String(res?._id || res?.id || existing._id);
      }
      const res: any = await createPolicy.mutateAsync(payload);
      return String(res?._id || res?.id || '');
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || t('mgrSaveFailed'));
      return null;
    } finally {
      setBusy(null);
    }
  };

  const onSaveDraft = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
    const id = await save();
    if (id) router.back();
  };

  const onActivate = async () => {
    try { await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
    setBusy('activate');
    setError('');
    try {
      let policyId = String(existing?._id || '');
      if (!isEdit || !policyId) {
        policyId = (await save()) || '';
        if (!policyId) { setBusy(null); return; }
      } else {
        // Persist any edits before activating.
        await updatePolicy.mutateAsync([policyId, buildPayload()]);
      }
      await activatePolicy.mutateAsync(policyId);
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
      router.back();
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || t('mgrActivateFailed'));
    } finally {
      setBusy(null);
    }
  };

  const canManage = role === 'treasurer' && !isReadOnly;

  const renderChip = (active: boolean, label: string, onPress: () => void, key: string) => (
    <Pressable key={key} onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );

  const orderedMembers = order.map((id) => memberById.get(id)).filter(Boolean);
  const unorderedMembers = members.filter((m) => !order.includes(memberIdOf(m)));

  return (
    <Screen>
      <ScreenHeader title={isEdit ? t('mgrEditPolicy') : t('mgrNewPolicy')} subtitle={t('mgrSetupSub')} />
      {!canManage ? (
        <Card style={styles.errorCard}>
          <Ionicons name="lock-closed-outline" size={22} color={colors.red} />
          <Text style={styles.errorText}>{t('mgrTreasurerOnly')}</Text>
        </Card>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {/* Basics */}
            <Card style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>{t('mgrSectionBasics')}</Text>
              <Text style={styles.fieldLabel}>{t('mgrPolicyName')} *</Text>
              <TextInput style={styles.input} value={name} onChangeText={setName} placeholder={t('mgrPolicyNamePh')} placeholderTextColor="#98a8a0" />
              <Text style={styles.fieldLabel}>{t('descriptionOptional')}</Text>
              <TextInput style={[styles.input, styles.inputMultiline]} value={description} onChangeText={setDescription} placeholder={t('mgrDescPh')} placeholderTextColor="#98a8a0" multiline />
              <Text style={styles.fieldLabel}>{t('frequency')}</Text>
              <View style={styles.chipRow}>
                {FREQUENCIES.map((f) => renderChip(frequency === f, f === 'monthly' ? t('freqMonthly') : f === 'weekly' ? t('freqWeekly') : t('freqBiweekly'), () => setFrequency(f), f))}
              </View>
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>{t('startDate')}</Text>
                  <TextInput style={styles.input} value={startDate} onChangeText={setStartDate} placeholder="2026-01-01" placeholderTextColor="#98a8a0" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>{t('mgrDeadlineDay')}</Text>
                  <TextInput style={styles.input} value={deadlineDay} onChangeText={setDeadlineDay} keyboardType="number-pad" inputMode="numeric" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>{t('mgrGraceDays')}</Text>
                  <TextInput style={styles.input} value={graceDays} onChangeText={setGraceDays} keyboardType="number-pad" inputMode="numeric" />
                </View>
              </View>
            </Card>

            {/* Rotation order = payout order */}
            <Card style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>{t('mgrSectionRotation')}</Text>
              <Text style={styles.hint}>{t('mgrRotationHint')}</Text>
              {orderedMembers.map((member, idx) => (
                <View key={memberIdOf(member)} style={styles.memberRow}>
                  <View style={styles.orderBadge}><Text style={styles.orderBadgeText}>{idx + 1}</Text></View>
                  <Text style={styles.memberName} numberOfLines={1}>{memberName(member)}</Text>
                  <Pressable onPress={() => move(idx, -1)} hitSlop={8} disabled={idx === 0}>
                    <Ionicons name="chevron-up" size={18} color={idx === 0 ? '#cbd5d1' : colors.green} />
                  </Pressable>
                  <Pressable onPress={() => move(idx, 1)} hitSlop={8} disabled={idx === orderedMembers.length - 1}>
                    <Ionicons name="chevron-down" size={18} color={idx === orderedMembers.length - 1 ? '#cbd5d1' : colors.green} />
                  </Pressable>
                  <Pressable onPress={() => toggleParticipant(memberIdOf(member))} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color={colors.red} />
                  </Pressable>
                </View>
              ))}
              {unorderedMembers.length > 0 && (
                <View style={styles.pickerWrap}>
                  {unorderedMembers.map((member) => (
                    <Pressable key={memberIdOf(member)} style={styles.pickerChip} onPress={() => toggleParticipant(memberIdOf(member))}>
                      <Ionicons name="add" size={14} color={colors.green} />
                      <Text style={styles.pickerChipText} numberOfLines={1}>{memberName(member)}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              <Text style={styles.countText}>{t('mgrSelectedCount', { count: order.length })}</Text>
            </Card>

            {/* Contributions */}
            <Card style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>{t('mgrSectionContrib')}</Text>
              <View style={styles.chipRow}>
                {renderChip(contribType === 'uniform', t('mgrUniform'), () => setContribType('uniform'), 'uniform')}
                {renderChip(contribType === 'custom', t('mgrCustom'), () => setContribType('custom'), 'custom')}
              </View>
              {contribType === 'uniform' ? (
                <>
                  <Text style={styles.fieldLabel}>{t('mgrAmountPerRound')}</Text>
                  <TextInput style={styles.input} value={uniformAmount} onChangeText={setUniformAmount} keyboardType="number-pad" inputMode="numeric" placeholder="5000" placeholderTextColor="#98a8a0" />
                </>
              ) : (
                orderedMembers.map((member) => {
                  const id = memberIdOf(member);
                  return (
                    <View key={id} style={styles.amountRow}>
                      <Text style={styles.amountName} numberOfLines={1}>{memberName(member)}</Text>
                      <TextInput
                        style={[styles.input, styles.amountInput]}
                        value={memberAmounts[id] || ''}
                        onChangeText={(v) => setMemberAmounts((prev) => ({ ...prev, [id]: v }))}
                        keyboardType="number-pad"
                        inputMode="numeric"
                        placeholder="0"
                        placeholderTextColor="#98a8a0"
                      />
                    </View>
                  );
                })
              )}
              {order.length > 0 && (
                <View style={styles.poolRow}>
                  <Text style={styles.poolLabel}>{t('mgrPoolPerRound')}</Text>
                  <Text style={styles.poolValue}>{formatKes(poolPerRound)}</Text>
                </View>
              )}
            </Card>

            {/* Payout & rules */}
            <Card style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>{t('mgrSectionPayout')}</Text>
              <Text style={styles.fieldLabel}>{t('mgrPayoutCalc')}</Text>
              <View style={styles.chipRow}>
                {PAYOUT_CALCS.map((c) => renderChip(payoutCalc === c, c === 'actual_collected' ? t('mgrCalcActual') : c === 'expected_pool' ? t('mgrCalcExpected') : t('mgrCalcFixed'), () => setPayoutCalc(c), c))}
              </View>
              <Text style={styles.fieldLabel}>{t('mgrMinThreshold')}</Text>
              <View style={styles.chipRow}>
                {THRESHOLDS.map((th) => renderChip(threshold === th, `${th}%`, () => setThreshold(th), String(th)))}
              </View>
              <Text style={styles.fieldLabel}>{t('mgrUnpaidHandling')}</Text>
              <View style={styles.chipRow}>
                {UNPAID_OPTIONS.map((u) => renderChip(unpaidHandling === u, t(`mgrUnpaid_${u}` as any), () => setUnpaidHandling(u), u))}
              </View>
              <Text style={styles.fieldLabel}>{t('mgrPenaltyType')}</Text>
              <View style={styles.chipRow}>
                {(['none', 'fixed', 'percentage'] as const).map((p) => renderChip(penaltyType === p, p === 'none' ? t('mgrPenaltyNone') : p === 'fixed' ? t('mgrPenaltyFixed') : t('mgrPenaltyPct'), () => setPenaltyType(p), p))}
              </View>
              {penaltyType !== 'none' && (
                <>
                  <Text style={styles.fieldLabel}>{penaltyType === 'percentage' ? t('mgrPenaltyPctValue') : t('mgrPenaltyAmount')}</Text>
                  <TextInput style={styles.input} value={penaltyAmount} onChangeText={setPenaltyAmount} keyboardType="number-pad" inputMode="numeric" placeholder="100" placeholderTextColor="#98a8a0" />
                </>
              )}
            </Card>

            {/* Eligibility & approvals */}
            <Card style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>{t('mgrSectionEligibility')}</Text>
              <Pressable style={styles.toggleRow} onPress={() => setRequireFull((v) => !v)}>
                <Text style={styles.toggleLabel}>{t('mgrRequireFullContrib')}</Text>
                <Ionicons name={requireFull ? 'checkbox' : 'square-outline'} size={22} color={requireFull ? colors.green : colors.muted} />
              </Pressable>
              <Pressable style={styles.toggleRow} onPress={() => setCheckLoans((v) => !v)}>
                <Text style={styles.toggleLabel}>{t('mgrCheckOverdueLoans')}</Text>
                <Ionicons name={checkLoans ? 'checkbox' : 'square-outline'} size={22} color={checkLoans ? colors.green : colors.muted} />
              </Pressable>
              <Text style={styles.fieldLabel}>{t('mgrRequiredApprovals')}</Text>
              <TextInput style={styles.input} value={approvals} onChangeText={setApprovals} keyboardType="number-pad" inputMode="numeric" />
            </Card>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <PrimaryButton
              title={busy === 'save' ? t('saving') : isEdit ? t('mgrSaveChanges') : t('mgrSaveDraft')}
              onPress={() => { void onSaveDraft(); }}
              loading={busy === 'save'}
            />
            <PrimaryButton
              title={busy === 'activate' ? t('mgrActivating') : isEdit ? t('mgrSaveAndActivate') : t('mgrActivateNow')}
              onPress={() => { void onActivate(); }}
              loading={busy === 'activate'}
            />
            <Text style={styles.note}>{t('mgrActivateNote')}</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 40 },
  sectionCard: { gap: 10 },
  sectionTitle: { color: c.ink, fontSize: 15, fontWeight: '900' },
  fieldLabel: { color: c.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.5, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  inputMultiline: { minHeight: 64, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: c.line, borderRadius: 100, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: c.white },
  chipActive: { borderColor: c.green, backgroundColor: c.mint },
  chipText: { color: c.muted, fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: c.green },
  twoCol: { flexDirection: 'row', gap: 10 },
  hint: { color: c.muted, fontSize: 12, lineHeight: 17 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  orderBadge: { width: 24, height: 24, borderRadius: 8, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center' },
  orderBadgeText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  memberName: { flex: 1, color: c.ink, fontSize: 14, fontWeight: '700' },
  pickerWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  pickerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 100,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: c.white,
  },
  pickerChipText: { color: c.ink, fontSize: 12, fontWeight: '700', maxWidth: 140 },
  countText: { color: c.muted, fontSize: 12, fontWeight: '700' },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  amountName: { flex: 1, color: c.ink, fontSize: 13, fontWeight: '700' },
  amountInput: { width: 110, paddingVertical: 8, textAlign: 'right' },
  poolRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10, marginTop: 4 },
  poolLabel: { color: c.muted, fontSize: 12, fontWeight: '800' },
  poolValue: { color: c.green, fontSize: 18, fontWeight: '900' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  toggleLabel: { color: c.ink, fontSize: 14, fontWeight: '600', flex: 1 },
  errorCard: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  errorText: { color: c.red, fontSize: 14, textAlign: 'center' },
  error: { color: c.red, fontSize: 13, fontWeight: '600' },
  note: { color: c.muted, fontSize: 12, textAlign: 'center', lineHeight: 17 },
}));
