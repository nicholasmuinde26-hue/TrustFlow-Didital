import mongoose from 'mongoose';

// ======================================================================
// M-PESA STATEMENT ENTRY — pulled transaction lines
// ======================================================================
//
// One row per transaction line in a Daraja Pull Transactions statement.
// The daily ledger-integrity job compares these against our own books
// (C2bPayment for money in, B2cPayoutAttempt for money out) and flags
// anything Safaricom reports that we never recorded — or vice versa.
//
// statement_id groups the lines that arrived in one pull result.
// ======================================================================

const mpesaStatementEntrySchema = new mongoose.Schema(
  {
    statement_id: { type: String, required: true, index: true, trim: true },

    // Safaricom identifiers
    transaction_id: { type: String, trim: true, index: true, default: null }, // receipt no (e.g. QGH7X...) or transaction id
    transaction_type: { type: String, trim: true, default: null },             // e.g. Pay Bill, Buy Goods, B2C, Reversal
    transaction_time: { type: String, trim: true, default: null },
    transaction_amount: { type: mongoose.Schema.Types.Decimal128, default: null },
    currency: { type: String, default: 'KES', uppercase: true, trim: true },
    bill_reference: { type: String, trim: true, default: '' },
    third_party_receipt: { type: String, trim: true, default: '' },
    payer_msisdn: { type: String, trim: true, default: '' },
    payer_name: { type: String, trim: true, default: '' },
    payee_msisdn: { type: String, trim: true, default: '' },
    org_account_balance: { type: String, trim: true, default: '' },
    reconciliation_id: { type: String, trim: true, default: '' },

    // Reconciliation outcome vs our ledger
    match_status: {
      type: String,
      enum: ['unmatched', 'matched_c2b', 'matched_b2c', 'matched_other', 'duplicate'],
      default: 'unmatched',
      index: true,
    },
    matched_record_id: { type: mongoose.Schema.Types.ObjectId, default: null },

    raw: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

mpesaStatementEntrySchema.index({ transaction_id: 1, statement_id: 1 });

export default mongoose.models.MpesaStatementEntry || mongoose.model('MpesaStatementEntry', mpesaStatementEntrySchema);
