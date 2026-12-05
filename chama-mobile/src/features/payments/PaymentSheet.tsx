import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as SecureStore from 'expo-secure-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from '@/src/settings/haptics';
import { useAuth } from '../../auth/AuthContext';
import { Card, colors, formatKes, PrimaryButton, themedSheet } from '../../components/ui';
import PinPad from '../../components/PinPad';
import PdfShareButton from '../../components/PdfShareButton';
import { useI18n } from '../../i18n/LanguageContext';
import { useAppSettings } from '../../settings/appSettings';
import { financeApi } from '../finance/api';
import { savingsApi } from '../savings/api';
import { contributionsApi } from '../contributions/api';
import { loansApi } from '../loans/api';
import { chamaContributionsApi } from '../chamaContributions/api';
import {
  useStkFlow,
  isValidMpesaPhone,
  normalizeKenyanPhone,
  type StkProduct,
} from './stkEngine';
import { ThemeTokens } from '../../theme/tokens';

// ─────────────────────────────────────────────────────────────────────────────
// Shared payment sheet — the single UI every money entry point opens.
//
//   form (amount + phone [+ wallet PIN]) → sending → pin → confirming
//   → success (receipt) | failed | timeout
//
// Products without an M-Pesa prompt on the device (wallet B2C withdrawal)
// reuse the same phases but show "submitted/processing" copy.
// ─────────────────────────────────────────────────────────────────────────────

export type PaymentRequest = {
  product: StkProduct;
  title: string;
  workspaceId: string;
  ownerType?: 'Chama' | 'ContributionGroup';
  amount?: number;          // prefill; user can edit unless fixedAmount
  fixedAmount?: boolean;    // hide the amount field
  maxAmount?: number;
  obligationId?: string;
  planId?: string;
  membershipId?: string;   // pay-on-behalf target membership (officials)
  pledgeId?: string;
  loanId?: string;
  chamaContributionId?: string;
  accountReference?: string;
  transactionDescription?: string;
  receiptTitle?: string;
  defaultPhone?: string;   // prefill phone (e.g. paying on behalf of a member)
};

type Props = {
  request: PaymentRequest | null;
  onClose: () => void;
  onDone?: () => void; // called after a successful payment is dismissed
};

type PayMethod = 'mpesa' | 'card' | 'wallet';
const LAST_PAY_METHOD_KEY = 'vc_last_pay_method';

const isWalletProduct = (p: StkProduct) => p === 'walletDeposit' || p === 'walletWithdraw';

export default function PaymentSheet({ request, onClose, onDone }: Props) {
  if (!request) return null;
  // Keyed by the request so every payment starts from a clean form/engine.
  const key = [
    request.product,
    request.workspaceId,
    request.obligationId || '',
    request.pledgeId || '',
    request.loanId || '',
    request.chamaContributionId || '',
    request.amount ?? '',
    request.title,
  ].join('|');
  return <SheetInner key={key} request={request} onClose={onClose} onDone={onDone} />;
}

function SheetInner({ request, onClose, onDone }: { request: PaymentRequest; onClose: () => void; onDone?: () => void }) {
  const { t } = useI18n();
  const { user, workspace } = useAuth();
  const insets = useSafeAreaInsets();
  const flow = useStkFlow();

  const walletFlow = isWalletProduct(request.product);
  const isWithdraw = request.product === 'walletWithdraw';
  const isDeposit = request.product === 'walletDeposit';

  const [amount, setAmount] = useState(request.amount && request.amount > 0 ? String(request.amount) : '');
  const appSettings = useAppSettings();
  const [phone, setPhone] = useState(String(request.defaultPhone || appSettings.defaultMpesaPhone || user?.phone || workspace?.phoneNumber || ''));
  const [payMethod, setPayMethod] = useState<PayMethod>('mpesa');
  const [pinStep, setPinStep] = useState(false);
  const [formError, setFormError] = useState('');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);

  // Card deposits leave the STK engine entirely: (wallet PIN for wallet
  // top-ups) → Paystack hosted checkout → poll until the entry/intent settles.
  const isCardCapable = isDeposit || ['savings', 'contribution', 'mgr'].includes(request.product);
  const isContributionCard = isCardCapable && ['contribution', 'mgr'].includes(request.product);
  const isCardDeposit = isCardCapable && payMethod === 'card';
  // Wallet-balance spend is offered on the products that settle through the
  // shared payment engine (contributions/MGR obligations + savings deposits)
  // plus the dedicated wallet rails for loan repayments and chama-event
  // contributions. Funding the wallet itself obviously can't come out of
  // the wallet.
  const isWalletCapable = ['savings', 'contribution', 'mgr', 'loanRepayment', 'chamaContribution'].includes(request.product);
  const isWalletPay = isWalletCapable && payMethod === 'wallet';
  // Card checkout only exists for deposits and the obligation products -
  // loan repayments and chama contributions offer M-Pesa + wallet only.
  const methodOptions: PayMethod[] = !isWalletCapable && !isCardCapable
    ? ['mpesa']
    : isWalletCapable && !isCardCapable
      ? ['mpesa', 'wallet']
      : isWalletCapable
        ? ['mpesa', 'card', 'wallet']
        : ['mpesa', 'card'];
  const methodOptionsRef = useRef(methodOptions);
  useEffect(() => { methodOptionsRef.current = methodOptions; });

  // Remember the last successful payment method so returning users skip
  // the chooser — only when the saved method is still valid for this product.
  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(LAST_PAY_METHOD_KEY)
      .then((saved) => {
        if (alive && (saved === 'mpesa' || saved === 'card' || saved === 'wallet')
          && methodOptionsRef.current.includes(saved)) {
          setPayMethod(saved);
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const [cardPhase, setCardPhase] = useState<'idle' | 'redirecting' | 'confirming' | 'success' | 'failed' | 'timeout'>('idle');
  const cardEntryId = useRef<string | null>(null);
  const cardPoll = useRef<ReturnType<typeof setInterval> | null>(null);
  const queryClient = useQueryClient();

  const stopCardPolling = () => {
    if (cardPoll.current) {
      clearInterval(cardPoll.current);
      cardPoll.current = null;
    }
  };

  useEffect(() => () => stopCardPolling(), []);

  // Wallet spend needs the member's available balance up front so they can
  // see whether it covers the amount before entering their PIN.
  useEffect(() => {
    if (!isWalletCapable) return;
    let alive = true;
    financeApi.getWallet(request.workspaceId)
      .then((wallet: any) => {
        if (!alive) return;
        const raw = wallet?.member_wallet?.available_balance
          ?? wallet?.member_wallet?.balance
          ?? wallet?.available_balance
          ?? wallet?.balance;
        const bal = Number(raw);
        setWalletBalance(Number.isFinite(bal) ? bal : null);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [isWalletCapable, request.workspaceId]);

  const close = () => {
    stopCardPolling();
    setCardPhase('idle');
    flow.cancel();
    flow.reset();
    onClose();
  };

  const value = Number(amount);
  const effectiveAmount = request.fixedAmount && request.amount ? request.amount : value;
  const amountValid = Number.isFinite(effectiveAmount) && effectiveAmount > 0 && (!request.maxAmount || effectiveAmount <= request.maxAmount);
  const phoneValid = isCardDeposit || isWalletPay ? true : isValidMpesaPhone(phone);

  const startCardPolling = () => {
    let tries = 0;
    stopCardPolling();
    cardPoll.current = setInterval(() => {
      tries += 1;
      void (async () => {
        try {
          if (isContributionCard) {
            if (!cardEntryId.current) return;
            const statusRes: any = await contributionsApi.getPaymentStatus(cardEntryId.current);
            const intent = statusRes?.paymentIntent || statusRes?.data?.paymentIntent || statusRes;
            const status = String(intent?.status || '').toLowerCase();
            if (status === 'completed' || status === 'success') {
              stopCardPolling();
              setCardPhase('success');
              queryClient.invalidateQueries();
              try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
              return;
            }
            if (status === 'failed' || status === 'cancelled' || status === 'expired') {
              stopCardPolling();
              setCardPhase('failed');
              setFormError(t('errPaymentFailed'));
              try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
              return;
            }
            if (tries >= 40) {
              stopCardPolling();
              setCardPhase('timeout');
              setFormError(t('timeoutDesc'));
            }
            return;
          }
          if (request.product === 'savings') {
            const intent = cardEntryId.current
              ? await savingsApi.getPaymentIntent(request.workspaceId, cardEntryId.current)
              : null;
            const status = String(intent?.status || '').toLowerCase();
            if (status === 'completed' || status === 'success') {
              stopCardPolling();
              setCardPhase('success');
              queryClient.invalidateQueries();
              try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
              return;
            }
            if (status === 'failed' || status === 'cancelled' || status === 'expired') {
              stopCardPolling();
              setCardPhase('failed');
              setFormError(t('errPaymentFailed'));
              try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
              return;
            }
            if (tries >= 40) {
              stopCardPolling();
              setCardPhase('timeout');
              setFormError(t('timeoutDesc'));
            }
            return;
          }
          const wallet = await financeApi.getWallet(request.workspaceId);
          const entries: any[] = [
            ...(wallet?.member_wallet?.entries || []),
            ...(wallet?.entries || []),
          ];
          const entry = entries.find((e) => String(e?._id || e?.id) === cardEntryId.current);
          const status = String(entry?.status || '').toLowerCase();
          if (status === 'completed') {
            stopCardPolling();
            setCardPhase('success');
            queryClient.invalidateQueries();
            try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
          } else if (status === 'failed' || status === 'cancelled') {
            stopCardPolling();
            setCardPhase('failed');
            setFormError(t('errPaymentFailed'));
            try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
          } else if (tries >= 40) {
            stopCardPolling();
            setCardPhase('timeout');
            setFormError(t('timeoutDesc'));
          }
        } catch { /* poll errors never fail the payment */ }
      })();
    }, 3000);
  };

  const startCardDeposit = async (pin?: string) => {
    if (cardPhase === 'redirecting' || cardPhase === 'confirming') return;
    setFormError('');
    setCardPhase('redirecting');
    try {
      if (isContributionCard) {
        const data: any = await contributionsApi.payByCard({
          obligationId: request.obligationId,
          planId: request.planId,
          amount: effectiveAmount,
          callbackUrl: 'chamamobile://payment-return',
        });
        const payload = data?.data || data;
        const authUrl = payload?.providerResponse?.authorizationUrl || payload?.authorizationUrl;
        if (!authUrl) throw new Error(t('errCardStart'));
        cardEntryId.current = payload?.paymentIntentId ? String(payload.paymentIntentId) : null;
        try {
          await WebBrowser.openAuthSessionAsync(authUrl, 'chamamobile://payment-return');
        } catch { /* browser dismissal still leaves the intent to reconcile */ }
        setCardPhase('confirming');
        startCardPolling();
        return;
      }
      if (request.product === 'savings') {
        const data = await savingsApi.depositCard(request.workspaceId, {
          amount: effectiveAmount,
          callbackUrl: 'chamamobile://payment-return',
        });
        const authUrl = data?.authorizationUrl;
        if (!authUrl) throw new Error(t('errCardStart'));
        cardEntryId.current = data?.paymentIntent?._id ? String(data.paymentIntent._id) : null;
        try {
          await WebBrowser.openAuthSessionAsync(authUrl, 'chamamobile://payment-return');
        } catch { /* browser dismissal still leaves the intent to reconcile */ }
        setCardPhase('confirming');
        startCardPolling();
        return;
      }
      const data: any = await financeApi.depositWallet(request.workspaceId, {
        amount: effectiveAmount,
        pin,
        provider: 'paystack',
        callbackUrl: 'chamamobile://payment-return',
      });
      const authUrl = data?.authorizationUrl;
      if (!authUrl) throw new Error(t('errCardStart'));
      cardEntryId.current = data?.entry?._id ? String(data.entry._id) : null;
      try {
        await WebBrowser.openAuthSessionAsync(authUrl, 'chamamobile://payment-return');
      } catch { /* browser dismissal still leaves the entry to reconcile */ }
      setCardPhase('confirming');
      startCardPolling();
    } catch (err: any) {
      setCardPhase('idle');
      setFormError(err?.response?.data?.message || err?.message || t('errCardStart'));
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
    }
  };

  // Engine failures surface inline — derived, no effect needed.
  const terminalError =
    (flow.phase === 'failed' || flow.phase === 'timeout') && !flow.busy
      ? flow.error || (flow.phase === 'timeout' ? t('errPaymentTimeout') : t('errPaymentFailed'))
      : '';
  const shownError = formError || terminalError;

  // Short verify code derived from the backend payment reference — lets a
  // member or official match a shared receipt back to the ledger/audit entry.
  const receiptRef = String(flow.result?.paymentIntentId || flow.result?.entryId || '');
  const verifyCode = receiptRef
    ? `VC-${receiptRef.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase()}`
    : '';

  const receiptLines = useMemo(() => [
    `Chama: ${workspace?.name || '—'}`,
    `For: ${request.title}`,
    `Amount: ${formatKes(amount)}`,
    `Paid via: ${isCardDeposit ? 'Card' : isWalletPay ? t('walletMethod') : `M-Pesa (${normalizeKenyanPhone(phone)})`}`,
    `Date: ${new Date().toLocaleString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`,
    flow.result?.paymentIntentId ? `Reference: ${flow.result.paymentIntentId}` : '',
    flow.result?.entryId ? `Reference: ${flow.result.entryId}` : '',
    verifyCode ? `Verify code: ${verifyCode}` : '',
    'Verified by VeriCircle',
  ].filter(Boolean), [request.title, amount, phone, workspace?.name, flow.result, isCardDeposit, isWalletPay, verifyCode, t]);

  // Wallet spend settles synchronously — no STK prompt, no polling. The PIN
  // was already collected by the PinPad step before begin() runs.
  const startWalletPay = async (pin?: string) => {
    if (!pin) {
      setFormError(t('walletPinRequired'));
      setPinStep(true);
      return;
    }
    setFormError('');
    setCardPhase('confirming');
    try {
      if (request.product === 'loanRepayment') {
        if (!request.loanId) throw new Error('Loan id is required');
        await loansApi.walletRepay(request.workspaceId, request.loanId, {
          amount: effectiveAmount,
          wallet_pin: pin,
        });
      } else if (request.product === 'chamaContribution') {
        if (!request.chamaContributionId) throw new Error('Contribution id is required');
        await chamaContributionsApi.contributeWallet(
          request.workspaceId,
          request.chamaContributionId,
          effectiveAmount,
          pin,
        );
      } else if (request.product === 'savings') {
        await savingsApi.depositWallet(request.workspaceId, {
          amount: effectiveAmount,
          walletPin: pin,
        });
      } else {
        await contributionsApi.payFromWallet({
          obligationId: request.obligationId,
          planId: request.planId,
          amount: effectiveAmount,
          walletPin: pin,
          membershipId: request.membershipId,
        });
      }
      setCardPhase('success');
      setPinStep(false);
      queryClient.invalidateQueries();
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
    } catch (err: any) {
      setCardPhase('idle');
      setFormError(err?.response?.data?.message || err?.message || t('errPaymentFailed'));
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
    }
  };

  const begin = async (pin?: string) => {
    setFormError('');
    if (!amountValid) {
      setFormError(t('errWholeAmount'));
      return;
    }
    if (!phoneValid) {
      setFormError(t('errInvalidPhone'));
      return;
    }
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    if (isCardDeposit) {
      await startCardDeposit(pin);
      return;
    }
    if (isWalletPay) {
      await startWalletPay(pin);
      return;
    }
    await flow.start({
      product: request.product,
      amount: effectiveAmount,
      phone,
      workspaceId: request.workspaceId,
      ownerType: request.ownerType,
      obligationId: request.obligationId,
      planId: request.planId,
      membershipId: request.membershipId,
      pledgeId: request.pledgeId,
      loanId: request.loanId,
      chamaContributionId: request.chamaContributionId,
      pin,
      label: request.title,
      accountReference: request.accountReference || request.title,
      transactionDescription: request.transactionDescription,
    });
  };

  const onPayPress = async () => {
    if (!amountValid) {
      setFormError(t('errWholeAmount'));
      return;
    }
    if (!phoneValid) {
      setFormError(t('errInvalidPhone'));
      return;
    }
    // Wallet products (top-up/withdrawal) and wallet-balance spends both need
    // the server-verified PIN before anything moves.
    if (walletFlow || isWalletPay) {
      setPinStep(true);
      return;
    }
    await begin();
  };

  const busy = flow.busy;
  const waiting = flow.phase === 'pin' || flow.phase === 'confirming';
  const timedOut = flow.phase === 'timeout';
  const cardActive = cardPhase === 'redirecting' || cardPhase === 'confirming';
  const cardTimedOut = cardPhase === 'timeout';
  const anyTimedOut = timedOut || cardTimedOut;
  const showForm = !busy && !anyTimedOut && !cardActive && flow.phase !== 'success' && cardPhase !== 'success' && cardPhase !== 'failed' && !(pinStep && (walletFlow || isWalletPay));

  return (
    <Modal transparent visible animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TouchableWithoutFeedback onPress={busy ? undefined : close}>
          <View style={styles.overlay} />
        </TouchableWithoutFeedback>

        <View style={[styles.sheet, { paddingBottom: Math.max(36, insets.bottom + 20) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {flow.phase === 'success' ? t('paymentSuccess') : request.title}
            </Text>
            <Pressable onPress={close} hitSlop={12} style={styles.closeBtn} accessibilityRole="button">
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* ── Success ─────────────────────────────────────────── */}
            {(flow.phase === 'success' || cardPhase === 'success') && (
              <>
                <Card style={styles.stateCard}>
                  <Text style={styles.stateIcon}>✓</Text>
                  <Text style={styles.stateTitle}>
                    {isWithdraw ? t('withdrawalSent') : t('paymentSuccess')}
                  </Text>
                  <Text style={styles.description}>
                    {isWithdraw
                      ? t('withdrawalProcessing')
                      : t('paidTo', { amount: formatKes(effectiveAmount), name: workspace?.name || t('yourChama') })}
                  </Text>
                </Card>
                <PdfShareButton
                  title={request.receiptTitle || t('receiptTitle', { name: workspace?.name || t('fallbackChamaShort') })}
                  lines={receiptLines}
                />
                <PrimaryButton
                  title={t('done')}
                  onPress={() => {
                    // Persist the method that just worked — wallet rails
                    // (deposit/withdraw) don't offer a chooser, so skip them.
                    if (!walletFlow && methodOptions.length > 1) {
                      void SecureStore.setItemAsync(LAST_PAY_METHOD_KEY, payMethod).catch(() => {});
                    }
                    flow.reset();
                    onDone?.();
                    onClose();
                  }}
                />
              </>
            )}

            {/* ── Busy: sending / pin / confirming / timeout ──────── */}
            {busy || anyTimedOut || cardActive ? (
              <>
                <Card style={styles.stateCard}>
                  <Text style={styles.stateIcon}>⌁</Text>
                  <Text style={styles.stateTitle}>
                    {flow.phase === 'sending'
                      ? t('startingSecure')
                      : cardTimedOut
                        ? t('timeoutTitle')
                        : cardPhase === 'redirecting'
                          ? t('cardRedirecting')
                          : cardPhase === 'confirming'
                            ? t('cardConfirming')
                            : timedOut
                              ? t('timeoutTitle')
                              : isWithdraw
                                ? t('withdrawalProcessing')
                                : flow.confirming
                                  ? t('confirmingPayment')
                                  : t('enterMpesaPin')}
                  </Text>
                  <Text style={styles.description}>
                    {flow.phase === 'sending'
                      ? t('contactingMpesa')
                      : cardPhase === 'redirecting'
                        ? t('cardRedirectDesc')
                        : cardActive
                          ? `${formatKes(effectiveAmount)} · ${isWalletPay ? t('walletMethod') : t('cardMethod')}`
                          : timedOut || cardTimedOut
                            ? t('timeoutDesc')
                            : isWithdraw
                              ? `${formatKes(effectiveAmount)} · ${normalizeKenyanPhone(phone)}`
                              : flow.confirming
                                ? t('confirmingDesc', { amount: formatKes(effectiveAmount), phone: normalizeKenyanPhone(phone) })
                                : t('promptSent', { amount: formatKes(effectiveAmount), phone: normalizeKenyanPhone(phone) })}
                  </Text>
                  {waiting && !isWithdraw && !cardActive && (
                    <Text style={styles.timer}>{t('waitingConfirmation', { seconds: flow.secondsLeft })}</Text>
                  )}
                  {anyTimedOut && (
                    <>
                      <Text style={styles.description}>{t('timeoutHint')}</Text>
                      <PrimaryButton
                        title={t('checkStatus')}
                        onPress={() => {
                          if (cardTimedOut) {
                            setCardPhase('confirming');
                            startCardPolling();
                          } else {
                            void flow.reconcileNow();
                          }
                        }}
                      />
                    </>
                  )}
                </Card>
                {anyTimedOut ? (
                  <Text
                    onPress={() => {
                      if (cardTimedOut) {
                        stopCardPolling();
                        setCardPhase('idle');
                        setFormError('');
                      } else {
                        void flow.retry();
                      }
                    }}
                    style={styles.link}
                  >
                    {t('retryPayment')}
                  </Text>
                ) : cardActive ? (
                  <Text
                    onPress={() => {
                      stopCardPolling();
                      setCardPhase('idle');
                      setPinStep(false);
                    }}
                    style={styles.link}
                  >
                    {t('cancelPayment')}
                  </Text>
                ) : (
                  <Text onPress={flow.cancel} style={styles.link}>{t('cancelPayment')}</Text>
                )}
              </>
            ) : null}

            {/* ── Wallet PIN step ─────────────────────────────────── */}
            {!busy && !anyTimedOut && !cardActive && flow.phase !== 'success' && cardPhase !== 'success' && pinStep && (walletFlow || isWalletPay) && (
              <>
                <PinPad
                  length={6}
                  minLength={4}
                  title={t('walletPinTitle')}
                  subtitle={t('walletPinSub')}
                  error={shownError || undefined}
                  onComplete={(pin) => { void begin(pin); }}
                />
                <Text onPress={() => setPinStep(false)} style={styles.link}>{t('backLabel')}</Text>
              </>
            )}

            {/* ── Form ────────────────────────────────────────────── */}
            {showForm && (
              <>
                {!request.fixedAmount && (
                  <View style={styles.fieldWrap}>
                    <Text style={styles.fieldLabel}>{t('amountKes')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="0"
                      placeholderTextColor="#98a8a0"
                      keyboardType="number-pad"
                      inputMode="numeric"
                      value={amount}
                      onChangeText={setAmount}
                    />
                  </View>
                )}
                {methodOptions.length > 1 && (
                  <View style={styles.fieldWrap}>
                    <Text style={styles.fieldLabel}>{t('payMethodLabel')}</Text>
                    <View style={styles.methodRow}>
                      {methodOptions.map((option) => (
                        <Pressable
                          key={option}
                          onPress={() => setPayMethod(option as 'mpesa' | 'card' | 'wallet')}
                          style={[styles.methodChip, payMethod === option && styles.methodChipActive]}
                          accessibilityRole="button"
                        >
                          <Text style={[styles.methodChipText, payMethod === option && styles.methodChipTextActive]}>
                            {option === 'card' ? t('cardMethod') : option === 'wallet' ? t('walletMethod') : 'M-Pesa'}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    {isWalletPay && walletBalance != null && (
                      <Text style={styles.hintText}>
                        {t('walletBalanceHint', { amount: formatKes(walletBalance) })}
                      </Text>
                    )}
                  </View>
                )}
                {!isCardDeposit && !isWalletPay && (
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
                )}
                {isCardDeposit && <Text style={styles.hintText}>{t('cardRedirectDesc')}</Text>}
                {isWalletPay && walletBalance != null && effectiveAmount > walletBalance && (
                  <Text style={styles.error}>{t('walletInsufficient', { amount: formatKes(walletBalance) })}</Text>
                )}
                {request.maxAmount ? (
                  <Text style={styles.hintText}>{t('upToAmountErr', { amount: formatKes(request.maxAmount) })}</Text>
                ) : null}
                {shownError ? <Text style={styles.error}>{shownError}</Text> : null}
                {(walletFlow || isWalletPay) && shownError && /pin/i.test(shownError) ? (
                  <Text
                    onPress={() => { close(); router.push('/wallet-pin' as any); }}
                    style={styles.link}
                  >
                    {t('walletPinSet')}
                  </Text>
                ) : null}
                <PrimaryButton
                  title={
                    request.fixedAmount && request.amount
                      ? isCardDeposit
                        ? t('payAmountCard', { amount: formatKes(request.amount) })
                        : isWalletPay
                          ? t('payAmountWallet', { amount: formatKes(request.amount) })
                          : t('payAmountMpesa', { amount: formatKes(request.amount) })
                      : isCardDeposit
                        ? t('payWithCard')
                        : isWalletPay
                          ? t('payWithWallet')
                          : t('payWithMpesa')
                  }
                  onPress={() => { void onPayPress(); }}
                  disabled={!amountValid}
                />
                {(flow.phase === 'failed' || flow.phase === 'timeout') && (
                  <PrimaryButton title={t('tryAgain')} onPress={() => { setFormError(''); void flow.retry(); }} />
                )}
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: c.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: 36,
    maxHeight: '88%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.line,
    alignSelf: 'center',
    marginTop: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: c.ink,
    flex: 1,
    marginRight: 12,
  },
  closeBtn: { padding: 4 },
  body: { padding: 18, gap: 12 },
  fieldWrap: { gap: 6 },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: c.muted,
    letterSpacing: 0.4,
  },
  input: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: c.ink,
    backgroundColor: '#fff',
  },
  hintText: { fontSize: 12, color: c.muted },
  methodRow: { flexDirection: 'row', gap: 8 },
  methodChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: '#fff',
  },
  methodChipActive: { borderColor: c.green, backgroundColor: c.green },
  methodChipText: { fontSize: 13, fontWeight: '800', color: c.muted },
  methodChipTextActive: { color: '#fff' },
  error: { color: c.red, fontSize: 14, lineHeight: 20 },
  stateCard: { alignItems: 'center', paddingVertical: 24, gap: 10 },
  stateIcon: { color: c.green, fontSize: 40, lineHeight: 50, fontWeight: '900' },
  stateTitle: { color: c.ink, fontSize: 19, fontWeight: '900', textAlign: 'center' },
  description: { color: c.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  timer: { color: c.orange, fontWeight: '700', marginTop: 6 },
  link: { color: c.muted, fontWeight: '800', textAlign: 'center', paddingVertical: 10 },
}));
