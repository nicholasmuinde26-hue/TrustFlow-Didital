import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import { Card, Field, Label, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import {
  useContributionObligations,
  useContributionPlans,
  useRecordContribution,
} from '../src/features/finance/hooks';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { appAlert, toastApi } from '../src/components/DialogHost';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

const METHODS = ['CASH', 'BANK_TRANSFER', 'MPESA'] as const;

function memberName(obligation: any): string {
  const p = obligation?.participant_id;
  if (p && typeof p === 'object') {
    const u = p.user_id;
    if (u && typeof u === 'object') {
      return [u.first_name, u.last_name].filter(Boolean).join(' ') || u.name || u.phone || '';
    }
    return p.name || p.phone || '';
  }
  return obligation?.member_name || obligation?.participant_name || '';
}

function obligationBalance(o: any): number {
  const expected = Number(o?.expected_amount ?? o?.amount ?? 0);
  const paid = Number(o?.paid_amount ?? 0);
  return Math.max(0, expected - paid);
}

export default function RecordContributionScreen() {
  const { t } = useI18n();
  const { type } = useWorkspace();
  const ownerType = type === 'group' ? 'ContributionGroup' : 'Chama';

  const plansQuery = useContributionPlans(ownerType);
  const [planId, setPlanId] = useState<string | null>(null);
  const obligationsQuery = useContributionObligations(planId, ownerType);
  const recordMutation = useRecordContribution();

  const [selected, setSelected] = useState<any | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<(typeof METHODS)[number]>('CASH');
  const [phone, setPhone] = useState('');

  const plans = useMemo(() => plansQuery.data || [], [plansQuery.data]);
  const obligations = useMemo(() => {
    const list = obligationsQuery.data || [];
    return list
      .map((o: any) => ({ ...o, __balance: obligationBalance(o) }))
      .filter((o: any) => o.__balance > 0)
      .sort((a: any, b: any) => b.__balance - a.__balance);
  }, [obligationsQuery.data]);

  const pickPlan = (id: string) => {
    setPlanId(id);
    setSelected(null);
    setAmount('');
  };

  const pickObligation = (o: any) => {
    setSelected(o);
    setAmount(String(o.__balance));
  };

  const submit = async () => {
    if (!selected) return appAlert(t('rcPickMember'), t('rcPickMemberSub'));
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      return appAlert(t('rcInvalidAmount'), t('rcInvalidAmountSub'));
    }
    if (method === 'MPESA' && !phone.trim()) {
      return appAlert(t('rcPhoneRequired'), t('rcPhoneRequiredSub'));
    }
    try {
      await recordMutation.mutateAsync({
        obligationId: String(selected._id || selected.id),
        amount: value,
        paymentMethod: method,
        ...(method === 'MPESA' ? { phoneNumber: phone.trim() } : {}),
      });
      toastApi.success(t('rcRecorded', { amount: `KES ${value.toLocaleString()}` }));
      setSelected(null);
      setAmount('');
      setPhone('');
      void obligationsQuery.refetch();
    } catch (error: any) {
      appAlert(t('rcFailed'), error?.response?.data?.message || error?.message || t('tryAgain'));
    }
  };

  return (
    <Screen>
      <ScreenHeader title={t('recordContribution')} subtitle={t('rcSub')} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Step 1 — plan */}
        <Text style={styles.stepLabel}>{t('rcStepPlan').toUpperCase()}</Text>
        {plansQuery.isLoading ? (
          <LoadingSkeleton />
        ) : plans.length === 0 ? (
          <EmptyState icon="cash-outline" title={t('rcNoPlans')} description={t('rcNoPlansDesc')} />
        ) : (
          <View style={styles.planRow}>
            {plans.map((p: any) => {
              const id = String(p._id || p.id);
              const active = planId === id;
              return (
                <Pressable
                  key={id}
                  style={[styles.planChip, active && styles.planChipActive]}
                  onPress={() => pickPlan(id)}
                  accessibilityRole="button"
                >
                  <Text style={[styles.planChipText, active && styles.planChipTextActive]} numberOfLines={1}>
                    {p.name || p.plan_name || p.title || id}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {/* Step 2 — member obligation */}
        {planId && (
          <>
            <Text style={styles.stepLabel}>{t('rcStepMember').toUpperCase()}</Text>
            {obligationsQuery.isLoading ? (
              <LoadingSkeleton />
            ) : obligations.length === 0 ? (
              <EmptyState icon="checkmark-done-outline" title={t('rcAllPaid')} description={t('rcAllPaidDesc')} />
            ) : (
              obligations.map((o: any) => {
                const id = String(o._id || o.id);
                const active = selected && String(selected._id || selected.id) === id;
                return (
                  <Pressable key={id} onPress={() => pickObligation(o)} accessibilityRole="button">
                    <Card style={[styles.obCard, active && styles.obCardActive]}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.obName}>{memberName(o) || t('memberLabel')}</Text>
                        <Text style={styles.obSub}>
                          {[o.period_key || o.period_label, o.due_date ? `${t('due')}: ${String(o.due_date).slice(0, 10)}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.obBalance}>KES {Number(o.__balance).toLocaleString()}</Text>
                        <Text style={styles.obDue}>{t('rcOutstanding')}</Text>
                      </View>
                    </Card>
                  </Pressable>
                );
              })
            )}
          </>
        )}

        {/* Step 3 — amount + method */}
        {selected && (
          <>
            <Text style={styles.stepLabel}>{t('rcStepPayment').toUpperCase()}</Text>
            <Card style={styles.payCard}>
              <Field
                label={t('amountLabel')}
                value={amount}
                onChangeText={setAmount}
                placeholder="0"
                keyboardType="numeric"
              />
              <View>
                <Label>{t('paymentMethod')}</Label>
                <View style={styles.methodRow}>
                  {METHODS.map((m) => (
                    <Pressable
                      key={m}
                      style={[styles.methodChip, method === m && styles.methodChipActive]}
                      onPress={() => setMethod(m)}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.methodChipText, method === m && styles.methodChipTextActive]}>
                        {m === 'CASH' ? t('methodCash') : m === 'BANK_TRANSFER' ? t('methodBank') : 'M-Pesa'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              {method === 'MPESA' && (
                <Field
                  label={t('phonePh')}
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="07XX XXX XXX"
                  keyboardType="phone-pad"
                />
              )}
              <PrimaryButton
                title={t('rcRecordBtn')}
                onPress={() => void submit()}
                loading={recordMutation.isPending}
                disabled={!amount || Number(amount) <= 0}
              />
            </Card>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 10 },
  stepLabel: { color: c.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginTop: 8 },
  planRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  planChip: {
    paddingVertical: 9, paddingHorizontal: 14, borderRadius: 100, maxWidth: '100%',
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  planChipActive: { borderColor: c.green, backgroundColor: c.mint },
  planChipText: { color: c.ink, fontSize: 13, fontWeight: '700' },
  planChipTextActive: { color: c.green },
  obCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  obCardActive: { borderColor: c.green, borderWidth: 1.5 },
  obName: { fontSize: 14, fontWeight: '700', color: c.ink },
  obSub: { fontSize: 11, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  obBalance: { fontSize: 15, fontWeight: '800', color: c.green },
  obDue: { fontSize: 10, color: c.muted, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  payCard: { padding: 16, gap: 14 },
  methodRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  methodChip: {
    flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center',
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  methodChipActive: { borderColor: c.green, backgroundColor: c.mint },
  methodChipText: { fontSize: 12, fontWeight: '700', color: c.ink },
  methodChipTextActive: { color: c.green },
}));
