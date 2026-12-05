import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import { Card, colors, Field, Label, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { contributionsApi } from '../src/features/contributions/api';
import { useShareoutActions } from '../src/features/savings/hooks';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { appAlert, toastApi } from '../src/components/DialogHost';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

const TRIGGER_MODES = ['manual', 'scheduled', 'both'] as const;
const FREQUENCIES = ['yearly', 'quarterly', 'monthly'] as const;
const SHARE_BASES = ['percentage_of_balance', 'fixed_amount'] as const;
const APPROVAL_ROLES = ['chairperson', 'treasurer', 'secretary'] as const;

export default function ShareoutPolicyScreen() {
  const { t } = useI18n();
  const { activeWorkspace, type, isOfficial } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const isChama = type === 'chama';
  const actions = useShareoutActions();

  const plansQuery = useQuery({
    queryKey: ['shareout-policy-plans', workspaceId],
    enabled: Boolean(workspaceId && isChama),
    queryFn: () => contributionsApi.getPlans(String(workspaceId), 'Chama'),
    staleTime: 60_000,
  });

  const freeWillPlans = useMemo(
    () => (plansQuery.data || []).filter((p: any) => p.contribution_type === 'free_will'),
    [plansQuery.data]
  );

  const [name, setName] = useState('');
  const [planId, setPlanId] = useState<string | null>(null);
  const [triggerMode, setTriggerMode] = useState<(typeof TRIGGER_MODES)[number]>('both');
  const [frequency, setFrequency] = useState<(typeof FREQUENCIES)[number]>('yearly');
  const [runMonth, setRunMonth] = useState('12');
  const [runDay, setRunDay] = useState('31');
  const [basis, setBasis] = useState<(typeof SHARE_BASES)[number]>('percentage_of_balance');
  const [sharePct, setSharePct] = useState('70');
  const [fixedAmount, setFixedAmount] = useState('');
  const [minRetained, setMinRetained] = useState('0');
  const [approvals, setApprovals] = useState('1');
  const [approverRoles, setApproverRoles] = useState<string[]>(['chairperson']);
  const [activate, setActivate] = useState(true);

  const toggleRole = (role: string) =>
    setApproverRoles((prev) => (prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]));

  const submit = async () => {
    if (!name.trim()) return appAlert(t('policyNameRequired'), t('policyNameRequiredSub'));
    if (!planId) return appAlert(t('policyPickPlan'), t('policyPickPlanSub'));
    const pct = Number(sharePct);
    if (basis === 'percentage_of_balance' && (!Number.isFinite(pct) || pct <= 0 || pct > 100)) {
      return appAlert(t('policyBadPct'), t('policyBadPctSub'));
    }
    if (basis === 'fixed_amount' && (!Number.isFinite(Number(fixedAmount)) || Number(fixedAmount) <= 0)) {
      return appAlert(t('policyBadAmount'), t('policyBadAmountSub'));
    }

    const payload: Record<string, any> = {
      contribution_plan_id: planId,
      name: name.trim(),
      trigger_rule: {
        mode: triggerMode,
        schedule: {
          frequency,
          run_month: Math.min(12, Math.max(1, parseInt(runMonth, 10) || 12)),
          run_day: Math.min(31, Math.max(1, parseInt(runDay, 10) || 31)),
        },
      },
      share_rule: {
        basis,
        ...(basis === 'percentage_of_balance' ? { share_percentage: pct } : { fixed_amount_per_member: Number(fixedAmount) }),
        min_retained_balance: Number(minRetained) || 0,
      },
      recipients_rule: {
        scope: 'all_contributors',
        require_active_membership: true,
        exclude_members_with_overdue_loans: false,
      },
      approval_rule: {
        required_approvals: Math.max(1, parseInt(approvals, 10) || 1),
        eligible_roles: approverRoles.length ? approverRoles : ['chairperson'],
      },
      activate,
    };

    try {
      await actions.createPolicy.mutateAsync(payload);
      toastApi.success(t('policyCreated'));
    } catch (e: any) {
      appAlert(t('policyFailed'), e?.response?.data?.message || e?.message || t('tryAgain'));
    }
  };

  const Chip = ({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) => (
    <Pressable style={[styles.chip, active && styles.chipActive]} onPress={onPress} accessibilityRole="button">
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );

  return (
    <Screen>
      <ScreenHeader title={t('policyTitle')} subtitle={t('policySub')} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {isChama ? (
          <>
            {plansQuery.isLoading ? (
              <LoadingSkeleton />
            ) : freeWillPlans.length === 0 ? (
              <EmptyState icon="wallet-outline" title={t('policyNoPlans')} description={t('policyNoPlansDesc')} />
            ) : (
              <>
                <Field label={t('policyNameLabel')} value={name} onChangeText={setName} placeholder={t('policyNamePh')} />

                <View>
                  <Label>{t('policyPlanLabel')}</Label>
                  <View style={styles.chipWrap}>
                    {freeWillPlans.map((p: any) => (
                      <Chip key={String(p._id)} active={planId === String(p._id)} label={p.name} onPress={() => setPlanId(String(p._id))} />
                    ))}
                  </View>
                </View>

                <View>
                  <Label>{t('policyTriggerLabel')}</Label>
                  <View style={styles.chipWrap}>
                    {TRIGGER_MODES.map((m) => (
                      <Chip key={m} active={triggerMode === m} label={t(`policyTrigger_${m}` as any)} onPress={() => setTriggerMode(m)} />
                    ))}
                  </View>
                </View>

                {triggerMode !== 'manual' && (
                  <Card style={styles.groupCard}>
                    <View style={styles.chipWrap}>
                      {FREQUENCIES.map((f) => (
                        <Chip key={f} active={frequency === f} label={t(`policyFreq_${f}` as any)} onPress={() => setFrequency(f)} />
                      ))}
                    </View>
                    <View style={styles.row2}>
                      <View style={{ flex: 1 }}>
                        <Field label={t('policyRunMonth')} value={runMonth} onChangeText={setRunMonth} keyboardType="number-pad" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Field label={t('policyRunDay')} value={runDay} onChangeText={setRunDay} keyboardType="number-pad" />
                      </View>
                    </View>
                  </Card>
                )}

                <View>
                  <Label>{t('policyShareLabel')}</Label>
                  <View style={styles.chipWrap}>
                    {SHARE_BASES.map((b) => (
                      <Chip key={b} active={basis === b} label={t(`policyBasis_${b}` as any)} onPress={() => setBasis(b)} />
                    ))}
                  </View>
                  {basis === 'percentage_of_balance' ? (
                    <Field label={t('policySharePct')} value={sharePct} onChangeText={setSharePct} keyboardType="decimal-pad" />
                  ) : (
                    <Field label={t('policyFixedAmount')} value={fixedAmount} onChangeText={setFixedAmount} keyboardType="decimal-pad" placeholder="5000" />
                  )}
                  <Field label={t('policyMinRetained')} value={minRetained} onChangeText={setMinRetained} keyboardType="decimal-pad" />
                </View>

                <Card style={styles.groupCard}>
                  <Field label={t('policyApprovalsLabel')} value={approvals} onChangeText={setApprovals} keyboardType="number-pad" />
                  <Label>{t('policyApproverRoles')}</Label>
                  <View style={styles.chipWrap}>
                    {APPROVAL_ROLES.map((r) => (
                      <Chip key={r} active={approverRoles.includes(r)} label={t(`policyRole_${r}` as any)} onPress={() => toggleRole(r)} />
                    ))}
                  </View>
                </Card>

                <Pressable style={styles.activateRow} onPress={() => setActivate((v) => !v)} accessibilityRole="button">
                  <Ionicons name={activate ? 'checkbox' : 'square-outline'} size={22} color={activate ? colors.green : colors.muted} />
                  <Text style={styles.activateText}>{t('policyActivate')}</Text>
                  <Text style={styles.activateHint}>{t('policyActivateHint')}</Text>
                </Pressable>

                <PrimaryButton
                  title={t('policyCreateBtn')}
                  onPress={() => void submit()}
                  loading={actions.createPolicy.isPending}
                  disabled={!isOfficial}
                />
                {!isOfficial && <Text style={styles.officialHint}>{t('policyOfficialsOnly')}</Text>}
              </>
            )}
          </>
        ) : (
          <EmptyState icon="people-outline" title={t('policyChamaOnly')} description={t('policyChamaOnlyDesc')} />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingTop: 4, paddingBottom: 48, gap: 14 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  chip: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 100,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  chipActive: { borderColor: c.green, backgroundColor: c.mint },
  chipText: { fontSize: 12, fontWeight: '700', color: c.ink },
  chipTextActive: { color: c.green },
  groupCard: { padding: 14, gap: 10 },
  row2: { flexDirection: 'row', gap: 10 },
  activateRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  activateText: { fontSize: 14, fontWeight: '700', color: c.ink, flex: 1 },
  activateHint: { fontSize: 11, color: c.muted },
  officialHint: { fontSize: 11, color: '#B45309', textAlign: 'center' },
}));
