import crypto from 'node:crypto';
import mongoose from 'mongoose';
import PersonalDebt from '../../models/PersonalDebt.js';
import PersonalDebtShare from '../../models/PersonalDebtShare.js';
import PersonalDebtRepayment from '../../models/PersonalDebtRepayment.js';
import PersonalEntry from '../../models/PersonalEntry.js';
import User from '../../models/User.js';
import AppError from '../../utils/AppError.js';
import env from '../../config/env.js';
import { sendSms, isSmsChannelConfigured } from '../../services/notifications/sms.service.js';

const toNum = (v) => (v === null || v === undefined ? 0 : Number(v.toString()));
const dec = (n) => mongoose.Types.Decimal128.fromString(String(n));

const SHARE_TTL_DAYS = Number(process.env.IOU_SHARE_TTL_DAYS) || 30;
const MAX_IOU_SMS_PER_DEBT = Number(process.env.IOU_MAX_SMS_PER_DEBT) || 6; // 1 link + up to 3 reminders + regenerations
const REMINDER_CAP = 3;

// ========================================
// PHONE NORMALISATION / COUNTERPARTY MATCH
// ========================================

// Kenyan numbers → digits with country code, no '+'. Returns null when the
// input can't plausibly be a phone number.
export const normalizePhone = (raw) => {
  if (!raw) return null;
  let digits = String(raw).replace(/\D/g, '');
  if (digits.startsWith('00254')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 10) digits = `254${digits.slice(1)}`;
  else if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) digits = `254${digits}`;
  if (digits.length < 9 || digits.length > 15) return null;
  return digits;
};

// User.phone is free-text — try the plausible stored forms.
const phoneCandidates = (normalized) => {
  const local = normalized.startsWith('254') ? `0${normalized.slice(3)}` : null;
  const bare = normalized.startsWith('254') ? normalized.slice(3) : normalized;
  return [...new Set([normalized, local, bare, `+${normalized}`].filter(Boolean))];
};

export const findUserByPhone = async (normalized) => {
  if (!normalized) return null;
  return User.findOne({ phone: { $in: phoneCandidates(normalized) } }).select('_id name phone').lean();
};

const serializeDebt = (d) => ({
  ...d,
  principal: toNum(d.principal),
  outstanding: toNum(d.outstanding),
});

const serializeShare = (s) => ({
  ...s,
  hasActiveLink: Boolean(s && !s.revokedAt && new Date(s.expiresAt) > new Date()),
});

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');

const iouPath = (token) => `/iou/${token}`;
const iouUrl = (token) => {
  const base = String(env.appUrl || '').replace(/\/$/, '');
  return base ? `${base}${iouPath(token)}` : iouPath(token);
};

const requireOwnedDebt = async (userId, debtId) => {
  const debt = await PersonalDebt.findOne({ _id: debtId, userId });
  if (!debt) throw new AppError('Debt not found', 404);
  return debt;
};

const requireShareableDebt = (debt) => {
  if (debt.status === 'settled' || debt.status === 'written_off') {
    throw new AppError('This debt is already closed', 400);
  }
};

// ========================================
// SHARE LINKS (lender side)
// ========================================

// Generates a fresh link — any previous active link for the debt is revoked
// so at most one live token exists per debt.
export const createShare = async (userId, debtId, { remindersEnabled = false } = {}) => {
  const debt = await requireOwnedDebt(userId, debtId);
  requireShareableDebt(debt);

  const token = newToken();
  const expiresAt = new Date(Date.now() + SHARE_TTL_DAYS * 864e5);

  await PersonalDebtShare.updateMany(
    { debtId: debt._id, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );

  const share = await PersonalDebtShare.create({
    debtId: debt._id,
    userId,
    tokenHash: hashToken(token),
    expiresAt,
    remindersEnabled: Boolean(remindersEnabled),
  });

  if (debt.shareState === 'draft') {
    debt.shareState = 'shared';
    await debt.save();
  }

  return {
    token,
    url: iouUrl(token),
    expiresAt,
    share: serializeShare(share.toObject()),
  };
};

export const revokeShare = async (userId, debtId) => {
  const debt = await requireOwnedDebt(userId, debtId);
  const res = await PersonalDebtShare.updateMany(
    { debtId: debt._id, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
  if (res.modifiedCount === 0 && debt.shareState === 'shared') {
    debt.shareState = 'draft';
    await debt.save();
  }
  return { revoked: true };
};

export const getShareStatus = async (userId, debtId) => {
  await requireOwnedDebt(userId, debtId);
  const share = await PersonalDebtShare.findOne({ debtId, revokedAt: null }).sort({ createdAt: -1 }).lean();
  const active = share && new Date(share.expiresAt) > new Date();
  return {
    shared: Boolean(active),
    expiresAt: active ? share.expiresAt : null,
    lastViewedAt: share?.lastViewedAt || null,
    remindersEnabled: share?.remindersEnabled || false,
  };
};

// ========================================
// REPAYMENT LEDGER
// ========================================

export const listRepayments = async (userId, debtId) => {
  const debt = await requireOwnedDebt(userId, debtId);
  const rows = await PersonalDebtRepayment.find({ debtId: debt._id }).sort({ paidAt: -1 }).lean();
  return rows.map((r) => ({ ...r, amount: toNum(r.amount) }));
};

// Manual repayment recorded by the debt owner — reduces outstanding exactly
// like a linked entry does, and writes the shared timeline row.
export const recordRepayment = async (userId, debtId, { amount, paidAt, note } = {}) => {
  const debt = await requireOwnedDebt(userId, debtId);
  requireShareableDebt(debt);
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) throw new AppError('amount must be a positive number', 400);
  if (amt > toNum(debt.outstanding) + 0.005) {
    throw new AppError('Amount exceeds the outstanding balance', 400);
  }

  const repayment = await PersonalDebtRepayment.create({
    debtId: debt._id,
    userId,
    amount: dec(amt),
    paidAt: paidAt ? new Date(paidAt) : new Date(),
    note: (note || '').trim().slice(0, 300) || null,
    source: 'manual',
    recordedByUserId: userId,
  });

  const next = toNum(debt.outstanding) - amt;
  debt.outstanding = dec(Math.max(0, next));
  if (next <= 0) { debt.status = 'settled'; debt.outstanding = dec(0); }
  await debt.save();

  return { repayment: { ...repayment.toObject(), amount: toNum(repayment.amount) }, debt: serializeDebt(debt.toObject()) };
};

// Counterparty (matched user account) confirms a repayment actually happened.
export const confirmRepayment = async (counterpartyUserId, debtId, repaymentId) => {
  const debt = await PersonalDebt.findOne({ _id: debtId, counterpartyUserId });
  if (!debt) throw new AppError('Debt not found', 404);
  const repayment = await PersonalDebtRepayment.findOne({ _id: repaymentId, debtId: debt._id });
  if (!repayment) throw new AppError('Repayment not found', 404);
  if (!repayment.confirmedAt) {
    repayment.confirmedAt = new Date();
    repayment.confirmedByUserId = counterpartyUserId;
    await repayment.save();
  }
  return { confirmed: true };
};

// ========================================
// PUBLIC LINK — no auth, token-gated
// ========================================

const loadShareByToken = async (token) => {
  if (!token || typeof token !== 'string' || token.length < 20) throw new AppError('Invalid link', 404);
  const share = await PersonalDebtShare.findOne({ tokenHash: hashToken(token) }).lean();
  if (!share || share.revokedAt) throw new AppError('This link is no longer active', 410);
  if (new Date(share.expiresAt) <= new Date()) throw new AppError('This link has expired', 410);
  const debt = await PersonalDebt.findById(share.debtId).lean();
  if (!debt) throw new AppError('Record not found', 404);
  return { share, debt };
};

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'A ChamaManager user';

// What the counterparty sees: amounts, dates, repayment timeline — never the
// lender's phone or full name.
export const getPublicIou = async (token) => {
  const { share, debt } = await loadShareByToken(token);
  const lender = await User.findById(debt.userId).select('name').lean();
  const repayments = await PersonalDebtRepayment.find({ debtId: debt._id })
    .sort({ paidAt: -1 }).select('amount paidAt note confirmedAt').lean();

  PersonalDebtShare.updateOne({ _id: share._id }, { $set: { lastViewedAt: new Date() } }).catch(() => {});

  // From the viewer's side the direction flips: a 'lent' debt means the
  // viewer owes; a 'borrowed' debt means the viewer is owed.
  const viewerOwes = debt.direction === 'lent';
  return {
    lenderFirstName: firstName(lender?.name),
    viewerOwes,
    principal: toNum(debt.principal),
    outstanding: toNum(debt.outstanding),
    repaid: Math.max(0, toNum(debt.principal) - toNum(debt.outstanding)),
    currency: debt.currency,
    dueDate: debt.dueDate,
    reason: debt.reason || null,
    status: debt.status,
    shareState: debt.shareState,
    disputed: debt.shareState === 'disputed',
    repayments: repayments.map((r) => ({
      amount: toNum(r.amount),
      paidAt: r.paidAt,
      note: r.note,
      confirmed: Boolean(r.confirmedAt),
    })),
    expiresAt: share.expiresAt,
    disclaimer: 'This is a record between two people kept in ChamaManager — not a legal contract or a collection tool.',
  };
};

export const publicAcknowledge = async (token) => {
  const { share, debt } = await loadShareByToken(token);
  if (debt.shareState === 'disputed') {
    throw new AppError('This record is disputed — the lender must resolve it first', 409);
  }
  if (debt.shareState !== 'acknowledged') {
    debt.shareState = 'acknowledged';
    debt.acknowledgedAt = new Date();
    await PersonalDebt.updateOne({ _id: debt._id }, {
      $set: { shareState: 'acknowledged', acknowledgedAt: new Date() },
    });
  }
  return { acknowledged: true };
};

export const publicDispute = async (token, { reason } = {}) => {
  const { debt } = await loadShareByToken(token);
  await PersonalDebt.updateOne({ _id: debt._id }, {
    $set: {
      shareState: 'disputed',
      disputedAt: new Date(),
      disputeNote: String(reason || '').trim().slice(0, 500) || null,
    },
  });
  return { disputed: true };
};

// ========================================
// SMS — link delivery + reminders
// ========================================

const bumpSmsCount = async (debtId) => {
  await PersonalDebt.updateOne({ _id: debtId }, { $inc: { iouSmsCount: 1 } });
};

const smsBudgetLeft = async (debtId) => {
  const debt = await PersonalDebt.findById(debtId).select('iouSmsCount').lean();
  return MAX_IOU_SMS_PER_DEBT - (debt?.iouSmsCount || 0);
};

// Lender taps "Send link" — one SMS to the counterparty's phone.
export const sendIouLink = async (userId, debtId) => {
  const debt = await requireOwnedDebt(userId, debtId);
  requireShareableDebt(debt);
  const phone = normalizePhone(debt.counterpartyPhone);
  if (!phone) throw new AppError('Add a counterparty phone number first', 400);
  if (!isSmsChannelConfigured()) throw new AppError('SMS is not configured', 503);
  if ((await smsBudgetLeft(debt._id)) <= 0) {
    throw new AppError('SMS limit reached for this IOU — share the link manually instead', 429);
  }

  const { token, url } = await createShare(userId, debtId);
  const lender = await User.findById(userId).select('name').lean();
  const direction = debt.direction === 'lent'
    ? `you owe ${firstName(lender?.name)}`
    : `${firstName(lender?.name)} owes you`;
  const due = debt.dueDate ? `, due ${new Date(debt.dueDate).toLocaleDateString('en-KE')}` : '';
  const message =
    `ChamaManager: ${firstName(lender?.name)} recorded an IOU — ${direction} ` +
    `${debt.currency} ${toNum(debt.outstanding)}${due}. View: ${url} ` +
    `(a record between two people, not a contract). Reply STOP to opt out.`;

  await sendSms({ to: phone, message });
  await bumpSmsCount(debt._id);
  return { sent: true, url, phone };
};

// Reminder sweep — called from personalReminders.job. Due-3 / due / due+7,
// lender-initiated only (share.remindersEnabled is the consent), hard cap
// of REMINDER_CAP messages per debt across all milestones.
export const sweepIouReminders = async (now = new Date()) => {
  if (!isSmsChannelConfigured()) return;

  const shares = await PersonalDebtShare.find({
    remindersEnabled: true,
    revokedAt: null,
    expiresAt: { $gt: now },
  }).limit(200);
  if (shares.length === 0) return;

  const debts = await PersonalDebt.find({
    _id: { $in: shares.map((s) => s.debtId) },
    status: 'active',
    dueDate: { $ne: null },
    counterpartyPhone: { $ne: null },
  }).lean();
  const debtById = new Map(debts.map((d) => [String(d._id), d]));
  const lenders = await User.find({ _id: { $in: [...new Set(debts.map((d) => d.userId))] } }).select('name').lean();
  const lenderById = new Map(lenders.map((u) => [String(u._id), u]));

  for (const share of shares) {
    const debt = debtById.get(String(share.debtId));
    if (!debt) continue;
    if ((debt.iouReminderCount || 0) >= REMINDER_CAP) continue;

    const dueAt = new Date(debt.dueDate).getTime();
    const daysToDue = (dueAt - now.getTime()) / 864e5;
    let milestone = null;
    if (daysToDue <= -7 && !debt.iouRemindersSent?.includes('due+7')) milestone = 'due+7';
    else if (daysToDue <= 0 && daysToDue > -7 && !debt.iouRemindersSent?.includes('due')) milestone = 'due';
    else if (daysToDue <= 3 && daysToDue > 0 && !debt.iouRemindersSent?.includes('due-3')) milestone = 'due-3';
    if (!milestone) continue;

    const phone = normalizePhone(debt.counterpartyPhone);
    const lender = lenderById.get(String(debt.userId));
    if (!phone || !lender) continue;

    // Fresh token per reminder — only hashes are stored, so the link in the
    // SMS must come from a token we still hold.
    const token = newToken();
    await PersonalDebtShare.create({
      debtId: debt._id,
      userId: debt.userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + SHARE_TTL_DAYS * 864e5),
      remindersEnabled: false, // reminder rows never trigger further reminders
    });
    const url = iouUrl(token);
    const owes = debt.direction === 'lent';
    const message =
      `ChamaManager: reminder — ${firstName(lender.name)} recorded an IOU; ` +
      `${owes ? 'you owe' : 'you are owed'} ${debt.currency} ${toNum(debt.outstanding)} ` +
      `(${milestone === 'due+7' ? 'was due' : 'due'} ${new Date(debt.dueDate).toLocaleDateString('en-KE')}). ` +
      `View: ${url} Reply STOP to opt out.`;

    try {
      await sendSms({ to: phone, message });
      await PersonalDebt.updateOne({ _id: debt._id }, {
        $inc: { iouReminderCount: 1, iouSmsCount: 1 },
        $addToSet: { iouRemindersSent: milestone },
      });
    } catch (err) {
      console.error('[personal-ious] reminder SMS failed:', err.message);
    }
  }
};
