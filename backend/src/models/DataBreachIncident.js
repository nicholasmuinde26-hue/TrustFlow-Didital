import mongoose from 'mongoose';

// ======================================================================
// DATA BREACH INCIDENT — register for ODPC (Office of the Data
// Protection Commissioner) breach notification.
//
// Kenya's Data Protection Act requires notifying the ODPC within 72
// hours of becoming aware of a breach that risks data subjects' rights.
// notification_deadline is computed from discovered_at so the register
// itself enforces the clock; odpc_notified_at records when it happened.
// ======================================================================

export const BREACH_STATUS = ['open', 'contained', 'notified', 'closed'];

const dataBreachIncidentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    description: { type: String, default: '' },

    discovered_at: { type: Date, required: true },
    occurred_at: { type: Date, default: null }, // best estimate; null = unknown
    notification_deadline: { type: Date, required: true }, // discovered_at + 72h

    // What was exposed — kept as tags plus a free-text scope note.
    data_categories: [{ type: String }], // e.g. 'phone', 'id_number', 'financial', 'credentials'
    affected_count: { type: Number, default: 0, min: 0 },
    affected_scope: { type: String, default: '' }, // e.g. 'all members of chama X' or 'platform-wide'

    status: { type: String, enum: BREACH_STATUS, default: 'open', required: true, index: true },

    odpc_notified_at: { type: Date, default: null },
    odpc_reference: { type: String, default: '' },
    data_subjects_notified_at: { type: Date, default: null },

    reported_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    containment_notes: { type: String, default: '' },
    closure_notes: { type: String, default: '' },
    closed_at: { type: Date, default: null },
  },
  { timestamps: true }
);

dataBreachIncidentSchema.index({ status: 1, notification_deadline: 1 });

export default mongoose.models.DataBreachIncident || mongoose.model('DataBreachIncident', dataBreachIncidentSchema);
