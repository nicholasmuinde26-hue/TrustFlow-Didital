import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { StatusPill } from '../src/components/kit';
import { useI18n } from '../src/i18n/LanguageContext';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { ThemeTokens } from '../src/theme/tokens';
import { useMyExternalLoansSummary, useChamaExternalLoanReport } from '../src/features/externalLoans/hooks';
import { externalLoansApi } from '../src/features/externalLoans/api';
import { membersApi } from '../src/features/members/api';

type ActionType = 'apply' | 'pay' | 'restructure' | 'difficulty' | 'confirmReceipt' | 'inventoryCheck' | 'insurance' | 'contributionOffset' | 'contributionOffsetOff';

export default function ExternalLoansScreen() {
  const { t } = useI18n();
  const { activeWorkspace, isOfficial, role } = useWorkspace();
  const chamaId = activeWorkspace?._id || activeWorkspace?.id;
  const queryClient = useQueryClient();
  const summaryQuery = useMyExternalLoansSummary();
  const reportQuery = useChamaExternalLoanReport(isOfficial);
  const canApply = ['treasurer', 'chairperson'].includes((role || '').toLowerCase());
  const membersQuery = useQuery({ queryKey: ['external-loans', 'application-members', chamaId], enabled: Boolean(chamaId && canApply), queryFn: () => membersApi.getMembers(String(chamaId), 'chama') });
  const catalogQuery = useQuery({ queryKey: ['external-loans', 'application-catalog', chamaId], enabled: Boolean(chamaId && canApply), queryFn: () => externalLoansApi.getCatalog(String(chamaId)) });
  const activeMembers = (membersQuery.data || []).filter((member: any) => (member.status || 'active') === 'active');
  const catalog: any[] = Array.isArray(catalogQuery.data) ? catalogQuery.data : [];
  const [action, setAction] = useState<{ type: ActionType; loan: any } | null>(null);
  const [amount, setAmount] = useState('');
  const [applyAmount, setApplyAmount] = useState('');
  const [applyDuration, setApplyDuration] = useState('12');
  const [applyRate, setApplyRate] = useState('12');
  const [applyDescription, setApplyDescription] = useState('');
  const [applicationRows, setApplicationRows] = useState<any[]>([{ membershipId: '', disbursementType: 'cash', cashAmount: '', itemId: '', quantity: '1' }]);
  const [contributionOffsetCap, setContributionOffsetCap] = useState('');
  const [walletPin, setWalletPin] = useState('');
  const [duration, setDuration] = useState('12');
  const [reason, setReason] = useState('');
  const [serialNumbers, setSerialNumbers] = useState('');
  const [observedSerials, setObservedSerials] = useState('');
  const [observedConditions, setObservedConditions] = useState('');
  const [inspectionLocation, setInspectionLocation] = useState<'member' | 'chama' | 'recovered'>('member');
  const [inspectionNotes, setInspectionNotes] = useState('');
  const [insuranceProvider, setInsuranceProvider] = useState('');
  const [insurancePolicyNumber, setInsurancePolicyNumber] = useState('');
  const [insuranceCoverage, setInsuranceCoverage] = useState('');
  const [insuranceExpiresAt, setInsuranceExpiresAt] = useState('');
  const [actionError, setActionError] = useState('');
  const summary = summaryQuery.data || {};
  const totals = summary.totals || {};
  const loans: any[] = Array.isArray(summary.loans) ? summary.loans : [];
  const report = reportQuery.data || {};
  const reportSummary = report.summary || {};
  const itemAllocations: any[] = Array.isArray(report.memberAllocations)
    ? report.memberAllocations.filter((item: any) => item.disbursementType === 'item' && ['disbursed', 'defaulted'].includes(item.status))
    : [];

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['external-loans', 'member-summary', chamaId] });
    queryClient.invalidateQueries({ queryKey: ['external-loans', 'chama-report', chamaId] });
  };
  const buildApplicationPayload = () => {
    if (!applyDescription.trim() || !(Number(applyDuration) > 0) || !Number.isFinite(Number(applyRate)) || Number(applyRate) < 0 || Number(applyRate) > 100) throw new Error('Enter a valid term, rate, and funding purpose.');
    if (!applicationRows.length) throw new Error('Add at least one member allocation.');
    const itemTotals = new Map<string, number>();
    const seen = new Set<string>();
    let cashAmount = 0;
    for (const row of applicationRows) {
      if (!row.membershipId) throw new Error('Choose a member for every allocation.');
      if (row.disbursementType === 'cash') {
        const value = Number(row.cashAmount);
        if (!(value > 0)) throw new Error('Enter a positive cash amount for every cash allocation.');
        const key = `${row.membershipId}:cash`;
        if (seen.has(key)) throw new Error('A member can only have one cash allocation.');
        seen.add(key);
        cashAmount += value;
      } else {
        const itemId = String(row.itemId || '');
        const quantity = Number(row.quantity);
        const item = catalog.find((entry) => String(entry.listingId || entry.id) === itemId);
        if (!item || !Number.isInteger(quantity) || quantity < 1) throw new Error('Choose a catalog item and a whole-number quantity for every item allocation.');
        const key = `${row.membershipId}:item:${itemId}`;
        if (seen.has(key)) throw new Error('Combine duplicate allocations of the same item to one member.');
        seen.add(key);
        itemTotals.set(itemId, (itemTotals.get(itemId) || 0) + quantity);
      }
    }
    for (const [itemId, quantity] of itemTotals) {
      const item = catalog.find((entry) => String(entry.listingId || entry.id) === itemId);
      if (quantity > Number(item?.availableQuantity || 0)) throw new Error(`Requested quantity exceeds stock for ${item?.name || 'the selected item'}.`);
    }
    const hasCash = cashAmount > 0;
    const hasItems = itemTotals.size > 0;
    if (!hasCash && !hasItems) throw new Error('Add at least one cash amount or marketplace item.');
    const purpose = hasCash && hasItems ? 'mixed' : hasItems ? 'items' : 'cash';
    const payload: any = {
      purpose,
      durationMonths: Number(applyDuration),
      annualInterestRate: Number(applyRate),
      description: applyDescription.trim(),
      intendedAllocations: applicationRows.map((row) => ({
        membershipId: row.membershipId,
        disbursementType: row.disbursementType,
        ...(row.disbursementType === 'cash'
          ? { cashAmount: Number(row.cashAmount) }
          : { itemDetails: { itemId: row.itemId, quantity: Number(row.quantity) } }),
      })),
    };
    if (purpose === 'cash') payload.requestedAmount = cashAmount;
    if (purpose === 'mixed') payload.cashAmount = cashAmount;
    if (hasItems) payload.items = [...itemTotals].map(([listingId, quantity]) => ({ listingId, quantity }));
    return payload;
  };
  const updateApplicationRow = (index: number, key: string, value: string) => setApplicationRows((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, [key]: value } : row));
  const applicationTotal = applicationRows.reduce((sum, row) => sum + (row.disbursementType === 'cash'
    ? Number(row.cashAmount || 0)
    : Number(catalog.find((item) => String(item.listingId || item.id) === String(row.itemId))?.wholesalePrice || 0) * Number(row.quantity || 0)), 0);
  const mutation = useMutation({
    mutationFn: async () => {
      if (!action || !chamaId) throw new Error('No external loan selected');
      if (action.type === 'apply') return externalLoansApi.apply(chamaId, buildApplicationPayload());
      const id = String(action.loan._id);
      if (action.type === 'insurance') return externalLoansApi.updateInsurance(chamaId, id, { provider: insuranceProvider.trim(), policyNumber: insurancePolicyNumber.trim(), coverageAmount: Number(insuranceCoverage), expiresAt: insuranceExpiresAt.trim() });
      if (action.type === 'inventoryCheck') {
        const units = action.loan.itemDetails?.units || [{ serialNumber: action.loan.itemDetails?.serialNumber, condition: action.loan.itemDetails?.condition }];
        const serialValues = observedSerials.split(/[\n,]+/).map((value) => value.trim());
        const conditionValues = observedConditions.split(/[\n,]+/).map((value) => value.trim().toLowerCase());
        return externalLoansApi.recordInventoryCheck(chamaId, id, { units: units.map((unit: any, index: number) => {
          const observedSerialNumber = serialValues[index] || '';
          const present = Boolean(observedSerialNumber && observedSerialNumber.toLowerCase() !== 'missing');
          return { expectedSerialNumber: unit.serialNumber, observedSerialNumber: present ? observedSerialNumber : undefined, observedCondition: present ? conditionValues[index] : undefined, present, location: present ? inspectionLocation : 'unknown' };
        }), notes: inspectionNotes.trim() });
      }
      if (action.type === 'confirmReceipt') return externalLoansApi.confirmReceipt(chamaId, id, { serialNumbers: serialNumbers.split(/[\n,]+/).map((value) => value.trim()).filter(Boolean) });
      if (action.type === 'pay') return externalLoansApi.walletRepay(chamaId, id, { amount: Number(amount), walletPin });
      if (action.type === 'contributionOffset') return externalLoansApi.updateContributionOffsetAuthorization(chamaId, id, { enabled: true, maxPerContribution: Number(contributionOffsetCap) });
      if (action.type === 'contributionOffsetOff') return externalLoansApi.updateContributionOffsetAuthorization(chamaId, id, { enabled: false });
      if (action.type === 'restructure') return externalLoansApi.requestRestructuring(chamaId, id, { proposedDurationMonths: Number(duration), reason: reason.trim() });
      return externalLoansApi.requestDifficultySupport(chamaId, id, reason.trim());
    },
    onSuccess: (result: any) => {
      invalidate();
      if (action?.type === 'confirmReceipt' && result?.confirmed === false) {
        setActionError(t('externalLoanReceiptDisputed'));
        return;
      }
      setAction(null);
      setAmount(''); setApplyAmount(''); setApplyDuration('12'); setApplyRate('12'); setApplyDescription(''); setApplicationRows([{ membershipId: '', disbursementType: 'cash', cashAmount: '', itemId: '', quantity: '1' }]); setContributionOffsetCap(''); setWalletPin(''); setReason(''); setSerialNumbers(''); setObservedSerials(''); setObservedConditions(''); setInspectionLocation('member'); setInspectionNotes(''); setInsuranceProvider(''); setInsurancePolicyNumber(''); setInsuranceCoverage(''); setInsuranceExpiresAt(''); setActionError('');
    },
    onError: (error: any) => setActionError(error?.response?.data?.message || error?.message || t('externalLoanActionFailed')),
  });

  const activeCount = loans.filter((item) => ['disbursed', 'defaulted'].includes(item.status)).length;
  const openAction = (type: ActionType, loan: any) => {
    setAction({ type, loan });
    setActionError(''); setAmount(''); setApplyAmount(''); setApplyDuration('12'); setApplyRate('12'); setApplyDescription(''); setApplicationRows([{ membershipId: '', disbursementType: 'cash', cashAmount: '', itemId: '', quantity: '1' }]); setContributionOffsetCap(''); setWalletPin(''); setReason(''); setSerialNumbers(''); setObservedSerials(''); setObservedConditions(''); setInspectionLocation('member'); setInspectionNotes(''); setInsuranceProvider(''); setInsurancePolicyNumber(''); setInsuranceCoverage(''); setInsuranceExpiresAt(''); setDuration('12');
  };
  const submitAction = () => {
    setActionError('');
    if (action?.type === 'apply') {
      try { buildApplicationPayload(); } catch (error: any) { return setActionError(error?.message || 'Complete the application plan before submitting.'); }
    } else if (action?.type === 'pay') {
      if (!(Number(amount) > 0)) return setActionError(t('externalLoanEnterAmount'));
      if (!/^\d{4,6}$/.test(walletPin)) return setActionError(t('externalLoanEnterWalletPin'));
    } else if (action?.type === 'contributionOffset' || action?.type === 'contributionOffsetOff') {
      if (action.type === 'contributionOffset' && !(Number(contributionOffsetCap) > 0)) return setActionError(t('externalLoanOffsetCapError'));
    } else if (action?.type === 'confirmReceipt') {
      const entered = serialNumbers.split(/[\n,]+/).map((value) => value.trim()).filter(Boolean);
      if (entered.length !== Number(action.loan?.itemDetails?.quantity || 1)) return setActionError(t('externalLoanSerialCountError'));
    } else if (action?.type === 'insurance') {
      if (!insuranceProvider.trim() || !insurancePolicyNumber.trim() || !(Number(insuranceCoverage) > 0) || !insuranceExpiresAt.trim()) return setActionError(t('externalLoanInsuranceFieldsRequired'));
    } else if (action?.type === 'inventoryCheck') {
      const expectedCount = Number(action.loan?.itemDetails?.quantity || 1);
      const serialEntries = observedSerials.split(/[\n,]+/).map((value) => value.trim());
      const conditionEntries = observedConditions.split(/[\n,]+/).map((value) => value.trim().toLowerCase());
      if (serialEntries.length !== expectedCount || conditionEntries.length !== expectedCount || serialEntries.some((value) => !value)) return setActionError(t('externalLoanInspectionCountError'));
      if (serialEntries.some((value) => value.toLowerCase() === 'missing') && !inspectionNotes.trim()) return setActionError(t('externalLoanInspectionCountError'));
    } else {
      if (action?.type === 'restructure' && (!Number.isInteger(Number(duration)) || Number(duration) < 1 || Number(duration) > 60)) return setActionError(t('externalLoanDurationError'));
      if (!reason.trim()) return setActionError(t('externalLoanReasonRequired'));
    }
    mutation.mutate();
  };
  const closeModal = () => { if (mutation.isPending) return; setAction(null); setActionError(''); };

  return (
    <Screen>
      <ScreenHeader title={t('externalLoansTitle')} subtitle={t('externalLoansSubtitle')} assistant />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={summaryQuery.isRefetching} onRefresh={() => { void summaryQuery.refetch(); if (isOfficial) void reportQuery.refetch(); }} tintColor={colors.green} />}
      >
        {summaryQuery.isLoading ? <Card><LoadingSkeleton width="100%" height={150} /></Card> : summaryQuery.isError ? (
          <Card style={styles.errorCard}><Text style={styles.errorText}>{t('externalLoanLoadError')}</Text><PrimaryButton title={t('retry')} onPress={() => void summaryQuery.refetch()} /></Card>
        ) : (
          <>
            <View style={styles.hero}>
              <Text style={styles.heroEyebrow}>{t('externalLoanOutstanding')}</Text>
              <Text style={styles.heroAmount}>{formatKes(totals.outstanding)}</Text>
              <Text style={styles.heroMeta}>{t('externalLoanAllocationCount', { count: activeCount })}</Text>
            </View>

            <View style={styles.totalRow}>
              <Metric label={t('externalLoanReceived')} value={formatKes(totals.receivedPrincipal)} />
              <Metric label={t('externalLoanRepaid')} value={formatKes(totals.totalRepaid)} />
            </View>

            {isOfficial && !reportQuery.isError && reportSummary.requestCount !== undefined && (
              <Card style={styles.reportCard}>
                <Text style={styles.sectionTitle}>{t('externalLoanChamaReport')}</Text>
                <View style={styles.reportGrid}>
                  <Metric label={t('externalLoanChamaOutstanding')} value={formatKes(reportSummary.externalOutstanding)} />
                  <Metric label={t('externalLoanMemberOutstanding')} value={formatKes(reportSummary.memberOutstanding)} />
                  <Metric label={t('externalLoanDefaultedMembers')} value={String(reportSummary.defaultedMembers || 0)} />
                  <Metric label={t('externalLoanUninsuredItems')} value={String(reportSummary.uninsuredHighValueItems || 0)} />
                  <Metric label={t('externalLoanInsuranceExpiring')} value={String(reportSummary.insuranceExpiringSoon || 0)} />
                  <Metric label={t('externalLoanInventoryChecksOverdue')} value={String(reportSummary.inventoryChecksOverdue || 0)} />
                  <Metric label={t('externalLoanInventoryDiscrepancies')} value={String(reportSummary.inventoryDiscrepancies || 0)} />
                  {report.riskAssessment && <Metric label={t('externalLoanRisk')} value={`${report.riskAssessment.riskCategory} · ${report.riskAssessment.score}/100`} />}
                </View>
              </Card>
            )}

            {isOfficial && itemAllocations.length > 0 && <>
              <Text style={styles.sectionTitle}>{t('externalLoanInventoryControls')}</Text>
              {itemAllocations.map((item) => {
                const memberName = item.membershipId?.user_id?.name || t('member');
                const insurance = item.itemDetails?.insurance;
                const hasUnits = (item.itemDetails?.units || []).length === Number(item.itemDetails?.quantity || 1) || Boolean(item.itemDetails?.serialNumber);
                return (
                  <Card key={`inventory-${item._id}`} style={styles.loanCard}>
                    <View style={styles.loanTop}>
                      <View style={styles.loanIcon}><Ionicons name="cube-outline" size={20} color={colors.green} /></View>
                      <View style={styles.loanHeading}>
                        <Text style={styles.loanTitle} numberOfLines={1}>{item.itemDetails?.itemName || t('externalLoanAllocation')}</Text>
                        <Text style={styles.loanSub}>{memberName} · {Number(item.itemDetails?.quantity || 1)} {t('externalLoanItemUnits')}</Text>
                      </View>
                    </View>
                    <Text style={styles.pendingNote}>{insurance?.policyNumber ? t('externalLoanInsuranceOnFile', { provider: insurance.provider, expiry: new Date(insurance.expiresAt).toLocaleDateString() }) : t('externalLoanInsuranceMissing')}</Text>
                    <Text style={styles.pendingNote}>{item.inventoryControl?.lastCheckedAt ? t('externalLoanLastChecked', { date: new Date(item.inventoryControl.lastCheckedAt).toLocaleDateString(), status: item.inventoryControl.lastCheckStatus }) : t('externalLoanNeverChecked')}</Text>
                    {hasUnits ? <View style={styles.actions}>
                      <Pressable accessibilityRole="button" style={styles.secondaryAction} onPress={() => openAction('inventoryCheck', item)}><Text style={styles.secondaryActionText}>{t('externalLoanRecordInventoryCheck')}</Text></Pressable>
                      <Pressable accessibilityRole="button" style={styles.secondaryAction} onPress={() => openAction('insurance', item)}><Text style={styles.secondaryActionText}>{t('externalLoanUpdateInsurance')}</Text></Pressable>
                    </View> : <Text style={styles.pendingNote}>{t('externalLoanReceiptTrackingMissing')}</Text>}
                  </Card>
                );
              })}
            </>}

            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>{t('externalLoanMyAllocations')}</Text>
              {reportQuery.isLoading && isOfficial ? <ActivityIndicator color={colors.green} size="small" /> : null}
            </View>
            {['treasurer', 'chairperson'].includes((role || '').toLowerCase()) && (
              <Card style={styles.applyCard}>
                <View style={styles.applyHead}><Ionicons name="business-outline" size={22} color={colors.green} /><Text style={styles.offsetTitle}>{t('externalLoansTitle')}</Text></View>
                <Text style={styles.pendingNote}>{t('externalFundingDeskSub')}</Text>
                <Pressable accessibilityRole="button" style={styles.applyButton} onPress={() => openAction('apply', null)}><Text style={styles.applyButtonText}>New VeriCircle funding request</Text><Ionicons name="arrow-forward" size={17} color={colors.white} /></Pressable>
              </Card>
            )}
            {loans.length === 0 ? (
              <EmptyState icon="layers-outline" title={t('externalLoanNoneTitle')} description={t('externalLoanNoneDesc')} />
            ) : loans.map((loan) => {
              const open = ['disbursed', 'defaulted'].includes(loan.status);
              const nextItems = (loan.repaymentSchedule || []).filter((item: any) => Number(item.amountPaid) < Number(item.amountDue)).slice(0, 3);
              const title = loan.disbursementType === 'item' ? loan.itemDetails?.itemName : t('externalLoanCashAllocation');
              return (
                <Card key={loan._id} style={styles.loanCard}>
                  <View style={styles.loanTop}>
                    <View style={styles.loanIcon}><Ionicons name={loan.disbursementType === 'item' ? 'cube-outline' : 'cash-outline'} size={20} color={colors.green} /></View>
                    <View style={styles.loanHeading}>
                      <Text style={styles.loanTitle} numberOfLines={1}>{title || t('externalLoanAllocation')}</Text>
                      <Text style={styles.loanSub}>{formatKes(loan.repaymentObligation?.principal)} · {t('externalLoanObligation')}</Text>
                    </View>
                    <StatusPill label={loan.status === 'defaulted' ? t('externalLoanDefaulted') : loan.status === 'repaid' ? t('statusRepaid') : t('statusActive')} tone={loan.status === 'defaulted' ? 'red' : loan.status === 'repaid' ? 'green' : 'teal'} />
                  </View>
                  <View style={styles.balanceRow}>
                    <View><Text style={styles.mutedLabel}>{t('externalLoanRemaining')}</Text><Text style={styles.balanceValue}>{formatKes(loan.outstandingBalance)}</Text></View>
                    {loan.difficulty?.flagged ? <View style={styles.difficultyPill}><Text style={styles.difficultyText}>{t('externalLoanDifficulty')}</Text></View> : null}
                  </View>
                  {nextItems.length > 0 && <View style={styles.scheduleBox}>
                    <Text style={styles.scheduleTitle}>{t('externalLoanSchedule')}</Text>
                    {nextItems.map((item: any, index: number) => (
                      <View key={`${loan._id}-installment-${item.installmentNumber || index}`} style={styles.installmentRow}>
                        <Text style={styles.installmentDate}>{new Date(item.dueDate).toLocaleDateString()}</Text>
                        <Text style={styles.installmentAmount}>{formatKes(Number(item.amountDue) - Number(item.amountPaid))}</Text>
                      </View>
                    ))}
                  </View>}
                  {loan.collateralPledged?.type || loan.collateralPledged?.description ? (
                    <Text style={styles.collateral}>{t('externalLoanCollateral')}: {loan.collateralPledged.type || loan.collateralPledged.description}</Text>
                  ) : null}
                  {loan.disbursementType === 'item' && loan.status !== 'approved' ? <>
                    {loan.receiptConfirmation?.status === 'confirmed' ? (
                      <Text style={styles.receiptConfirmed}>{t('externalLoanReceiptConfirmed')}</Text>
                    ) : ((loan.itemDetails?.units || []).length === Number(loan.itemDetails?.quantity || 1) || Boolean(loan.itemDetails?.serialNumber)) ? (
                      <Pressable accessibilityRole="button" style={styles.secondaryAction} onPress={() => openAction('confirmReceipt', loan)}>
                        <Text style={styles.secondaryActionText}>{loan.receiptConfirmation?.status === 'disputed' ? t('externalLoanReceiptRetry') : t('externalLoanConfirmReceipt')}</Text>
                      </Pressable>
                    ) : (
                      <Text style={styles.pendingNote}>{t('externalLoanReceiptTrackingMissing')}</Text>
                    )}
                    {loan.receiptConfirmation?.status === 'disputed' ? <Text style={styles.errorText}>{t('externalLoanReceiptDisputed')}</Text> : null}
                  </> : null}
                  {open && <View style={styles.offsetBox}>
                    <Text style={styles.offsetTitle}>{t('externalLoanOffsetTitle')}</Text>
                    <Text style={styles.pendingNote}>{t('externalLoanOffsetDescription')}</Text>
                    {loan.contributionOffsetAuthorization?.enabled ? <Text style={styles.pendingNote}>{t('externalLoanOffsetEnabled', { amount: formatKes(loan.contributionOffsetAuthorization.maxPerContribution) })}</Text> : null}
                    <Pressable accessibilityRole="button" style={styles.secondaryAction} onPress={() => openAction(loan.contributionOffsetAuthorization?.enabled ? 'contributionOffsetOff' : 'contributionOffset', loan)}>
                      <Text style={styles.secondaryActionText}>{t(loan.contributionOffsetAuthorization?.enabled ? 'externalLoanOffsetDisable' : 'externalLoanOffsetEnable')}</Text>
                    </Pressable>
                  </View>}
                  {open && <View style={styles.actions}>
                    <Pressable accessibilityRole="button" style={styles.primaryAction} onPress={() => openAction('pay', loan)}><Text style={styles.primaryActionText}>{t('externalLoanPay')}</Text></Pressable>
                    <Pressable accessibilityRole="button" style={styles.secondaryAction} onPress={() => openAction('restructure', loan)}><Text style={styles.secondaryActionText}>{t('externalLoanRestructure')}</Text></Pressable>
                    <Pressable accessibilityRole="button" style={styles.iconAction} accessibilityLabel={t('externalLoanAskSupport')} onPress={() => openAction('difficulty', loan)}><Ionicons name="help-circle-outline" size={21} color={colors.green} /></Pressable>
                  </View>}
                  {loan.restructuringRequests?.some((request: any) => request.status === 'pending') ? <Text style={styles.pendingNote}>{t('externalLoanRestructurePending')}</Text> : null}
                </Card>
              );
            })}
          </>
        )}
      </ScrollView>

      <Modal visible={Boolean(action)} transparent animationType="slide" onRequestClose={closeModal}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>{action?.type === 'apply' ? 'Apply for VeriCircle funding' : action?.type === 'insurance' ? t('externalLoanInsuranceTitle') : action?.type === 'inventoryCheck' ? t('externalLoanInventoryCheckTitle') : action?.type === 'confirmReceipt' ? t('externalLoanReceiptTitle') : action?.type === 'pay' ? t('externalLoanPayTitle') : action?.type === 'restructure' ? t('externalLoanRestructureTitle') : action?.type?.startsWith('contributionOffset') ? t('externalLoanOffsetTitle') : t('externalLoanSupportTitle')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('cancel')} onPress={closeModal} disabled={mutation.isPending}><Ionicons name="close" size={22} color={colors.muted} /></Pressable>
            </View>
            {action?.type === 'apply' ? <>
              <Text style={styles.modalHint}>Plan each recipient separately. Some members can receive cash while others receive marketplace items in this one application.</Text>
              <ScrollView style={styles.applicationForm} contentContainerStyle={styles.applicationFormContent} keyboardShouldPersistTaps="handled">
                {membersQuery.isLoading ? <ActivityIndicator color={colors.green} /> : !activeMembers.length ? <Text style={styles.errorText}>No active chama members are available for allocation.</Text> : null}
                {catalogQuery.isLoading ? <ActivityIndicator color={colors.green} /> : !catalog.length ? <Text style={styles.pendingNote}>No eligible marketplace stock is available. Cash allocations are still available.</Text> : null}
                {applicationRows.map((row, index) => (
                  <View key={`application-allocation-${index}`} style={styles.applicationAllocation}>
                    <View style={styles.applicationRowTitle}><Text style={styles.offsetTitle}>Recipient {index + 1}</Text><Pressable accessibilityRole="button" onPress={() => setApplicationRows((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}><Text style={styles.removeAllocation}>Remove</Text></Pressable></View>
                    <Text style={styles.metricLabel}>Member</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choiceRow}>
                      {activeMembers.map((member: any) => {
                        const memberId = String(member._id || member.id);
                        const memberName = member.user_id?.name || member.user?.name || member.name || `Member ${memberId.slice(-6)}`;
                        const selected = row.membershipId === memberId;
                        return <Pressable key={memberId} accessibilityRole="button" style={[styles.choiceChip, selected && styles.choiceChipActive]} onPress={() => updateApplicationRow(index, 'membershipId', memberId)}><Text style={[styles.choiceChipText, selected && styles.choiceChipTextActive]}>{memberName}</Text></Pressable>;
                      })}
                    </ScrollView>
                    <Text style={styles.metricLabel}>What should this member receive?</Text>
                    <View style={styles.choiceRow}>
                      {(['cash', 'item'] as const).map((type) => <Pressable key={type} accessibilityRole="button" style={[styles.choiceChip, row.disbursementType === type && styles.choiceChipActive]} onPress={() => updateApplicationRow(index, 'disbursementType', type)}><Text style={[styles.choiceChipText, row.disbursementType === type && styles.choiceChipTextActive]}>{type === 'cash' ? 'Cash' : 'Marketplace item'}</Text></Pressable>)}
                    </View>
                    {row.disbursementType === 'cash' ? <TextInput style={styles.input} value={row.cashAmount} onChangeText={(value) => updateApplicationRow(index, 'cashAmount', value)} keyboardType="decimal-pad" placeholder="Cash amount (KES)" placeholderTextColor={colors.muted} /> : <>
                      <Text style={styles.metricLabel}>Item and catalog price</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choiceRow}>
                        {catalog.map((item: any) => {
                          const itemId = String(item.listingId || item.id);
                          const selected = row.itemId === itemId;
                          return <Pressable key={itemId} accessibilityRole="button" style={[styles.itemChoice, selected && styles.choiceChipActive]} onPress={() => updateApplicationRow(index, 'itemId', itemId)}><Text style={[styles.choiceChipText, selected && styles.choiceChipTextActive]}>{item.name || item.title}</Text><Text style={styles.itemChoiceMeta}>{formatKes(Number(item.wholesalePrice || 0))} each · {item.availableQuantity || 0} available</Text></Pressable>;
                        })}
                      </ScrollView>
                      <TextInput style={styles.input} value={row.quantity} onChangeText={(value) => updateApplicationRow(index, 'quantity', value)} keyboardType="number-pad" placeholder="Quantity" placeholderTextColor={colors.muted} />
                    </>}
                  </View>
                ))}
                <Pressable accessibilityRole="button" style={styles.secondaryAction} onPress={() => setApplicationRows((rows) => [...rows, { membershipId: '', disbursementType: 'cash', cashAmount: '', itemId: '', quantity: '1' }])}><Text style={styles.secondaryActionText}>+ Add another member allocation</Text></Pressable>
                <View style={styles.applicationTotal}><Text style={styles.offsetTitle}>Total funding requested</Text><Text style={styles.applicationTotalValue}>{formatKes(applicationTotal)}</Text></View>
                <TextInput style={styles.input} value={applyDuration} onChangeText={setApplyDuration} keyboardType="number-pad" placeholder="Repayment term (months)" placeholderTextColor={colors.muted} />
                <TextInput style={styles.input} value={applyRate} onChangeText={setApplyRate} keyboardType="decimal-pad" placeholder="Annual interest (%)" placeholderTextColor={colors.muted} />
                <TextInput style={[styles.input, styles.multiline]} value={applyDescription} onChangeText={setApplyDescription} multiline placeholder="Purpose and repayment plan" placeholderTextColor={colors.muted} />
              </ScrollView>
            </> : action?.type === 'insurance' ? <>
              <Text style={styles.modalHint}>{t('externalLoanInsuranceHint', { amount: formatKes(action.loan?.repaymentObligation?.principal) })}</Text>
              <TextInput style={styles.input} value={insuranceProvider} onChangeText={setInsuranceProvider} placeholder={t('externalLoanInsuranceProvider')} placeholderTextColor={colors.muted} />
              <TextInput style={styles.input} value={insurancePolicyNumber} onChangeText={setInsurancePolicyNumber} placeholder={t('externalLoanInsurancePolicyNumber')} placeholderTextColor={colors.muted} />
              <TextInput style={styles.input} value={insuranceCoverage} onChangeText={setInsuranceCoverage} keyboardType="decimal-pad" placeholder={t('externalLoanInsuranceCoverage')} placeholderTextColor={colors.muted} />
              <TextInput style={styles.input} value={insuranceExpiresAt} onChangeText={setInsuranceExpiresAt} placeholder={t('externalLoanInsuranceExpiry')} placeholderTextColor={colors.muted} />
            </> : action?.type === 'inventoryCheck' ? <>
              <Text style={styles.modalHint}>{t('externalLoanInventoryCheckHint', { serials: (action.loan?.itemDetails?.units || []).map((unit: any) => unit.serialNumber).join(', ') || action.loan?.itemDetails?.serialNumber || '' })}</Text>
              <Text style={styles.metricLabel}>Where were the found items located?</Text>
              <View style={styles.choiceRow}>{(['member', 'chama', 'recovered'] as const).map((location) => <Pressable key={location} accessibilityRole="button" style={[styles.choiceChip, inspectionLocation === location && styles.choiceChipActive]} onPress={() => setInspectionLocation(location)}><Text style={[styles.choiceChipText, inspectionLocation === location && styles.choiceChipTextActive]}>{location === 'member' ? 'Member' : location === 'chama' ? 'Chama' : 'Recovered'}</Text></Pressable>)}</View>
              <TextInput style={[styles.input, styles.multiline]} value={observedSerials} onChangeText={setObservedSerials} multiline autoCapitalize="characters" placeholder={t('externalLoanObservedSerials')} placeholderTextColor={colors.muted} />
              <TextInput style={styles.input} value={observedConditions} onChangeText={setObservedConditions} placeholder={t('externalLoanObservedConditions')} placeholderTextColor={colors.muted} />
              <TextInput style={[styles.input, styles.multiline]} value={inspectionNotes} onChangeText={setInspectionNotes} multiline placeholder={t('externalLoanInspectionNotes')} placeholderTextColor={colors.muted} />
            </> : action?.type === 'confirmReceipt' ? <>
              <Text style={styles.modalHint}>{t('externalLoanReceiptHint')}</Text>
              <TextInput style={[styles.input, styles.multiline]} value={serialNumbers} onChangeText={setSerialNumbers} multiline autoCapitalize="characters" placeholder={t('externalLoanSerialPlaceholder')} placeholderTextColor={colors.muted} />
            </> : action?.type === 'pay' ? <>
              <Text style={styles.modalHint}>{t('externalLoanBalanceHint', { amount: formatKes(action.loan?.outstandingBalance) })}</Text>
              <TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={t('externalLoanAmountPlaceholder')} placeholderTextColor={colors.muted} />
              <TextInput style={styles.input} value={walletPin} onChangeText={setWalletPin} keyboardType="number-pad" secureTextEntry maxLength={6} placeholder={t('externalLoanWalletPinPlaceholder')} placeholderTextColor={colors.muted} />
            </> : action?.type === 'contributionOffset' || action?.type === 'contributionOffsetOff' ? <>
              <Text style={styles.modalHint}>{t('externalLoanOffsetDescription')}</Text>
              {action.type === 'contributionOffset' ? <TextInput style={styles.input} value={contributionOffsetCap} onChangeText={setContributionOffsetCap} keyboardType="decimal-pad" placeholder={t('externalLoanOffsetCap')} placeholderTextColor={colors.muted} /> : null}
            </> : action?.type === 'restructure' ? <>
              <Text style={styles.modalHint}>{t('externalLoanRestructureHint')}</Text>
              <TextInput style={styles.input} value={duration} onChangeText={setDuration} keyboardType="number-pad" placeholder={t('externalLoanDurationPlaceholder')} placeholderTextColor={colors.muted} />
              <TextInput style={[styles.input, styles.multiline]} value={reason} onChangeText={setReason} multiline placeholder={t('externalLoanReasonPlaceholder')} placeholderTextColor={colors.muted} />
            </> : <>
              <Text style={styles.modalHint}>{t('externalLoanSupportHint')}</Text>
              <TextInput style={[styles.input, styles.multiline]} value={reason} onChangeText={setReason} multiline placeholder={t('externalLoanReasonPlaceholder')} placeholderTextColor={colors.muted} />
            </>}
            {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}
            <PrimaryButton title={action?.type === 'apply' ? 'Submit request' : action?.type === 'insurance' ? t('externalLoanSaveInsurance') : action?.type === 'inventoryCheck' ? t('externalLoanSaveInventoryCheck') : action?.type === 'confirmReceipt' ? t('externalLoanConfirmReceipt') : action?.type === 'pay' ? t('externalLoanConfirmPay') : action?.type === 'restructure' ? t('externalLoanSendRequest') : action?.type?.startsWith('contributionOffset') ? action.type === 'contributionOffset' ? t('externalLoanOffsetAuthorize') : t('externalLoanOffsetRevoke') : t('externalLoanSendSupport')} onPress={submitAction} loading={mutation.isPending} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue} numberOfLines={1}>{value}</Text></View>;
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 36 },
  hero: { borderRadius: 22, padding: 20, backgroundColor: c.green, gap: 6 },
  heroEyebrow: { color: c.paper, opacity: 0.82, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  heroAmount: { color: c.paper, fontSize: 30, fontWeight: '900' },
  heroMeta: { color: c.paper, opacity: 0.9, fontSize: 13, fontWeight: '600' },
  totalRow: { flexDirection: 'row', gap: 10 },
  metric: { flex: 1, gap: 4 },
  metricLabel: { color: c.muted, fontSize: 11, fontWeight: '700' },
  metricValue: { color: c.ink, fontSize: 15, fontWeight: '800' },
  reportCard: { gap: 12 },
  applyCard: { gap: 9, borderColor: c.green, borderWidth: 1 },
  applyHead: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  applyButton: { minHeight: 44, borderRadius: 12, backgroundColor: c.green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  applyButtonText: { color: c.white, fontSize: 13, fontWeight: '800' },
  reportGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  sectionTitle: { color: c.ink, fontSize: 16, fontWeight: '900' },
  loanCard: { gap: 13 },
  offsetBox: { gap: 8, borderRadius: 14, padding: 12, backgroundColor: c.paper },
  offsetTitle: { color: c.ink, fontSize: 13, fontWeight: '800' },
  loanTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  loanIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center' },
  loanHeading: { flex: 1, gap: 3 },
  loanTitle: { color: c.ink, fontSize: 15, fontWeight: '800' },
  loanSub: { color: c.muted, fontSize: 12, fontWeight: '600' },
  balanceRow: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mutedLabel: { color: c.muted, fontSize: 11, fontWeight: '700' },
  balanceValue: { color: c.ink, fontSize: 20, fontWeight: '900', marginTop: 2 },
  difficultyPill: { backgroundColor: '#FFF0DB', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99 },
  difficultyText: { color: '#A65308', fontSize: 11, fontWeight: '800' },
  scheduleBox: { backgroundColor: c.paper, borderRadius: 13, padding: 11, gap: 8 },
  scheduleTitle: { color: c.muted, fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  installmentRow: { flexDirection: 'row', justifyContent: 'space-between' },
  installmentDate: { color: c.ink, fontSize: 12, fontWeight: '600' },
  installmentAmount: { color: c.ink, fontSize: 12, fontWeight: '800' },
  collateral: { color: c.muted, fontSize: 12 },
  receiptConfirmed: { color: c.green, fontSize: 12, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  primaryAction: { flex: 1, backgroundColor: c.green, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  primaryActionText: { color: c.paper, fontSize: 13, fontWeight: '800' },
  secondaryAction: { flex: 1, minHeight: 42, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  secondaryActionText: { color: c.ink, fontSize: 12, fontWeight: '800' },
  iconAction: { width: 42, height: 42, borderRadius: 12, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center' },
  pendingNote: { color: c.muted, fontSize: 12 },
  errorCard: { gap: 12 },
  errorText: { color: c.danger, fontSize: 13, fontWeight: '700' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.42)' },
  modalCard: { maxHeight: '94%', backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 30, gap: 12 },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { color: c.ink, fontSize: 19, fontWeight: '900' },
  modalHint: { color: c.muted, fontSize: 13, lineHeight: 19 },
  applicationForm: { flexShrink: 1 },
  applicationFormContent: { gap: 12, paddingBottom: 8 },
  applicationAllocation: { gap: 8, borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 12 },
  applicationRowTitle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  removeAllocation: { color: c.danger, fontSize: 12, fontWeight: '700' },
  choiceRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  choiceChip: { borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: c.white },
  choiceChipActive: { borderColor: c.green, backgroundColor: c.mint },
  choiceChipText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  choiceChipTextActive: { color: c.green, fontWeight: '900' },
  itemChoice: { minWidth: 170, borderWidth: 1, borderColor: c.line, borderRadius: 12, padding: 10, gap: 4 },
  itemChoiceMeta: { color: c.muted, fontSize: 10 },
  applicationTotal: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: 12, padding: 12, backgroundColor: c.paper },
  applicationTotalValue: { color: c.green, fontSize: 17, fontWeight: '900' },
  input: { minHeight: 50, borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 14, color: c.ink, fontSize: 15, backgroundColor: c.paper },
  multiline: { minHeight: 90, textAlignVertical: 'top', paddingTop: 12 },
}));
