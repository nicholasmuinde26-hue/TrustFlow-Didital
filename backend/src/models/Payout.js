import mongoose from 'mongoose';


// ========================================
// PAYOUT APPROVAL SCHEMA
// ========================================
//
// One entry per official sign-off — mirrors ChamaLoan's approvalSchema so
// payouts get the same 2-of-N maker-checker audit trail loans already have,
// instead of a single approved_by/approved_at pair.
//
// ========================================

const payoutApprovalSchema = new mongoose.Schema(
  {
    membership_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ChamaMembership', required: true },
    role: { type: String, required: true },
    decision: { type: String, enum: ['approved', 'rejected'], required: true },
    comment: { type: String, default: null },
    decided_at: { type: Date, default: Date.now },
    ip_address: { type: String, default: null },
  },
  { _id: false }
);


// ========================================
// PAYOUT SCHEMA
// ========================================
//
// A Payout is the OPERATIONAL record of a
// rotational Chama payout — mirroring how
// ContributionObligation / ContributionPayment
// work for contributions.
//
// Architecture:
//
// Payout (this model)
//       │
//       │  status: pending
//       ▼
// FinancialTransaction  (transaction_type: 'payout_obligation')
//       │
//       ├── DR 3000 Member Contributions
//       └── CR 2000 Payouts Payable
//
//       │  chairperson approves
//       │  status: approved
//       ▼
//       │  treasurer confirms disbursement
//       │  status: paid
//       ▼
// FinancialTransaction  (transaction_type: 'payout_settlement')
//       │
//       ├── DR 2000 Payouts Payable
//       └── CR 1000 / 1100 / 1200 (cash / bank / mpesa)
//
// IMPORTANT — NON-CUSTODIAL:
//
// Neither phase moves any money. The first
// phase records that the Chama now OWES the
// member a payout. The second phase records
// that the treasurer has ALREADY disbursed
// the funds themselves (cash handover, bank
// transfer, M-Pesa send) — disbursement_method
// and external_reference capture how/where
// that happened for reconciliation, exactly
// like ContributionPayment does for money
// coming in.
//
// ========================================


const payoutSchema = new mongoose.Schema(
  {

    // ========================================
    // CHAMA
    // ========================================

    chama_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chama',
      required: true,
      index: true
    },

    // Present for Merry-Go-Round payouts. Null keeps legacy/manual payouts valid.
    contribution_plan_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ContributionPlan',
      default: null,
      index: true
    },

    round_start: {
      type: Date,
      default: null
    },


    // ========================================
    // RECIPIENT
    // ========================================
    //
    // References ChamaMembership (not User
    // directly) — payout_position and role
    // are scoped to the membership, not the
    // global user account.
    //
    // ========================================

    member_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ChamaMembership',
      required: true
    },


    // ========================================
    // PAYOUT POSITION
    // ========================================

    payout_position: {
      type: Number,
      required: true
    },


    // ========================================
    // AMOUNT
    // ========================================
    //
    // Decimal128, matching every other money
    // field in the finance engine
    // (FinancialAccount, FinancialTransaction,
    // LedgerEntry, ContributionObligation,
    // ContributionPayment). Plain Number was
    // used previously, which loses precision
    // and was inconsistent with the rest of
    // the ledger.
    //
    // ========================================

    amount: {
      type: mongoose.Schema.Types.Decimal128,
      required: true
    },


    // ========================================
    // CURRENCY
    // ========================================

    currency: {
      type: String,
      default: 'KES',
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3,
      required: true
    },


    // ========================================
    // STATUS
    // ========================================
    //
    // pending    → created, awaiting Chairperson approval
    // approved   → Chairperson signed off; Treasurer may now disburse
    // paid       → Treasurer has disbursed and confirmed it
    // cancelled  → withdrawn before disbursement (from pending OR approved)
    //
    // ========================================

    status: {
      type: String,

      enum: [
        'pending',
        'approved',
        'paid',
        'cancelled'
      ],

      default: 'pending',

      index: true
    },


    // ========================================
    // APPROVAL — 2-OF-N MAKER-CHECKER
    // ========================================
    //
    // A payout needs sign-off from every role in required_approval_roles
    // (chairperson AND treasurer by default) before the Treasurer can mark
    // it paid — the same maker-checker pattern ChamaLoan uses, so a single
    // chairperson (or single treasurer) can no longer move the pot alone.
    //
    // Conflict-of-interest recusal: if the payout recipient themself holds
    // one of the required roles (they're due for the merry-go-round payout
    // this round AND happen to be chairperson/treasurer), that role is
    // recused and recusal_quorum_required independent officials (secretary,
    // auditor, committee_member) must stand in for the recused seat —
    // mirroring ChamaLoan's recusal_quorum_required. Computed once at
    // payout creation by resolvePayoutApprovalPlan in payout.service.js.
    //
    // approved_by / approved_at are kept for backward compatibility with
    // existing readers — they record the sign-off that completed the
    // quorum (i.e. flipped status to 'approved'), not the sole approver.
    //
    // ========================================

    required_approval_roles: {
      type: [String],
      default: ['chairperson', 'treasurer']
    },

    // ========================================
    // CONFIGURABLE N-OF-M SIGN-OFF
    // ========================================
    //
    // When the chama's treasurer_controls.outflows policy is in effect,
    // these fields carry the resolved rule: `required_signature_count`
    // distinct officials from `signer_roles` must approve. Payouts
    // created before this existed leave both unset and fall back to the
    // required_approval_roles + recusal_quorum_required logic.
    // ========================================

    required_signature_count: {
      type: Number,
      default: null,
      min: 1
    },

    signer_roles: {
      type: [String],
      default: null
    },

    approvals: {
      type: [payoutApprovalSchema],
      default: []
    },

    recusal_quorum_required: {
      type: Number,
      default: 0,
      min: 0
    },

    approved_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ChamaMembership',
      default: null
    },

    approved_at: {
      type: Date,
      default: null
    },


    // ========================================
    // DISBURSEMENT METHOD
    // ========================================
    //
    // How the treasurer says they actually
    // sent the money. Only set once the
    // payout is marked paid.
    //
    // ========================================

    // ========================================
    // DISBURSEMENT METHOD
    // ========================================
    //
    // How the treasurer says they actually
    // sent the money. Only set once the
    // payout is marked paid.
    //
    // IMPORTANT:
    //
    // This must stay in sync with
    // getContributionPaymentAssetAccount()'s
    // paymentAccountCodes map (financeAccount.
    // service.js), which only resolves a real
    // ledger account for 'cash' / 'bank' /
    // 'mpesa'. There is no 'mobile_money' or
    // 'other' asset account in the Chama chart
    // of accounts — adding either here without
    // also adding a matching account (and
    // updating that map) will throw at
    // settlement time.
    //
    // ========================================

    disbursement_method: {
      type: String,

      enum: [
        'cash',
        'bank',
        'mpesa',
        'wallet'
      ],

      default: null
    },


    // ========================================
    // EXTERNAL REFERENCE
    // ========================================
    //
    // M-Pesa confirmation code / bank
    // reference the treasurer used when
    // disbursing, for reconciliation.
    //
    // ========================================

    external_reference: {
      type: String,
      trim: true,
      default: null
    },


    // ========================================
    // RECOGNITION TRANSACTION LINK
    // ========================================
    //
    // The FinancialTransaction that recorded
    // this payout becoming owed
    // (transaction_type: 'payout_obligation').
    //
    // ========================================

    obligation_transaction_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FinancialTransaction',
      default: null
    },


    // ========================================
    // SETTLEMENT TRANSACTION LINK
    // ========================================
    //
    // The FinancialTransaction that recorded
    // the disbursement actually happening
    // (transaction_type: 'payout_settlement').
    //
    // ========================================

    financial_transaction_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FinancialTransaction',
      default: null
    },


    // ========================================
    // PAYMENT DATE
    // ========================================

    paid_at: {
      type: Date,
      default: null
    },


    // ========================================
    // CANCEL DATE
    // ========================================

    cancelled_at: {
      type: Date,
      default: null
    },

    // ========================================
    // INITIATOR (maker-checker)
    // ========================================
    //
    // The user who created this payout obligation. Under the
    // configurable N-of-M signatory policy this person can never
    // be one of the approving signatories — the treasurer who
    // initiates cannot also release the money.
    // ========================================

    initiated_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },

  {
    timestamps: true
  }
);


// ========================================
// PREVENT MULTIPLE ACTIVE PAYOUTS
// ========================================

payoutSchema.index(
  {
    chama_id: 1,
    status: 1
  }
);


// ========================================
// JSON TRANSFORM
// ========================================
// Same Decimal128-serialization fix as the other finance models — without
// this, `amount` returns as { $numberDecimal: "..." } and breaks
// Number(payout.amount) on the frontend Payouts page.
payoutSchema.set('toJSON', {
  transform: (_doc, ret) => {
    if (ret.amount !== undefined && ret.amount !== null) {
      ret.amount = ret.amount.toString();
    }
    return ret;
  }
});

export default mongoose.models.Payout || mongoose.model(
  'Payout',
  payoutSchema
);
