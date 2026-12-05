import mongoose from "mongoose";

/**
 * Cash collected at a chama meeting, witnessed by another member, and the
 * later bank deposit that must match it. Kenyan chamas still run on cash
 * at meetings: the treasurer counts notes in front of the group, a witness
 * signs off, and the money is banked afterwards. This record is the paper
 * trail for that — collection and deposit are separate acts linked here so
 * a short/over deposit shows up as an explicit variance instead of
 * silently disappearing into the CASH ledger account.
 */
const meetingCashCollectionSchema = new mongoose.Schema(
  {
    chama_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Chama",
      required: true,
      index: true
    },
    meeting_record_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ChamaMeetingRecord",
      required: true,
      index: true
    },
    currency: { type: String, default: "KES" },

    collected_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    collector_membership_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ChamaMembership"
    },

    // The witness must be a different active member — the whole point is
    // that a second pair of eyes counted the same cash.
    witness_membership_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ChamaMembership",
      required: true
    },
    witness_name: { type: String, default: "" },
    witness_phone: { type: String, default: "" },

    total_amount: { type: mongoose.Schema.Types.Decimal128, required: true },

    // Optional per-member breakdown of who handed over what.
    entries: [
      {
        membership_id: { type: mongoose.Schema.Types.ObjectId, ref: "ChamaMembership" },
        user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        name: { type: String, default: "" },
        amount: { type: mongoose.Schema.Types.Decimal128 }
      }
    ],

    notes: { type: String, default: "", maxlength: 500 },

    status: {
      type: String,
      enum: ["collected", "deposited", "matched", "variance", "cancelled"],
      default: "collected",
      index: true
    },

    deposit: {
      amount: { type: mongoose.Schema.Types.Decimal128, default: null },
      reference: { type: String, default: "" },
      bank_account_id: { type: mongoose.Schema.Types.ObjectId, ref: "ChamaBankAccount" },
      deposited_by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      deposited_at: { type: Date, default: null },
      // deposit.amount - total_amount; zero means the two matched.
      variance_amount: { type: mongoose.Schema.Types.Decimal128, default: null }
    }
  },
  { timestamps: true }
);

meetingCashCollectionSchema.index({ chama_id: 1, status: 1 });

meetingCashCollectionSchema.set("toJSON", {
  transform: (_doc, ret) => {
    const asString = (value) =>
      value !== undefined && value !== null ? value.toString() : value;
    ret.total_amount = asString(ret.total_amount);
    if (ret.deposit) {
      ret.deposit.amount = asString(ret.deposit.amount);
      ret.deposit.variance_amount = asString(ret.deposit.variance_amount);
    }
    if (Array.isArray(ret.entries)) {
      ret.entries.forEach((entry) => {
        entry.amount = asString(entry.amount);
      });
    }
    delete ret.__v;
    return ret;
  }
});

export default mongoose.models.MeetingCashCollection ||
  mongoose.model("MeetingCashCollection", meetingCashCollectionSchema);
