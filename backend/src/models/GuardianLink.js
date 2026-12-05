import mongoose from 'mongoose';

// ========================================
// GUARDIAN LINK — parent/guardian consent for Junior accounts
// ========================================
//
// Kenyan data-protection rules: a child's data can't be processed
// without consent from a parent or guardian, with age verification
// built in. A Junior account (ageBand 'minor', from birth year) links
// to a verified adult who:
//
//   - approves via OTP sent to THEIR phone (consentAt = proof)
//   - can view the minor's activity summary and revoke the link
//
// Lifecycle: pending (invite sent, OTP outstanding) → active
// (consented) → revoked. Only one live link per minor.
//
// The OTP fields live here rather than on User because a guardian may
// be mid-login on their own account — separate slots avoid clobbering.
// ========================================

const guardianLinkSchema = new mongoose.Schema(
  {
    minorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    guardianUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    // E.164-normalised guardian phone at invite time (audit trail).
    guardianPhone: { type: String, required: true, maxlength: 20 },

    status: {
      type: String,
      enum: ['pending', 'active', 'revoked'],
      default: 'pending',
      required: true,
      index: true,
    },
    consentAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    revokedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    // Pending-consent OTP (SHA-256 hash only, like User.otpCodeHash).
    otpCodeHash: { type: String, default: null },
    otpExpiresAt: { type: Date, default: null },
    otpAttempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// One live (pending or active) link per minor.
guardianLinkSchema.index(
  { minorUserId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['pending', 'active'] } },
  }
);
guardianLinkSchema.index({ guardianUserId: 1, status: 1 });

export default mongoose.models.GuardianLink || mongoose.model('GuardianLink', guardianLinkSchema);
