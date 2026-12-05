import mongoose from 'mongoose';

// ======================================================================
// COMPLIANCE ALERT — output of the AML transaction-monitoring sweep.
//
// Kenya's goAML regime expects a reporting person to review unusual
// transaction patterns and file a Suspicious Transaction Report (STR)
// with the Financial Intelligence Centre when warranted. This model is
// the review queue: the monitoring job writes alerts, a compliance
// officer triages them, and confirmed cases become SarReport rows.
//
// dedupe_key prevents the same rule firing twice for the same subject
// on the same day while an alert is still open.
// ======================================================================

export const COMPLIANCE_ALERT_TYPES = [
  'LARGE_TRANSACTION',
  'STRUCTURING',
  'VELOCITY',
  'NEW_MEMBER_LARGE_TXN',
  'MANUAL',
];

export const COMPLIANCE_ALERT_STATUS = ['open', 'investigating', 'cleared', 'escalated', 'closed'];
export const COMPLIANCE_SEVERITY = ['low', 'medium', 'high', 'critical'];

const complianceAlertSchema = new mongoose.Schema(
  {
    alert_type: { type: String, enum: COMPLIANCE_ALERT_TYPES, required: true },
    severity: { type: String, enum: COMPLIANCE_SEVERITY, default: 'medium' },
    status: { type: String, enum: COMPLIANCE_ALERT_STATUS, default: 'open', required: true, index: true },

    // Who/what the alert is about. subject_id is polymorphic: a
    // membership id, a user id, or a bare MSISDN when the payment could
    // not be attributed to a member at all.
    subject_type: { type: String, enum: ['user', 'membership', 'msisdn', 'chama'], required: true },
    subject_id: { type: String, required: true },
    subject_user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    subject_name: { type: String, default: '' },
    chama_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Chama', default: null },
    membership_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ChamaMembership', default: null },

    title: { type: String, required: true },
    description: { type: String, default: '' },

    // The transactions/payouts that triggered the rule, kept as plain
    // snapshots so the evidence survives later record edits.
    evidence: { type: [mongoose.Schema.Types.Mixed], default: [] },
    dedupe_key: { type: String, default: null },

    source: { type: String, enum: ['auto_monitoring', 'manual'], default: 'auto_monitoring' },

    assigned_to: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewed_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewed_at: { type: Date, default: null },
    resolution_notes: { type: String, default: '' },

    sar_id: { type: mongoose.Schema.Types.ObjectId, ref: 'SarReport', default: null },
  },
  { timestamps: true }
);

complianceAlertSchema.index({ status: 1, createdAt: -1 });
complianceAlertSchema.index({ subject_type: 1, subject_id: 1 });
complianceAlertSchema.index({ chama_id: 1, status: 1 });
// One live alert per rule+subject+day.
complianceAlertSchema.index(
  { dedupe_key: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['open', 'investigating'] } } }
);

export default mongoose.models.ComplianceAlert || mongoose.model('ComplianceAlert', complianceAlertSchema);
