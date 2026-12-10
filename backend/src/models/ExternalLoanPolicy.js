import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  chamaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Chama', required: true, unique: true, index: true },
  minimumContributionMonths: { type: Number, min: 0, default: 6 },
  minimumTotalContributions: { type: Number, min: 0, default: 0 },
  maximumMemberPrincipal: { type: Number, min: 1, default: 100000 },
  maximumDebtToIncomeRatio: { type: Number, min: 0, max: 1, default: 0.4 },
  collateralRequiredAbove: { type: Number, min: 0, default: 50000 },
  insuranceRequiredAbove: { type: Number, min: 0, default: 100000 },
  physicalInventoryCheckIntervalDays: { type: Number, min: 1, max: 365, default: 90 },
  autoApproveScore: { type: Number, min: 0, max: 100, default: 80 },
  defaultAfterDays: { type: Number, min: 1, max: 365, default: 90 },
  contributionOffsetEnabled: { type: Boolean, default: true },
  delinquencyAlertThresholdDays: { type: Number, min: 1, max: 365, default: 30 },
}, { timestamps: true });

export default mongoose.models.ExternalLoanPolicy || mongoose.model('ExternalLoanPolicy', schema);
