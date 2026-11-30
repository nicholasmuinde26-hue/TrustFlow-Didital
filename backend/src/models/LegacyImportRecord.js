import mongoose from 'mongoose';

// ======================================================
// LEGACY IMPORT RECORD
// ======================================================
// One transcribed row inside a LegacyImportBatch. Holds the
// scanned page reference plus the extracted fields an
// official verifies before import. National IDs follow the
// same encrypt/hash/last4 pattern as case PII.
// ======================================================

const legacyImportRecordSchema = new mongoose.Schema(
  {
    batch_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LegacyImportBatch',
      required: true,
      index: true,
    },
    chama_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chama',
      required: true,
      index: true,
    },

    // Reference to the page image within the batch, if any.
    page_number: { type: Number, default: null },
    image_url: { type: String, trim: true, maxlength: 2000, default: null },

    // Transcribed fields (what the extractor/officer read).
    member_name: { type: String, trim: true, maxlength: 200, default: '' },
    phone: { type: String, trim: true, maxlength: 20, default: '' },
    relationship: { type: String, trim: true, maxlength: 100, default: '' },
    custom_relationship: { type: String, trim: true, maxlength: 100, default: '' },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    raw_text: { type: String, trim: true, maxlength: 4000, default: '' },

    national_id: { type: String, select: false, default: null },
    national_id_encrypted: { type: String, select: false, default: null },
    national_id_hash: { type: String, select: false, default: null },
    national_id_last4: { type: String, default: null },

    status: {
      type: String,
      enum: ['pending_review', 'verified', 'rejected', 'imported', 'duplicate'],
      default: 'pending_review',
      index: true,
    },

    // Set when the record is imported as a Beneficiary.
    imported_beneficiary_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Beneficiary',
      default: null,
    },
    imported_membership_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ChamaMembership',
      default: null,
    },

    verified_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verified_at: { type: Date, default: null },
    rejection_reason: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true }
);

legacyImportRecordSchema.index({ batch_id: 1, status: 1 });
legacyImportRecordSchema.index({ chama_id: 1, national_id_hash: 1 }, { sparse: true });

export default mongoose.model('LegacyImportRecord', legacyImportRecordSchema);
