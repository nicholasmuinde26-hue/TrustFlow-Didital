import mongoose from 'mongoose';

// ======================================================
// LEGACY IMPORT BATCH
// ======================================================
// A digitization batch for paper registers / notebooks that
// predate the platform. Officials scan or photograph pages,
// transcribe the records, verify them, then import the
// verified rows as beneficiaries (and eventually members).
// ======================================================

const legacyImportBatchSchema = new mongoose.Schema(
  {
    chama_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chama',
      required: true,
      index: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },

    // paper_register | notebook | photos | mixed | manual
    source_type: {
      type: String,
      enum: ['paper_register', 'notebook', 'photos', 'mixed', 'manual'],
      default: 'mixed',
    },

    status: {
      type: String,
      enum: ['draft', 'in_review', 'completed', 'cancelled'],
      default: 'draft',
      index: true,
    },

    record_counts: {
      total: { type: Number, default: 0 },
      pending: { type: Number, default: 0 },
      verified: { type: Number, default: 0 },
      rejected: { type: Number, default: 0 },
      imported: { type: Number, default: 0 },
    },

    created_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    completed_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    completed_at: { type: Date, default: null },
  },
  { timestamps: true }
);

legacyImportBatchSchema.index({ chama_id: 1, status: 1 });

export default mongoose.model('LegacyImportBatch', legacyImportBatchSchema);
