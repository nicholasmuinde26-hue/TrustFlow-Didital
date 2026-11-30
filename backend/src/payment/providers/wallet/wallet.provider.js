/**
 * ============================================================================
 * WALLET (MEMBER BALANCE) PAYMENT PROVIDER
 * ============================================================================
 *
 * Spends the paying user's personal MemberWallet balance to settle a
 * payment (contribution, savings deposit, etc). There is no external
 * gateway: the debit IS the settlement, so like CashProvider the payment
 * completes synchronously via `immediate: true`.
 *
 * The wallet PIN is verified by the calling controller BEFORE
 * paymentService.initiate() runs - it is never passed through the payment
 * context, so it can't end up persisted in PaymentIntent.metadata.
 *
 * Atomicity: provider.initiate() receives the PaymentService Mongo session,
 * so the balance debit, the MemberWalletEntry ledger row, the intent and
 * the payment all commit or roll back together. If anything downstream
 * throws, the wallet is never actually debited.
 *
 * Idempotency: a retried initiate() with the same idempotency key fails on
 * the unique PaymentIntent key BEFORE this provider runs, so the wallet
 * can never be debited twice for one payment.
 * ============================================================================
 */

import mongoose from "mongoose";
import MemberWallet, { MemberWalletEntry } from "../../../models/MemberWallet.js";
import { PAYMENT_PROVIDER } from "../../payment.constants.js";
import AppError from "../../../utils/AppError.js";

const decimal = (value) => mongoose.Types.Decimal128.fromString(Number(value).toFixed(2));

class WalletProvider {
  name = PAYMENT_PROVIDER.WALLET;

  async initiate(context, session = null) {
    const userId = context.actorId;
    const amount = Number(context.amount);
    const opts = session ? { session } : {};

    if (!userId) throw new AppError("Wallet payment requires a signed-in user.", 400);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new AppError("Wallet payment amount must be greater than zero.", 400);
    }

    // Ensure the wallet document exists (balance 0) before the conditional
    // debit - a missing wallet means "insufficient", not "create negative".
    await MemberWallet.findOneAndUpdate(
      { user_id: userId },
      { $setOnInsert: { user_id: userId, balance: decimal(0), reserved_balance: decimal(0) } },
      { upsert: true, ...opts }
    );

    // Conditional atomic debit: only succeeds when balance covers the amount.
    const wallet = await MemberWallet.findOneAndUpdate(
      { user_id: userId, balance: { $gte: decimal(amount) } },
      { $inc: { balance: decimal(-amount) } },
      { new: true, ...opts }
    );
    if (!wallet) throw new AppError("Insufficient wallet balance for this payment.", 400);

    await MemberWalletEntry.create([{
      user_id: userId,
      type: "payment",
      amount: decimal(amount),
      status: "completed",
      source_type: "payment",
      checkout_request_id: context.reference || null,
      external_reference: context.reference || null,
      created_by: userId,
      completed_at: new Date(),
    }], opts);

    return {
      checkoutRequestId: context.reference,
      merchantRequestId: context.reference,
      customerMessage: "Paid from wallet balance",
      immediate: true,
      rawResponse: { walletDebit: true, actorId: String(userId) },
    };
  }

  processCallback() {
    throw new Error("WalletProvider: processCallback() is not supported, wallet payments complete synchronously");
  }

  async query() {
    return { status: "completed", reason: null, rawResponse: null };
  }

  async cancel() {
    throw new Error("WalletProvider: cancel() is not supported for wallet payments");
  }

  getMetadata() {
    return { name: this.name, displayName: "Member Wallet", version: "1.0.0" };
  }
}

export default new WalletProvider();
