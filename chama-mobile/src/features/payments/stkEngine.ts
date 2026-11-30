import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import * as Haptics from '@/src/settings/haptics';
import { useQueryClient } from '@tanstack/react-query';
import api, { unwrap, getFreshAccessToken } from '../../api/client';
import {
  savePendingPayment,
  clearPendingPayment,
  type PendingPayment,
} from './pendingPayment';
import { financeApi } from '../finance/api';

// ─────────────────────────────────────────────────────────────────────────────
// Shared STK push engine — one flow for every money product.
//
// Phases mirror the web's useStkPushFlow:
//   idle → sending → pin ("check your phone") → confirming → success | failed |
//   cancelled | timeout
//
// Completion detection: socket `payment:status` first (matched by
// paymentIntentId / checkoutRequestId), HTTP polling as backup, plus an
// early check ~1.5s after the prompt is sent. Only terminal statuses
// resolve the flow. Poll errors never fail the payment.
// ─────────────────────────────────────────────────────────────────────────────

export type StkPhase =
  | 'idle'
  | 'sending'
  | 'pin'
  | 'confirming'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'timeout';

export type StkProduct =
  | 'contribution'
  | 'mgr'
  | 'savings'
  | 'groupPledge'
  | 'walletDeposit'
  | 'walletWithdraw'
  | 'loanRepayment'
  | 'chamaContribution';

export type StkStartParams = {
  product: StkProduct;
  amount: number;
  phone: string;
  workspaceId: string;
  ownerType?: 'Chama' | 'ContributionGroup';
  obligationId?: string;
  planId?: string;
  membershipId?: string;   // pay-on-behalf target (officials only)
  pledgeId?: string;
  loanId?: string;
  chamaContributionId?: string;
  pin?: string;
  label?: string;
  accountReference?: string;
  transactionDescription?: string;
};

export type StkResult = {
  paymentIntentId?: string;
  checkoutRequestId?: string;
  entryId?: string;
  reference?: string;
  customerMessage?: string;
  failureReason?: string;
};

const POLL_INTERVAL_MS = 3000;
const EARLY_CHECK_MS = 1500;
const CONFIRMING_AFTER_MS = 15000;
const FLOW_TIMEOUT_MS = 120000;
const MAX_COUNTDOWN = 60;

export function normalizeKenyanPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('0')) return `254${digits.slice(1)}`;
  if (digits.startsWith('7') || digits.startsWith('1')) return `254${digits}`;
  return digits;
}

export function isValidMpesaPhone(phone: string): boolean {
  return /^254[17]\d{8}$/.test(normalizeKenyanPhone(phone));
}

export function makeIdempotencyKey(prefix = 'mobile'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// ── Socket: one shared connection, ref-counted listeners ─────────────────────

type SocketListener = (payload: any) => void;
let sharedSocket: Socket | null = null;
let socketConnecting = false;
const socketListeners = new Set<SocketListener>();

async function ensureSocket() {
  if (sharedSocket || socketConnecting) return;
  socketConnecting = true;
  try {
    const token = await getFreshAccessToken();
    if (!token) return;
    const base = (api.defaults.baseURL || '').replace(/\/api(\/v\d+)?\/?$/, '');
    const socket = io(base, {
      // Re-evaluated on every (re)connect so an expired token gets refreshed.
      auth: (cb) => {
        void getFreshAccessToken().then((t) => cb(t ? { token: t } : {}));
      },
      transports: ['websocket', 'polling'],
    });
    socket.on('payment:status', (payload: any) => {
      socketListeners.forEach((fn) => {
        try { fn(payload); } catch { /* listener errors are isolated */ }
      });
    });
    sharedSocket = socket;
  } catch {
    // Socket is best-effort; polling covers everything.
  } finally {
    socketConnecting = false;
  }
}

function subscribePaymentStatus(listener: SocketListener): () => void {
  socketListeners.add(listener);
  void ensureSocket();
  return () => { socketListeners.delete(listener); };
}

// ── Product adapters ─────────────────────────────────────────────────────────

type Initiation = {
  paymentIntentId?: string;
  checkoutRequestId?: string;
  entryId?: string;
  reference?: string;
  customerMessage?: string;
};

async function initiatePayment(
  product: StkProduct,
  params: StkStartParams & { idempotencyKey: string },
): Promise<Initiation> {
  const { workspaceId } = params;
  const phone = normalizeKenyanPhone(params.phone);

  switch (product) {
    case 'contribution':
    case 'mgr': {
      const res = unwrap<any>(await api.post('/mpesa/stk-push', {
        amount: params.amount,
        phoneNumber: phone,
        productType: product === 'mgr' ? 'mgr' : 'contribution',
        chamaId: workspaceId,
        obligationId: params.obligationId,
        planId: params.planId,
        membershipId: params.membershipId,
        accountReference: params.accountReference || params.label || 'Contribution',
        transactionDescription: params.transactionDescription,
        idempotencyKey: params.idempotencyKey,
      }));
      const data = res?.data || res;
      return {
        paymentIntentId: data?.paymentIntentId || data?.paymentIntent?._id,
        checkoutRequestId: data?.checkoutRequestId,
        reference: data?.reference,
        customerMessage: data?.customerMessage || res?.message,
      };
    }

    case 'savings': {
      // Dedicated endpoint returns a nested { paymentIntent, stk } shape —
      // normalise it here so the engine only ever sees flat ids.
      const res = unwrap<any>(await api.post(`/chamas/${workspaceId}/savings/deposit`, {
        amount: params.amount,
        phoneNumber: phone,
        idempotencyKey: params.idempotencyKey,
      }));
      const data = res?.data || res;
      const intent = data?.paymentIntent || data?.intent || data;
      const stk = data?.stk || {};
      return {
        paymentIntentId: intent?._id || intent?.paymentIntentId || intent?.id,
        checkoutRequestId: stk?.CheckoutRequestID || stk?.checkoutRequestId || intent?.checkout_request_id,
        reference: intent?.reference,
        customerMessage: stk?.CustomerMessage || stk?.customerMessage,
      };
    }

    case 'groupPledge': {
      if (!params.pledgeId) throw new Error('Pledge id is required');
      const res = unwrap<any>(await api.post(
        `/contribution-groups/${workspaceId}/fund/pledges/${params.pledgeId}/payments/stk`,
        { amount: params.amount, phoneNumber: phone, idempotencyKey: params.idempotencyKey },
      ));
      const data = res?.data || res;
      const intent = data?.paymentIntent || data?.intent || data;
      return {
        paymentIntentId: intent?._id || intent?.paymentIntentId || intent?.id || data?.paymentIntentId,
        checkoutRequestId: intent?.checkout_request_id || data?.checkoutRequestId,
        reference: intent?.reference,
        customerMessage: intent?.customerMessage || data?.customerMessage || res?.message,
      };
    }

    case 'loanRepayment': {
      if (!params.loanId) throw new Error('Loan id is required');
      // Dedicated endpoint — returns { loan, stk }; no PaymentIntent is created.
      // Completion is reconciled server-side via the shared M-Pesa callback and
      // shows up as pending_repayment clearing + a new repayment record.
      const res = unwrap<any>(await api.post(
        `/chamas/${workspaceId}/loans/${params.loanId}/repayments/stk`,
        { amount: params.amount, phone_number: phone },
      ));
      const stk = res?.stk || res?.data?.stk || {};
      return {
        checkoutRequestId: stk?.CheckoutRequestID || stk?.checkoutRequestId || stk?.checkout_request_id,
        reference: stk?.MerchantRequestID || res?.loan?.reference,
        customerMessage: stk?.CustomerMessage || stk?.customerMessage || res?.message,
      };
    }

    case 'chamaContribution': {
      if (!params.chamaContributionId) throw new Error('Contribution id is required');
      // Returns { intent: { _id }, stk } — a normal PaymentIntent tracked
      // by the shared /mpesa/payment-intents status endpoint.
      const res = unwrap<any>(await api.post(
        `/chamas/${workspaceId}/chama-contributions/${params.chamaContributionId}/contribute`,
        { amount: params.amount, phone_number: phone },
      ));
      const data = res?.data || res;
      const intent = data?.intent || data?.paymentIntent || data;
      const stk = data?.stk || {};
      return {
        paymentIntentId: intent?._id || intent?.paymentIntentId || intent?.id,
        checkoutRequestId: stk?.CheckoutRequestID || stk?.checkoutRequestId || intent?.checkout_request_id,
        reference: intent?.reference,
        customerMessage: stk?.CustomerMessage || stk?.customerMessage || res?.message,
      };
    }

    case 'walletDeposit':
    case 'walletWithdraw': {
      if (!params.pin) throw new Error('Wallet PIN is required');
      const verb = product === 'walletDeposit' ? 'deposit' : 'withdraw';
      const res = unwrap<any>(await api.post(`/workspaces/${workspaceId}/finance/wallet/${verb}`, {
        amount: params.amount,
        phoneNumber: phone,
        pin: params.pin,
      }));
      const data = res?.data || res;
      const entry = data?.entry || data;
      return {
        entryId: entry?._id || entry?.id,
        checkoutRequestId: entry?.checkout_request_id,
        customerMessage: res?.message || data?.customerMessage || data?.message,
      };
    }
  }
}

// ── Status checks ────────────────────────────────────────────────────────────

const INTENT_TERMINAL: Record<string, 'success' | 'failed'> = {
  completed: 'success',
  failed: 'failed',
  cancelled: 'failed',
  expired: 'failed',
  timeout: 'failed',
};

function intentTerminal(status: string): 'success' | 'failed' | null {
  return INTENT_TERMINAL[status.toLowerCase()] || null;
}

async function checkIntentStatus(paymentIntentId: string): Promise<{
  terminal: 'success' | 'failed' | null;
  failureReason?: string;
}> {
  const res = unwrap<any>(await api.get(`/mpesa/payment-intents/${paymentIntentId}`));
  const intent = res?.paymentIntent || res?.data || res;
  const status = String(intent?.status || '').toLowerCase();
  const terminal = intentTerminal(status);
  if (!terminal) return { terminal: null };
  return {
    terminal,
    failureReason: terminal === 'failed'
      ? (intent?.failure_reason || intent?.failureReason || undefined)
      : undefined,
  };
}

async function checkWalletEntryStatus(
  workspaceId: string,
  entryId: string,
): Promise<{ terminal: 'success' | 'failed' | null; failureReason?: string }> {
  const wallet = await financeApi.getWallet(workspaceId);
  const entries: any[] = [
    ...(wallet?.member_wallet?.entries || []),
    ...(wallet?.entries || []),
    ...(wallet?.withdrawals?.items || []),
  ];
  const entry = entries.find((e) => String(e?._id || e?.id) === String(entryId));
  if (!entry) return { terminal: null };
  const status = String(entry.status || '').toLowerCase();
  if (status === 'completed' || status === 'paid' || status === 'settled') return { terminal: 'success' };
  if (status === 'failed' || status === 'rejected' || status === 'cancelled') {
    return { terminal: 'failed', failureReason: entry.failure_reason || entry.reason };
  }
  return { terminal: null };
}

type Tracking = {
  kind: 'intent' | 'wallet' | 'loan';
  id: string;
  workspaceId: string;
  loanId?: string;
  checkoutRequestId?: string;
  since?: number;
};

async function checkStatus(track: Tracking): Promise<{
  terminal: 'success' | 'failed' | null;
  failureReason?: string;
}> {
  if (track.kind === 'wallet') {
    return checkWalletEntryStatus(track.workspaceId, track.id);
  }
  if (track.kind === 'loan') {
    return checkLoanRepaymentStatus(track);
  }
  return checkIntentStatus(track.id);
}

// Loan STK repayments have no PaymentIntent — the backend clears
// loan.pending_repayment on callback and records a repayment on success.
async function checkLoanRepaymentStatus(track: Tracking): Promise<{
  terminal: 'success' | 'failed' | null;
  failureReason?: string;
}> {
  const loanPath = `/chamas/${track.workspaceId}/loans/${track.loanId}`;
  const loan = unwrap<any>(await api.get(loanPath));
  const pendingCrt = loan?.pending_repayment?.checkout_request_id;
  if (pendingCrt) {
    // Still awaiting Safaricom callback — unless a newer attempt replaced it.
    if (track.checkoutRequestId && String(pendingCrt) === String(track.checkoutRequestId)) {
      return { terminal: null };
    }
    return { terminal: 'failed', failureReason: 'This repayment attempt was replaced by a newer one.' };
  }
  // Pending cleared — did a repayment actually get recorded?
  const since = track.since ?? 0;
  const reps = unwrap<any>(await api.get(`${loanPath}/repayments`));
  const list: any[] = Array.isArray(reps) ? reps : reps?.repayments || reps?.items || [];
  const found = list.some((r) => {
    const at = new Date(r?.created_at || r?.createdAt || 0).getTime();
    return Number.isFinite(at) && at >= since - 10_000;
  });
  return found
    ? { terminal: 'success' }
    : { terminal: 'failed', failureReason: 'M-Pesa did not complete the repayment.' };
}

// ── The hook ─────────────────────────────────────────────────────────────────

export function useStkFlow() {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<StkPhase>('idle');
  const [error, setError] = useState('');
  const [result, setResult] = useState<StkResult | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(MAX_COUNTDOWN);
  const [confirming, setConfirming] = useState(false);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const intervals = useRef<ReturnType<typeof setInterval>[]>([]);
  const attempt = useRef<{ params: StkStartParams; idempotencyKey: string } | null>(null);
  const waiter = useRef<((outcome: 'success' | 'failed' | 'timeout' | 'cancelled') => void) | null>(null);
  const tracking = useRef<Tracking | null>(null);
  const phaseRef = useRef<StkPhase>('idle');
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    intervals.current.forEach(clearInterval);
    timers.current = [];
    intervals.current = [];
  }, []);

  const finish = useCallback(async (
    outcome: 'success' | 'failed' | 'timeout',
    failureReason?: string,
  ) => {
    const w = waiter.current;
    waiter.current = null;
    w?.(outcome);
    clearTimers();
    unsubscribeAll();
    tracking.current = null;
    await clearPendingPayment();
    if (outcome === 'success') {
      setPhase('success');
      setResult((r) => ({ ...(r || {}), failureReason: undefined }));
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
      // Money moved — refresh every financial surface.
      queryClient.invalidateQueries();
    } else {
      setPhase(outcome);
      setError(failureReason || '');
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
    }
  }, [clearTimers, queryClient]);

  const pollOnce = useCallback(async () => {
    const track = tracking.current;
    if (!track || (phaseRef.current !== 'pin' && phaseRef.current !== 'confirming')) return;
    try {
      const status = await checkStatus(track);
      if (status.terminal === 'success') {
        await finish('success');
      } else if (status.terminal === 'failed') {
        await finish('failed', status.failureReason);
      }
      // Poll errors and non-terminal states are retried on the next tick.
    } catch { /* never fail the payment on a missed check */ }
  }, [finish]);

  const startTracking = useCallback((track: Tracking) => {
    clearTimers();
    tracking.current = track;
    setPhase('pin');
    setConfirming(false);
    setSecondsLeft(MAX_COUNTDOWN);
    setError('');

    // Socket listener — resolves instantly when the backend emits.
    const unsubscribe = subscribePaymentStatus((payload: any) => {
      if (phaseRef.current !== 'pin' && phaseRef.current !== 'confirming') return;
      const matches =
        (payload?.paymentIntentId && track.id && String(payload.paymentIntentId) === String(track.id)) ||
        (track.checkoutRequestId && payload?.checkoutRequestId && String(payload.checkoutRequestId) === String(track.checkoutRequestId));
      if (!matches) return;
      unsubscribe();
      activeUnsubscribes.delete(unsubscribe);
      const status = String(payload?.status || '').toLowerCase();
      if (status === 'completed') void finish('success');
      else if (status === 'failed' || status === 'cancelled') {
        void finish('failed', payload?.failureReason || undefined);
      }
    });
    activeUnsubscribes.add(unsubscribe);
    timers.current.push(setTimeout(() => {
      unsubscribe();
      activeUnsubscribes.delete(unsubscribe);
    }, FLOW_TIMEOUT_MS + 5000));

    // Early check, then interval polling.
    timers.current.push(setTimeout(() => void pollOnce(), EARLY_CHECK_MS));
    intervals.current.push(setInterval(() => void pollOnce(), POLL_INTERVAL_MS));

    // "Check your phone" → "Confirming" stage change + countdown + hard timeout.
    timers.current.push(setTimeout(() => setConfirming(true), CONFIRMING_AFTER_MS));
    intervals.current.push(setInterval(() => {
      setSecondsLeft((v) => Math.max(0, v - 1));
    }, 1000));
    timers.current.push(setTimeout(() => {
      if (phaseRef.current === 'pin' || phaseRef.current === 'confirming') {
        void finish('timeout');
      }
    }, FLOW_TIMEOUT_MS));
  }, [clearTimers, finish, pollOnce]);

  const start = useCallback(async (params: StkStartParams) => {
    if (phaseRef.current === 'sending' || phaseRef.current === 'pin' || phaseRef.current === 'confirming') return;
    setError('');
    setResult(null);
    setPhase('sending');

    // One idempotency key per attempt; retries of THIS attempt reuse it.
    const idempotencyKey = makeIdempotencyKey(`stk-${params.product}`);
    attempt.current = { params, idempotencyKey };

    try {
      const initiation = await initiatePayment(params.product, { ...params, idempotencyKey });
      const isWallet = params.product === 'walletDeposit' || params.product === 'walletWithdraw';
      const isLoan = params.product === 'loanRepayment';
      const trackId = isWallet
        ? initiation.entryId
        : isLoan
          ? (initiation.checkoutRequestId || initiation.reference || params.loanId)
          : initiation.paymentIntentId;
      if (!trackId) throw new Error('No payment reference returned');

      setResult(initiation);

      // Persist so a mid-payment app close can be reconciled on next launch.
      const pending: Omit<PendingPayment, 'createdAt'> = {
        paymentIntentId: String(isWallet ? (initiation.entryId || '') : isLoan ? (initiation.checkoutRequestId || initiation.reference || '') : (initiation.paymentIntentId || '')),
        workspaceId: params.workspaceId,
        ownerType: params.ownerType || 'Chama',
        amount: params.amount,
        phone: normalizeKenyanPhone(params.phone),
        label: params.label,
        kind: isWallet ? 'wallet' : 'intent',
        product: params.product,
        entryId: initiation.entryId,
        checkoutRequestId: initiation.checkoutRequestId,
        loanId: params.loanId,
      };
      await savePendingPayment(pending);

      startTracking({
        kind: isWallet ? 'wallet' : isLoan ? 'loan' : 'intent',
        id: String(trackId),
        workspaceId: params.workspaceId,
        loanId: params.loanId,
        checkoutRequestId: initiation.checkoutRequestId,
        since: Date.now(),
      });
    } catch (err: any) {
      setPhase('idle');
      setError(err?.response?.data?.message || err?.message || 'Could not start the M-Pesa prompt.');
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch {}
    }
  }, [startTracking]);

  // Re-run the last attempt with the same idempotency key (safe retry).
  const retry = useCallback(async () => {
    const last = attempt.current;
    if (!last) return;
    setPhase('sending');
    setError('');
    try {
      const initiation = await initiatePayment(last.params.product, { ...last.params, idempotencyKey: last.idempotencyKey });
      const isWallet = last.params.product === 'walletDeposit' || last.params.product === 'walletWithdraw';
      const isLoan = last.params.product === 'loanRepayment';
      const trackId = isWallet
        ? initiation.entryId
        : isLoan
          ? (initiation.checkoutRequestId || initiation.reference || last.params.loanId)
          : initiation.paymentIntentId;
      if (!trackId) throw new Error('No payment reference returned');
      setResult(initiation);
      await savePendingPayment({
        paymentIntentId: String(isWallet ? (initiation.entryId || '') : isLoan ? (initiation.checkoutRequestId || initiation.reference || '') : (initiation.paymentIntentId || '')),
        workspaceId: last.params.workspaceId,
        ownerType: last.params.ownerType || 'Chama',
        amount: last.params.amount,
        phone: normalizeKenyanPhone(last.params.phone),
        label: last.params.label,
        kind: isWallet ? 'wallet' : 'intent',
        product: last.params.product,
        entryId: initiation.entryId,
        checkoutRequestId: initiation.checkoutRequestId,
        loanId: last.params.loanId,
      });
      startTracking({
        kind: isWallet ? 'wallet' : isLoan ? 'loan' : 'intent',
        id: String(trackId),
        workspaceId: last.params.workspaceId,
        loanId: last.params.loanId,
        checkoutRequestId: initiation.checkoutRequestId,
        since: Date.now(),
      });
    } catch (err: any) {
      setPhase('idle');
      setError(err?.response?.data?.message || err?.message || 'Could not start the M-Pesa prompt.');
    }
  }, [startTracking]);

  // Batch helper: start a payment and resolve when it reaches a terminal
  // phase. Used by "Pay all due" to run obligations sequentially.
  const run = useCallback(async (
    params: StkStartParams,
  ): Promise<'success' | 'failed' | 'timeout' | 'cancelled'> => {
    const outcome = await new Promise<'success' | 'failed' | 'timeout' | 'cancelled'>((resolve) => {
      waiter.current = resolve;
      void start(params).then(() => {
        // Initiation itself failed → phase back to idle with an error.
        if (phaseRef.current === 'idle') {
          waiter.current = null;
          resolve('failed');
        }
      });
    });
    return outcome;
  }, [start]);

  // Local cancel: stop tracking but KEEP the pending record — if the user
  // still completes the prompt on their phone, the launch reconciler catches it.
  const cancel = useCallback(() => {
    const w = waiter.current;
    waiter.current = null;
    w?.('cancelled');
    clearTimers();
    tracking.current = null;
    unsubscribeAll();
    setPhase('idle');
    setError('');
  }, [clearTimers]);

  const reset = useCallback(() => {
    const w = waiter.current;
    waiter.current = null;
    w?.('cancelled');
    clearTimers();
    tracking.current = null;
    unsubscribeAll();
    attempt.current = null;
    setPhase('idle');
    setError('');
    setResult(null);
    setConfirming(false);
    setSecondsLeft(MAX_COUNTDOWN);
  }, [clearTimers]);

  // "Paid but not updated?" — ask the backend to reconcile the intent now.
  const reconcileNow = useCallback(async () => {
    const track = tracking.current;
    if (!track || track.kind !== 'intent') {
      await pollOnce();
      return;
    }
    try {
      // Chama-scoped reconcile exists; groups fall back to a status re-check.
      await api.post(`/chamas/${track.workspaceId}/payment-intents/${track.id}/reconcile`).catch(() => null);
      await pollOnce();
    } catch { /* best effort */ }
  }, [pollOnce]);

  // Re-check immediately when the app returns to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void pollOnce();
    });
    return () => sub.remove();
  }, [pollOnce]);

  useEffect(() => () => { clearTimers(); unsubscribeAll(); }, [clearTimers]);

  return {
    phase,
    error,
    result,
    secondsLeft,
    confirming,
    busy: phase === 'sending' || phase === 'pin' || phase === 'confirming',
    start,
    run,
    retry,
    cancel,
    reset,
    reconcileNow,
  };
}

// Socket listeners are module-level; track unsubscribe fns per engine via a
// simple registry so cancel() can detach them.
const activeUnsubscribes = new Set<() => void>();
function unsubscribeAll() {
  activeUnsubscribes.forEach((fn) => fn());
  activeUnsubscribes.clear();
}
