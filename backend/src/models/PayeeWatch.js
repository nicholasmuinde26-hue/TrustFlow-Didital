import mongoose from 'mongoose';

// ======================================================================
// PAYEE WATCH
// ======================================================================
//
// One row per (chama, membership) payee destination — the M-Pesa number a
// member receives disbursements on. This is the fraud tripwire the
// treasurer controls rely on:
//
//   * A NEW payee (member just approved/added) starts a cooling-off
//     window — B2C payouts to them are held while officials are alerted.
//   * A CHANGED phone number does the same, because "update the payee
//     phone, then drain the pot" is the classic chama fraud route.
//
// phone_changed_at is only stamped when the number actually differs from
// what we last saw; re-observing the same number is a no-op so routine
// disbursements don't keep resetting the clock.
// ======================================================================

const payeeWatchSchema = new mongoose.Schema(
  {
    chama_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chama',
      required: true,
      index: true,
    },
    membership_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ChamaMembership',
      required: true,
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    // The payee phone in canonical 2547XXXXXXXX form.
    phone: { type: String, required: true, trim: true },

    // When this payee was first observed for this chama.
    added_at: { type: Date, default: Date.now },
    // When the phone last CHANGED (new number observed). Null until a
    // change happens — added_at covers the "new payee" case.
    phone_changed_at: { type: Date, default: null },

    // What triggered the most recent observation — audit trail for
    // "who told us this number" (member_added, profile_update,
    // loan_disbursement, wallet_withdrawal, payout, ...).
    last_source: { type: String, trim: true, default: null },
  },
  { timestamps: true }
);

payeeWatchSchema.index({ chama_id: 1, membership_id: 1 }, { unique: true });
payeeWatchSchema.index({ phone: 1 });

export default mongoose.models.PayeeWatch || mongoose.model('PayeeWatch', payeeWatchSchema);
