import mongoose from 'mongoose';

// ========================================
// PERSONAL MERCHANT RULE — remembered counterparty → category
// ========================================
// When a user categorises the same counterparty (M-Pesa payee, till, biller)
// the same way twice, we offer to remember it. Rules auto-suggest the
// category on future imports — they never auto-confirm anything.
// ========================================

const personalMerchantRuleSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    // Normalised counterparty key (uppercased, digits-only phone kept as-is).
    counterpartyKey: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, required: true },
    // How many times the user has confirmed this mapping — drives the
    // "remember this?" suggestion threshold (>= 2).
    confirmations: { type: Number, default: 1, min: 0 },
    lastUsedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Unique per (user, counterparty, category): `confirmations` counts how many
// times the user filed this counterparty under this category, so the
// "remember this?" suggestion fires at >= 2 sightings of the SAME mapping.
personalMerchantRuleSchema.index({ userId: 1, counterpartyKey: 1, category: 1 }, { unique: true });

export default mongoose.models.PersonalMerchantRule
  || mongoose.model('PersonalMerchantRule', personalMerchantRuleSchema);
