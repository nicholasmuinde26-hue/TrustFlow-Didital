import mongoose from 'mongoose';

// ========================================
// PERSONAL TRUST SCORE — solo-user credit signal
// ========================================
// One document per user (upserted on each compute — `version` increments,
// so history is the sequence of computedAt/version pairs, not separate
// docs). Built ONLY from Personal Space data: bill reliability, savings
// consistency, IOU repayment, verification and activity history.
//
// Evidence tiers matter more than the raw number: self-recorded entries
// are easy to fake, SMS-imported M-Pesa entries are harder, and
// counterparty-confirmed IOUs / chama-verified KYC are strongest. When
// ALL evidence is self-reported the grade is capped (see
// personal.trust.service.js) so a typed-in number can't buy an A.
//
// Sharing mirrors ChamaTrustScore: private by default, an explicit
// share creates a token + expiry, revoking clears it. `shareLog` is the
// consent trail (create/revoke/regenerate) kept on the doc itself.
// ========================================

export const TRUST_EVIDENCE_TIERS = ['self', 'sms', 'verified'];
export const TRUST_SCORE_STATUSES = ['building', 'ready'];

const personalTrustScoreSchema = new mongoose.Schema(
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
      enum: TRUST_SCORE_STATUSES,
      default: 'building',
      index: true,
    },
    // null while 'building' — we never show a low number to someone with
    // no history; the checklist is the honest answer instead.
    score: { type: Number, min: 0, max: 100, default: null },
    grade: { type: String, default: null },
    // name -> { value (0-100|null), weight, tier, detail }
    components: { type: mongoose.Schema.Types.Mixed, default: {} },
    componentsUsed: { type: [String], default: [] },
    // Strongest evidence tier feeding the score.
    overallTier: { type: String, enum: TRUST_EVIDENCE_TIERS, default: 'self' },
    // True when the self-reported-only cap was applied to the grade.
    evidenceCapped: { type: Boolean, default: false },
    daysOfHistory: { type: Number, default: 0 },
    eventCount: { type: Number, default: 0 },
    // What the user still needs before a score is shown.
    checklist: { type: [String], default: [] },
    computedAt: { type: Date, default: null },
    version: { type: Number, default: 0 },
    lastManualComputeAt: { type: Date, default: null },

    // ---- sharing (user-controlled, revocable, expiring) ----
    // shareToken stays undefined (not null) until shared — same sparse-
    // unique reasoning as ChamaTrustScore.share_token.
    shareToken: {
      type: String,
      default: undefined,
      unique: true,
      sparse: true,
      index: true,
    },
    shareExpiresAt: { type: Date, default: null },
    sharedAt: { type: Date, default: null },
    shareRevokedAt: { type: Date, default: null },
    // Consent log — every share lifecycle event, capped at 50.
    shareLog: {
      type: [
        {
          action: { type: String, enum: ['created', 'renewed', 'revoked', 'expired'], required: true },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

personalTrustScoreSchema.index({ userId: 1 });

export default mongoose.models.PersonalTrustScore
  || mongoose.model('PersonalTrustScore', personalTrustScoreSchema);
