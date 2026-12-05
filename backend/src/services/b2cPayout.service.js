import mongoose from 'mongoose';

import B2cPayoutAttempt from '../models/B2cPayoutAttempt.js';
import AppError from '../utils/AppError.js';
import mpesaService from '../payment/providers/mpesa/mpesa.service.js';
import { assertPayeeEligible, recordPayeeObserved, getOutflowPolicy } from './treasurerControls.service.js';
import { createAuditLog, AUDIT_SCOPE_TYPES } from './audit.service.js';
import { AUDIT_ACTIONS } from '../constants/audit.constants.js';

// ======================================================================
// B2C PAYOUT SENDER — the ONLY way money leaves via M-Pesa B2C
// ======================================================================
//
// Two controls live here so no caller can bypass them:
//
//   1. PAYEE COOLING-OFF — assertPayeeEligible() holds payouts to a payee
//      whose phone just changed or who was just added (the classic
//      "swap the payee number, drain the pot" fraud route).
//
//   2. IDEMPOTENCY — every logical payout gets a stable idempotency_key.
//      The attempt row is written BEFORE the Daraja call, so a retry,
//      timeout or double-click returns the existing attempt instead of
//      paying twice. Daraja B2C itself has no idempotency key, so this
//      application-level ledger IS the idempotency mechanism the audit
//      asked for.
//
// Callers pass their own stable key derived from the source document:
//   loan disbursement  -> `loan-disburse-${loanId}`
//   wallet withdrawal  -> `wallet-withdraw-${entryId}`
//   burial benefit     -> `burial-${caseId}-${recipientKey}`
//   etc.
// ======================================================================

const STATUSES_REUSABLE = new Set(['sent', 'result_received']);

/**
 * Send (or idempotently replay) an M-Pesa B2C payout.
 *
 * @param {object} args
 * @param {string} args.idempotencyKey   stable key for this logical payout — REQUIRED
 * @param {string} args.resourceType     B2cPayoutAttempt.resource_type enum value
 * @param {string|ObjectId} [args.resourceId]
 * @param {string|ObjectId} [args.chamaId]
 * @param {string|ObjectId} [args.membershipId]  payee membership — enables cooling-off
 * @param {number|string} args.amount
 * @param {string} args.phoneNumber      payee MSISDN (any Kenyan format)
 * @param {string} [args.remarks]
 * @param {string} [args.occasion]
 * @param {string} [args.commandId]      Daraja CommandID (default BusinessPayment)
 * @param {string|ObjectId} [args.initiatedBy]   User id for audit
 * @param {boolean} [args.enforcePayeeWatch=true]  set false only for non-chama payouts
 * @returns {Promise<B2cPayoutAttempt>}
 */
export const sendB2cPayout = async ({
  idempotencyKey,
  resourceType,
  resourceId = null,
  chamaId = null,
  membershipId = null,
  amount,
  phoneNumber,
  remarks = null,
  occasion = null,
  commandId = 'BusinessPayment',
  initiatedBy = null,
  enforcePayeeWatch = true,
}) => {
  if (!idempotencyKey || typeof idempotencyKey !== 'string') {
    throw new AppError('B2C payout requires an idempotency key', 500);
  }

  const key = idempotencyKey.trim();

  // ----------------------------------------------------------
  // 1. IDEMPOTENT REPLAY — an attempt already exists for this key.
  // ----------------------------------------------------------
  const existing = await B2cPayoutAttempt.findOne({ idempotency_key: key });
  if (existing) {
    if (STATUSES_REUSABLE.has(existing.status) || existing.conversation_id) {
      // Already sent (or settled) — return it untouched. This is the
      // dedupe that prevents a retry from double-paying.
      return existing;
    }
    if (existing.status === 'failed') {
      throw new AppError(
        `B2C payout ${key} previously failed: ${existing.last_error || existing.result_desc || 'unknown error'}. ` +
        'Create a new payout attempt rather than retrying this one.',
        409
      );
    }
    // status === 'initiated' with no conversation id: the previous call
    // died before/while talking to Daraja. Whether money moved is
    // UNKNOWN — re-sending could double-pay, so we refuse and leave it
    // for the reconciliation sweep / manual review.
    throw new AppError(
      `B2C payout ${key} is in an unknown state (initiated but no provider reference). ` +
      'It may already have been sent — verify with M-Pesa before retrying.',
      409
    );
  }

  // ----------------------------------------------------------
  // 2. PAYEE COOLING-OFF — fraud friction on new/changed payees.
  // ----------------------------------------------------------
  let policy = null;
  if (enforcePayeeWatch && chamaId) {
    policy = await getOutflowPolicy(chamaId);
    await assertPayeeEligible({ chamaId, membershipId, phone: phoneNumber, policy });
  }

  // ----------------------------------------------------------
  // 3. RECORD THE ATTEMPT BEFORE CALLING SAFARICOM.
  //    If the process dies mid-call, the row survives and the next
  //    call hits the "unknown state" guard above instead of re-sending.
  // ----------------------------------------------------------
  const attempt = await B2cPayoutAttempt.create({
    idempotency_key: key,
    resource_type: resourceType,
    resource_id: resourceId,
    chama_id: chamaId,
    membership_id: membershipId,
    phone_number: String(phoneNumber),
    amount: mongoose.Types.Decimal128.fromString(String(amount)),
    remarks: remarks ? String(remarks).slice(0, 100) : '',
    occasion: occasion ? String(occasion).slice(0, 100) : '',
    command_id: commandId,
    status: 'initiated',
    initiated_by: initiatedBy || null,
  });

  try {
    const result = await mpesaService.initiateB2cPayment({
      amount: Number(amount),
      phoneNumber,
      remarks: remarks || 'Chama payout',
      occasion: occasion || '',
      commandId,
    });

    attempt.status = 'sent';
    attempt.conversation_id = result.conversationId || null;
    attempt.originator_conversation_id = result.originatorConversationId || null;
    attempt.result_desc = result.responseDescription || null;
    await attempt.save();

    // Refresh the payee watch with the number money actually went to —
    // subsequent sends to the same number don't reset cooling-off.
    if (enforcePayeeWatch && chamaId && membershipId) {
      const membership = await (await import('../../models/ChamaMembership.js')).default
        .findById(membershipId).populate('user_id', 'name phone').lean();
      if (membership) {
        await recordPayeeObserved({
          chamaId,
          membership,
          phone: phoneNumber,
          source: `b2c_${String(resourceType).toLowerCase()}`,
        });
      }
    }

    return attempt;
  } catch (error) {
    attempt.status = 'failed';
    attempt.last_error = String(error?.message || error).slice(0, 500);
    await attempt.save().catch(() => null);

    if (chamaId) {
      await createAuditLog({
        actorUserId: initiatedBy || undefined,
        isSystemGenerated: !initiatedBy,
        scopeType: AUDIT_SCOPE_TYPES.CHAMA,
        chamaId,
        action: AUDIT_ACTIONS.B2C_PAYOUT_FAILED || 'B2C_PAYOUT_FAILED',
        resourceType: 'B2cPayoutAttempt',
        resourceId: attempt._id,
        after: { idempotency_key: key, amount: String(amount), phone: String(phoneNumber), error: attempt.last_error },
      }).catch(() => null);
    }

    throw error;
  }
};

/**
 * Settle an attempt from a B2C result callback or transaction-status
 * result. Matches on conversation_id (the id Safaricom echoes back).
 * Safe to call for every B2C result — non-attempt payouts simply find
 * no row and return null.
 */
export const settleB2cAttempt = async ({ conversationId, success, receiptNumber = null, resultDesc = null, resultCode = null }) => {
  if (!conversationId) return null;
  const attempt = await B2cPayoutAttempt.findOne({ conversation_id: conversationId });
  if (!attempt) return null;

  attempt.status = 'result_received';
  attempt.result_code = resultCode != null ? String(resultCode) : attempt.result_code;
  attempt.result_desc = resultDesc || attempt.result_desc;
  if (receiptNumber) attempt.mpesa_receipt_number = receiptNumber;
  if (!success && resultDesc) attempt.last_error = String(resultDesc).slice(0, 500);
  await attempt.save();
  return attempt;
};

/**
 * Find attempts stuck in 'sent' (Safaricom accepted but no result ever
 * arrived) — used by the daily reconciliation job to fire Transaction
 * Status queries.
 */
export const listStaleSentAttempts = async ({ olderThanMs = 30 * 60 * 1000, limit = 50 } = {}) => {
  const cutoff = new Date(Date.now() - olderThanMs);
  return B2cPayoutAttempt.find({
    status: 'sent',
    createdAt: { $lt: cutoff },
    mpesa_receipt_number: null,
  }).sort({ createdAt: 1 }).limit(limit).lean();
};

export default { sendB2cPayout, settleB2cAttempt, listStaleSentAttempts };
