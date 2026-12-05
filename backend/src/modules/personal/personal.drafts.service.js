import mongoose from 'mongoose';
import PersonalEntryDraft from '../../models/PersonalEntryDraft.js';
import PersonalMerchantRule from '../../models/PersonalMerchantRule.js';
import PersonalEntry from '../../models/PersonalEntry.js';
import AppError from '../../utils/AppError.js';
import { ensurePersonalSpace, createEntry } from './personal.service.js';

const toNum = (v) => (v === null || v === undefined ? 0 : Number(v.toString()));
const dec = (n) => mongoose.Types.Decimal128.fromString(String(n));
const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_BATCH = 50;

// Default merchant rules for common Kenyan paybills — applied during import
// when the user has no personal rule for the counterparty. Users can override
// per-counterparty by confirming drafts; personal rules always win.
export const DEFAULT_MERCHANT_RULES = [
  { match: /KPLC|KENYA\s*POWER|ELECTRIC/i, category: 'utilities' },
  { match: /NWSC|WATER/i, category: 'utilities' },
  { match: /SAFARICOM|AIRTIME/i, category: 'other' },
  { match: /NATIONAL\s*HOSPITAL|NHIF|SHA\b/i, category: 'health' },
  { match: /KCB|EQUITY|CO-?OP|NCBA/i, category: 'loan_repayment' },
];

const normalizeKey = (counterparty) =>
  String(counterparty || '').trim().toUpperCase().replace(/\s+/g, ' ').slice(0, 120);

const guessCategory = (counterparty, entryType, userRules) => {
  const key = normalizeKey(counterparty);
  if (key) {
    const rule = userRules.find((r) => r.counterpartyKey === key && r.confirmations >= 2);
    if (rule) return rule.category;
    for (const def of DEFAULT_MERCHANT_RULES) {
      if (def.match.test(counterparty)) return def.category;
    }
  }
  return entryType === 'income' ? 'other_income' : 'other';
};

const serialize = (d) => ({
  ...d,
  amount: toNum(d.amount),
  _id: String(d._id),
});

// ========================================
// IMPORT — batch of parsed/imported records → pending drafts
// ========================================
// Accepts items already parsed client-side (mobile parses the SMS on-device
// and sends only fields — the raw SMS body never leaves the phone).
// Items may be fully parsed or `unparsed: true` shells the user completes.
export const importDrafts = async (userId, items = []) => {
  const space = await ensurePersonalSpace(userId);
  if (!Array.isArray(items) || items.length === 0) throw new AppError('items must be a non-empty array', 400);
  if (items.length > MAX_BATCH) throw new AppError(`batch too large (max ${MAX_BATCH})`, 400);

  // References already recorded as real entries are skipped entirely.
  const refs = items.map((i) => (i.reference || '').trim()).filter(Boolean);
  const knownRefs = refs.length
    ? new Set((await PersonalEntry.find({ userId, reference: { $in: refs } }).select('reference').lean()).map((e) => e.reference))
    : new Set();
  // References already sitting in the pending inbox are skipped too.
  const pendingRefs = refs.length
    ? new Set((await PersonalEntryDraft.find({ userId, status: 'pending', reference: { $in: refs } }).select('reference').lean()).map((d) => d.reference))
    : new Set();

  const userRules = await PersonalMerchantRule.find({ userId }).lean();
  const expiresAt = new Date(Date.now() + DRAFT_TTL_MS);
  const created = [];
  const skipped = [];

  for (const item of items) {
    const ref = (item.reference || '').trim() || null;
    if (ref && (knownRefs.has(ref) || pendingRefs.has(ref))) {
      skipped.push({ reference: ref, reason: 'duplicate' });
      continue;
    }
    const entryType = item.entryType === 'income' ? 'income' : 'expense';
    const amount = Number(item.amount);
    const occurredAt = item.occurredAt ? new Date(item.occurredAt) : new Date();

    // Unparsed shells need only what we know; parsed items need amount+type.
    const unparsed = Boolean(item.unparsed);
    if (!unparsed && (!Number.isFinite(amount) || amount <= 0)) {
      skipped.push({ reference: ref, reason: 'invalid_amount' });
      continue;
    }
    if (!unparsed && Number.isNaN(occurredAt.getTime())) {
      skipped.push({ reference: ref, reason: 'invalid_date' });
      continue;
    }

    const counterparty = (item.counterparty || '').trim().slice(0, 120) || null;
    const category = item.category
      || guessCategory(counterparty, entryType, userRules);

    try {
      const draft = await PersonalEntryDraft.create({
        spaceId: space._id,
        userId,
        entryType,
        category,
        amount: dec(unparsed ? 0 : amount),
        currency: space.settings.currency,
        source: item.source || 'mpesa',
        occurredAt: unparsed ? new Date() : occurredAt,
        counterparty,
        note: (item.note || '').trim().slice(0, 500) || null,
        reference: ref,
        importSource: item.importSource || 'manual_import',
        unparsed,
        goalId: item.goalId || null,
        expiresAt,
      });
      created.push(serialize(draft.toObject()));
      if (ref) pendingRefs.add(ref);
    } catch (err) {
      // Lost a race on the pending-draft unique index — treat as duplicate.
      if (err?.code === 11000) skipped.push({ reference: ref, reason: 'duplicate' });
      else throw err;
    }
  }
  return { created, skipped, count: created.length };
};

// ========================================
// LIST / CONFIRM / DISMISS
// ========================================

export const listDrafts = async (userId, { status = 'pending', page = 1, limit = 50 } = {}) => {
  await ensurePersonalSpace(userId);
  const query = { userId };
  if (status) query.status = status;
  const currentPage = Math.max(Number(page) || 1, 1);
  const pageLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const [drafts, total] = await Promise.all([
    PersonalEntryDraft.find(query).sort({ createdAt: -1 }).skip((currentPage - 1) * pageLimit).limit(pageLimit).lean(),
    PersonalEntryDraft.countDocuments(query),
  ]);
  return {
    drafts: drafts.map(serialize),
    pagination: { page: currentPage, limit: pageLimit, total, totalPages: Math.ceil(total / pageLimit) || 1 },
  };
};

// Confirm turns a draft into a real PersonalEntry via the normal path —
// goal/debt bookkeeping, category validation and reference idempotency all
// apply. Optional `overrides` lets the user fix fields before confirming.
export const confirmDraft = async (userId, draftId, overrides = {}) => {
  const draft = await PersonalEntryDraft.findOne({ _id: draftId, userId, status: 'pending' });
  if (!draft) throw new AppError('Draft not found', 404);

  // Unparsed shells arrive with amount 0 — the user must supply one.
  const confirmAmount = overrides.amount !== undefined ? overrides.amount : toNum(draft.amount);
  if (!Number.isFinite(Number(confirmAmount)) || Number(confirmAmount) <= 0) {
    throw new AppError('amount is required to confirm this draft', 400);
  }

  const entry = await createEntry(userId, {
    entryType: draft.entryType,
    category: overrides.category || draft.category,
    amount: confirmAmount,
    source: overrides.source || draft.source,
    occurredAt: overrides.occurredAt || draft.occurredAt,
    note: overrides.note !== undefined ? overrides.note : draft.note,
    goalId: overrides.goalId !== undefined ? overrides.goalId : draft.goalId,
    reference: draft.reference,
    origin: 'sms_import',
  });

  draft.status = 'confirmed';
  draft.confirmedEntryId = entry._id || entry.id || null;
  draft.confirmedAt = new Date();
  await draft.save();

  // Merchant memory: each confirmation is a sighting of (counterparty,
  // category). At 2+ the rule is strong enough to suggest on future imports.
  if (draft.counterparty) {
    const key = normalizeKey(draft.counterparty);
    const category = overrides.category || draft.category;
    await PersonalMerchantRule.findOneAndUpdate(
      { userId, counterpartyKey: key, category },
      { $inc: { confirmations: 1 }, $set: { lastUsedAt: new Date() } },
      { upsert: true, new: true }
    );
  }

  return { entry, draft: serialize(draft.toObject()) };
};

export const dismissDraft = async (userId, draftId) => {
  const draft = await PersonalEntryDraft.findOne({ _id: draftId, userId, status: 'pending' });
  if (!draft) throw new AppError('Draft not found', 404);
  draft.status = 'dismissed';
  draft.dismissedAt = new Date();
  await draft.save();
  return { dismissed: true };
};

// Merchant rules the user has earned — surfaced so the UI can show
// "we'll remember KPLC as utilities" style affordances.
export const listMerchantRules = async (userId) => {
  const rules = await PersonalMerchantRule.find({ userId, confirmations: { $gte: 2 } }).sort({ confirmations: -1 }).lean();
  return rules.map((r) => ({ ...r, counterpartyKey: r.counterpartyKey, category: r.category, confirmations: r.confirmations }));
};
