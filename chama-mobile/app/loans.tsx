import React, { useState } from 'react';
import { Link } from 'expo-router';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import {
  useGuaranteeResponse,
  useLoanRepayments,
  useMyGuarantees,
  useMyLoans,
} from '../src/features/loans/hooks';
import PaymentSheet, { type PaymentRequest } from '../src/features/payments/PaymentSheet';
import { loansApi } from '../src/features/loans/api';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, Field, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { CHIP_TONES, ChipTone, StatusPill } from '../src/components/kit';
import { useI18n } from '../src/i18n/LanguageContext';
import { I18nKey } from '../src/constants/i18n';
import { ThemeTokens } from '../src/theme/tokens';

const STATUS_META: Record<string, { key: I18nKey; tone: ChipTone }> = {
  pending: { key: 'statusPending', tone: 'amber' },
  approved: { key: 'statusApproved', tone: 'green' },
  disbursed: { key: 'statusActive', tone: 'teal' },
  repaid: { key: 'statusRepaid', tone: 'green' },
  rejected: { key: 'statusRejected', tone: 'red' },
};

const DURATIONS = [3, 6, 12, 24];

export default function LoansScreen() {
  const { t } = useI18n();
  const { activeWorkspace, hasModule, isReadOnly } = useWorkspace();
  const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
  const loansQuery = useMyLoans();
  const queryClient = useQueryClient();

  const [applyOpen, setApplyOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [duration, setDuration] = useState(6);
  const [purpose, setPurpose] = useState('');
  const [formError, setFormError] = useState('');
  const [eligibility, setEligibility] = useState<any>(null);
  const [eligibilityLoading, setEligibilityLoading] = useState(false);
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null);
  const [payRequest, setPayRequest] = useState<PaymentRequest | null>(null);

  const guaranteesQuery = useMyGuarantees();
  const guaranteeResponse = useGuaranteeResponse();
  const repaymentsQuery = useLoanRepayments(expandedLoanId);

  const checkEligibility = async () => {
    setEligibilityLoading(true);
    setEligibility(null);
    try {
      const result = await loansApi.checkEligibility(workspaceId!, {
        amount: Number(amount) || 0,
        purpose: purpose.trim() || 'General',
        repaymentPeriodMonths: duration,
      });
      setEligibility(result);
    } catch {
      setEligibility({ eligible: false, reason: t('eligCheckFail') });
    } finally {
      setEligibilityLoading(false);
    }
  };

  const applyMutation = useMutation({
    mutationFn: () =>
      loansApi.requestLoan(workspaceId!, {
        amount: Number(amount),
        purpose: purpose.trim() || 'Personal loan',
        duration_months: duration,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-loans', workspaceId] });
      setApplyOpen(false);
      setAmount('');
      setPurpose('');
      setFormError('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    onError: (err: any) => {
      setFormError(err?.response?.data?.message || t('errApply'));
    },
  });

  const loans = Array.isArray(loansQuery.data) ? loansQuery.data : [];
  const activeLoans = loans.filter((l) => ['approved', 'disbursed'].includes(l.status));
  const historyLoans = loans.filter((l) => !['approved', 'disbursed'].includes(l.status));

  const totalOutstanding = activeLoans.reduce((acc, l) => acc + Number(l.balance || l.amount || 0), 0);

  const submit = () => {
    setFormError('');
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setFormError(t('errValidAmount'));
      return;
    }
    if (!purpose.trim()) {
      setFormError(t('errPurpose'));
      return;
    }
    applyMutation.mutate();
  };

  const loansEnabled = hasModule('loans');

  return (
    <Screen>
      <ScreenHeader title={t('loans')} subtitle={t('loansSub')} assistant />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={loansQuery.isRefetching}
            onRefresh={() => { loansQuery.refetch(); }}
            tintColor={colors.green}
          />
        }
      >
        {!loansEnabled ? (
          <EmptyState
            icon="hand-left-outline"
            title={t('loansNotEnabled')}
            description={t('loansNotEnabledDesc')}
          />
        ) : loansQuery.isLoading ? (
          <Card><LoadingSkeleton width="100%" height={160} /></Card>
        ) : (
          <>
            <Link href="/external-loans" asChild>
              <Pressable accessibilityRole="button" style={styles.externalFundingCard}>
                <View style={styles.applyIcon}><Ionicons name="cube-outline" size={21} color={colors.green} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.applyTitle}>{t('externalLoansTitle')}</Text>
                  <Text style={styles.applySub}>{t('externalLoansSubtitle')}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            </Link>
            {/* Summary */}
            {activeLoans.length > 0 && (
              <View style={styles.summaryHero}>
                <Text style={styles.summaryLabel}>{t('outstandingBalance').toUpperCase()}</Text>
                <Text style={styles.summaryAmount}>{formatKes(totalOutstanding)}</Text>
                <View style={styles.summaryBadge}>
                  <Text style={styles.summaryMeta}>{t('activeLoansShort', { count: activeLoans.length })}</Text>
                </View>
              </View>
            )}

            {/* Guarantee requests awaiting my response */}
            {(() => {
              const guarantees = Array.isArray(guaranteesQuery.data) ? guaranteesQuery.data : [];
              const pending = guarantees.filter((g: any) =>
                ['pending', 'awaiting_response', 'guarantee_pending'].includes(String(g.guarantee_status || g.status || '').toLowerCase())
              );
              if (pending.length === 0) return null;
              return (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>{t('guaranteeRequests')}</Text>
                  {pending.map((g: any) => {
                    const loanId = String(g._id || g.id || g.loan_id?._id || '');
                    return (
                      <Card key={loanId} style={styles.loanCard}>
                        <Text style={styles.loanPurpose} numberOfLines={1}>
                          {g.borrower?.user_id?.name || g.applicant_name || g.purpose || t('memberLoan')}
                        </Text>
                        <Text style={styles.loanSub}>
                          {formatKes(g.amount || g.loan_amount)} · {t('guaranteeAsk')}
                        </Text>
                        <View style={styles.formActions}>
                          <Pressable
                            style={styles.cancelBtn}
                            onPress={() => guaranteeResponse.mutate({ loanId, decision: 'declined' })}
                          >
                            <Text style={styles.cancelText}>{t('decline')}</Text>
                          </Pressable>
                          <View style={{ flex: 1 }}>
                            <PrimaryButton
                              title={guaranteeResponse.isPending ? t('sendingEllipsis') : t('accept')}
                              onPress={() => guaranteeResponse.mutate({ loanId, decision: 'accepted' })}
                            />
                          </View>
                        </View>
                      </Card>
                    );
                  })}
                </View>
              );
            })()}

            {/* My Loans */}
            {activeLoans.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>{t('myLoans')}</Text>
                {activeLoans.map((loan) => {
                  const meta = STATUS_META[loan.status] || STATUS_META.pending;
                  const repaid = Math.max(0, Number(loan.amount || 0) - Number(loan.balance || 0));
                  const progress = Number(loan.amount) > 0 ? Math.min(1, repaid / Number(loan.amount)) : 0;
                  return (
                    <Card key={loan._id || loan.id} style={styles.loanCard}>
                      <View style={styles.loanTop}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.loanPurpose} numberOfLines={1}>
                            {loan.purpose || t('developmentLoan')}
                          </Text>
                          <Text style={styles.loanSub}>
                            {formatKes(loan.amount)} · {loan.duration_months ? t('monthsLabel', { count: loan.duration_months }) : ''}
                          </Text>
                        </View>
                        <StatusPill label={t(meta.key)} tone={meta.tone} />
                      </View>
                      <View style={styles.progressRow}>
                        <View style={styles.progressTrack}>
                          <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
                        </View>
                        <Text style={styles.progressText}>{Math.round(progress * 100)}%</Text>
                      </View>
                      <View style={styles.loanBottom}>
                        <Text style={styles.loanBalance}>{t('balanceLabel', { amount: formatKes(loan.balance) })}</Text>
                        {loan.interest_rate ? (
                          <Text style={styles.loanRate}>{t('interestLabel', { rate: loan.interest_rate })}</Text>
                        ) : null}
                      </View>

                      {/* Repay via M-Pesa STK push or wallet balance */}
                      {!isReadOnly && Number(loan.balance || 0) > 0 && (
                        <Pressable
                          style={styles.repayBtn}
                          onPress={() =>
                            setPayRequest({
                              product: 'loanRepayment',
                              title: loan.purpose || loan.reference || t('loans'),
                              workspaceId: workspaceId!,
                              loanId: String(loan._id || loan.id),
                              amount: Number(loan.balance || 0) || undefined,
                              maxAmount: Number(loan.balance || 0) || undefined,
                              receiptTitle: t('repayment'),
                            })
                          }
                        >
                          <Ionicons name="phone-portrait-outline" size={15} color={colors.green} />
                          <Text style={styles.repayText}>{t('actionRepay')}</Text>
                        </Pressable>
                      )}

                      {/* Repayment history toggle */}
                      <Pressable
                        style={styles.historyToggle}
                        onPress={() =>
                          setExpandedLoanId((cur) => (cur === String(loan._id || loan.id) ? null : String(loan._id || loan.id)))
                        }
                      >
                        <Text style={styles.historyToggleText}>
                          {expandedLoanId === String(loan._id || loan.id) ? t('hideRepayments') : t('repaymentHistory')}
                        </Text>
                        <Ionicons
                          name={expandedLoanId === String(loan._id || loan.id) ? 'chevron-up' : 'chevron-down'}
                          size={14}
                          color={colors.muted}
                        />
                      </Pressable>
                      {expandedLoanId === String(loan._id || loan.id) && (
                        <View style={{ gap: 6 }}>
                          {repaymentsQuery.isLoading ? (
                            <Text style={styles.loanSub}>{t('loadingEllipsis')}</Text>
                          ) : (Array.isArray(repaymentsQuery.data) ? repaymentsQuery.data : []).length === 0 ? (
                            <Text style={styles.loanSub}>{t('noRepayments')}</Text>
                          ) : (
                            (repaymentsQuery.data as any[]).slice(0, 8).map((r: any, i: number) => (
                              <View key={r._id || i} style={styles.repayRow}>
                                <Text style={styles.loanSub}>
                                  {r.createdAt || r.created_at
                                    ? new Date(r.createdAt || r.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })
                                    : t('repayment')}
                                  {r.method ? ` · ${r.method}` : ''}
                                </Text>
                                <Text style={styles.loanBalance}>{formatKes(r.amount)}</Text>
                              </View>
                            ))
                          )}
                        </View>
                      )}
                    </Card>
                  );
                })}
              </View>
            )}

            {/* Apply for loan */}
            {!isReadOnly && (
              <View style={styles.section}>
                {!applyOpen ? (
                  <Pressable
                    style={({ pressed }) => [styles.applyCard, pressed && styles.pressed]}
                    onPress={() => setApplyOpen(true)}
                    accessibilityRole="button"
                  >
                    <View style={styles.applyIcon}>
                      <Ionicons name="add-circle-outline" size={22} color={colors.green} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.applyTitle}>{t('applyLoan')}</Text>
                      <Text style={styles.applySub}>{t('applyLoanSub')}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                  </Pressable>
                ) : (
                  <Card style={styles.formCard}>
                    <Text style={styles.formTitle}>{t('loanApplication')}</Text>

                    <Field
                      label={t('amountKes')}
                      keyboardType="number-pad"
                      placeholder="e.g. 50000"
                      value={amount}
                      onChangeText={setAmount}
                    />

                    <View style={{ gap: 8 }}>
                      <Text style={styles.fieldLabel}>{t('repaymentPeriod')}</Text>
                      <View style={styles.durationRow}>
                        {DURATIONS.map((m) => (
                          <Pressable
                            key={m}
                            style={[styles.durationChip, duration === m && styles.durationChipActive]}
                            onPress={() => setDuration(m)}
                          >
                            <Text style={[styles.durationText, duration === m && styles.durationTextActive]}>
                              {m}m
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>

                    <Field
                      label={t('purpose')}
                      placeholder={t('purposePlaceholder')}
                      value={purpose}
                      onChangeText={setPurpose}
                    />

                    {/* Eligibility check */}
                    <Pressable
                      style={({ pressed }) => [styles.applyCard, pressed && styles.pressed]}
                      onPress={checkEligibility}
                      disabled={eligibilityLoading}
                    >
                      <View style={styles.applyIcon}>
                        <Ionicons name="checkmark-done-outline" size={20} color={colors.green} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.applyTitle}>
                          {eligibilityLoading ? t('checking') : t('checkEligibility')}
                        </Text>
                        <Text style={styles.applySub}>{t('checkEligibilitySub')}</Text>
                      </View>
                    </Pressable>
                    {eligibility ? (
                      <Card style={eligibility.eligible === false ? styles.errorCardInline : styles.eligCard}>
                        <Text style={[styles.eligTitle, eligibility.eligible === false && { color: colors.red }]}>
                          {eligibility.eligible === false ? t('notEligible') : t('mayBeEligible')}
                        </Text>
                        <Text style={styles.loanSub}>
                          {eligibility.reason ||
                            eligibility.message ||
                            (eligibility.max_amount ? t('upToAmount', { amount: formatKes(eligibility.max_amount) }) : '')}
                        </Text>
                      </Card>
                    ) : null}

                    {formError ? <Text style={styles.formError}>{formError}</Text> : null}

                    <View style={styles.formActions}>
                      <Pressable onPress={() => { setApplyOpen(false); setFormError(''); }} style={styles.cancelBtn}>
                        <Text style={styles.cancelText}>{t('cancel')}</Text>
                      </Pressable>
                      <View style={{ flex: 1 }}>
                        <PrimaryButton
                          title={applyMutation.isPending ? t('submitting') : t('submitApplication')}
                          onPress={submit}
                          loading={applyMutation.isPending}
                        />
                      </View>
                    </View>
                  </Card>
                )}
              </View>
            )}

            {/* History */}
            {historyLoans.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>{t('history')}</Text>
                <View style={styles.listCard}>
                  {historyLoans.map((loan, idx) => {
                    const meta = STATUS_META[loan.status] || STATUS_META.pending;
                    return (
                      <View key={loan._id || loan.id}>
                        <View style={styles.historyRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.historyTitle} numberOfLines={1}>
                              {loan.purpose || t('loanFallback')}
                            </Text>
                            <Text style={styles.historySub}>
                              {formatKes(loan.amount)}
                              {loan.createdAt ? ` · ${new Date(loan.createdAt).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                            </Text>
                          </View>
                          <Text style={[styles.historyStatus, { color: CHIP_TONES[meta.tone].fg }]}>{t(meta.key)}</Text>
                        </View>
                        {idx < historyLoans.length - 1 && <View style={styles.divider} />}
                      </View>
                    );
                  })}
                </View>
              </View>
            )}

            {loans.length === 0 && !applyOpen && (
              <EmptyState
                icon="hand-left-outline"
                title={t('noLoans')}
                description={t('noLoansDesc')}
              />
            )}
          </>
        )}
      </ScrollView>

      <PaymentSheet
        request={payRequest}
        onClose={() => setPayRequest(null)}
        onDone={() => {
          setPayRequest(null);
          queryClient.invalidateQueries({ queryKey: ['my-loans', workspaceId] });
          queryClient.invalidateQueries({ queryKey: ['loan-repayments'] });
        }}
      />
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  externalFundingCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: 20, borderWidth: 1,
    borderColor: c.line, padding: 14,
  },
  summaryHero: {
    backgroundColor: '#0A3F22', borderRadius: 20, padding: 18,
    shadowColor: '#0A3F22', shadowOpacity: 0.18, shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 }, elevation: 4,
  },
  summaryLabel: { color: '#B7DCC0', fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  summaryAmount: { color: '#fff', fontSize: 28, fontWeight: '900', marginTop: 6, fontVariant: ['tabular-nums'] },
  summaryBadge: {
    alignSelf: 'flex-start', marginTop: 10, backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4,
  },
  summaryMeta: { color: '#DDF1E1', fontSize: 12, fontWeight: '700' },
  section: { gap: 8 },
  sectionTitle: {
    color: '#4F6455', fontSize: 11, fontWeight: '800',
    letterSpacing: 1.1, paddingLeft: 4, textTransform: 'uppercase',
  },
  loanCard: { gap: 10, borderRadius: 20 },
  loanTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  loanPurpose: { color: c.ink, fontSize: 15, fontWeight: '800' },
  loanSub: { color: '#4F6455', fontSize: 12, marginTop: 2 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressTrack: {
    flex: 1, height: 6, borderRadius: 100,
    backgroundColor: c.paper, overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 100, backgroundColor: c.green },
  progressText: { color: c.muted, fontSize: 11, fontWeight: '800' },
  loanBottom: { flexDirection: 'row', justifyContent: 'space-between' },
  loanBalance: { color: c.ink, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  loanRate: { color: c.muted, fontSize: 12, fontWeight: '700' },
  applyCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: c.white, borderRadius: 20,
    borderWidth: 1, borderColor: '#DCEBDF',
    borderStyle: 'dashed', padding: 16,
  },
  pressed: { opacity: 0.8 },
  applyIcon: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: '#DDF1E1', alignItems: 'center', justifyContent: 'center',
  },
  applyTitle: { color: c.ink, fontSize: 15, fontWeight: '800' },
  applySub: { color: c.muted, fontSize: 12, marginTop: 2 },
  formCard: { gap: 14 },
  formTitle: { color: c.ink, fontSize: 17, fontWeight: '900' },
  fieldLabel: { color: c.muted, fontSize: 14, fontWeight: '700' },
  durationRow: { flexDirection: 'row', gap: 8 },
  durationChip: {
    flex: 1, alignItems: 'center', paddingVertical: 10,
    borderRadius: 14, borderWidth: 1, borderColor: '#DCEBDF',
    backgroundColor: c.white,
  },
  durationChipActive: { borderColor: '#0F7A2A', backgroundColor: '#DDF1E1' },
  durationText: { color: c.ink, fontSize: 14, fontWeight: '800' },
  durationTextActive: { color: '#0F6B26' },
  formError: { color: '#A3330F', fontSize: 13, fontWeight: '700' },
  formActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cancelBtn: { paddingVertical: 12, paddingHorizontal: 8 },
  cancelText: { color: c.muted, fontSize: 14, fontWeight: '800' },
  listCard: {
    backgroundColor: c.white, borderRadius: 20,
    borderWidth: 1, borderColor: '#E8F0EA', overflow: 'hidden',
  },
  historyRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 13, paddingHorizontal: 16, minHeight: 56,
  },
  historyTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  historySub: { color: '#4F6455', fontSize: 12, marginTop: 2 },
  historyStatus: { fontSize: 12, fontWeight: '800' },
  divider: { height: 1, backgroundColor: '#E8F0EA', marginLeft: 16 },
  repayBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 14,
    borderRadius: 100, backgroundColor: '#0F7A2A',
  },
  repayText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  historyToggle: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    paddingVertical: 6,
  },
  historyToggleText: { color: c.muted, fontSize: 12, fontWeight: '700' },
  repayRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 6, borderTopWidth: 1, borderTopColor: c.line,
  },
  eligCard: { backgroundColor: '#DDF1E1' },
  errorCardInline: { backgroundColor: '#FBE3DC' },
  eligTitle: { color: '#0F6B26', fontSize: 13, fontWeight: '800' },
}));
