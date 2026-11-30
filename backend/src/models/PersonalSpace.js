import mongoose from 'mongoose';

// ========================================
// PERSONAL SPACE
// ========================================
// One per user — the personal financial environment. Provisioned lazily on
// first access (idempotent via the unique userId index). Personal Space is
// NOT a workspace: it never appears in workspace routing or membership.
//
// Tracking-first: everything inside Personal Space is a user-recorded
// financial record. It does not represent money held by ChamaManager
// unless a future wallet/ledger integration explicitly says so.
// ========================================

const personalSpaceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'suspended', 'closed'],
      default: 'active',
      index: true,
    },
    settings: {
      currency: { type: String, default: 'KES', uppercase: true, trim: true },
      timezone: { type: String, default: 'Africa/Nairobi' },
      incomeDayOfWeek: { type: String, default: null }, // e.g. 'monday' for irregular earners
    },
    onboarding: {
      primaryGoal: { type: String, default: null },
      incomeType: { type: String, default: null },
      biggestChallenge: { type: String, default: null },
      savePreference: { type: String, default: null },
      completedAt: { type: Date, default: null },
    },
    // Snapshot cache of the dashboard totals — rebuilt on write, never
    // trusted as source of truth (always recomputed from entries).
    lastSummaryAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.models.PersonalSpace || mongoose.model('PersonalSpace', personalSpaceSchema);
