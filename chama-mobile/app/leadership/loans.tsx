import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { appConfirm, toastApi } from '@/src/components/DialogHost';
import { useWorkspace } from '@/src/workspace/WorkspaceContext';
import { useLoanActions, useLoanHealth, useLoanReviewPacket, usePendingLoans } from '@/src/features/loans/hooks';
import {
  ActionButton,
  DeskScreen,
  EmptyNote,
  Field,
  KvRow,
  money,
  Pill,
  SectionLabel,
  fmtDate,
} from '@/src/features/leadership/components';
import { Card, colors, themedSheet } from '@/src/components/ui';
import { useI18n } from '@/src/i18n/LanguageContext';
import { I18nKey } from '@/src/constants/i18n';
import { ThemeTokens } from '@/src/theme/tokens';

const OFFICIAL_ROLES = ['treasurer', 'chairperson', 'secretary', 'auditor', 'committee_member', 'admin'];
const DISBURSER_ROLES = ['treasurer', 'chairperson'];
const AWAITING = ['submitted', 'pending_approval', 'guarantor_approval', 'eligible', 'draft', 'under_review', 'pending', 'eligibility_failed'];
const OPEN_STATUSES = ['disbursed', 'active', 'partially_repaid', 'overdue', 'defaulted', 'disbursement_pending'];

function loanStatusKey(status: string): I18nKey {
  switch (status) {
    case 'approved': return 'statusApproved';
    case 'disbursed': case 'active': case 'partially_repaid': return 'statusActive';
    case 'repaid': case 'closed': case 'recovered': return 'statusRepaid';
    case 'rejected': return 'statusRejected';
    case 'overdue': case 'defaulted': return 'loanStatusOverdue';
    case 'disbursement_pending': return 'loanStatusDisbursing';
    default: return 'statusPending';
  }
}

function statusTone(status: string): 'neutral' | 'green' | 'red' | 'amber' | 'sky' | 'violet' {
  if (['repaid', 'closed', 'recovered'].includes(status)) return 'green';
  if (['overdue', 'defaulted', 'rejected'].includes(status)) return 'red';
  if (['disbursed', 'active', 'partially_repaid'].includes(status)) return 'sky';
  if (['approved', 'disbursement_pending'].includes(status)) return 'violet';
  return 'amber';
}

export default function LeadershipLoansScreen() {
  const { t } = useI18n();
  const { role, isReadOnly, membershipId } = useWorkspace();

  const healthQuery = useLoanHealth();
  const portfolioQuery = usePendingLoans();
  const actions = useLoanActions();

  const [reviewLoanId, setReviewLoanId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectComment, setRejectComment] = useState('');
  const [payoutTarget, setPayoutTarget] = useState<any | null>(null);
  const [payoutMethod, setPayoutMethod] = useState<'bank' | 'cash'>('bank');
  const [payoutRef, setPayoutRef] = useState('');

  const isOfficial = OFFICIAL_ROLES.includes((role || '').toLowerCase());
  const canDisburse = DISBURSER_ROLES.includes((role || '').toLowerCase());

  const health = healthQuery.data || {};
  const summary = health.summary || portfolioQuery.data?.summary || {};
  const loans: any[] = useMemo(() => {
    const list = portfolioQuery.data?.loans || health.loans || [];
    return Array.isArray(list) ? list : [];
  }, [portfolioQuery.data, health.loans]);

  const awaiting = loans.filter((l) => AWAITING.includes(String(l.status)));
  const book = loans.filter((l) => !AWAITING.includes(String(l.status)));

  const loanName = (l: any) => l.member_name || l.applicant_name || t('memberFallback');
  const loanId = (l: any) => String(l._id || l.id);
  const isOwnLoan = (l: any) => membershipId && String(l.membership_id || l.membership?._id) === String(membershipId);

  const approve = async (loan: any) => {
    const ok = await appConfirm(
      t('loanApproveTitle'),
      t('loanApproveMsg', { name: loanName(loan), amount: money(loan.amount ?? loan.principal) }),
      { confirmText: t('approve') }
    );
    if (!ok) return;
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
    actions.decide.mutate(
      { loan, decision: 'approved' },
      {
        onSuccess: () => toastApi.success(t('loanApproved')),
        onError: (e: any) => toastApi.error(e?.response?.data?.message || e?.message || t('loanActionFailed')),
      }
    );
  };

  const submitReject = () => {
    if (!rejectTarget) return;
    actions.decide.mutate(
      { loan: rejectTarget, decision: 'rejected', comment: rejectComment.trim() || undefined },
      {
        onSuccess: () => { toastApi.success(t('loanRejected')); setRejectTarget(null); setRejectComment(''); },
        onError: (e: any) => toastApi.error(e?.response?.data?.message || e?.message || t('loanActionFailed')),
      }
    );
  };

  const initiateDisburse = async (loan: any) => {
    const method = loan.disbursement_method || 'mpesa';
    const ok = await appConfirm(
      t('loanDisburseTitle'),
      method === 'mpesa'
        ? t('loanDisburseMsgMpesa', { name: loanName(loan), amount: money(loan.amount ?? loan.principal) })
        : t('loanDisburseMsgManual', { name: loanName(loan), amount: money(loan.amount ?? loan.principal) }),
      { confirmText: t('disburse'), danger: true }
    );
    if (!ok) return;
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
    actions.disburse.mutate(loanId(loan), {
      onSuccess: (res: any) => {
        const updated = res?.loan || res;
        const m = updated?.disbursement_method || method;
        if (updated?.status === 'disbursed' || updated?.status === 'active') {
          toastApi.success(t('loanDisbursed'));
        } else if (m === 'mpesa') {
          toastApi.success(t('loanDisburseSent'));
        } else {
          // Bank/cash — treasurer must confirm the payout manually.
          setPayoutTarget({ ...loan, ...updated, disbursement_method: m });
        }
      },
      onError: (e: any) => toastApi.error(e?.response?.data?.message || e?.message || t('loanActionFailed')),
    });
  };

  const confirmPayout = () => {
    if (!payoutTarget) return;
    actions.confirmDisbursement.mutate(
      { loanId: loanId(payoutTarget), disbursementMethod: payoutMethod, externalReference: payoutRef.trim() || undefined },
      {
        onSuccess: () => { toastApi.success(t('loanPayoutConfirmed')); setPayoutTarget(null); setPayoutRef(''); },
        onError: (e: any) => toastApi.error(e?.response?.data?.message || e?.message || t('loanActionFailed')),
      }
    );
  };

  const refreshing = healthQuery.isRefetching || portfolioQuery.isRefetching;
  const refetch = () => { healthQuery.refetch(); portfolioQuery.refetch(); };

  const pendingCount = Number(summary.awaiting_decision_count ?? awaiting.length);

  return (
    <DeskScreen
      title={t('memberLoanBook')}
      subtitle={t('loanBookSub')}
      refreshing={refreshing}
      onRefresh={refetch}
    >
      {/* Portfolio health strip */}
      {isOfficial && (
        <Card style={styles.healthCard}>
          <View style={styles.healthGrid}>
            <View style={styles.healthCell}>
              <Text style={styles.healthValue}>{money(summary.total_outstanding)}</Text>
              <Text style={styles.healthLabel}>{t('loanOutstanding')}</Text>
            </View>
            <View style={styles.healthCell}>
              <Text style={styles.healthValue}>{money(summary.total_disbursed)}</Text>
              <Text style={styles.healthLabel}>{t('loanStatDisbursed')}</Text>
            </View>
            <View style={styles.healthCell}>
              <Text style={[styles.healthValue, (summary.overdue || summary.defaulted) ? { color: colors.red } : null]}>
                {money((Number(summary.overdue || 0)) + (Number(summary.defaulted || 0)))}
              </Text>
              <Text style={styles.healthLabel}>{t('loanRiskExposure')}</Text>
            </View>
            <View style={styles.healthCell}>
              <Text style={styles.healthValue}>{summary.repayment_rate_percent ?? '—'}%</Text>
              <Text style={styles.healthLabel}>{t('loanRepayRate')}</Text>
            </View>
          </View>
          <View style={styles.healthMeta}>
            <Text style={styles.healthMetaText}>
              {t('loanInterestEarned', { amount: money(health.interest_earned ?? summary.interest_earned) })}
              {'  ·  '}
              {t('loanPar', { pct: health.portfolio_at_risk_percent ?? '—' })}
              {'  ·  '}
              {t('loanLdr', { pct: health.loan_to_deposit_ratio_percent ?? '—' })}
            </Text>
          </View>
        </Card>
      )}

      {/* Awaiting decision */}
      <View style={{ gap: 8 }}>
        <SectionLabel>{t('loanAwaitingSection', { count: pendingCount })}</SectionLabel>
        {awaiting.length === 0 ? (
          <EmptyNote text={t('loanNoPending')} />
        ) : (
          awaiting.map((loan) => (
            <Card key={loanId(loan)} style={{ gap: 8 }}>
              <View style={styles.loanTopRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.loanName}>{loanName(loan)}</Text>
                  <Text style={styles.loanSub} numberOfLines={2}>
                    {loan.purpose || t('loanFallback')}
                    {loan.repayment_period_months ? ` · ${t('loanMonths', { count: loan.repayment_period_months })}` : ''}
                    {loan.disbursement_method ? ` · ${loan.disbursement_method.toUpperCase()}` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={styles.loanAmount}>{money(loan.amount ?? loan.principal)}</Text>
                  <Pill label={t(loanStatusKey(loan.status))} tone={statusTone(loan.status)} />
                </View>
              </View>
              {loan.conflict_of_interest ? (
                <View style={styles.recusalNote}>
                  <Ionicons name="alert-circle-outline" size={13} color={colors.orange} />
                  <Text style={styles.recusalText}>{t('loanConflictNote')}</Text>
                </View>
              ) : null}
              <View style={styles.loanActions}>
                <ActionButton label={t('review')} tone="ghost" icon="document-text-outline" onPress={() => setReviewLoanId(loanId(loan))} />
                {isOfficial && !isReadOnly && !isOwnLoan(loan) && (
                  <>
                    <ActionButton label={actions.decide.isPending ? '…' : t('approve')} tone="primary" icon="checkmark-circle-outline" onPress={() => approve(loan)} />
                    <ActionButton label={t('reject')} tone="danger" icon="close-circle-outline" onPress={() => { setRejectTarget(loan); setRejectComment(''); }} />
                  </>
                )}
                {isOwnLoan(loan) && <Text style={styles.recusalText}>{t('loanOwnApplication')}</Text>}
              </View>
            </Card>
          ))
        )}
      </View>

      {/* Loan book */}
      <View style={{ gap: 8 }}>
        <SectionLabel>{t('loanBookAll', { count: book.length })}</SectionLabel>
        {book.length === 0 ? (
          <EmptyNote text={t('loanNoLoans')} />
        ) : (
          book.map((loan) => {
            const disbMethod = loan.disbursement_method || 'mpesa';
            const disbStatus = loan.disbursement?.status;
            const outstanding = loan.outstanding ?? loan.outstanding_amount;
            const showDisburse = canDisburse && !isReadOnly && String(loan.status) === 'approved' && !isOwnLoan(loan);
            const showManualConfirm = canDisburse && !isReadOnly && String(loan.status) === 'disbursement_pending' && disbMethod !== 'mpesa';
            const showMpesaPending = String(loan.status) === 'disbursement_pending' && disbMethod === 'mpesa';
            return (
              <Card key={loanId(loan)} style={{ gap: 8 }}>
                <View style={styles.loanTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.loanName}>{loanName(loan)}</Text>
                    <Text style={styles.loanSub} numberOfLines={2}>
                      {loan.reference ? `${loan.reference} · ` : ''}
                      {loan.purpose || t('loanFallback')}
                      {loan.repayment_period_months ? ` · ${t('loanMonths', { count: loan.repayment_period_months })}` : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={styles.loanAmount}>{money(loan.amount ?? loan.principal)}</Text>
                    <Pill label={t(loanStatusKey(loan.status))} tone={statusTone(loan.status)} />
                  </View>
                </View>
                <View style={styles.loanMetaRow}>
                  {outstanding != null && OPEN_STATUSES.includes(String(loan.status)) ? (
                    <Text style={styles.loanMeta}>{t('loanOutstandingLabel', { amount: money(outstanding) })}</Text>
                  ) : null}
                  {Number(loan.days_late) > 0 ? (
                    <Text style={[styles.loanMeta, { color: colors.red }]}>{t('loanDaysLate', { count: loan.days_late })}</Text>
                  ) : null}
                  {disbStatus === 'processing' || disbStatus === 'pending' ? (
                    <Text style={styles.loanMeta}>{t('loanDisbProcessing')}</Text>
                  ) : null}
                  {loan.rejected_at ? <Text style={styles.loanMeta}>{t('loanRejectedOn', { date: fmtDate(loan.rejected_at) })}</Text> : null}
                </View>
                <View style={styles.loanActions}>
                  <ActionButton label={t('review')} tone="ghost" icon="document-text-outline" onPress={() => setReviewLoanId(loanId(loan))} />
                  {showDisburse && (
                    <ActionButton
                      label={actions.disburse.isPending ? '…' : t('disburse')}
                      tone="primary"
                      icon="send-outline"
                      onPress={() => initiateDisburse(loan)}
                    />
                  )}
                  {showManualConfirm && (
                    <ActionButton
                      label={t('loanConfirmPayout')}
                      tone="primary"
                      icon="checkmark-done-outline"
                      onPress={() => { setPayoutTarget(loan); setPayoutMethod(disbMethod === 'cash' ? 'cash' : 'bank'); setPayoutRef(''); }}
                    />
                  )}
                  {showMpesaPending && <Pill label={t('loanAwaitingProvider')} tone="amber" />}
                </View>
              </Card>
            );
          })
        )}
      </View>

      {/* Review packet modal */}
      <ReviewModal loanId={reviewLoanId} onClose={() => setReviewLoanId(null)} />

      {/* Reject with optional comment */}
      <Modal visible={!!rejectTarget} transparent animationType="fade" onRequestClose={() => setRejectTarget(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setRejectTarget(null)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>{t('loanRejectTitle')}</Text>
            <Text style={styles.modalSub}>
              {t('loanRejectSub', { name: rejectTarget ? loanName(rejectTarget) : '', amount: money(rejectTarget?.amount ?? rejectTarget?.principal) })}
            </Text>
            <Field label={t('loanRejectReason')} value={rejectComment} onChangeText={setRejectComment} placeholder={t('loanRejectReasonPh')} multiline />
            <View style={styles.modalBtnRow}>
              <ActionButton label={t('cancel')} tone="ghost" onPress={() => setRejectTarget(null)} />
              <ActionButton label={actions.decide.isPending ? '…' : t('reject')} tone="danger" onPress={submitReject} disabled={actions.decide.isPending} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Manual payout confirmation (bank/cash) */}
      <Modal visible={!!payoutTarget} transparent animationType="fade" onRequestClose={() => setPayoutTarget(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPayoutTarget(null)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>{t('loanConfirmPayoutTitle')}</Text>
            <Text style={styles.modalSub}>
              {t('loanConfirmPayoutSub', { name: payoutTarget ? loanName(payoutTarget) : '', amount: money(payoutTarget?.amount ?? payoutTarget?.principal) })}
            </Text>
            <View style={styles.methodRow}>
              {(['bank', 'cash'] as const).map((m) => (
                <Pressable
                  key={m}
                  style={[styles.methodChip, payoutMethod === m && styles.methodChipOn]}
                  onPress={() => { try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {} setPayoutMethod(m); }}
                >
                  <Text style={[styles.methodChipText, payoutMethod === m && { color: '#fff' }]}>{m === 'bank' ? t('loanMethod_bank') : t('loanMethod_cash')}</Text>
                </Pressable>
              ))}
            </View>
            <Field label={t('loanPayoutRef')} value={payoutRef} onChangeText={setPayoutRef} placeholder={t('loanPayoutRefPh')} />
            <View style={styles.modalBtnRow}>
              <ActionButton label={t('cancel')} tone="ghost" onPress={() => setPayoutTarget(null)} />
              <ActionButton label={actions.confirmDisbursement.isPending ? '…' : t('confirm')} tone="primary" onPress={confirmPayout} disabled={actions.confirmDisbursement.isPending} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </DeskScreen>
  );
}

function ReviewModal({ loanId, onClose }: { loanId: string | null; onClose: () => void }) {
  const { t } = useI18n();
  const reviewQuery = useLoanReviewPacket(loanId);
  const packet = reviewQuery.data || {};
  const loan = packet.loan || {};
  const risk = packet.risk || loan.risk || {};
  const priorLoans: any[] = Array.isArray(packet.priorLoans) ? packet.priorLoans : [];
  const guarantors: any[] = Array.isArray(loan.guarantors) ? loan.guarantors : [];
  const approvals: any[] = Array.isArray(loan.approvals) ? loan.approvals : [];

  return (
    <Modal visible={!!loanId} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        <Pressable style={[styles.modalCard, { maxHeight: '85%' }]} onPress={() => {}}>
          <Text style={styles.modalTitle}>{t('loanReviewTitle')}</Text>
          {reviewQuery.isLoading ? (
            <Text style={styles.modalSub}>{t('loadingEllipsis')}</Text>
          ) : (
            <>
              <KvRow label={t('member')} value={loan.membership_id?.user_id?.name || '—'} />
              <KvRow label={t('amount')} value={money(loan.amount)} />
              <KvRow label={t('purpose')} value={loan.purpose || '—'} />
              <KvRow label={t('period')} value={loan.repayment_period_months ? t('loanMonths', { count: loan.repayment_period_months }) : '—'} />
              <KvRow label={t('method')} value={(loan.disbursement_method || '—').toUpperCase()} />
              {risk.score != null || risk.level ? (
                <KvRow label={t('loanRisk')} value={`${risk.score ?? '—'}${risk.level ? ` · ${risk.level === 'high' ? t('loanRiskHigh') : risk.level === 'medium' ? t('loanRiskMedium') : t('loanRiskLow')}` : ''}`} />
              ) : null}
              {guarantors.length > 0 && (
                <View style={{ gap: 4, marginTop: 6 }}>
                  <Text style={styles.modalSection}>{t('loanGuarantors')}</Text>
                  {guarantors.map((g: any, i: number) => (
                    <Text key={i} style={styles.modalLine}>
                      {g.membership_id?.user_id?.name || g.membership_id || '—'} · {g.guaranteed_amount ? money(g.guaranteed_amount) : ''} · {g.status || 'pending'}
                    </Text>
                  ))}
                </View>
              )}
              {approvals.length > 0 && (
                <View style={{ gap: 4, marginTop: 6 }}>
                  <Text style={styles.modalSection}>{t('loanApprovalsSoFar')}</Text>
                  {approvals.map((a: any, i: number) => (
                    <Text key={i} style={styles.modalLine}>
                      {a.role || a.membership_id || '—'} · {a.decision || a.status || '—'}{a.comment ? ` — ${a.comment}` : ''}
                    </Text>
                  ))}
                </View>
              )}
              {priorLoans.length > 0 && (
                <View style={{ gap: 4, marginTop: 6 }}>
                  <Text style={styles.modalSection}>{t('loanPriorLoans', { count: priorLoans.length })}</Text>
                  {priorLoans.slice(0, 5).map((l: any) => (
                    <Text key={l._id} style={styles.modalLine}>
                      {money(l.amount)} · {l.status} · {fmtDate(l.createdAt)}
                    </Text>
                  ))}
                </View>
              )}
            </>
          )}
          <View style={styles.modalBtnRow}>
            <ActionButton label={t('done')} tone="ghost" onPress={onClose} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  healthCard: { gap: 10 },
  healthGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  healthCell: { width: '50%', gap: 2, paddingVertical: 4 },
  healthValue: { fontSize: 17, fontWeight: '900', color: c.ink },
  healthLabel: { fontSize: 10, fontWeight: '700', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  healthMeta: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8 },
  healthMetaText: { fontSize: 11, color: c.muted },
  loanTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  loanName: { fontSize: 14, fontWeight: '800', color: c.ink },
  loanSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  loanAmount: { fontSize: 15, fontWeight: '900', color: c.ink },
  loanMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  loanMeta: { fontSize: 11, color: c.muted, fontWeight: '600' },
  loanActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  recusalNote: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: `${colors.orange}14`, borderRadius: 10, padding: 8 },
  recusalText: { fontSize: 11, color: colors.orange, fontWeight: '700', flex: 1 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 420, backgroundColor: c.white, borderRadius: 20, padding: 18, gap: 8 },
  modalTitle: { fontSize: 16, fontWeight: '900', color: c.ink },
  modalSub: { fontSize: 13, color: c.muted, marginBottom: 4 },
  modalSection: { fontSize: 11, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 4 },
  modalLine: { fontSize: 12, color: c.ink },
  modalBtnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  methodRow: { flexDirection: 'row', gap: 8 },
  methodChip: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper },
  methodChipOn: { backgroundColor: c.green, borderColor: c.green },
  methodChipText: { fontSize: 12, fontWeight: '800', color: c.ink },
}));
