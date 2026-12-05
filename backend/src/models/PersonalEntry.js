import mongoose from 'mongoose';

// ========================================
// PERSONAL ENTRY — income / expense record
// ========================================
// A user-recorded financial event. This is TRACKING data, not a ledger
// posting: the money moved outside ChamaManager (cash, own bank, own M-PESA).
// `source` records where the money actually is/was so reports can separate
// recorded cash from recorded digital money.
// ========================================

export const PERSONAL_ENTRY_TYPES = ['income', 'expense'];
export const PERSONAL_ENTRY_SOURCES = ['cash', 'mpesa', 'bank', 'card', 'other'];
export const PERSONAL_ENTRY_CATEGORIES = [
  'salary', 'business', 'casual', 'gift', 'refund', 'other_income',
  'food', 'transport', 'rent', 'utilities', 'school_fees', 'health',
  'loan_repayment', 'debt_payment', 'shopping', 'entertainment', 'savings', 'other',
];

const personalEntrySchema = new mongoose.Schema(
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
    entryType: {
      type: String,
      enum: PERSONAL_ENTRY_TYPES,
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: PERSONAL_ENTRY_CATEGORIES,
      required: true,
      index: true,
    },
    amount: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      min: 0,
    },
    currency: { type: String, default: 'KES', uppercase: true, trim: true },
    // Where the money physically is — drives the "recorded cash vs digital"
    // split on the dashboard.
    source: {
      type: String,
      enum: PERSONAL_ENTRY_SOURCES,
      default: 'cash',
      index: true,
    },
    occurredAt: { type: Date, required: true, index: true },
    note: { type: String, trim: true, maxlength: 500, default: null },
    // Optional link to a goal this entry contributes toward.
    goalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PersonalGoal',
      default: null,
      index: true,
    },
    // Optional link to a debt this entry repays (or collects).
    debtId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PersonalDebt',
      default: null,
      index: true,
    },
    // External payment reference if the user wants to trace it (M-PESA code etc).
    reference: { type: String, trim: true, maxlength: 100, default: null },
    // How the entry was captured. Drives the trust score's evidence tier:
    // 'sms_import' (parsed M-Pesa SMS) rates above hand-typed 'manual'.
    origin: {
      type: String,
      enum: ['manual', 'ussd', 'sms_import', 'api'],
      default: 'manual',
      index: true,
    },
  },
  { timestamps: true }
);

personalEntrySchema.index({ userId: 1, occurredAt: -1 });
personalEntrySchema.index({ userId: 1, entryType: 1, occurredAt: -1 });

// Idempotency for automated imports (USSD retries, M-Pesa SMS drafts, future
// bank feeds): one entry per (user, external reference). Partial — only
// string references participate, so manual entries (reference: null) are
// unaffected. Run scripts/dedupePersonalEntryReferences.js BEFORE this index
// builds if the collection already holds duplicates.
personalEntrySchema.index(
  { userId: 1, reference: 1 },
  {
    unique: true,
    name: 'userId_reference_unique',
    partialFilterExpression: { reference: { $type: 'string' } },
  }
);

export default mongoose.models.PersonalEntry || mongoose.model('PersonalEntry', personalEntrySchema);
