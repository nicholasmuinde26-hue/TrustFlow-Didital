import mongoose from 'mongoose';

// ========================================
// PERSONAL ENTRY DRAFT — imported-but-unconfirmed record
// ========================================
// Automatic tracking (M-Pesa SMS paste/share, USSD, bank feeds) lands here
// FIRST — never directly in PersonalEntry. The user reviews a draft inbox
// and confirms each one; confirm() then calls the normal createEntry path
// so goal/debt bookkeeping and validation stay in one place.
//
// Kept out of PersonalEntry deliberately: summary/insights/budget queries
// all read PersonalEntry, so drafts can't skew totals, streaks or scores.
// 30-day TTL — unreviewed drafts expire rather than becoming stale claims.
// ========================================

export const DRAFT_SOURCES = ['mpesa_sms', 'ussd', 'manual_import', 'share_target'];
export const DRAFT_STATUSES = ['pending', 'confirmed', 'dismissed'];

const personalEntryDraftSchema = new mongoose.Schema(
  {
    spaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PersonalSpace',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    // Parsed transaction fields — same vocabulary as PersonalEntry.
    entryType: {
      type: String,
      enum: ['income', 'expense'],
      required: true,
    },
    category: { type: String, required: true },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    currency: { type: String, default: 'KES', uppercase: true, trim: true },
    source: {
      type: String,
      enum: ['cash', 'mpesa', 'bank', 'card', 'other'],
      default: 'mpesa',
    },
    occurredAt: { type: Date, required: true },
    counterparty: { type: String, trim: true, maxlength: 120, default: null },
    note: { type: String, trim: true, maxlength: 500, default: null },
    // M-Pesa transaction code — becomes PersonalEntry.reference on confirm,
    // which the partial unique index turns into free idempotency.
    reference: { type: String, trim: true, maxlength: 100, default: null },
    // Where the draft came from.
    importSource: { type: String, enum: DRAFT_SOURCES, required: true },
    // Set when the parser couldn't read the message — user must fill fields.
    unparsed: { type: Boolean, default: false },
    // Optional goal link carried through to confirm.
    goalId: { type: mongoose.Schema.Types.ObjectId, ref: 'PersonalGoal', default: null },
    status: {
      type: String,
      enum: DRAFT_STATUSES,
      default: 'pending',
      index: true,
    },
    confirmedEntryId: { type: mongoose.Schema.Types.ObjectId, ref: 'PersonalEntry', default: null },
    confirmedAt: { type: Date, default: null },
    dismissedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

personalEntryDraftSchema.index({ userId: 1, status: 1, createdAt: -1 });
personalEntryDraftSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
// One pending draft per external reference per user — re-imports of the
// same M-Pesa code collapse into the existing draft.
personalEntryDraftSchema.index(
  { userId: 1, reference: 1 },
  {
    unique: true,
    partialFilterExpression: { reference: { $type: 'string' }, status: 'pending' },
    name: 'draft_userId_reference_pending',
  }
);

export default mongoose.models.PersonalEntryDraft
  || mongoose.model('PersonalEntryDraft', personalEntryDraftSchema);
