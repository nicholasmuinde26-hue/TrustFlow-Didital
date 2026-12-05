import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import ScreenHeader from '../../src/components/ScreenHeader';
import EmptyState from '../../src/components/EmptyState';
import { Card, colors, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { useWorkspace } from '../../src/workspace/WorkspaceContext';
import { burialWizardApi, WizardTemplate } from '../../src/features/burialWizard/api';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

const TOTAL_STEPS = 10;
const OFFICIAL_ROLES = ['chairperson', 'treasurer'];
const FREQS = ['daily', 'weekly', 'monthly', 'quarterly', 'annually'];
const RELATIONSHIPS = ['self', 'spouse', 'child', 'adopted_child', 'parent', 'parent_in_law', 'sibling', 'dependant'];
const BENEFIT_METHODS = ['fixed_amount', 'contribution_multiple', 'percentage'];
const PAYMENTS = ['mpesa', 'bank', 'cash'];
const CHANNELS = ['sms', 'whatsapp', 'app', 'email'];
const LANGS = ['en', 'sw'];

const STEP_ICONS = ['business', 'people', 'person', 'cash', 'heart', 'time', 'gift', 'checkmark-done', 'card', 'chatbubble'];

function stepData(wizardData: Record<string, any>, n: number) {
  return wizardData[`step_${n}`] || {};
}

function Chips({ options, value, onPick, renderLabel }: {
  options: string[];
  value?: string;
  onPick: (v: string) => void;
  renderLabel?: (v: string) => string;
}) {
  return (
    <View style={chipsStyles.row}>
      {options.map((opt) => {
        const active = value === opt;
        return (
          <Pressable key={opt} style={[chipsStyles.chip, active && chipsStyles.chipActive]} onPress={() => onPick(opt)}>
            <Text style={[chipsStyles.chipText, active && chipsStyles.chipTextActive]}>{renderLabel ? renderLabel(opt) : opt}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const chipsStyles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 100, backgroundColor: c.paper, borderWidth: 1, borderColor: c.line },
  chipActive: { backgroundColor: c.green, borderColor: c.green },
  chipText: { fontSize: 13, fontWeight: '700', color: c.ink, textTransform: 'capitalize' },
  chipTextActive: { color: '#fff' },
}));

function LabeledInput({ label, value, onChange, placeholder, keyboardType, optional }: {
  label: string;
  value?: string;
  onChange: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'email-address' | 'phone-pad';
  optional?: boolean;
}) {
  const { t } = useI18n();
  return (
    <View style={wizStyles.field}>
      <Text style={wizStyles.label}>
        {label}{optional ? ` (${t('wizOptional')})` : ''}
      </Text>
      <TextInput
        style={wizStyles.input}
        value={value ?? ''}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        keyboardType={keyboardType}
      />
    </View>
  );
}

function NumberInput({ label, value, onChange, optional }: {
  label: string;
  value?: number | null;
  onChange: (v: number) => void;
  optional?: boolean;
}) {
  return (
    <LabeledInput
      label={label}
      optional={optional}
      keyboardType="numeric"
      value={value == null ? '' : String(value)}
      onChange={(v) => onChange(v === '' ? 0 : Number(v) || 0)}
    />
  );
}

// ── Step components ─────────────────────────────────────────────────────

function StepGroupInfo({ data, onChange }: { data: any; onChange: (p: any) => void }) {
  const { t } = useI18n();
  const set = (k: string) => (v: string) => onChange({ [k]: v });
  return (
    <View style={wizStyles.stepBody}>
      <LabeledInput label={t('wizChamaName')} value={data?.name} onChange={set('name')} placeholder={t('wizChamaNamePh')} />
      <LabeledInput label={t('wizRegNumber')} value={data?.registration_number} onChange={set('registration_number')} placeholder="BN/2023/12345" />
      <LabeledInput label={t('wizPhysicalAddress')} value={data?.physical_address} onChange={set('physical_address')} />
      <LabeledInput label={t('wizCounty')} value={data?.county} onChange={set('county')} />
      <LabeledInput label={t('wizContactPhone')} value={data?.contact_phone} onChange={set('contact_phone')} keyboardType="phone-pad" placeholder="07XX XXX XXX" />
      <LabeledInput label={t('wizSubCounty')} value={data?.sub_county} onChange={set('sub_county')} optional />
      <LabeledInput label={t('wizWard')} value={data?.ward} onChange={set('ward')} optional />
      <LabeledInput label={t('wizVillage')} value={data?.village} onChange={set('village')} optional />
      <LabeledInput label={t('wizContactEmail')} value={data?.contact_email} onChange={set('contact_email')} keyboardType="email-address" optional />
    </View>
  );
}

function StepMembershipModel({ data, onChange }: { data: any; onChange: (p: any) => void }) {
  const { t } = useI18n();
  return (
    <View style={wizStyles.stepBody}>
      <Chips
        options={['individual', 'household', 'hybrid']}
        value={data?.membership_model}
        onPick={(v) => onChange({ membership_model: v })}
        renderLabel={(v) => t(`wizModel_${v}` as any)}
      />
      <Text style={wizStyles.hint}>{t('wizModelHint')}</Text>
    </View>
  );
}

const FREQ_LABELS: Record<string, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', annually: 'Annually' };

function EditableListStep({ items, onItems, fields, addLabel }: {
  items: any[];
  onItems: (items: any[]) => void;
  fields: { key: string; label: string; numeric?: boolean; options?: string[] }[];
  addLabel: string;
}) {
  const update = (i: number, patch: any) => {
    const next = items.map((it, idx) => (idx === i ? { ...it, ...patch } : it));
    onItems(next);
  };
  return (
    <View style={wizStyles.stepBody}>
      {items.map((item, i) => (
        <Card key={i} style={wizStyles.rowCard}>
          <View style={wizStyles.rowCardHead}>
            <Text style={wizStyles.rowCardTitle}>{`${addLabel.replace('Add ', '')} ${i + 1}`}</Text>
            {items.length > 1 && (
              <Pressable onPress={() => onItems(items.filter((_, idx) => idx !== i))} hitSlop={8}>
                <Ionicons name="trash-outline" size={18} color={colors.red} />
              </Pressable>
            )}
          </View>
          {fields.map((f) =>
            f.options ? (
              <View key={f.key} style={wizStyles.field}>
                <Text style={wizStyles.label}>{f.label}</Text>
                <Chips options={f.options} value={item[f.key]} onPick={(v) => update(i, { [f.key]: v })} renderLabel={(v) => FREQ_LABELS[v] || v} />
              </View>
            ) : (
              <LabeledInput
                key={f.key}
                label={f.label}
                keyboardType={f.numeric ? 'numeric' : 'default'}
                value={item[f.key] == null ? '' : String(item[f.key])}
                onChange={(v) => update(i, { [f.key]: f.numeric ? (v === '' ? 0 : Number(v) || 0) : v })}
              />
            )
          )}
        </Card>
      ))}
      <Pressable style={wizStyles.addBtn} onPress={() => onItems([...items, {}])}>
        <Ionicons name="add-circle-outline" size={18} color={colors.green} />
        <Text style={wizStyles.addBtnText}>{addLabel}</Text>
      </Pressable>
    </View>
  );
}

function StepClasses({ data, onChange }: { data: any; onChange: (p: any) => void }) {
  const { t } = useI18n();
  const items = data?.membership_classes?.length ? data.membership_classes : [{ name: 'ordinary', contribution_amount: 200, frequency: 'monthly' }];
  return (
    <EditableListStep
      items={items}
      onItems={(v) => onChange({ membership_classes: v })}
      addLabel={t('wizAddClass')}
      fields={[
        { key: 'name', label: t('wizClassName') },
        { key: 'contribution_amount', label: t('wizContributionAmount'), numeric: true },
        { key: 'frequency', label: t('wizFrequency'), options: FREQS },
      ]}
    />
  );
}

function StepComponents({ data, onChange }: { data: any; onChange: (p: any) => void }) {
  const { t } = useI18n();
  const items = data?.contribution_components?.length ? data.contribution_components : [{ name: 'Welfare', amount: 200, frequency: 'monthly' }];
  return (
    <EditableListStep
      items={items}
      onItems={(v) => onChange({ contribution_components: v })}
      addLabel={t('wizAddComponent')}
      fields={[
        { key: 'name', label: t('wizComponentName') },
        { key: 'amount', label: t('wizAmountKes'), numeric: true },
        { key: 'frequency', label: t('wizFrequency'), options: FREQS },
      ]}
    />
  );
}

function StepBeneficiaries({ data, onChange }: { data: any; onChange: (p: any) => void }) {
  const { t } = useI18n();
  const fr = data?.family_rules || { max_spouses: 1, max_children: 6, child_age_limit: 18, college_child_age_limit: 24, max_parents: 2, max_parents_in_law: 2 };
  const setFr = (k: string) => (v: number) => onChange({ family_rules: { ...fr, [k]: v } });
  const items = data?.beneficiary_categories?.length
    ? data.beneficiary_categories
    : [{ relationship: 'self' }, { relationship: 'spouse' }, { relationship: 'child', max_age: 25 }];
  return (
    <View style={wizStyles.stepBody}>
      <Card style={wizStyles.infoCard}>
        <Text style={wizStyles.infoTitle}>{t('wizFamilyLimits')}</Text>
        <Text style={wizStyles.hint}>{t('wizFamilyLimitsHint')}</Text>
        <View style={wizStyles.grid2}>
          <NumberInput label={t('wizMaxSpouses')} value={fr.max_spouses} onChange={setFr('max_spouses')} />
          <NumberInput label={t('wizMaxChildren')} value={fr.max_children} onChange={setFr('max_children')} />
          <NumberInput label={t('wizChildAgeLimit')} value={fr.child_age_limit} onChange={setFr('child_age_limit')} />
          <NumberInput label={t('wizCollegeAgeLimit')} value={fr.college_child_age_limit} onChange={setFr('college_child_age_limit')} />
          <NumberInput label={t('wizMaxParents')} value={fr.max_parents} onChange={setFr('max_parents')} />
          <NumberInput label={t('wizMaxParentsInLaw')} value={fr.max_parents_in_law} onChange={setFr('max_parents_in_law')} />
        </View>
      </Card>
      {items.map((cat: any, i: number) => (
        <Card key={i} style={wizStyles.rowCard}>
          <View style={wizStyles.rowCardHead}>
            <Text style={wizStyles.rowCardTitle}>{`${t('wizBeneficiary')} ${i + 1}`}</Text>
            {items.length > 1 && (
              <Pressable onPress={() => onChange({ beneficiary_categories: items.filter((_: any, idx: number) => idx !== i) })} hitSlop={8}>
                <Ionicons name="trash-outline" size={18} color={colors.red} />
              </Pressable>
            )}
          </View>
          <View style={wizStyles.field}>
            <Text style={wizStyles.label}>{t('wizRelationship')}</Text>
            <Chips
              options={RELATIONSHIPS}
              value={cat.relationship}
              onPick={(v) => {
                const next = items.map((c: any, idx: number) => (idx === i ? { ...c, relationship: v } : c));
                onChange({ beneficiary_categories: next });
              }}
              renderLabel={(v) => t(`wizRel_${v}` as any)}
            />
          </View>
          <NumberInput
            label={t('wizMaxAge')}
            optional
            value={cat.max_age}
            onChange={(v) => {
              const next = items.map((c: any, idx: number) => (idx === i ? { ...c, max_age: v || null } : c));
              onChange({ beneficiary_categories: next });
            }}
          />
        </Card>
      ))}
      <Pressable style={wizStyles.addBtn} onPress={() => onChange({ beneficiary_categories: [...items, { relationship: '' }] })}>
        <Ionicons name="add-circle-outline" size={18} color={colors.green} />
        <Text style={wizStyles.addBtnText}>{t('wizAddBeneficiary')}</Text>
      </Pressable>
    </View>
  );
}

function StepWaiting({ data, onChange }: { data: any; onChange: (p: any) => void }) {
  const { t } = useI18n();
  const ap = data?.arrears_policy || {};
  return (
    <View style={wizStyles.stepBody}>
      <NumberInput
        label={t('wizWaitingDays')}
        value={data?.waiting_period_days ?? 90}
        onChange={(v) => onChange({ waiting_period_days: v })}
      />
      <Text style={wizStyles.hint}>{t('wizWaitingHint')}</Text>
      <NumberInput
        label={t('wizArrearsThreshold')}
        value={ap.arrears_threshold ?? 1500}
        onChange={(v) => onChange({ arrears_policy: { ...ap, effect: 'suspend', arrears_threshold_type: 'amount', arrears_threshold: v } })}
      />
      <Text style={wizStyles.hint}>{t('wizArrearsHint')}</Text>
    </View>
  );
}

function StepBenefits({ data, onChange }: { data: any; onChange: (p: any) => void }) {
  const { t } = useI18n();
  const items = data?.benefit_rules?.length
    ? data.benefit_rules
    : [{ relationship: 'self', calculation_method: 'fixed_amount', fixed_amount: 50000 }];
  return (
    <View style={wizStyles.stepBody}>
      {items.map((rule: any, i: number) => (
        <Card key={i} style={wizStyles.rowCard}>
          <View style={wizStyles.rowCardHead}>
            <Text style={wizStyles.rowCardTitle}>{`${t('wizBenefitRule')} ${i + 1}`}</Text>
            {items.length > 1 && (
              <Pressable onPress={() => onChange({ benefit_rules: items.filter((_: any, idx: number) => idx !== i) })} hitSlop={8}>
                <Ionicons name="trash-outline" size={18} color={colors.red} />
              </Pressable>
            )}
          </View>
          <View style={wizStyles.field}>
            <Text style={wizStyles.label}>{t('wizRelationship')}</Text>
            <Chips
              options={['self', 'spouse', 'child', 'parent', 'parent_in_law']}
              value={rule.relationship}
              onPick={(v) => {
                const next = items.map((r: any, idx: number) => (idx === i ? { ...r, relationship: v } : r));
                onChange({ benefit_rules: next });
              }}
              renderLabel={(v) => t(`wizRel_${v}` as any)}
            />
          </View>
          <View style={wizStyles.field}>
            <Text style={wizStyles.label}>{t('wizCalcMethod')}</Text>
            <Chips
              options={BENEFIT_METHODS}
              value={rule.calculation_method}
              onPick={(v) => {
                const next = items.map((r: any, idx: number) => (idx === i ? { ...r, calculation_method: v } : r));
                onChange({ benefit_rules: next });
              }}
              renderLabel={(v) => t(`wizMethod_${v}` as any)}
            />
          </View>
          {rule.calculation_method === 'fixed_amount' && (
            <NumberInput
              label={t('wizFixedAmount')}
              value={rule.fixed_amount}
              onChange={(v) => {
                const next = items.map((r: any, idx: number) => (idx === i ? { ...r, fixed_amount: v } : r));
                onChange({ benefit_rules: next });
              }}
            />
          )}
        </Card>
      ))}
      <Pressable style={wizStyles.addBtn} onPress={() => onChange({ benefit_rules: [...items, { relationship: '', calculation_method: 'fixed_amount', fixed_amount: 0 }] })}>
        <Ionicons name="add-circle-outline" size={18} color={colors.green} />
        <Text style={wizStyles.addBtnText}>{t('wizAddBenefitRule')}</Text>
      </Pressable>
    </View>
  );
}

function StepApprovals({ data, onChange }: { data: any; onChange: (p: any) => void }) {
  const { t } = useI18n();
  const ap = data?.claim_approval || {};
  const roles: string[] = ap.required_roles || [];
  const toggleRole = (role: string) => {
    const next = roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role];
    onChange({ claim_approval: { ...ap, required_roles: next } });
  };
  return (
    <View style={wizStyles.stepBody}>
      <Text style={wizStyles.label}>{t('wizApproverRoles')}</Text>
      <View style={wizStyles.checkRow}>
        {['chairperson', 'treasurer', 'secretary'].map((role) => {
          const active = roles.includes(role);
          return (
            <Pressable key={role} style={[chipsStyles.chip, active && chipsStyles.chipActive]} onPress={() => toggleRole(role)}>
              <Text style={[chipsStyles.chipText, active && chipsStyles.chipTextActive]}>{t(`wizRole_${role}` as any)}</Text>
            </Pressable>
          );
        })}
      </View>
      <NumberInput
        label={t('wizMinApprovals')}
        value={ap.minimum_approvals ?? 2}
        onChange={(v) => onChange({ claim_approval: { ...ap, minimum_approvals: v } })}
      />
    </View>
  );
}

function StepPayments({ data, onChange }: { data: any; onChange: (p: any) => void }) {
  const { t } = useI18n();
  const methods: string[] = data?.payment_methods || [];
  const toggle = (m: string) => {
    const next = methods.includes(m) ? methods.filter((x) => x !== m) : [...methods, m];
    onChange({ payment_methods: next });
  };
  return (
    <View style={wizStyles.stepBody}>
      <Text style={wizStyles.label}>{t('wizPaymentMethods')}</Text>
      <View style={wizStyles.checkRow}>
        {PAYMENTS.map((m) => {
          const active = methods.includes(m);
          return (
            <Pressable key={m} style={[chipsStyles.chip, active && chipsStyles.chipActive]} onPress={() => toggle(m)}>
              <Text style={[chipsStyles.chipText, active && chipsStyles.chipTextActive]}>{m}</Text>
            </Pressable>
          );
        })}
      </View>
      {methods.includes('mpesa') && (
        <LabeledInput
          label={t('wizPaybill')}
          value={data?.mpesa_config?.paybill_number}
          onChange={(v) => onChange({ mpesa_config: { ...(data?.mpesa_config || {}), paybill_number: v } })}
          placeholder="123456"
          keyboardType="numeric"
        />
      )}

      {/* Fundraising — auto-open a case-linked harambee on approval */}
      <Pressable
        style={wizStyles.toggleRow}
        onPress={() => onChange({
          fundraising_rules: {
            ...(data?.fundraising_rules || {}),
            auto_open_on_case_approval: !data?.fundraising_rules?.auto_open_on_case_approval,
          },
        })}
        accessibilityRole="switch"
        accessibilityState={{ checked: Boolean(data?.fundraising_rules?.auto_open_on_case_approval) }}
      >
        <View style={{ flex: 1 }}>
          <Text style={wizStyles.label}>{t('wizAutoHarambee')}</Text>
          <Text style={wizStyles.hint}>{t('wizAutoHarambeeSub')}</Text>
        </View>
        <View style={[wizStyles.switch, data?.fundraising_rules?.auto_open_on_case_approval && wizStyles.switchOn]}>
          <View style={[wizStyles.switchKnob, data?.fundraising_rules?.auto_open_on_case_approval && wizStyles.switchKnobOn]} />
        </View>
      </Pressable>
      {data?.fundraising_rules?.auto_open_on_case_approval && (
        <LabeledInput
          label={t('wizHarambeeTarget')}
          value={data?.fundraising_rules?.default_campaign_target}
          onChange={(v) => onChange({ fundraising_rules: { ...(data?.fundraising_rules || {}), default_campaign_target: v } })}
          placeholder={t('wizHarambeeTargetPh')}
          keyboardType="numeric"
        />
      )}
    </View>
  );
}

function StepCommunication({ data, onChange }: { data: any; onChange: (p: any) => void }) {
  const { t } = useI18n();
  const enabled: string[] = data?.enabled_channels || [];
  const toggle = (c: string) => {
    const next = enabled.includes(c) ? enabled.filter((x) => x !== c) : [...enabled, c];
    onChange({ enabled_channels: next });
  };
  return (
    <View style={wizStyles.stepBody}>
      <View style={wizStyles.field}>
        <Text style={wizStyles.label}>{t('wizPrimaryChannel')}</Text>
        <Chips options={['sms', 'whatsapp', 'email', 'app']} value={data?.primary_channel || 'sms'} onPick={(v) => onChange({ primary_channel: v })} renderLabel={(v) => v} />
      </View>
      <Text style={wizStyles.label}>{t('wizEnabledChannels')}</Text>
      <View style={wizStyles.checkRow}>
        {CHANNELS.map((c) => {
          const active = enabled.includes(c);
          return (
            <Pressable key={c} style={[chipsStyles.chip, active && chipsStyles.chipActive]} onPress={() => toggle(c)}>
              <Text style={[chipsStyles.chipText, active && chipsStyles.chipTextActive]}>{c}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={wizStyles.field}>
        <Text style={wizStyles.label}>{t('wizDefaultLanguage')}</Text>
        <Chips options={LANGS} value={data?.default_language || 'sw'} onPick={(v) => onChange({ default_language: v })} renderLabel={(v) => (v === 'en' ? 'English' : 'Kiswahili')} />
      </View>
    </View>
  );
}

const STEP_COMPONENTS = [
  StepGroupInfo, StepMembershipModel, StepClasses, StepComponents, StepBeneficiaries,
  StepWaiting, StepBenefits, StepApprovals, StepPayments, StepCommunication,
];

// ── Screen ──────────────────────────────────────────────────────────────

function WizardInner({
  workspaceId,
  template,
  presets,
  initialData,
  initialStep,
}: {
  workspaceId: string;
  template: WizardTemplate;
  presets?: Record<string, any>;
  initialData: Record<string, any>;
  initialStep: number;
}) {
  const { t } = useI18n();
  const [wizardData, setWizardData] = useState<Record<string, any>>(initialData);
  const [step, setStep] = useState(initialStep);
  const [busy, setBusy] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);

  const stepMeta = useMemo(() => template.steps?.[step - 1], [template, step]);
  const StepComponent = STEP_COMPONENTS[step - 1];
  const data = stepData(wizardData, step);

  const updateStep = (n: number, patch: any) => {
    setWizardData((prev) => ({ ...prev, [`step_${n}`]: { ...(prev[`step_${n}`] || {}), ...patch } }));
  };

  const applyPreset = (key: string) => {
    const preset = presets?.[key];
    if (!preset?.config) return;
    const cfg = preset.config;
    setWizardData({
      step_1: { name: preset.name },
      step_2: { membership_model: cfg.membership_model },
      step_3: { membership_classes: cfg.membership_classes },
      step_4: { contribution_components: cfg.contribution_components },
      step_5: {
        beneficiary_categories: cfg.beneficiary_categories,
        family_rules: cfg.family_rules || { enabled: true, max_spouses: 1, max_children: 6, child_age_limit: 18, college_child_age_limit: 24, max_parents: 2, max_parents_in_law: 2 },
      },
      step_6: { waiting_period_days: cfg.waiting_period_days },
      step_7: { benefit_rules: cfg.benefit_rules },
    });
    setSelectedPreset(key);
  };

  const goNext = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await burialWizardApi.validate(step, data);
      if (!res?.valid) {
        const errs = (res?.errors || []).join('\n');
        appAlert(t('wizValidationFailed'), errs || t('tryAgain'));
        return;
      }
      await burialWizardApi.saveProgress(workspaceId, step, data);
      setStep((s) => Math.min(TOTAL_STEPS, s + 1));
    } catch (e: any) {
      appAlert(t('errSave'), e?.response?.data?.message || e?.message || t('tryAgain'));
    } finally {
      setBusy(false);
    }
  };

  const complete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res: any = await burialWizardApi.complete(workspaceId, wizardData);
      if (res && res.success === false) {
        appAlert(t('wizValidationFailed'), t('wizFixErrors'));
        return;
      }
      appAlert(t('wizSetupDone'), t('wizSetupDoneBody'), [
        { text: t('done'), onPress: () => router.back() },
      ]);
    } catch (e: any) {
      appAlert(t('errSave'), e?.response?.data?.message || e?.message || t('tryAgain'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <ScreenHeader title={t('wizTitle')} subtitle={t('wizSubtitle')} />
      <ScrollView contentContainerStyle={wizStyles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Progress */}
        <View style={wizStyles.progressWrap}>
          <View style={wizStyles.progressMeta}>
            <Text style={wizStyles.progressText}>{t('wizStepOf', { current: step, total: TOTAL_STEPS })}</Text>
            <Text style={wizStyles.progressPct}>{Math.round((step / TOTAL_STEPS) * 100)}%</Text>
          </View>
          <View style={wizStyles.progressTrack}>
            <View style={[wizStyles.progressFill, { width: `${(step / TOTAL_STEPS) * 100}%` }]} />
          </View>
        </View>

        {/* Step chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={wizStyles.stepChips}>
          {Array.from({ length: TOTAL_STEPS }, (_, i) => i + 1).map((n) => {
            const meta = template.steps?.[n - 1];
            const active = n === step;
            const done = n < step;
            return (
              <Pressable
                key={n}
                style={[wizStyles.stepChip, active && wizStyles.stepChipActive, done && wizStyles.stepChipDone]}
                onPress={() => setStep(n)}
              >
                <Ionicons name={(STEP_ICONS[n - 1] || 'ellipse') as any} size={13} color={active ? '#fff' : done ? colors.green : colors.muted} />
                <Text style={[wizStyles.stepChipText, active && wizStyles.stepChipTextActive, done && wizStyles.stepChipTextDone]} numberOfLines={1}>
                  {n}. {meta?.name?.replace(/_/g, ' ') || n}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Presets — step 1 only */}
        {step === 1 && presets && Object.keys(presets).length > 0 && (
          <Card style={wizStyles.presetCard}>
            <Text style={wizStyles.infoTitle}>{t('wizPresets')}</Text>
            <Text style={wizStyles.hint}>{t('wizPresetsHint')}</Text>
            {Object.entries(presets).map(([key, preset]: [string, any]) => (
              <Pressable
                key={key}
                style={[wizStyles.presetRow, selectedPreset === key && wizStyles.presetRowActive]}
                onPress={() => applyPreset(key)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={wizStyles.presetName}>{preset?.name || key}</Text>
                  {preset?.description ? <Text style={wizStyles.hint}>{preset.description}</Text> : null}
                </View>
                {selectedPreset === key && <Ionicons name="checkmark-circle" size={20} color={colors.green} />}
              </Pressable>
            ))}
          </Card>
        )}

        {/* Step card */}
        <Card style={wizStyles.stepCard}>
          <Text style={wizStyles.stepTitle}>{stepMeta?.title || `Step ${step}`}</Text>
          {stepMeta?.description ? <Text style={wizStyles.hint}>{stepMeta.description}</Text> : null}
          {StepComponent ? (
            <StepComponent data={data} onChange={(patch: any) => updateStep(step, patch)} />
          ) : null}
        </Card>

        {/* Nav */}
        <View style={wizStyles.navRow}>
          <Pressable
            style={[wizStyles.navBtn, wizStyles.navBtnGhost, step === 1 && { opacity: 0.4 }]}
            disabled={step === 1}
            onPress={() => setStep((s) => Math.max(1, s - 1))}
          >
            <Ionicons name="chevron-back" size={18} color={colors.ink} />
            <Text style={wizStyles.navBtnText}>{t('backLabel')}</Text>
          </Pressable>
          {step === TOTAL_STEPS ? (
            <View style={{ flex: 1 }}>
              <PrimaryButton title={busy ? '…' : t('wizComplete')} onPress={complete} loading={busy} />
            </View>
          ) : (
            <View style={{ flex: 1 }}>
              <PrimaryButton title={busy ? '…' : t('nextStep')} onPress={goNext} loading={busy} />
            </View>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

export default function BurialSetupScreen() {
  const { t } = useI18n();
  const { activeWorkspace, role, type } = useWorkspace();
  const workspaceId = String(activeWorkspace?._id || activeWorkspace?.id || '');
  const canRun = type === 'burial-chama' && OFFICIAL_ROLES.includes(role);

  const templateQuery = useQuery({
    queryKey: ['burial-wizard-template'],
    queryFn: () => burialWizardApi.template(),
    staleTime: 300_000,
  });
  const presetsQuery = useQuery({
    queryKey: ['burial-wizard-presets'],
    queryFn: () => burialWizardApi.presets(),
    staleTime: 300_000,
  });
  const progressQuery = useQuery({
    queryKey: ['burial-wizard-progress', workspaceId],
    queryFn: () => burialWizardApi.loadProgress(workspaceId),
    enabled: Boolean(workspaceId) && canRun,
    retry: false,
  });

  if (!canRun) {
    return (
      <Screen>
        <ScreenHeader title={t('wizTitle')} />
        <EmptyState icon="lock-closed-outline" title={t('wizOfficialsOnly')} description={t('wizOfficialsOnlyDesc')} />
      </Screen>
    );
  }

  const loading = templateQuery.isLoading || progressQuery.isLoading;
  if (loading) {
    return (
      <Screen>
        <ScreenHeader title={t('wizTitle')} />
        <View style={wizStyles.center}><ActivityIndicator size="large" color={colors.green} /></View>
      </Screen>
    );
  }

  if (templateQuery.isError || !templateQuery.data) {
    return (
      <Screen>
        <ScreenHeader title={t('wizTitle')} />
        <EmptyState icon="cloud-offline-outline" title={t('tryAgain')} description={t('wizLoadFailed')} />
      </Screen>
    );
  }

  const progress = progressQuery.data;
  const initialData = progress?.step_data || {};
  const initialStep = Math.min(TOTAL_STEPS, Math.max(1, progress?.current_step || 1));

  return (
    <WizardInner
      key={`${workspaceId}-${progressQuery.dataUpdatedAt}`}
      workspaceId={workspaceId}
      template={templateQuery.data}
      presets={presetsQuery.data}
      initialData={initialData}
      initialStep={initialStep}
    />
  );
}

const wizStyles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  progressWrap: { gap: 6 },
  progressMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  progressText: { fontSize: 12, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  progressPct: { fontSize: 12, fontWeight: '800', color: c.muted },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: c.line, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: c.green, borderRadius: 3 },
  stepChips: { gap: 8, paddingVertical: 2 },
  stepChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 7, paddingHorizontal: 12, borderRadius: 100,
    backgroundColor: c.white, borderWidth: 1, borderColor: c.line,
  },
  stepChipActive: { backgroundColor: c.green, borderColor: c.green },
  stepChipDone: { borderColor: c.green },
  stepChipText: { fontSize: 11, fontWeight: '700', color: c.ink, maxWidth: 110 },
  stepChipTextActive: { color: '#fff' },
  stepChipTextDone: { color: c.green },
  presetCard: { padding: 14, gap: 8 },
  presetRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 12, backgroundColor: c.white,
  },
  presetRowActive: { borderColor: c.green, backgroundColor: c.mint },
  presetName: { fontSize: 14, fontWeight: '800', color: c.ink },
  stepCard: { padding: 16, gap: 12 },
  stepTitle: { fontSize: 18, fontWeight: '900', color: c.ink },
  stepBody: { gap: 14, marginTop: 4 },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: '700', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: {
    backgroundColor: c.paper, borderRadius: 12, borderWidth: 1, borderColor: c.line,
    paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: c.ink,
  },
  hint: { fontSize: 12, color: c.muted, lineHeight: 17 },
  infoCard: { padding: 14, gap: 10, backgroundColor: c.paper },
  infoTitle: { fontSize: 14, fontWeight: '800', color: c.ink },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  rowCard: { padding: 14, gap: 12 },
  rowCardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowCardTitle: { fontSize: 14, fontWeight: '800', color: c.ink },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  addBtnText: { color: c.green, fontSize: 14, fontWeight: '800' },
  checkRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  navRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  navBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingVertical: 12, paddingHorizontal: 16, borderRadius: 14,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  navBtnGhost: {},
  navBtnText: { fontSize: 14, fontWeight: '800', color: c.ink },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  switch: {
    width: 46, height: 28, borderRadius: 14,
    backgroundColor: c.line, justifyContent: 'center', paddingHorizontal: 3,
  },
  switchOn: { backgroundColor: c.green },
  switchKnob: {
    width: 22, height: 22, borderRadius: 11,
    backgroundColor: c.white, alignSelf: 'flex-start',
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1,
  },
  switchKnobOn: { alignSelf: 'flex-end' },
}));
