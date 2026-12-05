import mongoose from 'mongoose';

// ========================================
// PERSONAL DEBT — money borrowed or lent
// ========================================
// direction 'borrowed' = I owe them; 'lent' = they owe me.
// Repayments are PersonalEntry records linked via debtId so the ledger of
// what actually moved stays in one place; outstanding is derived.
// ========================================

export const DEBT_DIRECTIONS = ['borrowed', 'lent'];
export const DEBT_STATUSES = ['active', 'settled', 'written_off'];
// Record state machine for shared IOUs: draft (private) → shared (link sent)
// → acknowledged | disputed. Financial `status` above is separate.
export const DEBT_SHARE_STATES = ['draft', 'shared', 'acknowledged', 'disputed'];

const personalDebtSchema = new mongoose.Schema(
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
    direction: {
      type: String,
      enum: DEBT_DIRECTIONS,
      required: true,
      index: true,
    },
    counterparty: { type: String, required: true, trim: true, maxlength: 120 },
    // Optional link to a User account if the counterparty is on the platform.
    counterpartyUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    // Normalised phone (digits, 254…) used to match counterpartyUserId and
    // to deliver share links / reminder SMS.
    counterpartyPhone: { type: String, default: null, index: true },
    shareState: {
      type: String,
      enum: DEBT_SHARE_STATES,
      default: 'draft',
      index: true,
    },
    disputedAt: { type: Date, default: null },
    disputeNote: { type: String, trim: true, maxlength: 500, default: null },
    // Debt-level SMS bookkeeping: total SMS sent (link + reminders +
    // regenerations) and which reminder milestones already fired.
    iouSmsCount: { type: Number, default: 0, min: 0 },
    iouReminderCount: { type: Number, default: 0, min: 0 },
    iouRemindersSent: { type: [String], default: [] },
    principal: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    outstanding: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    currency: { type: String, default: 'KES', uppercase: true, trim: true },
    // What the money was for — school fees, business stock, etc.
    reason: { type: String, trim: true, maxlength: 300, default: null },
    dueDate: { type: Date, default: null, index: true },
    status: {
      type: String,
      enum: DEBT_STATUSES,
      default: 'active',
      index: true,
    },
    // Digital acknowledgement — counterparty confirmed the record exists.
    acknowledgedAt: { type: Date, default: null },
    acknowledgedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    note: { type: String, trim: true, maxlength: 500, default: null },
  },
  { timestamps: true }
);

personalDebtSchema.index({ userId: 1, status: 1, direction: 1 });

// Invariant: a new debt's outstanding always starts equal to principal.
// The service sets it explicitly; this hook protects any future caller.
personalDebtSchema.pre('validate', function () {
  if (this.isNew && this.principal && (this.outstanding === undefined || this.outstanding === null)) {
    this.outstanding = this.principal;
  }
});

export default mongoose.models.PersonalDebt || mongoose.model('PersonalDebt', personalDebtSchema);
