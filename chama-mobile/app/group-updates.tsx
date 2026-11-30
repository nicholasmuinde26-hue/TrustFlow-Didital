import React, { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import ScreenHeader from '../src/components/ScreenHeader';
import { LoadingSkeleton } from '../src/components/LoadingSkeleton';
import EmptyState from '../src/components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { useWorkspace } from '../src/workspace/WorkspaceContext';
import { canLogGroupExpense } from '../src/permissions/permissions';
import {
  useCreateGroupExpense,
  useGroupExpenses,
  useGroupFinanceSummary,
} from '../src/features/groupExpenses/hooks';
import { GroupExpense } from '../src/features/groupExpenses/api';
import { useI18n } from '../src/i18n/LanguageContext';
import { ThemeTokens } from '../src/theme/tokens';

const CATEGORIES = ['Venue', 'Entertainment', 'Catering', 'Logistics', 'General'];
const MAX_RECEIPT_BYTES = 2_800_000;

type PickedReceipt = { uri: string; name: string; mimeType: string };

const resolveReceiptMime = (pickerMime: string | null | undefined, name: string): string | null => {
  const mime = (pickerMime || '').toLowerCase();
  if (mime === 'application/pdf') return mime;
  if (mime.startsWith('image/')) {
    return ['image/png', 'image/jpeg', 'image/webp'].includes(mime) ? mime : null;
  }
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  return null;
};

function formatDate(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

function recorderName(expense: GroupExpense): string {
  const by = expense.recorded_by;
  if (by && typeof by === 'object') return by.name || '';
  return '';
}

export default function GroupUpdatesScreen() {
  const { t } = useI18n();
  const { role, type } = useWorkspace();
  const canLog = canLogGroupExpense(role, type);

  const expensesQuery = useGroupExpenses();
  const summaryQuery = useGroupFinanceSummary();
  const createExpense = useCreateGroupExpense();

  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [receipt, setReceipt] = useState<PickedReceipt | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const expenses = expensesQuery.data || [];
  const summary = summaryQuery.data;
  const raised = Number(summary?.totalContributed ?? summary?.cashIn ?? 0);
  const spent = Number(summary?.totalExpenses ?? summary?.cashOut ?? 0);

  const refresh = async () => {
    await Promise.all([expensesQuery.refetch(), summaryQuery.refetch()]);
  };

  const pickReceipt = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const mime = resolveReceiptMime(asset.mimeType, asset.name || '');
      if (!mime) {
        appAlert(t('unsupportedFile'));
        return;
      }
      if (asset.size && asset.size > MAX_RECEIPT_BYTES) {
        appAlert(t('fileTooLarge'));
        return;
      }
      setReceipt({ uri: asset.uri, name: asset.name || 'receipt', mimeType: mime });
    } catch {
      appAlert(t('actionFailed'));
    }
  };

  const resetForm = () => {
    setTitle('');
    setAmount('');
    setCategory(CATEGORIES[0]);
    setReceipt(null);
  };

  const submit = async () => {
    const cleanTitle = title.trim();
    const numeric = Number(amount);
    if (!cleanTitle) {
      appAlert(t('errTitleRequired'), t('expenseTitleRequired'));
      return;
    }
    if (!Number.isFinite(numeric) || numeric <= 0) {
      appAlert(t('errAmount'), t('expenseAmountPositive'));
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    try {
      let receiptUrl: string | undefined;
      if (receipt) {
        const base64 = await new File(receipt.uri).base64();
        receiptUrl = `data:${receipt.mimeType};base64,${base64}`;
      }
      createExpense.mutate(
        {
          title: cleanTitle,
          amount: numeric,
          category,
          receipt_name: receipt?.name,
          receipt_url: receiptUrl,
        },
        {
          onSuccess: () => {
            try { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
            setFormOpen(false);
            resetForm();
            appAlert(t('expenseLoggedTitle'), t('expenseLoggedBody'));
          },
          onError: (e: any) =>
            appAlert(t('errExpense'), e?.response?.data?.message || e?.message || t('tryAgain')),
        }
      );
    } catch {
      appAlert(t('actionFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen>
      <ScreenHeader title={t('groupUpdatesTitle')} subtitle={t('groupUpdatesSub')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={expensesQuery.isRefetching || summaryQuery.isRefetching}
              onRefresh={refresh}
              tintColor={colors.green}
            />
          }
        >
          {/* Balance summary */}
          <View style={styles.summaryRow}>
            <Card style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>{t('raisedLabel')}</Text>
              <Text style={styles.summaryValue}>{formatKes(raised)}</Text>
            </Card>
            <Card style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>{t('spentLabel')}</Text>
              <Text style={[styles.summaryValue, { color: colors.red }]}>{formatKes(spent)}</Text>
            </Card>
            <Card style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>{t('netLabel')}</Text>
              <Text style={styles.summaryValue}>{formatKes(raised - spent)}</Text>
            </Card>
          </View>

          {/* Log expense — organizers & co-organizers only */}
          {canLog && (
            <Card style={styles.logCard}>
              {!formOpen ? (
                <Pressable
                  style={({ pressed }) => [styles.logToggle, pressed && styles.rowPressed]}
                  onPress={() => setFormOpen(true)}
                  accessibilityRole="button"
                >
                  <Ionicons name="add-circle-outline" size={20} color={colors.green} />
                  <Text style={styles.logToggleText}>{t('logExpense')}</Text>
                </Pressable>
              ) : (
                <View style={{ gap: 10 }}>
                  <Text style={styles.formTitle}>{t('logExpense')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('expenseTitlePlaceholder')}
                    placeholderTextColor={colors.muted}
                    value={title}
                    onChangeText={setTitle}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder={t('expenseAmountPlaceholder')}
                    placeholderTextColor={colors.muted}
                    keyboardType="numeric"
                    value={amount}
                    onChangeText={setAmount}
                  />
                  <View style={styles.categoryRow}>
                    {CATEGORIES.map((cat) => (
                      <Pressable
                        key={cat}
                        style={[styles.chip, category === cat && styles.chipActive]}
                        onPress={() => setCategory(cat)}
                      >
                        <Text style={[styles.chipText, category === cat && styles.chipTextActive]}>{cat}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable style={styles.receiptBtn} onPress={pickReceipt} accessibilityRole="button">
                    <Ionicons name="attach-outline" size={18} color={colors.green} />
                    <Text style={styles.receiptBtnText} numberOfLines={1}>
                      {receipt ? receipt.name : t('attachReceipt')}
                    </Text>
                    {receipt && (
                      <Pressable onPress={() => setReceipt(null)} hitSlop={10}>
                        <Ionicons name="close-circle" size={18} color={colors.muted} />
                      </Pressable>
                    )}
                  </Pressable>
                  <View style={styles.formActions}>
                    <Pressable onPress={() => { setFormOpen(false); resetForm(); }} style={styles.cancelBtn}>
                      <Text style={styles.cancelText}>{t('cancel')}</Text>
                    </Pressable>
                    <PrimaryButton
                      title={submitting || createExpense.isPending ? '…' : t('saveExpense')}
                      onPress={submit}
                    />
                  </View>
                </View>
              )}
            </Card>
          )}

          {/* Expense feed */}
          {expensesQuery.isLoading ? (
            <>
              <Card><LoadingSkeleton width="100%" height={76} /></Card>
              <Card><LoadingSkeleton width="100%" height={76} /></Card>
            </>
          ) : expenses.length === 0 ? (
            <EmptyState
              icon="receipt-outline"
              title={t('noExpensesTitle')}
              description={t('noExpensesDesc')}
            />
          ) : (
            <View style={styles.listCard}>
              {expenses.map((exp, idx) => (
                <View key={exp._id || idx}>
                  <View style={styles.expRow}>
                    <View style={styles.expIcon}>
                      <Ionicons name="receipt-outline" size={18} color={colors.red} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.expTitle} numberOfLines={1}>{exp.title}</Text>
                      <Text style={styles.expMeta} numberOfLines={1}>
                        {[
                          exp.category || 'General',
                          formatDate(exp.createdAt),
                          recorderName(exp) ? `by ${recorderName(exp)}` : null,
                          exp.receipt_name ? `📎 ${exp.receipt_name}` : null,
                        ].filter(Boolean).join(' · ')}
                      </Text>
                      {exp.receipt_url && /^https?:\/\//i.test(exp.receipt_url) && (
                        <Pressable onPress={() => void Linking.openURL(exp.receipt_url!)}>
                          <Text style={styles.receiptLink}>{t('viewReceipt')}</Text>
                        </Pressable>
                      )}
                    </View>
                    <Text style={styles.expAmount}>-{formatKes(Number(exp.amount))}</Text>
                  </View>
                  {idx < expenses.length - 1 && <View style={styles.divider} />}
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  summaryRow: { flexDirection: 'row', gap: 10 },
  summaryCard: { flex: 1, alignItems: 'center', paddingVertical: 14 },
  summaryLabel: {
    color: c.muted, fontSize: 10, fontWeight: '800',
    letterSpacing: 0.6, textTransform: 'uppercase',
  },
  summaryValue: { color: c.ink, fontSize: 16, fontWeight: '900', marginTop: 4 },
  logCard: { padding: 14 },
  logToggle: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  logToggleText: { color: c.green, fontSize: 15, fontWeight: '800' },
  rowPressed: { opacity: 0.85 },
  formTitle: { color: c.ink, fontSize: 15, fontWeight: '800' },
  input: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    backgroundColor: c.paper, color: c.ink,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15,
  },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1, borderColor: c.line, borderRadius: 100,
    paddingVertical: 7, paddingHorizontal: 14, backgroundColor: c.white,
  },
  chipActive: { backgroundColor: c.green, borderColor: c.green },
  chipText: { color: c.ink, fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: c.white },
  formActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 12 },
  receiptBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    backgroundColor: c.paper, paddingHorizontal: 12, paddingVertical: 10,
  },
  receiptBtnText: { flex: 1, color: c.ink, fontSize: 13, fontWeight: '600' },
  receiptLink: { color: c.green, fontSize: 12, fontWeight: '700', marginTop: 3 },
  cancelBtn: { paddingVertical: 10, paddingHorizontal: 14 },
  cancelText: { color: c.muted, fontSize: 14, fontWeight: '700' },
  listCard: {
    backgroundColor: c.white, borderRadius: 18,
    borderWidth: 1, borderColor: c.line, overflow: 'hidden',
  },
  expRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 13, paddingHorizontal: 16, minHeight: 60,
  },
  expIcon: {
    width: 36, height: 36, borderRadius: 11,
    backgroundColor: `${c.red}18`,
    alignItems: 'center', justifyContent: 'center',
  },
  expTitle: { color: c.ink, fontSize: 14, fontWeight: '800' },
  expMeta: { color: c.muted, fontSize: 12, marginTop: 2 },
  expAmount: { color: c.red, fontSize: 15, fontWeight: '900' },
  divider: { height: 1, backgroundColor: c.line, marginLeft: 64 },
}));
