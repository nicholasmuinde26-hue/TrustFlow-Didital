import { alertUser } from "../../services/accountAlert.service.js";
import mongoose from "mongoose";
import MemberWallet, { MemberWalletEntry } from "../../models/MemberWallet.js";
import User from "../../models/User.js";
import mpesaService from "../../payment/providers/mpesa/mpesa.service.js";
import paymentService from "../../payment/payment.service.js";
import paymentEventBus from "../../payment/payment.event.bus.js";
import { PAYMENT_EVENTS, PAYMENT_PROVIDER, PAYMENT_TYPE } from "../../payment/payment.constants.js";
import AppError from "../../utils/AppError.js";
import bcrypt from "bcryptjs";
import { withTransaction } from "../../utils/transaction.js";
import { sendB2cPayout } from "../../services/b2cPayout.service.js";

const decimal = (value) => mongoose.Types.Decimal128.fromString(Number(value).toFixed(2));
const amountNumber = (value) => Number(value?.toString?.() ?? value ?? 0);
const entryView = (entry) => ({ ...entry.toObject(), amount: amountNumber(entry.amount) });
const PIN_PATTERN = /^\d{4,6}$/;
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 15 * 60 * 1000;

function validateWalletPin(pin) {
  const value = String(pin || "");
  if (!PIN_PATTERN.test(value)) throw new AppError("Wallet PIN must be 4 to 6 digits", 400);
  const ascending = value.split("").every((digit, index, digits) => index === 0 || Number(digit) === Number(digits[index - 1]) + 1);
  const descending = value.split("").every((digit, index, digits) => index === 0 || Number(digit) === Number(digits[index - 1]) - 1);
  if (/^(\d)\1+$/.test(value) || ascending || descending) {
    throw new AppError("Choose a less predictable PIN", 400);
  }
  return value;
}

export async function setMemberWalletPin({ userId, pin }) {
  const safePin = validateWalletPin(pin);
  const wallet = await ensureWallet(userId);
  const record = await MemberWallet.findById(wallet._id).select("+wallet_pin_hash");
  if (record.wallet_pin_hash) throw new AppError("Wallet PIN is already set. Enter your current PIN to change it.", 409);
  record.wallet_pin_hash = await bcrypt.hash(safePin, 10);
  record.wallet_pin_failed_attempts = 0;
  record.wallet_pin_locked_until = null;
  await record.save();
  return { pin_set: true };
}

export async function changeMemberWalletPin({ userId, currentPin, newPin }) {
  const safePin = validateWalletPin(newPin);
  await verifyMemberWalletPin(userId, currentPin);
  const wallet = await MemberWallet.findOne({ user_id: userId }).select("+wallet_pin_hash +wallet_pin_failed_attempts +wallet_pin_locked_until");
  wallet.wallet_pin_hash = await bcrypt.hash(safePin, 10);
  wallet.wallet_pin_failed_attempts = 0;
  wallet.wallet_pin_locked_until = null;
  await wallet.save();
  alertUser(userId, {
    title: "Wallet PIN changed",
    message: "Your wallet PIN was just changed. If this was not you, contact your chama leadership straight away.",
    urgent: true,
  });
  return { pin_set: true };
}

export async function verifyMemberWalletPin(userId, pin) {
  const wallet = await MemberWallet.findOne({ user_id: userId }).select("+wallet_pin_hash +wallet_pin_failed_attempts +wallet_pin_locked_until");
  if (!wallet?.wallet_pin_hash) throw new AppError("Set your wallet PIN before using wallet transactions", 403);
  if (wallet.wallet_pin_locked_until && wallet.wallet_pin_locked_until > new Date()) throw new AppError("Too many incorrect wallet PIN attempts. Try again later.", 429);
  if (!(await bcrypt.compare(String(pin || ""), wallet.wallet_pin_hash))) {
    const updated = await MemberWallet.findOneAndUpdate(
      { _id: wallet._id },
      { $inc: { wallet_pin_failed_attempts: 1 } },
      { new: true }
    ).select("+wallet_pin_failed_attempts");
    if ((updated?.wallet_pin_failed_attempts || 0) >= MAX_PIN_ATTEMPTS) {
      await MemberWallet.updateOne(
        { _id: wallet._id },
        { $set: { wallet_pin_locked_until: new Date(Date.now() + PIN_LOCKOUT_MS), wallet_pin_failed_attempts: 0 } }
      );
      alertUser(userId, {
        title: "Wallet locked",
        message: "Your wallet was locked for 15 minutes after several wrong PIN attempts. If this was not you, change your PIN.",
        urgent: true,
      });
      throw new AppError("Too many incorrect wallet PIN attempts. Wallet actions are locked for 15 minutes.", 429);
    }
    throw new AppError("Incorrect wallet PIN", 401);
  }
  if (wallet.wallet_pin_failed_attempts || wallet.wallet_pin_locked_until) {
    wallet.wallet_pin_failed_attempts = 0;
    wallet.wallet_pin_locked_until = null;
    await wallet.save();
  }
}

export async function getMemberWalletPinStatus(userId) {
  const wallet = await MemberWallet.findOne({ user_id: userId }).select("+wallet_pin_hash +wallet_pin_locked_until").lean();
  return {
    pin_set: Boolean(wallet?.wallet_pin_hash),
    pin_locked_until: wallet?.wallet_pin_locked_until > new Date() ? wallet.wallet_pin_locked_until : null,
  };
}

const ensureWallet = (userId, session = null) => MemberWallet.findOneAndUpdate(
  { user_id: userId },
  { $setOnInsert: { user_id: userId, balance: decimal(0), reserved_balance: decimal(0) } },
  { upsert: true, new: true, ...(session ? { session } : {}) }
);

export async function getMemberWallet(userId) {
  const wallet = await ensureWallet(userId);
  const entries = await MemberWalletEntry.find({ user_id: userId }).sort({ createdAt: -1 }).limit(30).lean();
  const pinStatus = await getMemberWalletPinStatus(userId);
  return {
    balance: amountNumber(wallet.balance),
    reserved_balance: amountNumber(wallet.reserved_balance),
    available_balance: Math.max(0, amountNumber(wallet.balance)),
    ...pinStatus,
    entries: entries.map((entry) => ({ ...entry, amount: amountNumber(entry.amount) })),
  };
}

export async function initiateMemberWalletDeposit({ userId, amount, phoneNumber, pin, provider = "mpesa", callbackUrl = null }) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value < 1) throw new AppError("Deposit must be at least KES 1", 400);
  const method = String(provider || "mpesa").toLowerCase();
  if (!["mpesa", "paystack"].includes(method)) throw new AppError("Unsupported deposit method", 400);
  if (method === "mpesa" && !phoneNumber) throw new AppError("M-Pesa phone number is required", 400);
  await verifyMemberWalletPin(userId, pin);
  await ensureWallet(userId);

  // Card deposits go through the shared Payment Engine so the Paystack
  // webhook (charge.success/failed) settles a PaymentIntent, which then
  // reconciles the wallet entry via registerMemberWalletPaymentListeners().
  if (method === "paystack") {
    const entry = await MemberWalletEntry.create({ user_id: userId, type: "deposit", amount: decimal(value), status: "pending", phone_number: phoneNumber || null, created_by: userId });
    const reference = `WALLET-${String(entry._id)}`;
    entry.checkout_request_id = reference;
    await entry.save();
    const customerEmail = (await User.findById(userId).select("email").lean())?.email || null;
    try {
      const result = await paymentService.initiate({
        amount: value,
        currency: "KES",
        type: PAYMENT_TYPE.WALLET_TOPUP,
        provider: { name: PAYMENT_PROVIDER.PAYSTACK },
        ownerType: "MemberWallet",
        ownerId: userId,
        participantType: "User",
        participantId: userId,
        actorId: userId,
        phoneNumber: phoneNumber || null,
        reference,
        displayReference: `Wallet top-up ${reference}`,
        idempotencyKey: `wallet-topup-${entry._id}`,
        metadata: {
          walletEntryId: String(entry._id),
          productType: PAYMENT_TYPE.WALLET_TOPUP,
          callbackUrl,
          customerEmail,
        },
      });
      return {
        entry: entryView(entry),
        authorizationUrl: result.providerResponse?.authorizationUrl || null,
        paymentIntentId: result.paymentIntentId || null,
        reference: result.reference || reference,
        customerMessage: "Complete the card payment to fund your wallet.",
      };
    } catch (error) {
      entry.status = "failed";
      entry.failure_reason = error.message;
      await entry.save();
      throw error;
    }
  }

  const entry = await MemberWalletEntry.create({ user_id: userId, type: "deposit", amount: decimal(value), status: "pending", phone_number: phoneNumber, created_by: userId });
  try {
    const response = await mpesaService.initiateStkPush({
      amount: value,
      phoneNumber,
      accountReference: `WALLET-${String(entry._id).slice(-10)}`,
      displayReference: `WALLET-${String(entry._id).slice(-10)}`,
      transactionDescription: "Personal member wallet deposit",
    });
    entry.checkout_request_id = response.checkoutRequestId;
    await entry.save();
    return { entry: entryView(entry), customerMessage: response.customerMessage || "Approve the M-Pesa prompt to fund your wallet." };
  } catch (error) {
    entry.status = "failed";
    entry.failure_reason = error.message;
    await entry.save();
    throw error;
  }
}

export async function reconcileMemberWalletDeposit({ checkoutRequestId, success, receipt, reason }) {
  if (!checkoutRequestId) return null;
  const entry = await MemberWalletEntry.findOne({ checkout_request_id: checkoutRequestId, type: "deposit" });
  if (!entry || entry.status !== "pending") return entry;
  if (!success) {
    entry.status = "failed";
    entry.failure_reason = reason || "M-Pesa deposit was not completed";
    await entry.save();
    alertUser(entry.user_id, {
      title: "Wallet deposit failed",
      message: `Your deposit of KES ${Number(entry.amount?.toString?.() ?? entry.amount).toLocaleString("en-KE")} was not completed. No money was taken from your wallet.`,
    });
    return entry;
  }
  // Entry settlement and balance credit must land together — a crash
  // between them would show money as received with no balance, or the
  // reverse on a retried callback.
  const updated = await withTransaction(async (session) => {
    const settled = await MemberWalletEntry.findOneAndUpdate(
      { _id: entry._id, status: "pending" },
      { $set: { status: "completed", external_reference: receipt || null, completed_at: new Date() } },
      { new: true, ...(session ? { session } : {}) }
    );
    if (!settled) return null;
    await MemberWallet.updateOne(
      { user_id: entry.user_id },
      { $inc: { balance: decimal(entry.amount) } },
      session ? { session } : {}
    );
    return settled;
  });
  if (!updated) return MemberWalletEntry.findById(entry._id);
  alertUser(entry.user_id, {
    title: "Wallet deposit received",
    message: `KES ${Number(entry.amount?.toString?.() ?? entry.amount).toLocaleString("en-KE")} has been added to your wallet.`,
  });
  return updated;
}

let walletPaymentListenersRegistered = false;

// Card (Paystack) wallet top-ups settle through the shared PaymentIntent
// pipeline - there is no STK callback - so the MemberWalletEntry is
// reconciled off the payment event bus instead of the M-Pesa callback path.
export function registerMemberWalletPaymentListeners() {
  if (walletPaymentListenersRegistered) return;
  walletPaymentListenersRegistered = true;

  const settle = async (event, success) => {
    try {
      const meta = event?.metadata || event?.context?.metadata || {};
      const productType = event?.payment?.productType || meta?.productType || meta?.product_type;
      if (productType !== PAYMENT_TYPE.WALLET_TOPUP) return;

      const entryId = meta?.walletEntryId || meta?.wallet_entry_id;
      const reference = event?.payment?.providerPaymentId || event?.payment?.reference || null;
      const entry = entryId
        ? await MemberWalletEntry.findById(entryId)
        : reference
          ? await MemberWalletEntry.findOne({ checkout_request_id: reference, type: "deposit" })
          : null;
      if (!entry) {
        console.warn(`[memberWallet] wallet_topup payment ${event?.payment?.id || "unknown"} matched no wallet entry`);
        return;
      }
      await reconcileMemberWalletDeposit({
        checkoutRequestId: entry.checkout_request_id || reference,
        success,
        receipt: event?.payload?.id || event?.payload?.reference || reference,
        reason: event?.payment?.failureReason || null,
      });
    } catch (error) {
      console.error("[memberWallet] wallet_topup reconciliation error:", error.message);
    }
  };

  paymentEventBus.on(PAYMENT_EVENTS.COMPLETED, (event) => settle(event, true));
  paymentEventBus.on(PAYMENT_EVENTS.FAILED, (event) => settle(event, false));
  paymentEventBus.on(PAYMENT_EVENTS.CANCELLED, (event) => settle(event, false));
}

// Chama disbursements credited here become the named member's personal funds.
// The source key makes retrying a settlement unable to credit twice.
export async function creditMemberWallet({ userId, amount, sourceType, sourceId, createdBy, externalReference, session = null }) {
  if (!userId || !sourceId) throw new AppError("Wallet recipient and source are required", 400);
  await ensureWallet(userId, session);
  let created = true;
  let entry;
  try {
    [entry] = await MemberWalletEntry.create([{
      user_id: userId, type: "disbursement", amount: decimal(amount), status: "completed",
      source_type: sourceType, source_id: sourceId, external_reference: externalReference || null,
      created_by: createdBy || userId, completed_at: new Date(),
    }], session ? { session } : {});
  } catch (error) {
    if (error.code !== 11000) throw error;
    created = false;
    entry = await MemberWalletEntry.findOne({ source_type: sourceType, source_id: sourceId, type: "disbursement" }).session(session || null);
  }
  if (created) {
    await MemberWallet.updateOne({ user_id: userId }, { $inc: { balance: decimal(amount) } }, session ? { session } : {});
  }
  return entry;
}

export async function initiateMemberWalletWithdrawal({ userId, amount, phoneNumber, pin }) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value < 1) throw new AppError("Withdrawal must be at least KES 1", 400);
  if (!phoneNumber) throw new AppError("M-Pesa phone number is required", 400);
  await verifyMemberWalletPin(userId, pin);
  await ensureWallet(userId);
  // Reserve the balance and open the ledger entry together — if the entry
  // write failed after the reserve, money would be locked with no record.
  const { wallet, entry } = await withTransaction(async (session) => {
    const reserved = await MemberWallet.findOneAndUpdate(
      { user_id: userId, balance: { $gte: decimal(value) } },
      { $inc: { balance: decimal(-value), reserved_balance: decimal(value) } },
      { new: true, ...(session ? { session } : {}) }
    );
    if (!reserved) return { wallet: null, entry: null };
    const created = await MemberWalletEntry.create([{
      user_id: userId, type: "withdrawal", amount: decimal(value), status: "pending",
      phone_number: phoneNumber, created_by: userId,
    }], session ? { session } : {});
    return { wallet: reserved, entry: created[0] };
  });
  if (!wallet) throw new AppError("Insufficient available wallet balance", 400);
  try {
    // Idempotent B2C: the wallet entry id is the idempotency key, so a
    // retry after a timeout replays the existing attempt instead of
    // double-paying. Member wallets aren't chama-scoped, so the payee
    // cooling-off watch doesn't apply here.
    const attempt = await sendB2cPayout({
      idempotencyKey: `wallet-withdraw-${entry._id}`,
      resourceType: "WALLET_WITHDRAWAL",
      resourceId: entry._id,
      amount: value,
      phoneNumber,
      remarks: "Member wallet withdrawal",
      occasion: `Wallet ${String(entry._id).slice(-12)}`,
      initiatedBy: userId,
      enforcePayeeWatch: false,
    });
    entry.conversation_id = attempt.conversation_id;
    await entry.save();
    return { entry: entryView(entry), message: "Withdrawal submitted. Your wallet will update when M-Pesa confirms delivery." };
  } catch (error) {
    await MemberWallet.updateOne({ user_id: userId }, { $inc: { balance: decimal(value), reserved_balance: decimal(-value) } });
    entry.status = "failed";
    entry.failure_reason = error.message;
    await entry.save();
    throw error;
  }
}

export async function reconcileMemberWalletWithdrawal({ conversationId, success, receipt, reason }) {
  // Status flip and reserved-balance release are one unit of work.
  const entry = await withTransaction(async (session) => {
    const settled = await MemberWalletEntry.findOneAndUpdate(
      { conversation_id: conversationId, type: "withdrawal", status: "pending" },
      { $set: {
        status: success ? "completed" : "failed",
        external_reference: receipt || null,
        failure_reason: success ? null : reason || "M-Pesa did not complete the withdrawal",
        completed_at: success ? new Date() : null,
      } },
      { new: true, ...(session ? { session } : {}) }
    );
    if (!settled) return null;
    await MemberWallet.updateOne(
      { user_id: settled.user_id },
      success
        ? { $inc: { reserved_balance: decimal(-settled.amount) } }
        : { $inc: { balance: decimal(settled.amount), reserved_balance: decimal(-settled.amount) } },
      session ? { session } : {}
    );
    return settled;
  });
  if (!entry) return null;
  const amountText = `KES ${Number(entry.amount?.toString?.() ?? entry.amount).toLocaleString("en-KE")}`;
  alertUser(entry.user_id, success
    ? { title: "Wallet withdrawal sent", message: `${amountText} was sent to your M-Pesa.` }
    : { title: "Wallet withdrawal failed", message: `Your withdrawal of ${amountText} failed and the money is back in your wallet.`, urgent: true });
  return entry;
}

