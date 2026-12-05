import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import EmptyState from '../src/components/EmptyState';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import { Card, colors, Field, Label, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { useAdjustments, useFinancialAccounts, useFinanceOpsActions } from '../src/features/finance/hooks';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { appAlert, toastApi } from '../src/components/DialogHost';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  pending: { bg: '#FFF4E0', fg: '#B45309' },
  pending_approval: { bg: '#FFF4E0', fg: '#B45309' },
  approved: { bg: '#E7F6EC', fg: '#15803D' },
  rejected: { bg: '#FDECEC', fg: '#B91C1C' },
  cancelled: { bg: '#F1F5F9', fg: '#64748B' },
  posted: { bg: '#E0F2FE', fg: '#0369A1' },
};

function adjStatus(a: any): string {
  return String(a?.status || a?.approval_status || 'pending').toLowerCase();
}

export default function AdjustmentsScreen() {
  const { t } = useI18n();
  const { isOfficial } = useWorkspace();
  const { data, isLoading, isRefetching, refetch, isError } = useAdjustments();
  const accountsQuery = useFinancialAccounts();
  const actions = useFinanceOpsActions();
  const [modalOpen, setModalOpen] = useState(false);
  const [debitId, setDebitId] = useState<string | null>(null);
  const [creditId, setCreditId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');

  const adjustments = Array.isArray(data) ? data : [];
  const accounts = useMemo(() => (Array.isArray(accountsQuery.data) ? accountsQuery.data : []), [accountsQuery.data]);

  const submit = async () => {
    if (!debitId || !creditId) return appAlert(t('adjPickAccounts'), t('adjPickAccountsSub'));
    if (debitId === creditId) return appAlert(t('adjSameAccount'), t('adjSameAccountSub'));
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return appAlert(t('rcInvalidAmount'), t('rcInvalidAmountSub'));
    if (!reason.trim()) return appAlert(t('adjReasonRequired'), t('adjReasonRequiredSub'));
    try {
      await actions.requestAdjustment.mutateAsync({
        debitAccountId: debitId,
        creditAccountId: creditId,
        amount: value,
        reason: reason.trim(),
        reference: reference.trim() || undefined,
      });
      toastApi.success(t('adjRequested'));
      setModalOpen(false);
      setDebitId(null); setCreditId(null); setAmount(''); setReason(''); setReference('');
    } catch (e: any) {
      appAlert(t('adjFailed'), e?.response?.data?.message || e?.message || t('tryAgain'));
    }
  };

  const decide = (a: any, decision: 'approve' | 'reject') => {
    appAlert(t(decision === 'approve' ? 'adjApproveTitle' : 'adjRejectTitle'), a?.reason || '', [
      { text: t('cancelLabel'), style: 'cancel' },
      {
        text: decision === 'approve' ? t('approveLabel') : t('rejectLabel'),
        style: decision === 'approve' ? 'default' : 'destructive',
        onPress: () =>
          void actions.decideAdjustment
            .mutateAsync({ id: String(a._id), decision, comment: '' })
            .then(() => toastApi.success(t(decision === 'approve' ? 'adjApproved' : 'adjRejected')))
            .catch((e: any) => appAlert(t('adjFailed'), e?.response?.data?.message || e?.message || t('tryAgain'))),
      },
    ]);
  };

  const cancel = (a: any) => {
    void actions.cancelAdjustment
      .mutateAsync({ id: String(a._id), reason: '' })
      .then(() => toastApi.success(t('adjCancelled')))
      .catch((e: any) => appAlert(t('adjFailed'), e?.response?.data?.message || e?.message || t('tryAgain')));
  };

  return (
    <Screen>
      <ScreenHeader title={t('adjustments')} subtitle={t('adjustmentsSub')} />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.green} />}
      >
        {isLoading ? (
          <>
            <LoadingSkeleton />
            <LoadingSkeleton />
          </>
        ) : isError ? (
          <EmptyState icon="cloud-offline-outline" title={t('benefLoadError')} description={t('checkConnection')} actionLabel={t('retry')} onAction={() => void refetch()} />
        ) : adjustments.length === 0 ? (
          <EmptyState icon="swap-horizontal-outline" title={t('adjEmpty')} description={t('adjEmptyDesc')} />
        ) : (
          adjustments.map((a: any) => {
            const status = adjStatus(a);
            const tone = STATUS_TONE[status] || STATUS_TONE.pending;
            const pending = ['pending', 'pending_approval'].includes(status);
            return (
              <Card key={a._id} style={styles.rowCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{a.reason || t('adjFallback')}</Text>
                  <Text style={styles.rowSub}>
                    {[a.debit_account?.name || a.debit_account_id, '→', a.credit_account?.name || a.credit_account_id, a.reference].filter(Boolean).join(' ')}
                  </Text>
                  <Text style={styles.rowDate}>{formatDate(a.createdAt || a.created_at)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <Text style={styles.amount}>{formatKes(Number(a.amount || 0))}</Text>
                  <View style={[styles.statusChip, { backgroundColor: tone.bg }]}>
                    <Text style={[styles.statusText, { color: tone.fg }]}>{status.replace(/_/g, ' ')}</Text>
                  </View>
                  {isOfficial && pending && (
                    <View style={styles.actionRow}>
                      <Pressable style={styles.miniBtn} onPress={() => decide(a, 'approve')} accessibilityRole="button">
                        <Ionicons name="checkmark" size={13} color={colors.green} />
                        <Text style={[styles.miniBtnText, { color: colors.green }]}>{t('approveLabel')}</Text>
                      </Pressable>
                      <Pressable style={styles.miniBtn} onPress={() => decide(a, 'reject')} accessibilityRole="button">
                        <Ionicons name="close" size={13} color={colors.red} />
                        <Text style={[styles.miniBtnText, { color: colors.red }]}>{t('rejectLabel')}</Text>
                      </Pressable>
                    </View>
                  )}
                  {isOfficial && pending && (
                    <Pressable onPress={() => cancel(a)} accessibilityRole="button">
                      <Text style={styles.cancelText}>{t('cancelLabel')}</Text>
                    </Pressable>
                  )}
                </View>
              </Card>
            );
          })
        )}

        {isOfficial && (
          <Pressable style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.9 }]} onPress={() => setModalOpen(true)} accessibilityRole="button">
            <Ionicons name="add" size={18} color="#fff" />
            <Text style={styles.addBtnText}>{t('adjNew')}</Text>
          </Pressable>
        )}
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide" transparent onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{t('adjNew')}</Text>
                  <Text style={styles.modalSub}>{t('adjNewSub')}</Text>
                </View>
                <Pressable onPress={() => setModalOpen(false)} hitSlop={10} accessibilityRole="button">
                  <Ionicons name="close" size={22} color={colors.muted} />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
                <AccountPicker label={t('adjDebitFrom')} accounts={accounts} value={debitId} onChange={setDebitId} exclude={creditId} />
                <AccountPicker label={t('adjCreditTo')} accounts={accounts} value={creditId} onChange={setCreditId} exclude={debitId} />
                <Field label={t('amountLabel')} value={amount} onChangeText={setAmount} placeholder="0" keyboardType="numeric" />
                <Field label={t('adjReasonLabel')} value={reason} onChangeText={setReason} placeholder={t('adjReasonPh')} multiline />
                <Field label={t('referenceLabel')} value={reference} onChangeText={setReference} placeholder={t('referencePh')} />
              </ScrollView>
              <PrimaryButton title={t('adjSubmit')} onPress={() => void submit()} loading={actions.requestAdjustment.isPending} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

function formatDate(v?: string): string {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatKes(n: number): string {
  return `KES ${n.toLocaleString('en-KE', { maximumFractionDigits: 0 })}`;
}

function AccountPicker({ label, accounts, value, onChange, exclude }: { label: string; accounts: any[]; value: string | null; onChange: (v: string) => void; exclude?: string | null }) {
  return (
    <View>
      <Label>{label}</Label>
      <View style={pickerStyles.wrap}>
        {accounts
          .filter((a) => String(a._id) !== String(exclude || ''))
          .map((a) => {
            const active = value === String(a._id);
            return (
              <Pressable
                key={a._id}
                style={[pickerStyles.chip, active && pickerStyles.chipActive]}
                onPress={() => onChange(String(a._id))}
                accessibilityRole="button"
              >
                <Text style={[pickerStyles.chipText, active && pickerStyles.chipTextActive]} numberOfLines={1}>
                  {a.name}
                </Text>
              </Pressable>
            );
          })}
      </View>
    </View>
  );
}

const pickerStyles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  chip: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 100,
    borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#fff', maxWidth: '100%',
  },
  chipActive: { borderColor: '#059669', backgroundColor: '#ECFDF5' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#0F172A' },
  chipTextActive: { color: '#059669' },
});

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 10 },
  rowCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14 },
  rowTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 11, color: c.muted, marginTop: 2 },
  rowDate: { fontSize: 10, color: c.muted, marginTop: 4, fontWeight: '600' },
  amount: { fontSize: 15, fontWeight: '800', color: c.ink },
  statusChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 100 },
  statusText: { fontSize: 10, fontWeight: '800', textTransform: 'capitalize' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  miniBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8,
    borderWidth: 1, borderColor: c.line, backgroundColor: c.white,
  },
  miniBtnText: { fontSize: 11, fontWeight: '800' },
  cancelText: { fontSize: 11, fontWeight: '700', color: c.muted, marginTop: 4 },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: c.green, borderRadius: 14, paddingVertical: 13, marginTop: 6,
  },
  addBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, paddingBottom: 28, maxHeight: '90%', gap: 12,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  modalTitle: { color: c.ink, fontSize: 18, fontWeight: '900' },
  modalSub: { color: c.muted, fontSize: 12, marginTop: 2 },
}));
