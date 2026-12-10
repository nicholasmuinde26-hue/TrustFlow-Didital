import mongoose from 'mongoose';

const movementSchema = new mongoose.Schema({
  from: { type: String, enum: ['vericircle', 'chama', 'member', 'recovered'], required: true },
  to: { type: String, enum: ['vericircle', 'chama', 'member', 'recovered'], required: true },
  movedAt: { type: Date, default: Date.now, required: true },
  movedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  physicalLocation: { type: String, trim: true, maxlength: 200, default: null },
  reference: { type: String, trim: true, maxlength: 120, default: null },
  note: { type: String, trim: true, maxlength: 500, default: null },
}, { _id: false });

const externalLoanItemSchema = new mongoose.Schema({
  externalLoanId: { type: mongoose.Schema.Types.ObjectId, ref: 'ExternalLoanRequest', required: true, index: true },
  memberDisbursementId: { type: mongoose.Schema.Types.ObjectId, ref: 'MemberDisbursement', default: null, index: true },
  chamaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Chama', required: true, index: true },
  membershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChamaMembership', default: null, index: true },
  listingId: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketplaceListing', default: null, index: true },
  itemId: { type: String, trim: true, default: null },
  registryItemKey: { type: String, required: true, trim: true },
  itemName: { type: String, required: true, trim: true, maxlength: 200 },
  unitIndex: { type: Number, required: true, min: 0 },
  serialNumber: { type: String, trim: true, uppercase: true, maxlength: 120, default: null },
  serialNumberNormalized: { type: String, trim: true, lowercase: true, maxlength: 120, default: undefined, select: false },
  condition: { type: String, enum: ['new', 'used', 'refurbished', null], default: null },
  unitValue: { type: Number, required: true, min: 0 },
  currentLocation: { type: String, enum: ['vericircle', 'chama', 'member', 'recovered'], default: 'chama', index: true },
  returned: {
    returned: { type: Boolean, default: false },
    date: { type: Date, default: null },
    condition: { type: String, enum: ['new', 'used', 'refurbished', null], default: null },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  physicalLocation: { type: String, trim: true, maxlength: 200, default: null },
  assignedAt: { type: Date, default: null },
  movementHistory: { type: [movementSchema], default: [] },
}, { timestamps: true });

externalLoanItemSchema.index({ externalLoanId: 1, registryItemKey: 1, unitIndex: 1 }, { unique: true, name: 'unique_external_loan_item_unit' });
externalLoanItemSchema.index({ serialNumberNormalized: 1 }, { unique: true, partialFilterExpression: { serialNumberNormalized: { $type: 'string' } }, name: 'unique_external_loan_item_serial' });
externalLoanItemSchema.index({ chamaId: 1, currentLocation: 1, updatedAt: -1 });

export default mongoose.models.ExternalLoanItem || mongoose.model('ExternalLoanItem', externalLoanItemSchema);
