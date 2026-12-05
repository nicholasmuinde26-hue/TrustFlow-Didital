import mongoose from 'mongoose';

// ========================================
// USER DEVICE — trusted-device binding for L1
// ========================================
//
// A deviceId is an opaque client-generated identifier (mobile: vendor/
// Android ID; web: a random UUID kept in localStorage). Binding a device
// plus a client-side PIN/biometric (AppLockGate / WebAuthn later) is what
// earns L1 "trusted device". Revoking sets revokedAt — the row stays for
// audit. tokensValidAfter on User already supports session revocation.
// ========================================

const deviceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    deviceId: { type: String, required: true, maxlength: 200 },
    platform: {
      type: String,
      enum: ['ios', 'android', 'web', 'ussd', 'unknown'],
      default: 'unknown',
    },
    label: { type: String, default: '', maxlength: 120 },
    boundAt: { type: Date, default: Date.now },
    lastSeenAt: { type: Date, default: Date.now },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

deviceSchema.index({ userId: 1, deviceId: 1 }, { unique: true });
deviceSchema.index({ userId: 1, revokedAt: 1 });

export default mongoose.models.UserDevice || mongoose.model('UserDevice', deviceSchema);
