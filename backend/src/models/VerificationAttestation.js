import mongoose from 'mongoose';

// ========================================
// VERIFICATION ATTESTATION — workspace-scoped vouching (L2)
// ========================================
//
// An attester (verified official or member of the workspace) states they
// know the subject in person. One live attestation per attester per
// subject per workspace. L2 requires enough live attestations from
// sufficiently-verified attesters — see verification.service.js.
//
// Also written by the KYC migration: a leadership-reviewed
// ChamaMemberKyc maps to an attestation by its reviewer, which is how
// existing "vouched by officials" records become L2 without pretending
// to be registry-verified IDs.
// ========================================

const attestationSchema = new mongoose.Schema(
  {
    subjectUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    attesterUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chama',
      required: true,
      index: true,
    },
    // Role the attester held in the workspace at attestation time.
    attesterRole: { type: String, default: '', maxlength: 60 },
    // 'kyc_migration' marks records converted from reviewed ChamaMemberKyc.
    source: {
      type: String,
      enum: ['manual', 'kyc_migration'],
      default: 'manual',
    },
    note: { type: String, default: '', maxlength: 500 },
    createdAt: { type: Date, default: Date.now },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: false }
);

attestationSchema.index(
  { subjectUserId: 1, workspaceId: 1, attesterUserId: 1 },
  {
    unique: true,
    partialFilterExpression: { revokedAt: null },
  }
);
attestationSchema.index({ workspaceId: 1, createdAt: -1 });

export default mongoose.models.VerificationAttestation ||
  mongoose.model('VerificationAttestation', attestationSchema);
