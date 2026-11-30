import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toastApi } from '@/src/components/DialogHost';
import { reconcilePendingPayment, getPendingPayment } from './pendingPayment';
import { formatKes } from '../../components/ui';

/**
 * Runs once per app launch: reconciles any M-Pesa payment the user started
 * but closed the app during, then refreshes the financial caches.
 */
export default function PendingPaymentReconciler() {
  const queryClient = useQueryClient();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    (async () => {
      try {
        const before = await getPendingPayment();
        const result = await reconcilePendingPayment();
        if (result.status === 'none') return;

        // Money may have moved — refresh balances, obligations, loans.
        queryClient.invalidateQueries();

        if (result.status === 'completed' && before) {
          toastApi.success(
            `Payment received — ${formatKes(before.amount)} was confirmed${before.label ? ` for ${before.label}` : ''}.`
          );
        } else if (result.status === 'failed' && before) {
          toastApi.error('Payment failed — your M-Pesa payment did not go through. You can try again from Money.');
        }
      } catch { /* reconciliation is best-effort */ }
    })();
  }, [queryClient]);

  return null;
}
