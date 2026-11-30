import mongoose from 'mongoose';
import { PERSONAL_ENTRY_CATEGORIES } from './PersonalEntry.js';

// ========================================
// PERSONAL BUDGET — spending plan per period
// ========================================
// A budget is a user-set spending ceiling for a category over a period
// (weekly/monthly). Spend is computed live from PersonalEntry records —
// the budget never moves money, it only measures recorded expenses.
// ========================================

export const BUDGET_PERIODS = ['weekly', 'monthly'];

const personalBudgetSchema = new mongoose.Schema(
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
    category: {
      type: String,
      enum: PERSONAL_ENTRY_CATEGORIES.filter((c) => c !== 'savings' && c !== 'other_income'),
      required: true,
    },
    period: {
      type: String,
      enum: BUDGET_PERIODS,
      default: 'monthly',
    },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    currency: { type: String, default: 'KES', uppercase: true, trim: true },
    // Optional overall cap across all categories (category: 'overall').
    isOverall: { type: Boolean, default: false },
    active: { type: Boolean, default: true, index: true },
    note: { type: String, trim: true, maxlength: 300, default: null },
  },
  { timestamps: true }
);

personalBudgetSchema.index({ userId: 1, active: 1, period: 1 });
// One active budget per category+period per user.
personalBudgetSchema.index(
  { userId: 1, category: 1, period: 1, isOverall: 1 },
  { unique: true, partialFilterExpression: { active: true } }
);

export default mongoose.models.PersonalBudget || mongoose.model('PersonalBudget', personalBudgetSchema);
