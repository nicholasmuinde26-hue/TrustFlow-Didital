import * as Security from './security.service.js';

const wrap = (fn) => async (req, res, next) => {
  try { res.json({ success: true, data: await fn(req) }); }
  catch (error) { next(error); }
};

export const ingest = wrap(async (req) => Security.ingestEvent(req.body));
export const center = wrap(() => Security.commandCenter());
export const riskSignals = wrap(() => Security.getRiskSignals());

export const alerts = wrap(async (req) => {
  const query = {};
  if (req.query.status) query.status = req.query.status.toUpperCase();
  if (req.query.severity) query.severity = req.query.severity.toUpperCase();
  return Security.listAlerts(query);
});

export const alert = wrap(async (req) => {
  const data = await Security.getAlert(req.params.alertId);
  if (!data) { const e = new Error('Security alert not found'); e.statusCode = 404; throw e; }
  return data;
});

export const respond = wrap(async (req) =>
  Security.respondToAlert(req.params.alertId, req.body.action, req.user._id, req.body.note || '')
);

// ---- Incidents ----
export const incidents = wrap(async (req) =>
  Security.listIncidents({ status: req.query.status, severity: req.query.severity })
);
export const incident = wrap(async (req) => {
  const data = await Security.getIncident(req.params.incidentId);
  if (!data) { const e = new Error('Incident not found'); e.statusCode = 404; throw e; }
  return data;
});
export const updateIncident = wrap(async (req) =>
  Security.updateIncident(req.params.incidentId, req.body || {}, req.user._id)
);

// ---- Event explorer ----
export const events = wrap(async (req) =>
  Security.listSecurityEvents({
    eventType: req.query.eventType,
    actorUserId: req.query.actorUserId,
    ip: req.query.ip,
    decision: req.query.decision,
    minRisk: req.query.minRisk,
    from: req.query.from,
    to: req.query.to,
    page: req.query.page,
    limit: req.query.limit,
  })
);

// ---- Trust profiles ----
export const trustProfiles = wrap(async (req) =>
  Security.listTrustProfiles({
    entityType: req.query.entityType,
    trustState: req.query.trustState,
    minRisk: req.query.minRisk,
    q: req.query.q,
  })
);
export const trustProfile = wrap(async (req) => {
  const data = await Security.getTrustProfile(req.params.entityType, req.params.entityId);
  if (!data) { const e = new Error('Trust profile not found'); e.statusCode = 404; throw e; }
  return data;
});
export const resetTrustProfile = wrap(async (req) =>
  Security.resetTrustProfile(req.params.entityType, req.params.entityId)
);
