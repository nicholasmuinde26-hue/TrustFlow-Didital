import mongoose from 'mongoose';

// ========================================
// PERSONAL NUDGE STATE — solo→group bridge
// ========================================
// One row per (user, nudge key) tracking the funnel: shown → clicked →
// (workspace requested → approved happens on WorkspaceRequest). Powers
// GET /personal/suggestions dedupe, the one-nudge-per-week cap and
// dismissal/snooze handling.
// ========================================

const personalNudgeStateSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    key: { type: String, required: true, maxlength: 60 },
    shownAt: { type: Date, default: null },
    clickedAt: { type: Date, default: null },
    dismissedAt: { type: Date, default: null },
    // Dismissal snoozes the nudge this long (default 30 days).
    snoozeUntil: { type: Date, default: null },
  },
  { timestamps: true }
);

personalNudgeStateSchema.index({ userId: 1, key: 1 }, { unique: true });

export default mongoose.models.PersonalNudgeState
  || mongoose.model('PersonalNudgeState', personalNudgeStateSchema);
