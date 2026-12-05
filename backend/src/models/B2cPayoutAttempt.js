import mongoose from 'mongoose';

// ======================================================================
// B2C PAYOUT ATTEMPT — idempotency ledger for outbound M-Pesa
// ======================================================================
//
// Daraja's B2C API has no native idempotency key, so a retry after a
// timeout/socket hang-up can double-pay a member. Every outbound B2C in
// the system goes through b2cPayout.service.js#sendB2cPayout, which
// records an attempt keyed by a caller-supplied idempotency_key BEFORE
// calling Safaricom. A second call with the same key returns the
// existing attempt instead of re-sending — the payout is sent at most
// once per logical operation (one loan disbursement, one wallet
// withdrawal, one burial benefit, ...).
//
//   initiated        attempt row created, Daraja call in flight/failed
//                    before we got a ConversationID back
//   sent             Safaricom accepted the request; ConversationID known,
//                    waiting for the ResultURL callback
//   result_received  B2C result callback (or transaction-status query)
//                    settled the attempt — success or failure recorded
//   failed           terminal failure before/at Safaricom with no money
//                    movement; safe for the caller to surface an error
// ======================================================================

const b2cPayoutAttemptSchema = new mongoose.Schema(
  {
    // Caller-derived stable key, e.g. "loan-disburse-<loanId>",
    // "wallet-withdraw-<entryId>", "burial-<caseId>-<recipientId>".
    idempotency_key: { type: String, required: true, unique: true, trim: true, index: true },

    // What kind of outflow this is — audit/reconciliation grouping.
    resource_type: {
      type: String,
      enum: ['LOAN_DISBURSEMENT', 'WALLET_WITHDRAWAL', 'MGR_PAYOUT', 'BURIAL_BENEFIT', 'BUSINESS_PAYOUT', 'PROFIT_DISTRIBUTION', 'PROFIT_WALLET_WITHDRAWAL', 'OTHER'],
      required: true,
      index: true,
    },
    resource_id: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },

    chama_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Chama', default: null, index: true },
    membership_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ChamaMembership', default: null },

    phone_number: { type: String, required: true, trim: true },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    currency: { type: String, default: 'KES', uppercase: true, trim: true },

    remarks: { type: String, trim: true, default: '' },
    occasion: { type: String, trim: true, default: '' },
    command_id: { type: String, trim: true, default: 'BusinessPayment' },

    status: {
      type: String,
      enum: ['initiated', 'sent', 'result_received', 'failed'],
      default: 'initiated',
      index: true,
    },

    // Safaricom identifiers — conversation_id is what the B2C ResultURL
    // and transaction-status callbacks echo back, so it is the join key
    // for settling this attempt.
    conversation_id: { type: String, default: null, index: true },
    originator_conversation_id: { type: String, default: null },
    merchant_request_id: { type: String, default: null },

    result_code: { type: String, default: null },
    result_desc: { type: String, trim: true, default: null },
    mpesa_receipt_number: { type: String, default: null, index: true },

    initiated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    last_error: { type: String, trim: true, default: null },
  },
  { timestamps: true }
);

b2cPayoutAttemptSchema.index({ resource_type: 1, resource_id: 1 });
b2cPayoutAttemptSchema.index({ status: 1, createdAt: 1 });

export default mongoose.models.B2cPayoutAttempt || mongoose.model('B2cPayoutAttempt', b2cPayoutAttemptSchema);
