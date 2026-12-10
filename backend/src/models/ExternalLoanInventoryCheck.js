import mongoose from 'mongoose';

const observedUnitSchema = new mongoose.Schema({
  expectedSerialNumber: { type: String, required: true, trim: true, maxlength: 120 },
  observedSerialNumber: { type: String, trim: true, maxlength: 120, default: null },
  expectedCondition: { type: String, enum: ['new', 'used', 'refurbished'], required: true },
  observedCondition: { type: String, enum: ['new', 'used', 'refurbished', null], default: null },
  present: { type: Boolean, required: true },
  location: { type: String, enum: ['member', 'chama', 'recovered', 'unknown'], required: true },
  matches: { type: Boolean, required: true },
}, { _id: false });

const schema = new mongoose.Schema({
  externalLoanId: { type: mongoose.Schema.Types.ObjectId, ref: 'ExternalLoanRequest', required: true, index: true },
  memberDisbursementId: { type: mongoose.Schema.Types.ObjectId, ref: 'MemberDisbursement', required: true, index: true },
  chamaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Chama', required: true, index: true },
  membershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChamaMembership', required: true, index: true },
  checkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  checkedAt: { type: Date, default: Date.now, required: true },
  status: { type: String, enum: ['clear', 'discrepancy'], required: true, index: true },
  discrepancyCount: { type: Number, min: 0, required: true },
  units: { type: [observedUnitSchema], default: [] },
  notes: { type: String, trim: true, maxlength: 2000, default: null },
}, { timestamps: true });

schema.index({ chamaId: 1, memberDisbursementId: 1, checkedAt: -1 });

export default mongoose.models.ExternalLoanInventoryCheck || mongoose.model('ExternalLoanInventoryCheck', schema);
