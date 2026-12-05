import mongoose from 'mongoose';

// ========================================
// USER VERIFICATION — person-level identity ladder
// ========================================
//
// One doc per user tracking HOW verified they are — independent of any
// single workspace. Levels (see verification.service.js):
//
//   L0 phone    — OTP proved control of the phone number
//   L1 device   — a bound trusted device (PIN/biometric on the client)
//   L2 vouched  — workspace-scoped: officials/members attest in person.
//                 Never stored as the global level; effectiveLevel()
//                 derives it per-chama from VerificationAttestation and
//                 migrated ChamaMemberKyc records.
//   L3 proven   — months of on-time contributions/bills/IOUs, derived
//                 from PersonalTrustScore
//   L4 id       — registry-checked government ID via a vendor (P5)
//
// `identity` holds the step-up ID check result. We store an HMAC of the
// ID number (not the raw number) for duplicate-account detection, plus
// provider reference — never ID images.
//
// ageBand drives the Junior (under-18) restrictions in P4.
// ========================================

const verificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },

    // Highest GLOBAL level earned. L2 is deliberately excluded — it is
    // contextual to a workspace and computed by effectiveLevel().
    level: {
      type: Number,
      enum: [0, 1, 3, 4],
      default: 0,
      required: true,
    },

    signals: {
      phoneVerifiedAt: { type: Date, default: null },
      deviceBoundAt: { type: Date, default: null },
      simSwapCheckedAt: { type: Date, default: null },
      simSwapStatus: { type: String, enum: ['', 'clean', 'swapped', 'unknown'], default: '' },
      lastSimSwapAt: { type: Date, default: null },
      imsiHash: { type: String, default: '', maxlength: 64 },
      networkAgeFlag: { type: String, enum: ['', 'new', 'established', 'unknown'], default: '' },
    },

    identity: {
      status: {
        type: String,
        enum: ['none', 'pending', 'verified', 'failed', 'manual_review'],
        default: 'none',
      },
      method: {
        type: String,
        enum: ['none', 'registry', 'manual'],
        default: 'none',
      },
      providerRef: { type: String, default: '', maxlength: 200 },
      provider: { type: String, default: '', maxlength: 50 },
      verifiedAt: { type: Date, default: null },
      // HMAC-SHA256 of the normalized ID number under a server secret —
      // duplicate detection without storing the raw number.
      idHash: { type: String, default: '', maxlength: 128 },
      // HMAC of the self-declared User.id_number (unverified claim) —
      // populated lazily for legacy USSD sign-ups; never a verification.
      claimedIdHash: { type: String, default: '', maxlength: 128 },
      lastAttemptAt: { type: Date, default: null },
      failReason: { type: String, default: '', maxlength: 300 },
      // When the user ticked the ID-check consent box.
      consentAt: { type: Date, default: null },
    },

    ageBand: {
      type: String,
      enum: ['unknown', 'minor', 'adult'],
      default: 'unknown',
    },
    birthYear: { type: Number, default: null },

    // Set when a workspace KYC record was migrated into attestations.
    kycMigratedAt: { type: Date, default: null },

    lastComputedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.models.UserVerification || mongoose.model('UserVerification', verificationSchema);
