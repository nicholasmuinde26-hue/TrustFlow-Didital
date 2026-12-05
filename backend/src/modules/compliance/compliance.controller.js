import * as complianceService from './compliance.service.js';
import { createManualAlert } from './transactionMonitoring.service.js';
import AppError from '../../utils/AppError.js';

const handle = (fn) => async (req, res, next) => {
  try {
    const data = await fn(req);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const actorId = (req) => req.user?.id || req.user?._id;
const pageParams = (req) => ({
  page: Number(req.query.page) || 1,
  limit: Math.min(200, Number(req.query.limit) || 50),
});

// ---------------- ALERTS ----------------
export const listAlerts = handle((req) =>
  complianceService.listAlerts({
    status: req.query.status,
    severity: req.query.severity,
    alertType: req.query.type,
    chamaId: req.query.chamaId,
    subject: req.query.subject,
    ...pageParams(req),
  })
);

export const getAlert = handle((req) => complianceService.getAlert(req.params.id));

export const updateAlert = handle((req) =>
  complianceService.updateAlert({
    id: req.params.id,
    actorId: actorId(req),
    status: req.body?.status,
    severity: req.body?.severity,
    resolutionNotes: req.body?.resolution_notes ?? req.body?.resolutionNotes,
    assignTo: req.body?.assign_to ?? req.body?.assignTo,
  })
);

export const createAlert = handle((req) =>
  createManualAlert({
    alertType: req.body?.alert_type || req.body?.alertType || 'MANUAL',
    severity: req.body?.severity,
    subjectType: req.body?.subject_type || req.body?.subjectType,
    subjectId: req.body?.subject_id ?? req.body?.subjectId,
    subjectUserId: req.body?.subject_user_id ?? req.body?.subjectUserId ?? null,
    subjectName: req.body?.subject_name ?? req.body?.subjectName,
    chamaId: req.body?.chama_id ?? req.body?.chamaId ?? null,
    membershipId: req.body?.membership_id ?? req.body?.membershipId ?? null,
    title: req.body?.title,
    description: req.body?.description,
    evidence: req.body?.evidence,
  })
);

// ---------------- SARS ----------------
export const listSars = handle((req) =>
  complianceService.listSars({ status: req.query.status, ...pageParams(req) })
);

export const getSar = handle((req) => complianceService.getSar(req.params.id));

export const createSar = handle((req) =>
  complianceService.createSar({
    actorId: actorId(req),
    alertIds: req.body?.alert_ids || req.body?.alertIds || [],
    subjectUserId: req.body?.subject_user_id || req.body?.subjectUserId || null,
    subjectName: req.body?.subject_name || req.body?.subjectName || '',
    subjectPhone: req.body?.subject_phone || req.body?.subjectPhone || '',
    subjectIdNumber: req.body?.subject_id_number || req.body?.subjectIdNumber || '',
    chamaId: req.body?.chama_id || req.body?.chamaId || null,
    membershipId: req.body?.membership_id || req.body?.membershipId || null,
    grounds: req.body?.grounds || '',
    narrative: req.body?.narrative || '',
    transactionPeriod: req.body?.transaction_period || req.body?.transactionPeriod || null,
  })
);

export const updateSar = handle((req) =>
  complianceService.updateSar({ id: req.params.id, actorId: actorId(req), patch: req.body || {} })
);

// ---------------- DATA BREACHES (ODPC) ----------------
export const listBreaches = handle((req) =>
  complianceService.listBreaches({ status: req.query.status, ...pageParams(req) })
);

export const createBreach = handle((req) =>
  complianceService.createBreach({ actorId: actorId(req), ...(req.body || {}) })
);

export const updateBreach = handle((req) =>
  complianceService.updateBreach({ id: req.params.id, actorId: actorId(req), patch: req.body || {} })
);
