import React, { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '@/src/settings/haptics';
import { useAuth } from '../../auth/AuthContext';
import { Card, colors, formatKes, PrimaryButton, themedSheet } from '../../components/ui';
import { useI18n } from '../../i18n/LanguageContext';
import { useAppSettings } from '../../settings/appSettings';
import {
  useStkFlow,
  isValidMpesaPhone,
  normalizeKenyanPhone,
} from './stkEngine';
import type { PaymentRequest } from './PaymentSheet';
import { ThemeTokens } from '../../theme/tokens';

// ─────────────────────────────────────────────────────────────────────────────
// "Pay all due" — runs a queue of payment requests sequentially through the
// shared engine. Each item gets its own M-Pesa prompt (one PIN entry each);
// a failure or timeout stops the batch and offers to resume the remainder.
// ─────────────────────────────────────────────────────────────────────────────

type Props = {
  requests: PaymentRequest[];
  onClose: () => void;
  onDone?: () => void;
};

type BatchStatus = 'review' | 'paying' | 'done' | 'stopped';

export default function PayAllSheet({ requests, onClose, onDone }: Props) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  // Hooks must run unconditionally — gate visibility instead of early return.
  const empty = requests.length === 0;
  const { user, workspace } = useAuth();
  const flow = useStkFlow();

  const [status, setStatus] = useState<BatchStatus>('review');
  const [index, setIndex] = useState(0);
  const appSettings = useAppSettings();
  const [phone, setPhone] = useState(String(appSettings.defaultMpesaPhone || user?.phone || workspace?.phoneNumber || ''));
  const [formError, setFormError] = useState('');
  const [stopReason, setStopReason] = useState('');
  const cancelledRef = useRef(false);

  const total = requests.reduce((acc, r) => acc + (Number(r.amount) || 0), 0);
  const current = requests[index];
  const paidCount = status === 'done' ? requests.length : index;
  const paidSoFar = requests.slice(0, paidCount).reduce((acc, r) => acc + (Number(r.amount) || 0), 0);

  const close = () => {
    cancelledRef.current = true;
    flow.cancel();
    flow.reset();
    onClose();
  };

  const runQueue = async (startAt: number) => {
    cancelledRef.current = false;
    setStatus('paying');
    setFormError('');
    setStopReason('');

    for (let i = startAt; i < requests.length; i++) {
      if (cancelledRef.current) return;
      const req = requests[i];
      setIndex(i);
      const outcome = await flow.run({
        product: req.product,
        amount: req.fixedAmount && req.amount ? req.amount : Number(req.amount) || 0,
        phone,
        workspaceId: req.workspaceId,
        ownerType: req.ownerType,
        obligationId: req.obligationId,
        planId: req.planId,
        pledgeId: req.pledgeId,
        loanId: req.loanId,
        label: req.title,
        accountReference: req.accountReference || req.title,
        transactionDescription: req.transactionDescription,
      });
      if (cancelledRef.current) return;
      if (outcome === 'success') continue;
      setStatus('stopped');
      setStopReason(
        outcome === 'timeout'
          ? t('errPaymentTimeout')
          : outcome === 'cancelled'
            ? ''
            : flow.error || t('errPaymentFailed'),
      );
      return;
    }
    setStatus('done');
  };

  const startBatch = async () => {
    if (!isValidMpesaPhone(phone)) {
      setFormError(t('errInvalidPhone'));
      return;
    }
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    await runQueue(0);
  };

  const busy = status === 'paying';
  const waiting = flow.phase === 'pin' || flow.phase === 'confirming';
  const timedOut = flow.phase === 'timeout';

  return (
    <Modal transparent visible={!empty} animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TouchableWithoutFeedback onPress={busy ? undefined : close}>
          <View style={styles.overlay} />
        </TouchableWithoutFeedback>

        <View style={[styles.sheet, { paddingBottom: Math.max(36, insets.bottom + 20) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.headerTitle}>
              {status === 'done' ? t('batchDoneTitle') : status === 'stopped' ? t('batchStopped') : t('payAllTitle')}
            </Text>
            <Pressable onPress={close} hitSlop={12} style={styles.closeBtn} accessibilityRole="button">
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* ── Review ─────────────────────────────────────────── */}
            {status === 'review' && (
              <>
                <Card style={styles.summaryCard}>
                  <Text style={styles.summaryCount}>
                    {t('batchCount', { n: requests.length, amount: formatKes(total) })}
                  </Text>
                  <Text style={styles.summarySub}>{t('batchReviewSub')}</Text>
                </Card>
                {requests.map((req, i) => (
                  <View key={`${req.obligationId || req.loanId || req.pledgeId || i}-${i}`} style={styles.itemRow}>
                    <Text style={styles.itemIndex}>{i + 1}</Text>
                    <Text style={styles.itemTitle} numberOfLines={1}>{req.title}</Text>
                    <Text style={styles.itemAmount}>{formatKes(req.amount || 0)}</Text>
                  </View>
                ))}
                <View style={styles.fieldWrap}>
                  <Text style={styles.fieldLabel}>{t('mpesaPhone')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('phonePlaceholder')}
                    placeholderTextColor="#98a8a0"
                    keyboardType="phone-pad"
                    inputMode="tel"
                    value={phone}
                    onChangeText={setPhone}
                  />
                </View>
                {formError ? <Text style={styles.error}>{formError}</Text> : null}
                <PrimaryButton
                  title={t('payAllCta', { amount: formatKes(total) })}
                  onPress={() => { void startBatch(); }}
                />
              </>
            )}

            {/* ── Paying ─────────────────────────────────────────── */}
            {status === 'paying' && (
              <>
                <Card style={styles.stateCard}>
                  <Text style={styles.stateIcon}>⌁</Text>
                  <Text style={styles.stateTitle}>
                    {flow.phase === 'sending'
                      ? t('startingSecure')
                      : timedOut
                        ? t('timeoutTitle')
                        : flow.confirming
                          ? t('confirmingPayment')
                          : t('enterMpesaPin')}
                  </Text>
                  <Text style={styles.description}>
                    {t('batchProgress', { i: index + 1, n: requests.length, title: current?.title || '' })}
                  </Text>
                  <Text style={styles.description}>
                    {flow.phase === 'sending'
                      ? t('contactingMpesa')
                      : timedOut
                        ? t('timeoutDesc')
                        : flow.confirming
                          ? t('confirmingDesc', { amount: formatKes(current?.amount || 0), phone: normalizeKenyanPhone(phone) })
                          : t('promptSent', { amount: formatKes(current?.amount || 0), phone: normalizeKenyanPhone(phone) })}
                  </Text>
                  {waiting && !timedOut && (
                    <Text style={styles.timer}>{t('waitingConfirmation', { seconds: flow.secondsLeft })}</Text>
                  )}
                </Card>
                <Text onPress={() => { cancelledRef.current = true; flow.cancel(); }} style={styles.link}>
                  {t('cancelPayment')}
                </Text>
              </>
            )}

            {/* ── Done ───────────────────────────────────────────── */}
            {status === 'done' && (
              <>
                <Card style={styles.stateCard}>
                  <Text style={styles.stateIcon}>✓</Text>
                  <Text style={styles.stateTitle}>{t('batchDoneTitle')}</Text>
                  <Text style={styles.description}>
                    {t('batchDoneDesc', { n: requests.length, paid: formatKes(total) })}
                  </Text>
                </Card>
                <PrimaryButton title={t('done')} onPress={() => { onDone?.(); onClose(); }} />
              </>
            )}

            {/* ── Stopped ────────────────────────────────────────── */}
            {status === 'stopped' && (
              <>
                <Card style={styles.stateCard}>
                  <Text style={styles.stateIcon}>!</Text>
                  <Text style={styles.stateTitle}>{t('batchStopped')}</Text>
                  <Text style={styles.description}>
                    {t('batchStoppedDesc', { i: index + 1, n: requests.length, title: current?.title || '', paid: formatKes(paidSoFar) })}
                  </Text>
                  {stopReason ? <Text style={styles.error}>{stopReason}</Text> : null}
                  <Text style={styles.description}>{t('batchPartialNote', { paid: paidCount, n: requests.length })}</Text>
                </Card>
                <PrimaryButton
                  title={t('batchResume')}
                  onPress={() => { void runQueue(index); }}
                />
                <Text onPress={close} style={styles.link}>{t('done')}</Text>
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: c.white,
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingBottom: 36, maxHeight: '88%',
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, alignSelf: 'center', marginTop: 12 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 22, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: c.line,
  },
  headerTitle: { fontSize: 17, fontWeight: '800', color: c.ink, flex: 1, marginRight: 12 },
  closeBtn: { padding: 4 },
  body: { padding: 18, gap: 12 },
  summaryCard: { alignItems: 'center', paddingVertical: 20, gap: 6 },
  summaryCount: { color: c.ink, fontSize: 18, fontWeight: '900', textAlign: 'center' },
  summarySub: { color: c.muted, fontSize: 13, textAlign: 'center' },
  itemRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: c.paper, borderRadius: 12, padding: 12,
  },
  itemIndex: {
    width: 24, height: 24, borderRadius: 12,
    backgroundColor: c.mint, color: c.green,
    fontSize: 12, fontWeight: '900', textAlign: 'center', lineHeight: 24,
    overflow: 'hidden',
  },
  itemTitle: { flex: 1, color: c.ink, fontSize: 14, fontWeight: '700' },
  itemAmount: { color: c.ink, fontSize: 14, fontWeight: '900' },
  fieldWrap: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '800', color: c.muted, letterSpacing: 0.4 },
  input: {
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 16, color: c.ink, backgroundColor: '#fff',
  },
  error: { color: c.red, fontSize: 14, lineHeight: 20 },
  stateCard: { alignItems: 'center', paddingVertical: 24, gap: 10 },
  stateIcon: { color: c.green, fontSize: 40, lineHeight: 50, fontWeight: '900' },
  stateTitle: { color: c.ink, fontSize: 19, fontWeight: '900', textAlign: 'center' },
  description: { color: c.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  timer: { color: c.orange, fontWeight: '700', marginTop: 6 },
  link: { color: c.muted, fontWeight: '800', textAlign: 'center', paddingVertical: 10 },
}));
