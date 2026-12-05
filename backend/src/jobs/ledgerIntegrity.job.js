/**
 * ============================================================================
 * LEDGER INTEGRITY + M-PESA RECONCILIATION JOB (daily)
 * ============================================================================
 *
 * The ledger is the source of truth for every chele in the system, so it
 * gets a daily health check on three axes:
 *
 *   1. DOUBLE-ENTRY BALANCE — every owner's posted LedgerEntry debits must
 *      equal credits (glBalance.service.js). An imbalance means a posting
 *      path bypassed the accounting engine or a write was lost mid-flight.
 *      Imbalance is reported to the audit log + admins, never auto-fixed.
 *
 *   2. STALE B2C PAYOUTS — outbound M-Pesa attempts accepted by Safaricom
 *      but never settled by a result callback get a Transaction Status
 *      query (Daraja's own "secondary reconciliation mechanism"). The
 *      answer lands on /mpesa/transactionstatus/result, which settles the
 *      B2cPayoutAttempt row.
 *
 *   3. STATEMENT RECONCILIATION — queues a Daraja Pull Transactions
 *      request for the previous day. Safaricom delivers the statement to
 *      MPESA_PULL_RESULT_URL (/mpesa/pulltransactions/result), which
 *      stores lines in MpesaStatementEntry; this job then matches them
 *      against C2bPayment (money in) and B2cPayoutAttempt (money out) and
 *      flags anything present on one side only.
 *
 * Read-only by design: it detects and reports, it never edits the ledger.
 * Corrections are reversals posted by a human, not silent fixes.
 * ============================================================================
 */

import Chama from "../models/Chama.js";
import C2bPayment from "../models/C2bPayment.js";
import MpesaStatementEntry from "../models/MpesaStatementEntry.js";
import mpesaService from "../payment/providers/mpesa/mpesa.service.js";
import { findUnbalancedOwners } from "../modules/finance/index.js";
import { listStaleSentAttempts } from "../services/b2cPayout.service.js";
import { createAuditLog, AUDIT_SCOPE_TYPES } from "../services/audit.service.js";
import { notifyWorkspace } from "../services/workspaceNotify.js";

const SWEEP_INTERVAL_MS = Number(process.env.LEDGER_INTEGRITY_INTERVAL_MS) || 24 * 60 * 60 * 1000; // daily
const B2C_STALE_MS = Number(process.env.B2C_RECONCILE_STALE_MS) || 30 * 60 * 1000;
const B2C_BATCH = Number(process.env.B2C_RECONCILE_BATCH) || 25;
const OWNER_TYPES = ['Chama', 'ContributionGroup', 'Business'];

let sweepInProgress = false;

const toMpesaDate = (date) => {
  // Daraja wants YYYYMMDDHHmmss in EAT (UTC+3).
  const eat = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  return eat.toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
};

// ----------------------------------------------------------
// 1. DOUBLE-ENTRY BALANCE
// ----------------------------------------------------------
const checkLedgerBalance = async () => {
  const problems = [];
  for (const ownerType of OWNER_TYPES) {
    const unbalanced = await findUnbalancedOwners(ownerType, { limit: 200 }).catch(() => []);
    problems.push(...unbalanced);
  }

  if (!problems.length) {
    console.log("[ledger-integrity] All owner ledgers balance.");
    return;
  }

  console.error(`[ledger-integrity] ${problems.length} owner ledger(s) OUT OF BALANCE:`, problems.map((p) => `${p.ownerType}:${p.ownerId} diff=${p.difference}`));

  // Chama-scoped problems get an audit row + an alert to that chama's
  // officials. ContributionGroup/Business imbalances are still reported
  // in the log above but have no chama to notify — the platform admin
  // surface already surfaces them via findUnbalancedOwners.
  for (const problem of problems.filter((p) => p.ownerType === 'Chama').slice(0, 20)) {
    await createAuditLog({
      isSystemGenerated: true,
      scopeType: AUDIT_SCOPE_TYPES.CHAMA,
      chamaId: problem.ownerId,
      action: 'LEDGER_OUT_OF_BALANCE',
      resourceType: 'Chama',
      resourceId: problem.ownerId,
      after: { totalDebits: problem.totalDebits, totalCredits: problem.totalCredits, difference: problem.difference },
    }).catch(() => null);

    notifyWorkspace('Chama', problem.ownerId, 'LARGE_TRANSACTION_ALERT', {
      message: `Ledger integrity check failed: debits and credits do not balance (difference ${problem.difference}). Leadership should review before any payouts.`,
      entityType: 'FinancialTransaction',
    });
  }
};

// ----------------------------------------------------------
// 2. STALE B2C PAYOUTS -> TRANSACTION STATUS QUERY
// ----------------------------------------------------------
const reconcileStaleB2c = async () => {
  const stale = await listStaleSentAttempts({ olderThanMs: B2C_STALE_MS, limit: B2C_BATCH });
  if (!stale.length) return;

  console.log(`[ledger-integrity] Querying M-Pesa status for ${stale.length} stale B2C attempt(s).`);
  for (const attempt of stale) {
    try {
      // OriginalConversationID is what the transaction-status query
      // matches against — same mechanism the loan sweep uses.
      await mpesaService.queryTransactionStatus({
        originatorConversationId: attempt.originator_conversation_id || attempt.conversation_id,
        remarks: 'Ledger reconciliation',
        occasion: `B2C ${attempt.resource_type}`,
      });
      // Throttle: one query per attempt per run is enough; the result
      // callback settles the row asynchronously.
      await new Promise((r) => setTimeout(r, 400));
    } catch (error) {
      console.warn(`[ledger-integrity] status query failed for ${attempt.idempotency_key}:`, error.message);
    }
  }
};

// ----------------------------------------------------------
// 3. STATEMENT RECONCILIATION
// ----------------------------------------------------------
const matchStatementEntries = async () => {
  // Match yesterday's pulled lines against our own records. Lines that
  // arrived before this job's matching pass ran are 'unmatched'.
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const unmatched = await MpesaStatementEntry.find({
    match_status: 'unmatched',
    createdAt: { $gte: cutoff },
  }).limit(500).lean();

  // Bulk-load our own records once instead of querying per line.
  const { default: B2cPayoutAttempt } = await import('../models/B2cPayoutAttempt.js');
  const lineReceipts = unmatched.map((l) => l.transaction_id || l.third_party_receipt).filter(Boolean);
  const [c2bRows, b2cRows] = await Promise.all([
    C2bPayment.find({ mpesa_receipt_number: { $in: lineReceipts } }).select('_id mpesa_receipt_number match_status').lean(),
    B2cPayoutAttempt.find({
      $or: [
        { mpesa_receipt_number: { $in: lineReceipts } },
        { conversation_id: { $in: lineReceipts } },
      ],
    }).select('_id mpesa_receipt_number conversation_id').lean(),
  ]);
  const c2bByReceipt = new Map(c2bRows.map((r) => [String(r.mpesa_receipt_number), r]));
  const b2cByKey = new Map();
  for (const r of b2cRows) {
    if (r.mpesa_receipt_number) b2cByKey.set(String(r.mpesa_receipt_number), r);
    if (r.conversation_id) b2cByKey.set(String(r.conversation_id), r);
  }

  let matchedC2b = 0;
  let matchedB2c = 0;
  const discrepancies = [];

  for (const line of unmatched) {
    const receipt = line.transaction_id || line.third_party_receipt;

    if (receipt) {
      const c2b = c2bByReceipt.get(String(receipt));
      if (c2b) {
        await MpesaStatementEntry.updateOne(
          { _id: line._id },
          { $set: { match_status: 'matched_c2b', matched_record_id: c2b._id } }
        );
        matchedC2b += 1;
        continue;
      }

      // Outbound: B2C attempts store mpesa_receipt_number once the result
      // callback lands; the statement may also carry our conversation id.
      const b2c = b2cByKey.get(String(receipt));
      if (b2c) {
        await MpesaStatementEntry.updateOne(
          { _id: line._id },
          { $set: { match_status: 'matched_b2c', matched_record_id: b2c._id } }
        );
        matchedB2c += 1;
        continue;
      }
    }

    discrepancies.push({
      transaction_id: line.transaction_id,
      type: line.transaction_type,
      amount: line.transaction_amount?.toString?.() || line.transaction_amount,
      time: line.transaction_time,
    });
  }

  // Our books claiming money M-Pesa never reported: a matched C2B payment
  // older than 72h with NO statement line carrying its receipt anywhere
  // is worth flagging — the statement pull covers the trailing days, so
  // anything this old should have shown up by now. Younger rows are left
  // alone because the pull result may still be in flight.
  const candidates = await C2bPayment.find({
    match_status: { $in: ['matched', 'manually_matched'] },
    createdAt: { $lt: new Date(Date.now() - 72 * 60 * 60 * 1000) },
  }).select('mpesa_receipt_number matched_chama_id amount').limit(200).lean();

  const receipts = candidates.map((c) => c.mpesa_receipt_number).filter(Boolean);
  const seen = receipts.length
    ? new Set((await MpesaStatementEntry.find({ transaction_id: { $in: receipts } }).select('transaction_id').lean()).map((r) => String(r.transaction_id)))
    : new Set();

  const staleMatchedC2b = candidates.filter((c) => c.mpesa_receipt_number && !seen.has(String(c.mpesa_receipt_number)));

  if (discrepancies.length || staleMatchedC2b.length) {
    console.warn(`[ledger-integrity] M-Pesa reconciliation discrepancies: ${discrepancies.length} statement line(s) not in our books, ${staleMatchedC2b.length} recorded payment(s) missing from statement.`);
    // No platform-wide audit scope exists (only CHAMA / CONTRIBUTION_GROUP),
    // and statement lines aren't attributable to a chama until matched —
    // so discrepancies are logged loudly here and surfaced to admins via
    // the unmatched-payments queue rather than written to a hash chain
    // that requires an owner.
    for (const stale of staleMatchedC2b.slice(0, 10)) {
      if (stale.matched_chama_id) {
        notifyWorkspace('Chama', stale.matched_chama_id, 'LARGE_TRANSACTION_ALERT', {
          message: `M-Pesa reconciliation: payment ${stale.mpesa_receipt_number} (KES ${stale.amount}) was recorded over 48h ago but has no matching statement line. Verify before relying on it.`,
          entityType: 'C2bPayment',
          entityId: stale._id,
        });
      }
    }
  } else {
    console.log(`[ledger-integrity] M-Pesa statement matched: ${matchedC2b} inbound, ${matchedB2c} outbound.`);
  }
};

const queueDailyStatementPull = async () => {
  // Pull yesterday (EAT) — gives Safaricom's books a full day to settle.
  const now = new Date();
  const yesterdayStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  yesterdayStart.setUTCHours(0, 0, 0, 0);
  const yesterdayEnd = new Date(yesterdayStart.getTime() + 24 * 60 * 60 * 1000 - 1000);

  try {
    const result = await mpesaService.pullTransactions({
      startDate: toMpesaDate(yesterdayStart),
      endDate: toMpesaDate(yesterdayEnd),
      remarks: 'Daily ledger reconciliation',
    });
    console.log('[ledger-integrity] M-Pesa statement pull queued:', result?.rawResponse?.ResponseDescription || 'accepted');
  } catch (error) {
    // Pull Transactions requires prior registration and a result URL —
    // a missing config is an operational note, not a job failure.
    console.warn('[ledger-integrity] Statement pull not queued:', error.message);
  }
};

// ----------------------------------------------------------
// SWEEP
// ----------------------------------------------------------
const runLedgerIntegritySweep = async () => {
  if (sweepInProgress) return;
  sweepInProgress = true;
  try {
    console.log('[ledger-integrity] Daily sweep starting…');
    await checkLedgerBalance();
    await reconcileStaleB2c();
    await matchStatementEntries();
    await queueDailyStatementPull();
    console.log('[ledger-integrity] Daily sweep complete.');
  } catch (error) {
    console.error('[ledger-integrity] Sweep failed:', error);
  } finally {
    sweepInProgress = false;
  }
};

export const startLedgerIntegrityJob = () => {
  console.log(`[ledger-integrity] Ledger integrity job started (every ${SWEEP_INTERVAL_MS / 3_600_000}h)`);
  // Fire once shortly after boot (staggered so it doesn't compete with
  // startup migrations), then on the daily interval.
  const bootTimer = setTimeout(() => { runLedgerIntegritySweep().catch(() => null); }, 5 * 60 * 1000);
  bootTimer.unref?.();
  const timer = setInterval(runLedgerIntegritySweep, SWEEP_INTERVAL_MS);
  timer.unref?.();
  return timer;
};
