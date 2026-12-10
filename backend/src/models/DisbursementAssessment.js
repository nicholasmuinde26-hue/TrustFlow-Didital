import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  externalLoanId: { type: mongoose.Schema.Types.ObjectId, ref: 'ExternalLoanRequest', required: true, index: true },
  chamaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Chama', required: true, index: true },
  membershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChamaMembership', required: true, index: true },
  assessedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assessedAt: { type: Date, default: Date.now },
  requestedPrincipal: { type: Number, required: true, min: 0 },
  requestedItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketplaceListing', default: null },
  requestedQuantity: { type: Number, min: 1, default: null },
  declaredMonthlyIncome: { type: Number, min: 0, default: null },
  criteria: {
    contributionPeriodMonths: { type: Number, required: true }, contributionPeriodMet: { type: Boolean, required: true },
    totalContributions: { type: Number, required: true }, minimumContributionsMet: { type: Boolean, required: true },
    existingLoanBalance: { type: Number, required: true }, debtToIncomeRatio: { type: Number, default: null },
    debtToIncomeMet: { type: Boolean, default: null }, hasDefaultedLoan: { type: Boolean, required: true }, memberInDifficulty: { type: Boolean, default: false },
    collateralProvided: { type: Boolean, required: true }, collateralRequirementMet: { type: Boolean, required: true },
    memberCapMet: { type: Boolean, required: true },
  },
  riskScore: { type: Number, min: 0, max: 100, required: true },
  decision: { type: String, enum: ['approve', 'reject', 'manual_review'], required: true },
  notes: { type: String, trim: true, maxlength: 2000, default: '' },
  collateralPledged: {
    type: { type: String, trim: true, maxlength: 100, default: null },
    description: { type: String, trim: true, maxlength: 1000, default: null },
    declaredValue: { type: Number, min: 0, default: null },
  },
}, { timestamps: true });

schema.index({ externalLoanId: 1, membershipId: 1, createdAt: -1 });
export default mongoose.models.DisbursementAssessment || mongoose.model('DisbursementAssessment', schema);
