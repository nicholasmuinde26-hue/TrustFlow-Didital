import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../components/ScreenHeader';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import EmptyState from '../../components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../../components/ui';
import { useI18n } from '../../i18n/LanguageContext';
import { ThemeTokens } from '../../theme/tokens';
import { useBusinessSales, useBusinessExpenses, useRecordSale, useRecordExpense } from './hooks';
import { BusinessTransaction, RecordTransactionPayload } from './api';

const CHANNELS = ['cash', 'mpesa', 'bank', 'till', 'paybill'] as const;

type Props = {
  kind: 'sale' | 'expense';
};

export default function TransactionScreen({ kind }: Props) {
  const { t } = useI18n();
  const isSale = kind === 'sale';
  const salesQuery = useBusinessSales(isSale);
  const expensesQuery = useBusinessExpenses(!isSale);
  const query = isSale ? salesQuery : expensesQuery;
  const recordSale = useRecordSale();
  const recordExpense = useRecordExpense();
  const [modalOpen, setModalOpen] = useState(false);
  const [receiptTx, setReceiptTx] = useState<BusinessTransaction | null>(null);

  const title = isSale ? t('bizSales') : t('bizExpenses');
  const rows = useMemo(() => (query.data || []) as BusinessTransaction[], [query.data]);
  const total = useMemo(
    () => rows.reduce((sum, tx) => sum + Number(tx.amount || 0), 0),
    [rows]
  );

  return (
    <Screen>
      <ScreenHeader
        title={title}
        subtitle={formatKes(total)}
        rightAction={{ icon: 'add', onPress: () => setModalOpen(true) }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }} tintColor={colors.green} />
        }
      >
        {query.isLoading ? (
          <LoadingSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={isSale ? 'cart-outline' : 'receipt-outline'}
            title={isSale ? t('bizNoSales') : t('bizNoExpenses')}
            description={isSale ? t('bizNoSalesDesc') : t('bizNoExpensesDesc')}
          />
        ) : (
          <Card style={styles.list}>
            {rows.map((tx, i) => (
              <View key={tx._id}>
                {i > 0 && <View style={styles.divider} />}
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {tx.description || tx.customer_name || (isSale ? t('bizSale') : t('bizExpense'))}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {[tx.customer_name, tx.payment_channel, tx.createdAt ? new Date(tx.createdAt).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }) : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                    {tx.status && tx.status !== 'completed' && (
                      <Text style={styles.rowStatus}>{tx.status}</Text>
                    )}
                  </View>
                  {isSale && tx.receipt?.items && tx.receipt.items.length > 0 && (
                    <Pressable onPress={() => setReceiptTx(tx)} hitSlop={8} style={styles.receiptBtn}>
                      <Ionicons name="receipt-outline" size={18} color={colors.green} />
                    </Pressable>
                  )}
                  <Text style={styles.rowAmount}>{formatKes(tx.amount)}</Text>
                </View>
              </View>
            ))}
          </Card>
        )}
      </ScrollView>

      <ReceiptViewModal tx={receiptTx} onClose={() => setReceiptTx(null)} />

      <RecordModal
        visible={modalOpen}
        kind={kind}
        saving={isSale ? recordSale.isPending : recordExpense.isPending}
        onClose={() => setModalOpen(false)}
        onSubmit={(payload) => {
          const mutation = isSale ? recordSale : recordExpense;
          mutation.mutate(payload, {
            onSuccess: () => setModalOpen(false),
            onError: (e: any) =>
              appAlert(t('errSave'), e?.response?.data?.message || e?.message || t('tryAgain')),
          });
        }}
      />
    </Screen>
  );
}

function RecordModal({
  visible,
  kind,
  saving,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  kind: 'sale' | 'expense';
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: RecordTransactionPayload) => void;
}) {
  const { t } = useI18n();
  const isSale = kind === 'sale';
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [channel, setChannel] = useState<string>('cash');
  const [sendStk, setSendStk] = useState(false);

  const close = () => {
    setAmount('');
    setDescription('');
    setCustomerName('');
    setCustomerPhone('');
    setChannel('cash');
    setSendStk(false);
    onClose();
  };

  const submit = () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      appAlert(t('errAmount'), t('bizAmountRequired'));
      return;
    }
    if (sendStk && !customerPhone.trim()) {
      appAlert(t('errPhone'), t('bizPhoneForStk'));
      return;
    }
    onSubmit({
      amount: value,
      description: description.trim() || undefined,
      customerName: customerName.trim() || undefined,
      customerPhone: customerPhone.trim() || undefined,
      paymentChannel: channel,
      sendStk: isSale && channel === 'mpesa' ? sendStk : undefined,
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.modalWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={close} />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{isSale ? t('bizRecordSale') : t('bizRecordExpense')}</Text>
            <Pressable onPress={close} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
            <View style={styles.field}>
              <Text style={styles.label}>{t('bizAmount')}</Text>
              <TextInput
                style={styles.input}
                value={amount}
                onChangeText={setAmount}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor={colors.muted}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t('bizDescription')}</Text>
              <TextInput
                style={styles.input}
                value={description}
                onChangeText={setDescription}
                placeholder={isSale ? t('bizSaleDescPh') : t('bizExpenseDescPh')}
                placeholderTextColor={colors.muted}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t('bizPaymentChannel')}</Text>
              <View style={styles.chips}>
                {CHANNELS.map((ch) => (
                  <Pressable
                    key={ch}
                    style={[styles.chip, channel === ch && styles.chipActive]}
                    onPress={() => {
                      setChannel(ch);
                      if (ch !== 'mpesa') setSendStk(false);
                    }}
                  >
                    <Text style={[styles.chipText, channel === ch && styles.chipTextActive]}>{ch}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t('bizCustomerName')}</Text>
              <TextInput
                style={styles.input}
                value={customerName}
                onChangeText={setCustomerName}
                placeholder={t('bizCustomerNamePh')}
                placeholderTextColor={colors.muted}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t('bizCustomerPhone')}</Text>
              <TextInput
                style={styles.input}
                value={customerPhone}
                onChangeText={setCustomerPhone}
                keyboardType="phone-pad"
                placeholder="07XX XXX XXX"
                placeholderTextColor={colors.muted}
              />
            </View>

            {isSale && channel === 'mpesa' && (
              <Pressable style={styles.stkToggle} onPress={() => setSendStk((v) => !v)}>
                <Ionicons name={sendStk ? 'checkbox' : 'square-outline'} size={22} color={sendStk ? colors.green : colors.muted} />
                <Text style={styles.stkText}>{t('bizSendStk')}</Text>
              </Pressable>
            )}
          </ScrollView>

          <View style={styles.sheetFooter}>
            <PrimaryButton title={isSale ? t('bizSaveSale') : t('bizSaveExpense')} onPress={submit} loading={saving} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ReceiptViewModal({ tx, onClose }: { tx: BusinessTransaction | null; onClose: () => void }) {
  const { t } = useI18n();
  const receipt = tx?.receipt;
  const lines = receipt?.items || [];
  return (
    <Modal visible={Boolean(tx)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.receiptWrap}>
        <Card style={styles.receiptCard}>
          <View style={styles.receiptHead}>
            <Ionicons name="receipt" size={40} color={colors.green} />
            <Text style={styles.receiptTitle}>{t('bizReceipt')}</Text>
            {tx?.external_reference ? <Text style={styles.receiptNo}>{tx.external_reference}</Text> : null}
          </View>
          {lines.map((l, i) => (
            <View key={i} style={styles.receiptLine}>
              <Text style={styles.receiptLineName} numberOfLines={1}>{l.qty}× {l.name}</Text>
              <Text style={styles.receiptLineTotal}>{formatKes(l.total)}</Text>
            </View>
          ))}
          <View style={styles.receiptDivider} />
          {typeof receipt?.subtotal === 'number' && receipt.subtotal !== Number(tx?.amount) && (
            <View style={styles.receiptLine}>
              <Text style={styles.receiptMeta}>{t('bizSubtotal')}</Text>
              <Text style={styles.receiptMeta}>{formatKes(receipt.subtotal)}</Text>
            </View>
          )}
          {!!receipt?.discount && (
            <View style={styles.receiptLine}>
              <Text style={styles.receiptMeta}>{t('bizDiscount')}</Text>
              <Text style={styles.receiptMeta}>-{formatKes(receipt.discount)}</Text>
            </View>
          )}
          <View style={styles.receiptLine}>
            <Text style={styles.receiptTotalLabel}>{t('bizTotal')}</Text>
            <Text style={styles.receiptTotalValue}>{formatKes(tx?.amount)}</Text>
          </View>
          <PrimaryButton title={t('done')} onPress={onClose} />
        </Card>
      </View>
    </Modal>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  list: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 16 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginLeft: 16 },
  rowTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  rowMeta: { fontSize: 12, color: c.muted, marginTop: 2, textTransform: 'capitalize' },
  rowStatus: { fontSize: 11, color: '#d97706', fontWeight: '700', marginTop: 2, textTransform: 'uppercase' },
  rowAmount: { fontSize: 14, fontWeight: '800', color: c.ink },
  receiptBtn: { padding: 4 },
  receiptWrap: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 24,
  },
  receiptCard: { width: '100%', maxWidth: 380, padding: 20, gap: 10 },
  receiptHead: { alignItems: 'center', gap: 4, marginBottom: 6 },
  receiptTitle: { fontSize: 17, fontWeight: '900', color: c.ink },
  receiptNo: { fontSize: 12, color: c.muted, fontWeight: '600' },
  receiptLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  receiptLineName: { flex: 1, fontSize: 13, color: c.ink, fontWeight: '600' },
  receiptLineTotal: { fontSize: 13, fontWeight: '700', color: c.ink },
  receiptDivider: { height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginVertical: 4 },
  receiptMeta: { fontSize: 12, color: c.muted, fontWeight: '600' },
  receiptTotalLabel: { fontSize: 15, fontWeight: '900', color: c.ink },
  receiptTotalValue: { fontSize: 16, fontWeight: '900', color: c.green },
  modalWrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    backgroundColor: c.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '88%',
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: c.ink },
  sheetBody: { padding: 16, gap: 14 },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: '700', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: c.paper, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: c.ink, borderWidth: 1, borderColor: c.line },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 100, backgroundColor: c.paper, borderWidth: 1, borderColor: c.line },
  chipActive: { backgroundColor: c.green, borderColor: c.green },
  chipText: { fontSize: 13, fontWeight: '700', color: c.ink, textTransform: 'capitalize' },
  chipTextActive: { color: '#fff' },
  stkToggle: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  stkText: { fontSize: 14, fontWeight: '600', color: c.ink },
  sheetFooter: { paddingHorizontal: 16, paddingTop: 8 },
}));
