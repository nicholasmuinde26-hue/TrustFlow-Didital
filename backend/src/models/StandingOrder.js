import mongoose from 'mongoose';

// ======================================================================
// STANDING ORDER — a member's Ratiba (M-Pesa standing order) opt-in for
// recurring chama contributions.
//
// One ACTIVE order per (chama, membership). Historical rows are kept so
// the audit trail shows when a member opted in/out and what Daraja
// answered. The C2B debits Ratiba generates arrive through the normal
// callback path; the AccountReference we register is "<phone>-<joinCode>"
// so c2bReconciliation.matchBillRefNumber attributes them automatically.
// ======================================================================

export const STANDING_ORDER_STATUS = ['pending', 'active', 'cancelled', 'failed'];
export const STANDING_ORDER_FREQUENCIES = ['Weekly', 'Monthly', 'Quarterly', 'Annually'];

const standingOrderSchema = new mongoose.Schema(
  {
    chama_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Chama', required: true, index: true },
    membership_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ChamaMembership', required: true },
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    subscriber_msisdn: { type: String, required: true },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    currency: { type: String, default: 'KES' },
    frequency: { type: String, enum: STANDING_ORDER_FREQUENCIES, default: 'Monthly' },
    account_reference: { type: String, required: true },
    start_date: { type: String, default: null }, // YYYYMMDDHHmmss as sent to Daraja
    end_date: { type: String, default: null },

    status: { type: String, enum: STANDING_ORDER_STATUS, default: 'pending', required: true, index: true },

    initiated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancelled_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancelled_at: { type: Date, default: null },

    daraja_response: { type: mongoose.Schema.Types.Mixed, default: null },
    failure_reason: { type: String, default: null },
  },
  { timestamps: true }
);

// Only one live standing order per member per chama.
standingOrderSchema.index(
  { chama_id: 1, membership_id: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['pending', 'active'] } } }
);

standingOrderSchema.index({ status: 1, createdAt: -1 });

export default mongoose.models.StandingOrder || mongoose.model('StandingOrder', standingOrderSchema);
