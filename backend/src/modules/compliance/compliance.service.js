import mongoose from 'mongoose';

import ComplianceAlert, { COMPLIANCE_ALERT_STATUS, COMPLIANCE_SEVERITY } from '../../models/ComplianceAlert.js';
import SarReport, { SAR_STATUS } from '../../models/SarReport.js';
import DataBreachIncident, { BREACH_STATUS } from '../../models/DataBreachIncident.js';
import AppError from '../../utils/AppError.js';
import { createAuditLog, AUDIT_SCOPE_TYPES } from '../../services/audit.service.js';
import { AUDIT_ACTIONS } from '../../constants/audit.constants.js';

// ======================================================================
// COMPLIANCE SERVICE — review queue + SAR lifecycle + breach register
// ======================================================================
//
// The monitoring sweep writes ComplianceAlert rows; this service is the
// human side: triage, assign, escalate to a SarReport, and run the ODPC
// breach register. Every state change is audit-logged.
// ======================================================================

const OBJECT_ID_RE = /^[a-f\d]{24}$/i;
const isObjectId = (v) => OBJECT_ID_RE.test(String(v || ''));

const nextSarReference = async () => {
  const year = new Date().getFullYear();
  const count = await SarReport.countDocuments({ sar_reference: new RegExp(`^SAR-${year}-`) });
  return `SAR-${year}-${String(count + 1).padStart(4, '0')}`;
};

// ---------------------------------------------------------------
// ALERTS
// ---------------------------------------------------------------
export const listAlerts = async ({ status, severity, alertType, chamaId, subject, page = 1, limit = 50 }) => {
  const filter = {};
  if (status) {
    if (!COMPLIANCE_ALERT_STATUS.includes(status)) throw new AppError('Invalid alert status', 400);
    filter.status = status;
  }
  if (severity) {
    if (!COMPLIANCE_SEVERITY.includes(severity)) throw new AppError('Invalid severity', 400);
    filter.severity = severity;
  }
  if (alertType) filter.alert_type = alertType;
  if (chamaId) {
    if (!isObjectId(chamaId)) throw new AppError('Invalid chamaId', 400);
    filter.chama_id = new mongoose.Types.ObjectId(chamaId);
  }
  if (subject) filter.subject_id = String(subject);

  const skip = (Math.max(1, page) - 1) * limit;
  const [items, total, counts] = await Promise.all([
    ComplianceAlert.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip).limit(limit)
      .populate('subject_user_id', 'name phone')
      .populate('assigned_to', 'name email')
      .populate('reviewed_by', 'name email')
      .lean(),
    ComplianceAlert.countDocuments(filter),
    ComplianceAlert.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  const byStatus = Object.fromEntries(counts.map((c) => [c._id, c.n]));
  return { items, total, page, limit, byStatus };
};

export const getAlert = async (id) => {
  if (!isObjectId(id)) throw new AppError('Invalid alert id', 400);
  const alert = await ComplianceAlert.findById(id)
    .populate('subject_user_id', 'name phone email')
    .populate('assigned_to', 'name email')
    .populate('reviewed_by', 'name email')
    .populate('sar_id', 'sar_reference status')
    .lean();
  if (!alert) throw new AppError('Alert not found', 404);
  return alert;
};

export const updateAlert = async ({ id, actorId, status, severity, resolutionNotes, assignTo }) => {
  if (!isObjectId(id)) throw new AppError('Invalid alert id', 400);
  const alert = await ComplianceAlert.findById(id);
  if (!alert) throw new AppError('Alert not found', 404);

  const before = { status: alert.status, severity: alert.severity, assigned_to: alert.assigned_to };

  if (status !== undefined) {
    if (!COMPLIANCE_ALERT_STATUS.includes(status)) throw new AppError('Invalid status', 400);
    alert.status = status;
    if (['cleared', 'closed'].includes(status)) {
      alert.reviewed_by = actorId;
      alert.reviewed_at = new Date();
    }
    if (status === 'investigating' || status === 'escalated') {
      alert.reviewed_by = actorId;
      alert.reviewed_at = new Date();
    }
  }
  if (severity !== undefined) {
    if (!COMPLIANCE_SEVERITY.includes(severity)) throw new AppError('Invalid severity', 400);
    alert.severity = severity;
  }
  if (resolutionNotes !== undefined) alert.resolution_notes = String(resolutionNotes).slice(0, 2000);
  if (assignTo !== undefined) {
    alert.assigned_to = assignTo && isObjectId(assignTo) ? new mongoose.Types.ObjectId(assignTo) : null;
  }

  await alert.save();

  if (alert.chama_id) {
    await createAuditLog({
      actorUserId: actorId,
      scopeType: AUDIT_SCOPE_TYPES.CHAMA,
      chamaId: alert.chama_id,
      action: AUDIT_ACTIONS.COMPLIANCE_ALERT_UPDATED || 'COMPLIANCE_ALERT_UPDATED',
      resourceType: 'ComplianceAlert',
      resourceId: alert._id,
      before,
      after: { status: alert.status, severity: alert.severity, assigned_to: alert.assigned_to },
    }).catch(() => null);
  }

  return alert;
};

// ---------------------------------------------------------------
// SARs
// ---------------------------------------------------------------
export const listSars = async ({ status, page = 1, limit = 50 }) => {
  const filter = {};
  if (status) {
    if (!SAR_STATUS.includes(status)) throw new AppError('Invalid SAR status', 400);
    filter.status = status;
  }
  const skip = (Math.max(1, page) - 1) * limit;
  const [items, total] = await Promise.all([
    SarReport.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate('subject_user_id', 'name phone').populate('prepared_by', 'name email')
      .populate('reported_by', 'name email').lean(),
    SarReport.countDocuments(filter),
  ]);
  return { items, total, page, limit };
};

export const getSar = async (id) => {
  if (!isObjectId(id)) throw new AppError('Invalid SAR id', 400);
  const sar = await SarReport.findById(id)
    .populate('subject_user_id', 'name phone email')
    .populate('alert_ids')
    .populate('prepared_by', 'name email').populate('reviewed_by', 'name email').populate('reported_by', 'name email')
    .lean();
  if (!sar) throw new AppError('SAR not found', 404);
  return sar;
};

/**
 * Create a SAR draft from one or more alerts. Marks the alerts
 * 'escalated' and links them back to the report.
 */
export const createSar = async ({
  actorId,
  alertIds = [],
  subjectUserId = null,
  subjectName = '',
  subjectPhone = '',
  subjectIdNumber = '',
  chamaId = null,
  membershipId = null,
  grounds = '',
  narrative = '',
  transactionPeriod = null,
}) => {
  const alerts = alertIds.length
    ? await ComplianceAlert.find({ _id: { $in: alertIds.filter(isObjectId) } })
    : [];
  if (alertIds.length && alerts.length !== new Set(alertIds.filter(isObjectId)).size) {
    throw new AppError('One or more alert ids are invalid', 400);
  }

  // Derive subject fields from the first alert when not supplied.
  const first = alerts[0];
  const sar = await SarReport.create({
    sar_reference: await nextSarReference(),
    status: 'draft',
    subject_user_id: subjectUserId || first?.subject_user_id || null,
    subject_name: subjectName || first?.subject_name || '',
    subject_phone: subjectPhone || '',
    subject_id_number: subjectIdNumber || '',
    chama_id: chamaId || first?.chama_id || null,
    membership_id: membershipId || first?.membership_id || null,
    grounds,
    narrative,
    transaction_period: transactionPeriod || {},
    alert_ids: alerts.map((a) => a._id),
    transaction_refs: [...new Set(alerts.flatMap((a) => (a.evidence || []).map((e) => e.reference).filter(Boolean)))],
    prepared_by: actorId,
  });

  if (alerts.length) {
    await ComplianceAlert.updateMany(
      { _id: { $in: alerts.map((a) => a._id) } },
      { $set: { status: 'escalated', sar_id: sar._id, reviewed_by: actorId, reviewed_at: new Date() } }
    );
  }

  return getSar(sar._id);
};

export const updateSar = async ({ id, actorId, patch }) => {
  if (!isObjectId(id)) throw new AppError('Invalid SAR id', 400);
  const sar = await SarReport.findById(id);
  if (!sar) throw new AppError('SAR not found', 404);

  const allowed = ['grounds', 'narrative', 'subject_name', 'subject_phone', 'subject_id_number', 'closure_notes'];
  for (const key of allowed) {
    if (patch[key] !== undefined) sar[key] = String(patch[key]).slice(0, 8000);
  }
  if (patch.transaction_period) {
    sar.transaction_period = {
      from: patch.transaction_period.from ? new Date(patch.transaction_period.from) : sar.transaction_period?.from || null,
      to: patch.transaction_period.to ? new Date(patch.transaction_period.to) : sar.transaction_period?.to || null,
    };
  }

  // Status transitions.
  if (patch.status !== undefined) {
    if (!SAR_STATUS.includes(patch.status)) throw new AppError('Invalid SAR status', 400);
    const flow = { draft: ['submitted', 'closed'], submitted: ['acknowledged', 'closed'], acknowledged: ['closed'], closed: [] };
    if (!flow[sar.status]?.includes(patch.status)) {
      throw new AppError(`Cannot move SAR from ${sar.status} to ${patch.status}`, 409);
    }
    sar.status = patch.status;
    if (patch.status === 'submitted') {
      sar.reported_by = actorId;
      sar.reported_at = new Date();
      if (patch.external_reference) sar.external_reference = String(patch.external_reference).slice(0, 100);
      if (patch.reported_to) sar.reported_to = patch.reported_to;
    }
    if (patch.status === 'closed') {
      sar.closed_at = new Date();
      sar.reviewed_by = actorId;
    }
  }
  if (patch.external_reference !== undefined && sar.status !== 'draft') {
    sar.external_reference = String(patch.external_reference).slice(0, 100);
  }

  await sar.save();

  if (sar.chama_id) {
    await createAuditLog({
      actorUserId: actorId,
      scopeType: AUDIT_SCOPE_TYPES.CHAMA,
      chamaId: sar.chama_id,
      action: AUDIT_ACTIONS.SAR_UPDATED || 'SAR_UPDATED',
      resourceType: 'SarReport',
      resourceId: sar._id,
      after: { status: sar.status, sar_reference: sar.sar_reference },
    }).catch(() => null);
  }

  return getSar(sar._id);
};

// ---------------------------------------------------------------
// DATA BREACH REGISTER (ODPC)
// ---------------------------------------------------------------
const ODPC_WINDOW_MS = 72 * 60 * 60 * 1000;

export const listBreaches = async ({ status, page = 1, limit = 50 }) => {
  const filter = {};
  if (status) {
    if (!BREACH_STATUS.includes(status)) throw new AppError('Invalid breach status', 400);
    filter.status = status;
  }
  const skip = (Math.max(1, page) - 1) * limit;
  const [items, total] = await Promise.all([
    DataBreachIncident.find(filter).sort({ notification_deadline: 1 }).skip(skip).limit(limit).lean(),
    DataBreachIncident.countDocuments(filter),
  ]);
  // Surface anything past its ODPC deadline that hasn't been notified.
  const overdue = items.filter((b) => !b.odpc_notified_at && new Date(b.notification_deadline) < new Date()).length;
  return { items, total, page, limit, overdueUnnotified: overdue };
};

export const createBreach = async ({ actorId, ...body }) => {
  const discoveredAt = body.discovered_at ? new Date(body.discovered_at) : new Date();
  if (Number.isNaN(discoveredAt.getTime())) throw new AppError('Invalid discovered_at', 400);
  if (!body.title) throw new AppError('title is required', 400);

  const breach = await DataBreachIncident.create({
    title: String(body.title).slice(0, 200),
    description: String(body.description || '').slice(0, 4000),
    discovered_at: discoveredAt,
    occurred_at: body.occurred_at ? new Date(body.occurred_at) : null,
    notification_deadline: new Date(discoveredAt.getTime() + ODPC_WINDOW_MS),
    data_categories: Array.isArray(body.data_categories) ? body.data_categories.map(String).slice(0, 20) : [],
    affected_count: Math.max(0, Number(body.affected_count) || 0),
    affected_scope: String(body.affected_scope || '').slice(0, 500),
    reported_by: actorId,
  });
  return breach;
};

export const updateBreach = async ({ id, actorId, patch }) => {
  if (!isObjectId(id)) throw new AppError('Invalid breach id', 400);
  const breach = await DataBreachIncident.findById(id);
  if (!breach) throw new AppError('Breach not found', 404);

  const allowed = ['title', 'description', 'affected_scope', 'containment_notes', 'closure_notes'];
  for (const key of allowed) {
    if (patch[key] !== undefined) breach[key] = String(patch[key]).slice(0, key === 'description' ? 4000 : 1000);
  }
  if (patch.data_categories !== undefined) breach.data_categories = patch.data_categories.map(String).slice(0, 20);
  if (patch.affected_count !== undefined) breach.affected_count = Math.max(0, Number(patch.affected_count) || 0);

  if (patch.odpc_notified !== undefined && patch.odpc_notified) {
    breach.odpc_notified_at = new Date();
    breach.odpc_reference = String(patch.odpc_reference || '').slice(0, 100);
    if (breach.status === 'open') breach.status = 'notified';
  }
  if (patch.data_subjects_notified !== undefined && patch.data_subjects_notified) {
    breach.data_subjects_notified_at = new Date();
  }
  if (patch.status !== undefined) {
    if (!BREACH_STATUS.includes(patch.status)) throw new AppError('Invalid breach status', 400);
    breach.status = patch.status;
    if (patch.status === 'closed') {
      breach.closed_at = new Date();
    }
  }

  await breach.save();

  // Breaches are platform-scoped — no chama to attach the audit row to,
  // so they live in this register itself rather than the per-chama chain.
  return breach;
};
