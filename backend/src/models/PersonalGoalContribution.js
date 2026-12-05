import mongoose from 'mongoose';

// ========================================
// PERSONAL GOAL CONTRIBUTION — savings ledger
// ========================================
// Append-only record of every amount that moved a PersonalGoal forward.
// Streaks, the personal trust score and the 52-week schedule all read from
// this ledger — savedAmount on the goal stays the denormalised total.
// `amount` is signed: positive adds, negative records a reversal/adjustment.
// ========================================

export const PERSONAL_CONTRIBUTION_SOURCES = [
  'entry',      // income entry tagged to the goal
  'manual',     // adjustGoalProgress
  'import',     // confirmed SMS/USSD import draft
];

const personalGoalContributionSchema = new mongoose.Schema(
  {
    goalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PersonalGoal',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    at: { type: Date, required: true, default: Date.now, index: true },
    source: {
      type: String,
      enum: PERSONAL_CONTRIBUTION_SOURCES,
      default: 'manual',
      index: true,
    },
    // Optional link back to the entry that produced this contribution.
    entryId: { type: mongoose.Schema.Types.ObjectId, ref: 'PersonalEntry', default: null },
  },
  { timestamps: true }
);

personalGoalContributionSchema.index({ userId: 1, at: -1 });
personalGoalContributionSchema.index({ goalId: 1, at: 1 });

export default mongoose.models.PersonalGoalContribution ||
  mongoose.model('PersonalGoalContribution', personalGoalContributionSchema);
