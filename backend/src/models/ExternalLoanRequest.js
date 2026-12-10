import mongoose from 'mongoose';

const repaymentInstallmentSchema = new mongoose.Schema({
  installmentNumber: { type: Number, required: true },
  dueDate: { type: Date, required: true },
  amountDue: { type: Number, required: true, min: 0 },
  amountPaid: { type: Number, default: 0, min: 0 },
  paidAt: { type: Date, default: null },
}, { _id: false });

const repaymentSchema = new mongoose.Schema({
  amount: { type: Number, required: true, min: 0 },
  method: { type: String, enum: ['cash', 'bank_transfer', 'mpesa', 'other'], default: 'mpesa' },
  principalAmount: { type: Number, min: 0, default: null },
  interestAmount: { type: Number, min: 0, default: null },
  ledgerTransactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'FinancialTransaction', default: null },
  reference: { type: String, trim: true, maxlength: 120, default: null },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  recordedAt: { type: Date, default: Date.now },
});

const requestedItemSchema = new mongoose.Schema({
  listingId: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketplaceListing', required: true },
  itemName: { type: String, required: true, trim: true, maxlength: 200 },
  quantity: { type: Number, required: true, min: 1 },
  unitCost: { type: Number, required: true, min: 0 },
  totalCost: { type: Number, required: true, min: 0 },
  riskCategory: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
}, { _id: false });

const intendedAllocationSchema = new mongoose.Schema({
  membershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChamaMembership', required: true },
  disbursementType: { type: String, enum: ['cash', 'item'], required: true },
  cashAmount: { type: Number, min: 0, default: null },
  itemDetails: {
    itemId: { type: String, trim: true, default: null },
    itemName: { type: String, trim: true, maxlength: 200, default: null },
    quantity: { type: Number, min: 1, default: 1 },
    unitCost: { type: Number, min: 0, default: null },
  },
  pledgedCollateral: {
    type: { type: String, trim: true, maxlength: 100, default: null },
    description: { type: String, trim: true, maxlength: 1000, default: null },
    declaredValue: { type: Number, min: 0, default: null },
  },
}, { _id: false });

const externalLoanRequestSchema = new mongoose.Schema({
  chamaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Chama', required: true, index: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  requestDate: { type: Date, default: Date.now },
  requestedAmount: { type: Number, required: true, min: 1 },
  purpose: { type: String, enum: ['cash', 'items', 'mixed'], required: true },
  cashAmount: { type: Number, min: 0, default: 0 },
  items: { type: [requestedItemSchema], default: [] },
  intendedAllocations: { type: [intendedAllocationSchema], default: [] },
  description: { type: String, trim: true, maxlength: 2000, required: true },
  collateralInfo: {
    type: { type: String, trim: true, maxlength: 100, default: null },
    description: { type: String, trim: true, maxlength: 2000, default: null },
    declaredValue: { type: Number, min: 0, default: null },
  },
  repaymentTerm: {
    durationMonths: { type: Number, min: 1, default: null },
    annualInterestRate: { type: Number, min: 0, max: 100, default: null },
  },
  approvedTerms: {
    principal: { type: Number, min: 1, default: null },
    durationMonths: { type: Number, min: 1, default: null },
    annualInterestRate: { type: Number, min: 0, max: 100, default: null },
    totalRepayable: { type: Number, min: 0, default: null },
  },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'disbursed', 'repaid', 'defaulted'], default: 'pending', index: true },
  decision: {
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    notes: { type: String, trim: true, maxlength: 2000, default: null },
    riskAssessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'ExternalLoanAssessment', default: null },
    riskOverrideReason: { type: String, trim: true, maxlength: 2000, default: null },
  },
  disbursement: {
    date: { type: Date, default: null },
    method: { type: String, enum: ['bank_transfer', 'cash', 'inventory_handover', 'mixed', 'other', null], default: null },
    cashMethod: { type: String, enum: ['bank_transfer', 'cash', 'other', null], default: null },
    reference: { type: String, trim: true, maxlength: 120, default: null },
    amount: { type: Number, min: 0, default: null },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  repaymentSchedule: { type: [repaymentInstallmentSchema], default: [] },
  repayments: { type: [repaymentSchema], default: [] },
}, { timestamps: true });

externalLoanRequestSchema.index({ chamaId: 1, createdAt: -1 });
externalLoanRequestSchema.index({ status: 1, createdAt: 1 });

export default mongoose.models.ExternalLoanRequest || mongoose.model('ExternalLoanRequest', externalLoanRequestSchema);
