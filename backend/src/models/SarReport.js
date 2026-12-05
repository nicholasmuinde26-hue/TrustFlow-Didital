import mongoose from 'mongoose';

// ======================================================================
// SAR REPORT — Suspicious Activity Report filed with Kenya's Financial
// Intelligence Centre (FIU) via goAML.
//
// Lifecycle: draft -> submitted -> acknowledged -> closed. The platform
// prepares the narrative and evidence bundle; a human compliance officer
// reviews and files it on goAML, then records the external reference.
// We never auto-file — STR/SAR filing is a legal act reserved for the
// reporting person.
// ======================================================================

export const SAR_STATUS = ['draft', 'submitted', 'acknowledged', 'closed'];
export const SAR_REPORTED_TO = ['fiu', 'odpc', 'other'];

const sarReportSchema = new mongoose.Schema(
  {
    sar_reference: { type: String, required: true, unique: true }, // platform ref, e.g. SAR-2026-0001
    status: { type: String, enum: SAR_STATUS, default: 'draft', required: true, index: true },

    // Subject of the report.
    subject_user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    subject_name: { type: String, default: '' },
    subject_phone: { type: String, default: '' },
    subject_id_number: { type: String, default: '' }, // captured on the SAR form, never stored elsewhere
    chama_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Chama', default: null },
    membership_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ChamaMembership', default: null },

    // What the compliance officer wrote after review.
    grounds: { type: String, default: '' },       // why this is suspicious (free text, reviewed)
    narrative: { type: String, default: '' },     // the SAR narrative as filed
    transaction_period: {
      from: { type: Date, default: null },
      to: { type: Date, default: null },
    },

    // ComplianceAlert rows that fed this report + the transaction refs
    // quoted inside it.
    alert_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ComplianceAlert' }],
    transaction_refs: [{ type: String }],

    reported_to: { type: String, enum: SAR_REPORTED_TO, default: 'fiu' },
    reported_at: { type: Date, default: null },
    external_reference: { type: String, default: '' }, // goAML / regulator reference
    reported_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    prepared_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewed_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    closed_at: { type: Date, default: null },
    closure_notes: { type: String, default: '' },
  },
  { timestamps: true }
);

sarReportSchema.index({ status: 1, createdAt: -1 });

export default mongoose.models.SarReport || mongoose.model('SarReport', sarReportSchema);
