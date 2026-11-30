import mongoose from 'mongoose';

// ========================================
// PERSONAL OBLIGATION — upcoming bill / commitment
// ========================================
// Fixed or expected outflows with due dates (rent, school fees, loan
// repayments, subscriptions). Feeds the available-to-spend calculation and
// the financial calendar. Amounts are user-recorded, not verified.
// ========================================

export const OBLIGATION_CATEGORIES = [
  'rent', 'utilities', 'school_fees', 'loan_repayment', 'insurance',
  'subscription', 'transport', 'medical', 'other',
];
export const OBLIGATION_STATUSES = ['upcoming', 'due_soon', 'overdue', 'paid', 'waived'];

const personalObligationSchema = new mongoose.Schema(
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
    title: { type: String, required: true, trim: true, maxlength: 150 },
    category: {
      type: String,
      enum: OBLIGATION_CATEGORIES,
      default: 'other',
      index: true,
    },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    currency: { type: String, default: 'KES', uppercase: true, trim: true },
    dueDate: { type: Date, required: true, index: true },
    // Recurring obligations regenerate the next occurrence when marked paid.
    recurring: {
      type: String,
      enum: ['none', 'weekly', 'monthly', 'yearly'],
      default: 'none',
    },
    status: {
      type: String,
      enum: OBLIGATION_STATUSES,
      default: 'upcoming',
      index: true,
    },
    paidAt: { type: Date, default: null },
    note: { type: String, trim: true, maxlength: 500, default: null },
  },
  { timestamps: true }
);

personalObligationSchema.index({ userId: 1, status: 1, dueDate: 1 });

export default mongoose.models.PersonalObligation || mongoose.model('PersonalObligation', personalObligationSchema);
