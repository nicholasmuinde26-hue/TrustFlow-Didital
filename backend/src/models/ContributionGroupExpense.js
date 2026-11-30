import mongoose from 'mongoose';

// Itemized group spending logged by organizers for the transparency feed.
// Deliberately a simple record, not a ledger posting — the group's books
// stay in the finance engine; this is the member-facing "where did the
// money go" trail the web Updates page and mobile activity surfaces show.
const contributionGroupExpenseSchema = new mongoose.Schema({
  contribution_group_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ContributionGroup', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  amount: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0.01 },
  currency: { type: String, default: 'KES', uppercase: true, trim: true },
  category: { type: String, trim: true, maxlength: 80, default: 'General' },
  receipt_url: { type: String, trim: true, default: null },
  receipt_name: { type: String, trim: true, maxlength: 255, default: null },
  recorded_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  approved_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  status: { type: String, enum: ['logged', 'approved', 'voided'], default: 'logged', index: true }
}, { timestamps: true });

contributionGroupExpenseSchema.index({ contribution_group_id: 1, status: 1, createdAt: -1 });

contributionGroupExpenseSchema.set('toJSON', {
  transform: (_doc, ret) => {
    if (ret.amount !== undefined && ret.amount !== null) ret.amount = ret.amount.toString();
    return ret;
  }
});

export default mongoose.models.ContributionGroupExpense
  || mongoose.model('ContributionGroupExpense', contributionGroupExpenseSchema);
