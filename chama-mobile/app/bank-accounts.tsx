import React, { useState } from 'react';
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
import { Card, colors, Field, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { useBankAccounts, useFinanceOpsActions } from '../src/features/finance/hooks';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { appAlert, toastApi } from '../src/components/DialogHost';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

const EMPTY_FORM = { bank_name: '', account_name: '', account_number: '', branch: '', paybill_or_till: '', notes: '' };

export default function BankAccountsScreen() {
  const { t } = useI18n();
  const { isOfficial } = useWorkspace();
  const { data, isLoading, isRefetching, refetch, isError } = useBankAccounts();
  const actions = useFinanceOpsActions();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const accounts = Array.isArray(data) ? data : [];

  const submit = async () => {
    if (!form.bank_name.trim() || !form.account_name.trim() || !form.account_number.trim()) {
      return appAlert(t('baRequired'), t('baRequiredSub'));
    }
    try {
      await actions.createBankAccount.mutateAsync({
        bankName: form.bank_name.trim(),
        accountName: form.account_name.trim(),
        accountNumber: form.account_number.trim(),
        branch: form.branch.trim() || undefined,
        paybillOrTill: form.paybill_or_till.trim() || undefined,
        notes: form.notes.trim() || undefined,
      });
      toastApi.success(t('baAdded'));
      setModalOpen(false);
      setForm(EMPTY_FORM);
    } catch (e: any) {
      appAlert(t('baFailed'), e?.response?.data?.message || e?.message || t('tryAgain'));
    }
  };

  const deactivate = (id: string, name: string) => {
    appAlert(t('baDeactivateTitle'), `${name} — ${t('baDeactivateSub')}`, [
      { text: t('cancelLabel'), style: 'cancel' },
      {
        text: t('deactivateLabel'),
        style: 'destructive',
        onPress: () =>
          void actions.deactivateBankAccount
            .mutateAsync(id)
            .then(() => toastApi.success(t('baDeactivated')))
            .catch((e: any) => appAlert(t('baFailed'), e?.response?.data?.message || e?.message || t('tryAgain'))),
      },
    ]);
  };

  return (
    <Screen>
      <ScreenHeader title={t('bankAccounts')} subtitle={t('bankAccountsSub')} />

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
        ) : accounts.length === 0 ? (
          <EmptyState icon="business-outline" title={t('baEmpty')} description={t('baEmptyDesc')} />
        ) : (
          accounts.map((a: any) => (
            <Card key={a._id} style={styles.rowCard}>
              <View style={styles.iconWrap}>
                <Ionicons name="business" size={18} color={colors.green} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>
                  {a.bank_name}
                  {a.is_primary ? ` · ${t('primaryLabel')}` : ''}
                </Text>
                <Text style={styles.rowSub}>
                  {[a.account_name, a.masked_account_number || a.account_number, a.branch].filter(Boolean).join(' · ')}
                </Text>
                {a.status === 'inactive' && <Text style={styles.inactive}>{t('inactiveLabel')}</Text>}
              </View>
              {isOfficial && a.status !== 'inactive' && (
                <Pressable onPress={() => deactivate(String(a._id), `${a.bank_name} ${a.masked_account_number || ''}`)} hitSlop={8} accessibilityRole="button">
                  <Ionicons name="trash-outline" size={18} color={colors.red} />
                </Pressable>
              )}
            </Card>
          ))
        )}

        {isOfficial && (
          <Pressable style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.9 }]} onPress={() => setModalOpen(true)} accessibilityRole="button">
            <Ionicons name="add" size={18} color="#fff" />
            <Text style={styles.addBtnText}>{t('baAdd')}</Text>
          </Pressable>
        )}
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide" transparent onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{t('baAdd')}</Text>
                  <Text style={styles.modalSub}>{t('baAddSub')}</Text>
                </View>
                <Pressable onPress={() => setModalOpen(false)} hitSlop={10} accessibilityRole="button">
                  <Ionicons name="close" size={22} color={colors.muted} />
                </Pressable>
              </View>
              <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
                <Field label={t('baBankName')} value={form.bank_name} onChangeText={(v) => setForm((f) => ({ ...f, bank_name: v }))} placeholder={t('baBankNamePh')} />
                <Field label={t('baAccountName')} value={form.account_name} onChangeText={(v) => setForm((f) => ({ ...f, account_name: v }))} placeholder={t('baAccountNamePh')} />
                <Field label={t('baAccountNumber')} value={form.account_number} onChangeText={(v) => setForm((f) => ({ ...f, account_number: v }))} placeholder="0123 456 789" keyboardType="number-pad" />
                <Field label={t('branchLabel')} value={form.branch} onChangeText={(v) => setForm((f) => ({ ...f, branch: v }))} placeholder={t('branchPh')} />
                <Field label={t('paybillLabel')} value={form.paybill_or_till} onChangeText={(v) => setForm((f) => ({ ...f, paybill_or_till: v }))} placeholder={t('paybillPh')} keyboardType="number-pad" />
                <Field label={t('notesLabel')} value={form.notes} onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))} placeholder={t('notesPh')} multiline />
              </ScrollView>
              <PrimaryButton title={t('baAdd')} onPress={() => void submit()} loading={actions.createBankAccount.isPending} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 10 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  iconWrap: { width: 38, height: 38, borderRadius: 19, backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  rowSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  inactive: { fontSize: 11, color: colors.red, fontWeight: '700', marginTop: 2, textTransform: 'uppercase' },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: c.green, borderRadius: 14, paddingVertical: 13, marginTop: 6,
  },
  addBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, paddingBottom: 28, maxHeight: '88%', gap: 12,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  modalTitle: { color: c.ink, fontSize: 18, fontWeight: '900' },
  modalSub: { color: c.muted, fontSize: 12, marginTop: 2 },
}));
