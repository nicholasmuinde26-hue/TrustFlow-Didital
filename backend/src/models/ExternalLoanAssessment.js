import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  externalLoanId: { type: mongoose.Schema.Types.ObjectId, ref: 'ExternalLoanRequest', required: true, index: true },
  chamaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Chama', required: true, index: true },
  assessedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  score: { type: Number, min: 0, max: 100, required: true },
  riskCategory: { type: String, enum: ['low', 'medium', 'high'], required: true },
  components: {
    externalLoanCount: { type: Number, default: 0 },
    onTimeRepaymentRate: { type: Number, default: null },
    defaultRate: { type: Number, default: null },
    overdueShare: { type: Number, default: null },
    outstandingBalance: { type: Number, default: 0 },
  },
  reasons: { type: [String], default: [] },
}, { timestamps: true });

schema.index({ externalLoanId: 1, createdAt: -1 });
schema.index({ chamaId: 1, createdAt: -1 });
export default mongoose.models.ExternalLoanAssessment || mongoose.model('ExternalLoanAssessment', schema);
