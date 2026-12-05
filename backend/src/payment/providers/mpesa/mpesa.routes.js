import express from 'express';

import {
  initiateStkPush, // RENAMED: was initiateContributionStkPush
  handleMpesaCallback,
  handleB2cResult,
  handleTransactionStatusResult,
  handleTransactionStatusTimeout,
  handlePullTransactionsResult,
  registerPullTransactionsHandler,
  queryMpesaPayment,
  getPaymentIntentStatus,
} from './mpesa.controller.js';

// ============================================================
// MIDDLEWARE
// ============================================================

import { protect } from '../../../middleware/auth.middleware.js';
import { requireAdmin } from '../../../middleware/admin.middleware.js';

// ============================================================
// ROUTER
// ============================================================

const router = express.Router();

// ============================================================
// MEMBER PAYMENT - GENERIC STK PUSH
// ============================================================
// Body must include: { amount, phoneNumber, productType: 'savings' | 'contribution' | 'mgr', ...ids }
// productType tells PaymentEngine/FinanceEngine how to route the GL
router.post(
  "/stk-push",
  protect,
  initiateStkPush
);

// Backward compatibility for old frontend
router.post(
  "/contributions/stk-push",
  protect,
  initiateStkPush
);

// ============================================================
// PAYMENT INTENT STATUS - FOR FRONTEND POLLING
// ============================================================

router.get(
  "/payment-intents/:paymentIntentId",
  protect,
  getPaymentIntentStatus
);

// ============================================================
// M-PESA CALLBACKS - PUBLIC, NO AUTH
// ============================================================

router.post(
  "/callback",
  express.json({ limit: '1mb' }), // Saf sends big payload
  handleMpesaCallback
);

router.post(
  "/b2c/result",
  express.json({ limit: '1mb' }),
  handleB2cResult
);

// Result/timeout callbacks for the Transaction Status API — only used by
// the loan disbursement reconciliation sweep as a backstop when the
// /b2c/result webhook above never arrives (see jobs/loanDisbursementReconciliation.job.js).
router.post(
  "/transactionstatus/result",
  express.json({ limit: '1mb' }),
  handleTransactionStatusResult
);

router.post(
  "/transactionstatus/timeout",
  express.json({ limit: '1mb' }),
  handleTransactionStatusTimeout
);

// Result callback for the Pull Transactions API — the daily ledger
// reconciliation job queues a pull; Safaricom delivers the shortcode
// statement here (see jobs/ledgerIntegrity.job.js).
router.post(
  "/pulltransactions/result",
  express.json({ limit: '5mb' }),
  handlePullTransactionsResult
);

// One-time ops step: register this shortcode for Pull Transactions so the
// daily ledger job's statement pulls have somewhere to deliver. Admin only.
router.post(
  "/pulltransactions/register",
  protect,
  requireAdmin,
  registerPullTransactionsHandler
);

// ============================================================
// STK QUERY - FOR MANUAL RECONCILE BUTTON
// ============================================================

router.post(
  "/query",
  protect,
  queryMpesaPayment
);

export default router;