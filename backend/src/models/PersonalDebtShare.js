import mongoose from 'mongoose';

// ========================================
// PERSONAL DEBT SHARE — public IOU link
// ========================================
// The lender generates a long random token; only its SHA-256 hash is
// stored, so a database leak can't be replayed into live links. Links
// expire, can be revoked/regenerated, and every public view is logged via
// lastViewedAt. This is a record between two people — not a contract and
// not a collections tool.
// ========================================

const personalDebtShareSchema = new mongoose.Schema(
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
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
    lastViewedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null, index: true },
    // Lender opted in to due-date reminder SMS (max 3 per debt, enforced
    // by the sweep — this flag is the consent).
    remindersEnabled: { type: Boolean, default: false },
    reminderCount: { type: Number, default: 0, min: 0 },
    // Which reminder milestones already fired: 'due-3' | 'due' | 'due+7'.
    remindersSent: { type: [String], default: [] },
  },
  { timestamps: true }
);

personalDebtShareSchema.index({ debtId: 1, revokedAt: 1 });

export default mongoose.models.PersonalDebtShare ||
  mongoose.model('PersonalDebtShare', personalDebtShareSchema);
