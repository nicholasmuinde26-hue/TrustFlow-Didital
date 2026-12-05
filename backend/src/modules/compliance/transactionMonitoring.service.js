import mongoose from 'mongoose';

import C2bPayment from '../../models/C2bPayment.js';
import B2cPayoutAttempt from '../../models/B2cPayoutAttempt.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import User from '../../models/User.js';
import Chama from '../../models/Chama.js';
import ComplianceAlert from '../../models/ComplianceAlert.js';

// ======================================================================
// TRANSACTION MONITORING — AML sweep for Kenya's goAML regime
// ======================================================================
//
// Scans the last window of M-Pesa money movement — C2B receipts (in) and
// B2C payout attempts (out) — and raises ComplianceAlert rows for the
// patterns a compliance officer must review:
//
//   LARGE_TRANSACTION     single movement >= AML_LARGE_TXN_KES (default 1M)
//   STRUCTURING           several sub-threshold movements summing to the
//                         threshold inside 24h — the classic "smurfing" tell
//   VELOCITY              >= AML_VELOCITY_COUNT movements in 24h
//   NEW_MEMBER_LARGE_TXN  large movement within AML_NEW_MEMBER_DAYS of joining
//
// Alerts are deduped per rule+subject+day and never auto-file anything —
// escalation to a SarReport is always a human decision.
// ======================================================================

const LARGE_TXN_KES = Number(process.env.AML_LARGE_TXN_KES) || 1_000_000;
const NEW_MEMBER_TXN_KES = Number(process.env.AML_NEW_MEMBER_TXN_KES) || 100_000;
const NEW_MEMBER_DAYS = Number(process.env.AML_NEW_MEMBER_DAYS) || 30;
const VELOCITY_COUNT = Number(process.env.AML_VELOCITY_COUNT) || 10;
const WINDOW_HOURS = Number(process.env.AML_MONITOR_WINDOW_HOURS) || 24;

const dayKey = () => new Date().toISOString().slice(0, 10);

const toNumber = (value) => {
  const n = Number(value?.toString?.() ?? value);
  return Number.isFinite(n) ? n : 0;
};

// Normalise an MSISDN for grouping: digits only, last 9 significant.
const msisdnKey = (phone) => String(phone || '').replace(/\D/g, '').slice(-9);

const evidenceOf = (t) => ({
  kind: t.kind,
  id: String(t._id),
  amount: t.amount != null ? toNumber(t.amount) : null,
  at: t.at || t.createdAt || null,
  reference: t.reference || null,
  direction: t.direction,
});

/**
 * Run one monitoring sweep over the trailing window.
 * Returns { scanned, alertsCreated }.
 */
export const runTransactionMonitoringSweep = async ({ windowHours = WINDOW_HOURS } = {}) => {
  const since = new Date(Date.now() - windowHours * 60 * 60 * 1000);
  const today = dayKey();

  // ---- collect candidate movements -------------------------------------
  // Inbound: every C2B payment in the window (matched or not — unmatched
  // money is itself interesting).
  const [c2bRows, b2cRows] = await Promise.all([
    C2bPayment.find({ createdAt: { $gte: since } })
      .select('mpesa_receipt_number amount msisdn payer_name bill_ref_number match_status matched_membership_id matched_chama_id createdAt')
      .lean(),
    B2cPayoutAttempt.find({
      createdAt: { $gte: since },
      status: { $in: ['sent', 'result_received', 'failed'] },
    })
      .select('idempotency_key amount phone_number membership_id chama_id status createdAt')
      .lean(),
  ]);

  const movements = [];
  for (const p of c2bRows) {
    movements.push({
      kind: 'c2b_payment',
      _id: p._id,
      amount: toNumber(p.amount),
      at: p.createdAt,
      reference: p.mpesa_receipt_number,
      direction: 'in',
      msisdn: p.msisdn,
      payer_name: p.payer_name,
      membership_id: p.matched_membership_id || null,
      chama_id: p.matched_chama_id || null,
      unmatched: p.match_status === 'unmatched',
    });
  }
  for (const a of b2cRows) {
    movements.push({
      kind: 'b2c_payout',
      _id: a._id,
      amount: toNumber(a.amount),
      at: a.createdAt,
      reference: a.idempotency_key,
      direction: 'out',
      msisdn: a.phone_number,
      membership_id: a.membership_id || null,
      chama_id: a.chama_id || null,
      status: a.status,
    });
  }

  if (!movements.length) return { scanned: 0, alertsCreated: 0 };

  // ---- resolve subjects -------------------------------------------------
  // Prefer the membership when we have one; fall back to the MSISDN so
  // unmatched payers are still monitored.
  const membershipIds = [...new Set(movements.map((m) => m.membership_id).filter(Boolean).map(String))];
  const memberships = membershipIds.length
    ? await ChamaMembership.find({ _id: { $in: membershipIds } }).select('user_id chama_id status createdAt').lean()
    : [];
  const membershipById = new Map(memberships.map((m) => [String(m._id), m]));

  const userIds = [...new Set(memberships.map((m) => m.user_id).filter(Boolean).map(String))];
  const users = userIds.length
    ? await User.find({ _id: { $in: userIds } }).select('name phone').lean()
    : [];
  const userById = new Map(users.map((u) => [String(u._id), u]));

  const chamaIds = [...new Set(movements.map((m) => m.chama_id).filter(Boolean).map(String))];
  const chamas = chamaIds.length
    ? await Chama.find({ _id: { $in: chamaIds } }).select('name').lean()
    : [];
  const chamaById = new Map(chamas.map((c) => [String(c._id), c]));

  // Group movements by subject.
  const groups = new Map(); // subjectKey -> { subject, movements: [] }
  for (const m of movements) {
    let subject;
    if (m.membership_id && membershipById.has(String(m.membership_id))) {
      const mem = membershipById.get(String(m.membership_id));
      const user = mem.user_id ? userById.get(String(mem.user_id)) : null;
      subject = {
        type: 'membership',
        id: String(m.membership_id),
        user_id: mem.user_id || null,
        name: user?.name || '',
        phone: user?.phone || m.msisdn || '',
        chama_id: mem.chama_id || m.chama_id || null,
        membership_created_at: mem.createdAt || null,
      };
    } else {
      subject = {
        type: 'msisdn',
        id: msisdnKey(m.msisdn) || `unknown-${m.kind}-${String(m._id)}`,
        user_id: null,
        name: m.payer_name || '',
        phone: m.msisdn || '',
        chama_id: m.chama_id || null,
        membership_created_at: null,
      };
    }
    const key = `${subject.type}:${subject.id}`;
    if (!groups.has(key)) groups.set(key, { subject, movements: [] });
    groups.get(key).movements.push(m);
  }

  // ---- evaluate rules ---------------------------------------------------
  const alerts = [];
  const push = (subject, type, severity, title, description, evidence) => {
    alerts.push({
      alert_type: type,
      severity,
      subject_type: subject.type === 'msisdn' ? 'msisdn' : 'membership',
      subject_id: subject.id,
      subject_user_id: subject.user_id || undefined,
      subject_name: subject.name || undefined,
      chama_id: subject.chama_id || undefined,
      membership_id: subject.type === 'membership' ? subject.id : undefined,
      title,
      description,
      evidence,
      dedupe_key: `${type}:${subject.type}:${subject.id}:${today}`,
      source: 'auto_monitoring',
    });
  };

  for (const { subject, movements: ms } of groups.values()) {
    const total = ms.reduce((sum, m) => sum + m.amount, 0);
    const sorted = [...ms].sort((a, b) => new Date(b.at) - new Date(a.at));
    const label = subject.name || subject.phone || subject.id;

    // VELOCITY — many movements in the window regardless of size.
    if (ms.length >= VELOCITY_COUNT) {
      push(subject, 'VELOCITY', 'medium',
        `${ms.length} M-Pesa movements in ${windowHours}h`,
        `${label} moved KES ${Math.round(total).toLocaleString()} across ${ms.length} transactions in ${windowHours} hours.`,
        sorted.slice(0, 20).map(evidenceOf));
    }

    // LARGE — any single movement over the threshold.
    const large = ms.filter((m) => m.amount >= LARGE_TXN_KES);
    for (const m of large.slice(0, 5)) {
      push(subject, 'LARGE_TRANSACTION', 'high',
        `Large ${m.direction === 'in' ? 'receipt' : 'payout'} of KES ${Math.round(m.amount).toLocaleString()}`,
        `${label}: ${m.direction === 'in' ? 'received' : 'sent'} KES ${Math.round(m.amount).toLocaleString()} (${m.reference}).`,
        [evidenceOf(m)]);
    }

    // STRUCTURING — multiple sub-threshold movements summing near/over it.
    const belowThreshold = ms.filter((m) => m.amount > 0 && m.amount < LARGE_TXN_KES);
    if (belowThreshold.length >= 3) {
      const subTotal = belowThreshold.reduce((sum, m) => sum + m.amount, 0);
      if (subTotal >= LARGE_TXN_KES * 0.8) {
        push(subject, 'STRUCTURING', 'high',
          `Possible structuring: ${belowThreshold.length} sub-threshold payments totalling KES ${Math.round(subTotal).toLocaleString()}`,
          `${label} made ${belowThreshold.length} payments each below the KES ${LARGE_TXN_KES.toLocaleString()} threshold, totalling KES ${Math.round(subTotal).toLocaleString()} in ${windowHours}h.`,
          belowThreshold.slice(0, 20).map(evidenceOf));
      }
    }

    // NEW MEMBER LARGE — big movement soon after joining.
    if (subject.membership_created_at) {
      const ageDays = (Date.now() - new Date(subject.membership_created_at).getTime()) / 86_400_000;
      if (ageDays <= NEW_MEMBER_DAYS) {
        const big = ms.filter((m) => m.amount >= NEW_MEMBER_TXN_KES);
        if (big.length) {
          push(subject, 'NEW_MEMBER_LARGE_TXN', 'medium',
            `New member moved KES ${Math.round(Math.max(...big.map((m) => m.amount))).toLocaleString()} within ${Math.floor(ageDays)} day(s) of joining`,
            `${label} joined ${Math.floor(ageDays)} day(s) ago and already moved KES ${Math.round(big.reduce((s, m) => s + m.amount, 0)).toLocaleString()}.`,
            big.slice(0, 10).map(evidenceOf));
        }
      }
    }
  }

  // ---- persist (dedupe_key + partial unique index absorbs repeats) -----
  let created = 0;
  for (const alert of alerts) {
    try {
      await ComplianceAlert.create(alert);
      created += 1;
    } catch (error) {
      if (error?.code !== 11000) throw error; // duplicate live alert — expected
    }
  }

  return { scanned: movements.length, subjects: groups.size, alertsCreated: created };
};

/**
 * Create a manual alert — a compliance officer flagging something the
 * rules didn't catch (e.g. after a member complaint or audit finding).
 */
export const createManualAlert = async ({
  alertType = 'MANUAL',
  severity = 'medium',
  subjectType,
  subjectId,
  subjectUserId = null,
  subjectName = '',
  chamaId = null,
  membershipId = null,
  title,
  description = '',
  evidence = [],
}) => {
  if (!title) throw new Error('title is required');
  return ComplianceAlert.create({
    alert_type: COMPLIANCE_ALERT_TYPES_SAFE(alertType),
    severity,
    subject_type: subjectType,
    subject_id: String(subjectId),
    subject_user_id: subjectUserId,
    subject_name: subjectName,
    chama_id: chamaId,
    membership_id: membershipId,
    title,
    description,
    evidence,
    dedupe_key: `MANUAL:${subjectType}:${subjectId}:${Date.now()}`,
    source: 'manual',
  });
};

const COMPLIANCE_ALERT_TYPES_SAFE = (t) =>
  ['LARGE_TRANSACTION', 'STRUCTURING', 'VELOCITY', 'NEW_MEMBER_LARGE_TXN', 'MANUAL'].includes(t) ? t : 'MANUAL';
