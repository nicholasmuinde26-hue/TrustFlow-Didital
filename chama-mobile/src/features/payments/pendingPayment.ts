import * as SecureStore from 'expo-secure-store';
import api, { unwrap } from '../../api/client';
import { financeApi } from '../finance/api';

const STORAGE_KEY = 'pending_mpesa_payment';
// STK prompts older than this are treated as abandoned.
const MAX_AGE_MS = 15 * 60 * 1000;

export type PendingPayment = {
  paymentIntentId: string;
  workspaceId: string;
  ownerType: 'Chama' | 'ContributionGroup';
  amount: number;
  phone: string;
  label?: string;
  // 'intent' = PaymentIntent pipeline (contribution/mgr/savings/pledge);
  // 'wallet' = member-wallet entry tracked via the wallet endpoint.
  kind?: 'intent' | 'wallet';
  product?: string;
  entryId?: string;
  checkoutRequestId?: string;
  loanId?: string;
  createdAt: number;
};

export async function savePendingPayment(payment: Omit<PendingPayment, 'createdAt'>) {
  try {
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify({ ...payment, createdAt: Date.now() }));
  } catch { /* best effort */ }
}

export async function getPendingPayment(): Promise<PendingPayment | null> {
  try {
    const raw = await SecureStore.getItemAsync(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PendingPayment;
  } catch {
    return null;
  }
}

export async function clearPendingPayment() {
  try {
    await SecureStore.deleteItemAsync(STORAGE_KEY);
  } catch { /* best effort */ }
}

/**
 * Check a stored pending payment against the backend. Called on app launch
 * so a user who closed the app mid-payment still sees the outcome.
 */
export async function reconcilePendingPayment(): Promise<{
  status: 'completed' | 'failed' | 'pending' | 'none';
  payment?: PendingPayment;
}> {
  const payment = await getPendingPayment();
  if (!payment) return { status: 'none' };
  if (Date.now() - payment.createdAt > MAX_AGE_MS) {
    await clearPendingPayment();
    return { status: 'none' };
  }
  try {
    if (payment.kind === 'wallet' && payment.entryId) {
      const wallet = await financeApi.getWallet(payment.workspaceId);
      const entries: any[] = [
        ...(wallet?.member_wallet?.entries || []),
        ...(wallet?.entries || []),
        ...(wallet?.withdrawals?.items || []),
      ];
      const entry = entries.find((e) => String(e?._id || e?.id) === String(payment.entryId));
      if (!entry) return { status: 'pending', payment };
      const status = String(entry.status || '').toLowerCase();
      if (status === 'completed' || status === 'paid' || status === 'settled') {
        await clearPendingPayment();
        return { status: 'completed', payment };
      }
      if (['failed', 'rejected', 'cancelled'].includes(status)) {
        await clearPendingPayment();
        return { status: 'failed', payment };
      }
      return { status: 'pending', payment };
    }

    if (payment.product === 'loanRepayment' && payment.loanId) {
      const loan = unwrap<any>(await api.get(`/chamas/${payment.workspaceId}/loans/${payment.loanId}`));
      const pendingCrt = loan?.pending_repayment?.checkout_request_id;
      if (pendingCrt) return { status: 'pending', payment };
      const reps = unwrap<any>(await api.get(`/chamas/${payment.workspaceId}/loans/${payment.loanId}/repayments`));
      const list: any[] = Array.isArray(reps) ? reps : reps?.repayments || reps?.items || [];
      const found = list.some((r) => {
        const at = new Date(r?.created_at || r?.createdAt || 0).getTime();
        return Number.isFinite(at) && at >= payment.createdAt - 10_000;
      });
      if (found) {
        await clearPendingPayment();
        return { status: 'completed', payment };
      }
      await clearPendingPayment();
      return { status: 'failed', payment };
    }

    const path =
      payment.ownerType === 'ContributionGroup'
        ? `/mpesa/payment-intents/${payment.paymentIntentId}`
        : `/chamas/${payment.workspaceId}/payment-intents/${payment.paymentIntentId}`;
    const result = unwrap<any>(await api.get(path));
    const intent = result?.paymentIntent || result;
    const status = String(intent?.status || '').toLowerCase();
    if (status === 'completed') {
      await clearPendingPayment();
      return { status: 'completed', payment };
    }
    if (['failed', 'cancelled', 'expired', 'timeout'].includes(status)) {
      await clearPendingPayment();
      return { status: 'failed', payment };
    }
    return { status: 'pending', payment };
  } catch {
    return { status: 'pending', payment };
  }
}
