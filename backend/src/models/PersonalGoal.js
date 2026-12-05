import mongoose from 'mongoose';

// ========================================
// PERSONAL GOAL — savings target
// ========================================
// Goal progress is a RECORD of money the user says they've set aside —
// it is not a ledger reservation and does not imply ChamaManager holds it.
// `savedAmount` is user-recorded; entries with goalId contribute to it.
// ========================================

export const PERSONAL_GOAL_TYPES = [
  'emergency_fund', 'school_fees', 'rent', 'business_capital',
  'land', 'general', 'custom',
];

// Solo "challenge" plan — turns a savings goal into a recurring commitment
// (52-week challenge, rent reserve, % of income). Non-custodial: the plan is
// a record and reminder schedule, the app never holds the money.
export const PERSONAL_PLAN_KINDS = ['fixed_interval', 'week_52', 'percent_of_income'];
export const PERSONAL_PLAN_FREQUENCIES = ['weekly', 'monthly'];

const personalPlanSchema = new mongoose.Schema(
  {
    kind: {
      type: String,
      enum: PERSONAL_PLAN_KINDS,
      required: true,
    },
    // fixed_interval: amount due each period. week_52: base amount — week n
    // requires n × amount. percent_of_income: `percent` of recorded income.
    amount: { type: mongoose.Schema.Types.Decimal128, default: null, min: 0 },
    percent: { type: Number, default: null, min: 0, max: 100 },
    frequency: {
      type: String,
      enum: PERSONAL_PLAN_FREQUENCIES,
      default: 'weekly',
    },
    startDate: { type: Date, required: true },
    graceDays: { type: Number, default: 0, min: 0, max: 30 },
    // Reminder bookkeeping for the hourly sweep — which period key last got
    // an SMS so a user is nudged at most once per period.
    lastReminderPeriodKey: { type: String, default: null },
  },
  { _id: false }
);

const personalGoalSchema = new mongoose.Schema(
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
    name: { type: String, required: true, trim: true, maxlength: 120 },
    type: {
      type: String,
      enum: PERSONAL_GOAL_TYPES,
      default: 'general',
      index: true,
    },
    targetAmount: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    savedAmount: { type: mongoose.Schema.Types.Decimal128, default: 0, min: 0 },
    currency: { type: String, default: 'KES', uppercase: true, trim: true },
    targetDate: { type: Date, default: null },
    // Where the saved money physically sits — same source vocabulary as entries.
    source: {
      type: String,
      enum: ['cash', 'mpesa', 'bank', 'card', 'other', 'mixed'],
      default: 'mixed',
    },
    status: {
      type: String,
      enum: ['active', 'completed', 'paused', 'cancelled'],
      default: 'active',
      index: true,
    },
    note: { type: String, trim: true, maxlength: 500, default: null },
    plan: { type: personalPlanSchema, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

personalGoalSchema.index({ userId: 1, status: 1 });

export default mongoose.models.PersonalGoal || mongoose.model('PersonalGoal', personalGoalSchema);
