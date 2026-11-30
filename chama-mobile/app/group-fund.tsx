import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import * as Haptics from '@/src/settings/haptics';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { useAuth } from '../src/auth/AuthContext';
import { useGroupFundActions, useGroupFundDashboard, useGroupPledges } from '../src/features/groupFund/hooks';
import { useI18n } from '../src/i18n/LanguageContext';
import { useStkFlow, isValidMpesaPhone } from '../src/features/payments/stkEngine';
import { ThemeTokens } from '../src/theme/tokens';

export default function GroupFundScreen() {
  const { t } = useI18n();
  const { user, workspace } = useAuth();
  const groupId = String(workspace?._id || workspace?.id || '');
  const dashboardQuery = useGroupFundDashboard();
  const pledgesQuery = useGroupPledges();
  const actions = useGroupFundActions();

  const [pledgeAmount, setPledgeAmount] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [phone, setPhone] = useState(String(user?.phone || ''));
  const flow = useStkFlow();

  const dashboard = dashboardQuery.data;
  const totals = dashboard?.totals;
  const myPledge = dashboard?.my_pledge;
  const pledges = useMemo(() => pledgesQuery.data || [], [pledgesQuery.data]);

  const collected = Number(totals?.collected ?? 0);
  const target = Number(totals?.target ?? 0);
  const progress = target > 0 ? Math.min(1, collected / target) : 0;
  const myBalance = myPledge?.balance != null ? Number(myPledge.balance) : null;

  const refresh = () => {
    void dashboardQuery.refetch();
    void pledgesQuery.refetch();
  };

  const submitPledge = () => {
    const amount = Number(pledgeAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      appAlert(t('errAmount'), t('pledgeGtZero'));
      return;
    }
    actions.setPledge.mutate(
      { amount },
      {
        onSuccess: () => setPledgeAmount(''),
        onError: (e: any) =>
          appAlert(t('errPledge'), e?.response?.data?.message || e?.message || t('tryAgain')),
      }
    );
  };

  const payWithMpesa = async () => {
    if (!myPledge?._id) {
      appAlert(t('noPledge'), t('setPledgeFirst'));
      return;
    }
    const amount = Number(payAmount);
    const max = myBalance ?? amount;
    if (!Number.isFinite(amount) || amount <= 0 || amount > max) {
      appAlert(t('invalidAmount'), t('upToAmountErr', { amount: formatKes(max) }));
      return;
    }
    if (!isValidMpesaPhone(phone)) {
      appAlert(t('invalidPhone'), t('validPhone'));
      return;
    }
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    await flow.start({
      product: 'groupPledge',
      amount,
      phone,
      workspaceId: groupId,
      ownerType: 'ContributionGroup',
      pledgeId: String(myPledge._id),
      label: t('pledgePayment'),
    });
  };

  // Surface engine outcomes.
  React.useEffect(() => {
    if (flow.phase === 'success') {
      appAlert(t('paymentReceived'), t('pledgeConfirmed'));
      refresh();
      flow.reset();
    } else if (flow.phase === 'failed') {
      appAlert(t('paymentFailed'), flow.error || t('paymentNotCompleted'));
    } else if (flow.phase === 'timeout') {
      appAlert(t('paymentTimedOut'), flow.error || t('errPaymentTimeout'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.phase]);

  return (
    <Screen>
      <ScreenHeader title={t('groupFund')} subtitle={t('groupFundSub')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={dashboardQuery.isRefetching} onRefresh={refresh} tintColor={colors.green} />}
        >
          {dashboardQuery.isLoading ? (
            <LoadingSkeleton />
          ) : dashboardQuery.isError ? (
            <EmptyState
              icon="cloud-offline-outline"
              title={t('fundLoadError')}
              description={t('checkConnection')}
              actionLabel={t('retry')}
              onAction={refresh}
            />
          ) : totals ? (
            <>
              {/* Progress hero */}
              <Card style={styles.heroCard}>
                <Text style={styles.heroLabel}>{t('collected')}</Text>
                <Text style={styles.heroAmount}>{formatKes(collected)}</Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
                </View>
                <Text style={styles.heroSub}>
                  {target > 0 ? t('targetLine', { target: formatKes(target), pct: Math.round(progress * 100) }) : t('pledgedLine', { pledged: formatKes(totals.pledged), outstanding: formatKes(totals.outstanding) })}
                </Text>
              </Card>

              {/* My pledge */}
              <Card style={styles.card}>
                <Text style={styles.cardTitle}>{t('yourPledge')}</Text>
                {myPledge ? (
                  <>
                    <Text style={styles.pledgeBig}>{formatKes(myPledge.pledged_amount)}</Text>
                    <Text style={styles.cardSub}>
                      {t('paidBalance', { paid: formatKes(myPledge.paid_amount ?? 0), balance: formatKes(myBalance ?? 0) })}
                    </Text>
                    <View style={styles.chipWrap}>
                      <View style={[styles.chip, { backgroundColor: colors.mint }]}>
                        <Text style={[styles.chipText, { color: colors.green }]}>{myPledge.payment_status || myPledge.status || t('statusPledged')}</Text>
                      </View>
                    </View>
                    {(myBalance ?? 0) > 0 && (
                      <>
                        <TextInput
                          style={styles.input}
                          placeholder={t('amountToPay', { amount: formatKes(myBalance) })}
                          placeholderTextColor="#98a8a0"
                          keyboardType="numeric"
                          value={payAmount}
                          onChangeText={setPayAmount}
                        />
                        <TextInput
                          style={styles.input}
                          placeholder={t('mpesaPhoneFmt')}
                          placeholderTextColor="#98a8a0"
                          keyboardType="phone-pad"
                          value={phone}
                          onChangeText={setPhone}
                        />
                        <PrimaryButton
                          title={flow.busy ? t('waitingMpesa') : t('payAmountMpesa', { amount: payAmount ? formatKes(Number(payAmount) || 0) : formatKes(myBalance) })}
                          onPress={payWithMpesa}
                          disabled={flow.busy}
                          loading={flow.busy}
                        />
                        {flow.busy && (
                          <Text style={styles.cardSub}>
                            {flow.phase === 'sending'
                              ? t('contactingMpesa')
                              : flow.confirming
                                ? t('stkStageConfirming')
                                : t('stkStagePin')}
                            {' '}· {flow.secondsLeft}s
                          </Text>
                        )}
                        {flow.phase === 'failed' && (
                          <Text onPress={() => { void flow.retry(); }} style={styles.retryLink}>{t('retryPayment')}</Text>
                        )}
                        {flow.phase === 'timeout' && (
                          <Text onPress={() => { void flow.reconcileNow(); }} style={styles.retryLink}>{t('checkStatus')}</Text>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <Text style={styles.cardSub}>{t('pledgeHint')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={t('pledgeAmountPh')}
                      placeholderTextColor="#98a8a0"
                      keyboardType="numeric"
                      value={pledgeAmount}
                      onChangeText={setPledgeAmount}
                    />
                    <PrimaryButton
                      title={actions.setPledge.isPending ? t('saving') : t('setMyPledge')}
                      onPress={submitPledge}
                      disabled={actions.setPledge.isPending}
                      loading={actions.setPledge.isPending}
                    />
                  </>
                )}
              </Card>

              {/* All pledges */}
              <Text style={styles.section}>{t('pledgesSection', { count: pledges.length })}</Text>
              {pledgesQuery.isLoading ? (
                <LoadingSkeleton />
              ) : pledges.length === 0 ? (
                <Card>
                  <Text style={styles.cardSub}>{t('noPledges')}</Text>
                </Card>
              ) : (
                pledges.slice(0, 30).map((p) => {
                  const name =
                    (p.member_id as any)?.user_id?.name ||
                    (typeof p.member_id === 'object' ? (p.member_id as any)?.name : null) ||
                    t('memberFallback');
                  return (
                    <Card key={p._id} style={styles.rowCard}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{name}</Text>
                        <Text style={styles.rowSub}>
                          {t('pledgedPaid', { pledged: formatKes(p.pledged_amount), paid: formatKes(p.paid_amount ?? 0) })}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <Text style={styles.rowAmount}>{formatKes(p.balance ?? Math.max(0, Number(p.pledged_amount) - Number(p.paid_amount ?? 0)))}</Text>
                        <View style={[styles.chip, { backgroundColor: colors.mint }]}>
                          <Text style={[styles.chipText, { color: colors.green }]}>{p.payment_status || p.status || t('statusPledged')}</Text>
                        </View>
                      </View>
                    </Card>
                  );
                })
              )}
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  heroCard: { padding: 18, gap: 8 },
  heroLabel: { fontSize: 11, fontWeight: '800', color: c.muted, letterSpacing: 0.6 },
  heroAmount: { fontSize: 26, fontWeight: '900', color: c.ink },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: c.line, overflow: 'hidden', marginTop: 4 },
  progressFill: { height: '100%', backgroundColor: c.green, borderRadius: 4 },
  heroSub: { fontSize: 12, color: c.muted, fontWeight: '600' },
  card: { padding: 16, gap: 10 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: c.ink },
  cardSub: { fontSize: 13, color: c.muted, lineHeight: 18 },
  pledgeBig: { fontSize: 24, fontWeight: '900', color: c.ink },
  chipWrap: { flexDirection: 'row' },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  chipText: { fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  input: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: c.ink,
    backgroundColor: '#fff',
  },
  section: { fontSize: 13, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 6 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  rowAmount: { fontSize: 14, fontWeight: '800', color: c.ink },
  retryLink: { color: c.green, fontSize: 13, fontWeight: '800', textAlign: 'center', paddingVertical: 6 },
}));
