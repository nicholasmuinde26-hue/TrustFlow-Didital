import mongoose from 'mongoose';

// A member (or an official on their behalf) questioning a specific
// ContributionObligation - typically a fine, a levy, or a contribution they
// believe is wrong. The obligation itself is NOT changed by raising a
// dispute; resolution (upheld / adjusted / waived) is what mutates it, and
// always leaves resolved_by/resolved_at/resolution_note on this record so
// the outcome is explainable later.
//
// Statuses:
//   open      - awaiting an official decision; payments are still allowed
//   upheld    - the charge stands as assessed
//   adjusted  - expected_amount was lowered to adjusted_amount
//   waived    - the obligation was waived (see its waived_* fields)
const obligationDisputeSchema = new mongoose.Schema({
  obligation_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ContributionObligation', required: true },
  owner_type: { type: String, enum: ['Chama', 'ContributionGroup'], required: true, index: true },
  owner_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  participant_type: { type: String, required: true },
  participant_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },

  raised_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reason: { type: String, required: true, trim: true, maxlength: 1000 },
  details: { type: String, default: '', trim: true, maxlength: 2000 },
  evidence: { type: [String], default: [] },

  status: { type: String, enum: ['open', 'upheld', 'adjusted', 'waived'], default: 'open', required: true, index: true },

  // 'adjusted' only: the new expected amount leadership set.
  adjusted_amount: { type: mongoose.Schema.Types.Decimal128, default: null },

  resolved_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  resolved_at: { type: Date, default: null },
  resolution_note: { type: String, default: '', trim: true, maxlength: 1000 },
}, { timestamps: true });

obligationDisputeSchema.index({ owner_type: 1, owner_id: 1, status: 1, createdAt: -1 });
obligationDisputeSchema.index({ participant_type: 1, participant_id: 1, status: 1 });
// One open dispute per obligation - a second raise while one is open is a
// duplicate, not a new question.
obligationDisputeSchema.index(
  { obligation_id: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'open' },
    name: 'one_open_dispute_per_obligation',
  }
);

export default mongoose.model('ObligationDispute', obligationDisputeSchema);
