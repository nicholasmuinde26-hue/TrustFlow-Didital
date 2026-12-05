import mongoose from 'mongoose';

// ========================================
// PERSONAL DEBT REPAYMENT — shared timeline
// ========================================
// One row per repayment event so lender and counterparty see the same
// history. Created when a repayment entry is recorded (source 'entry') or
// when either side logs a repayment directly (source 'manual').
// `confirmedAt` is set when the OTHER side acknowledges the payment —
// that's what makes the record bilateral rather than one-sided.
// ========================================

export const REPAYMENT_SOURCES = ['entry', 'manual', 'public'];

const personalDebtRepaymentSchema = new mongoose.Schema(
  {
    debtId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PersonalDebt',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    currency: { type: String, default: 'KES', uppercase: true, trim: true },
    paidAt: { type: Date, required: true, default: Date.now },
    note: { type: String, trim: true, maxlength: 300, default: null },
    source: {
      type: String,
      enum: REPAYMENT_SOURCES,
      default: 'manual',
    },
    // Who recorded it — the debt owner, or the counterparty via a share link.
    recordedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    entryId: { type: mongoose.Schema.Types.ObjectId, ref: 'PersonalEntry', default: null },
    // Set when the counterparty confirms they actually paid / received it.
    confirmedAt: { type: Date, default: null },
    confirmedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

personalDebtRepaymentSchema.index({ debtId: 1, paidAt: -1 });

export default mongoose.models.PersonalDebtRepayment ||
  mongoose.model('PersonalDebtRepayment', personalDebtRepaymentSchema);
