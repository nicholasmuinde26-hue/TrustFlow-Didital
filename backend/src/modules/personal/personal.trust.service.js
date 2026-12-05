import crypto from 'crypto';
import AppError from '../../utils/AppError.js';
import PersonalSpace from '../../models/PersonalSpace.js';
import PersonalEntry from '../../models/PersonalEntry.js';
import PersonalGoal from '../../models/PersonalGoal.js';
import PersonalGoalContribution from '../../models/PersonalGoalContribution.js';
import PersonalObligation from '../../models/PersonalObligation.js';
import PersonalDebt from '../../models/PersonalDebt.js';
import PersonalDebtRepayment from '../../models/PersonalDebtRepayment.js';
import PersonalTrustScore from '../../models/PersonalTrustScore.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import ChamaMemberKyc from '../../models/ChamaMemberKyc.js';
import User from '../../models/User.js';
import { gradeForScore } from '../../constants/Trustscore.constants.js';
import { computeGoalSchedule, ensurePersonalSpace } from './personal.service.js';

// ========================================
// PERSONAL TRUST SCORE
// ========================================
// A solo user's credit signal, computed ONLY from their Personal Space.
// Five weighted components; evidence tiers decide how much the number
// can be trusted — and whether the grade is capped at all.
//
//   billReliability     0.30  obligations paid on time, last 6 months
//   savingsConsistency  0.30  challenge-plan periods met (contribution ledger)
//   iouRepayment        0.20  debts settled, on-time where due dates exist
//   verification        0.10  KYC / phone / ID signals
//   activityHistory     0.10  months of consistent record-keeping
//
// Building state: no score is shown until the user has >= MIN_DAYS of
// history and >= MIN_EVENTS recorded events. A checklist tells them
// exactly what to do next — a made-up low score helps nobody.
// ========================================

const WEIGHTS = {
  billReliability: 0.30,
  savingsConsistency: 0.30,
  iouRepayment: 0.20,
  verification: 0.10,
  activityHistory: 0.10,
};

const MIN_DAYS = 60;
const MIN_EVENTS = 10;
const BILL_WINDOW_MS = 180 * 864e5; // last ~6 months
const SHARE_TTL_MS = 90 * 864e5;    // share links live 90 days
const STALE_MS = 24 * 60 * 60 * 1000; // nightly job + on-demand refresh
const MANUAL_RECOMPUTE_COOLDOWN_MS = 15 * 60 * 1000;
const GRACE_MS = 2 * 864e5; // bills paid within 2 days of due count on-time
const SELF_ONLY_SCORE_CAP = 59; // grade 'C' ceiling when evidence is self-reported

const TIER_RANK = { self: 0, sms: 1, verified: 2 };
const maxTier = (tiers) => tiers.reduce((a, b) => (TIER_RANK[b] > TIER_RANK[a] ? b : a), 'self');

const toNum = (v) => (v === null || v === undefined ? 0 : Number(v.toString()));

// ------------------------------------------------------------------
// COMPONENTS
// ------------------------------------------------------------------

/** Obligations due in the last ~6 months: share paid on time. */
const billReliability = async (userId, now) => {
  const since = new Date(now.getTime() - BILL_WINDOW_MS);
  const bills = await PersonalObligation.find({
    userId,
    dueDate: { $gte: since },
    status: { $in: ['paid', 'overdue', 'due_soon', 'upcoming'] },
  }).select('status dueDate paidAt amount').lean();

  const judged = bills.filter((b) => b.status === 'paid' || b.status === 'overdue');
  if (!judged.length) return null;

  const onTime = judged.filter((b) => {
    if (b.status !== 'paid' || !b.paidAt || !b.dueDate) return false;
    return new Date(b.paidAt).getTime() <= new Date(b.dueDate).getTime() + GRACE_MS;
  }).length;

  return {
    value: Math.round((onTime / judged.length) * 1000) / 10,
    tier: 'self', // obligations are user-entered records
    detail: { onTime, judged: judged.length },
  };
};

/** Challenge-plan periods met across all planned goals. */
const savingsConsistency = async (userId, space) => {
  const goals = await PersonalGoal.find({ userId, 'plan.kind': { $exists: true, $ne: null } })
    .select('_id plan status')
    .lean();
  if (!goals.length) return null;

  let met = 0;
  let judged = 0;
  for (const goal of goals) {
    // computeGoalSchedule expects a hydrated-ish doc; lean is fine — it
    // only reads plan/userId/_id fields.
    const schedule = await computeGoalSchedule(goal, space).catch(() => null);
    if (!schedule?.summary) continue;
    met += schedule.summary.periodsMet;
    judged += schedule.summary.periodsJudged;
  }
  if (!judged) return null;

  // Contributions tagged 'import' came from confirmed SMS drafts.
  const sources = await PersonalGoalContribution.distinct('source', {
    goalId: { $in: goals.map((g) => g._id) },
  });
  const tier = sources.includes('import') ? 'sms' : 'self';

  return {
    value: Math.round((met / judged) * 1000) / 10,
    tier,
    detail: { periodsMet: met, periodsJudged: judged, goals: goals.length },
  };
};

/** Debts settled — on-time where a due date and repayment ledger exist. */
const iouRepayment = async (userId) => {
  const debts = await PersonalDebt.find({ userId, status: { $in: ['active', 'settled'] } })
    .select('_id direction outstanding status dueDate acknowledgedAt shareState')
    .lean();
  const live = debts.filter((d) => toNum(d.outstanding) > 0 || d.status === 'settled');
  if (!live.length) return null;

  const settled = live.filter((d) => d.status === 'settled' || toNum(d.outstanding) <= 0);
  const repayments = await PersonalDebtRepayment.find({ debtId: { $in: live.map((d) => d._id) } })
    .select('debtId paidAt confirmedAt').lean();
  const byDebt = new Map();
  for (const r of repayments) {
    const arr = byDebt.get(String(r.debtId)) || [];
    arr.push(r);
    byDebt.set(String(r.debtId), arr);
  }

  // On-time = every settled debt's latest repayment landed by dueDate+grace.
  let onTime = 0;
  for (const d of settled) {
    if (!d.dueDate) { onTime += 1; continue; } // no deadline — can't be late
    const rs = byDebt.get(String(d._id)) || [];
    const latest = rs.reduce((m, r) => Math.max(m, new Date(r.paidAt).getTime()), 0);
    if (!latest || latest <= new Date(d.dueDate).getTime() + GRACE_MS) onTime += 1;
  }

  // Evidence: counterparty-confirmed repayments or acknowledged shares
  // are the strongest signal a solo user can produce.
  const hasConfirmed = repayments.some((r) => r.confirmedAt)
    || live.some((d) => d.acknowledgedAt || d.shareState === 'acknowledged');
  const tier = hasConfirmed ? 'verified' : 'self';

  return {
    // Blend: 60% settlement ratio, 40% on-time ratio — a repaid-but-late
    // debt still counts, just less.
    value: Math.round(((settled.length / live.length) * 0.6 + (settled.length ? onTime / settled.length : 0) * 0.4) * 1000) / 10,
    tier,
    detail: { settled: settled.length, total: live.length, onTime },
  };
};

/** KYC / phone / ID — the only component not derived from money records. */
const verification = async (userId) => {
  const [user, memberships] = await Promise.all([
    User.findById(userId).select('isPhoneVerified id_number').lean(),
    ChamaMembership.find({ user_id: userId }).select('_id').lean(),
  ]);
  const verifiedKyc = memberships.length
    ? await ChamaMemberKyc.findOne({
        membership_id: { $in: memberships.map((m) => m._id) },
        status: 'verified',
      }).select('_id').lean()
    : null;

  if (verifiedKyc) return { value: 100, tier: 'verified', detail: { kyc: 'verified' } };
  if (user?.isPhoneVerified && user?.id_number) return { value: 60, tier: 'self', detail: { phone: true, id: true } };
  if (user?.isPhoneVerified) return { value: 30, tier: 'self', detail: { phone: true } };
  return { value: 0, tier: 'self', detail: {} };
};

/** Months of consistent record-keeping, last 12 months. */
const activityHistory = async (userId, now) => {
  const yearAgo = new Date(now.getTime() - 365 * 864e5);
  const entries = await PersonalEntry.find({ userId, occurredAt: { $gte: yearAgo } })
    .select('occurredAt origin').lean();

  const months = new Set();
  let smsImports = 0;
  for (const e of entries) {
    const d = new Date(e.occurredAt);
    months.add(`${d.getUTCFullYear()}-${d.getUTCMonth()}`);
    if (e.origin === 'sms_import') smsImports += 1;
  }
  // Count the current partial month too — it is still a month of activity.
  const score = Math.round((Math.min(months.size, 12) / 12) * 1000) / 10;

  return {
    value: score,
    tier: smsImports > 0 ? 'sms' : 'self',
    detail: { activeMonths: months.size, entries: entries.length, smsImports },
  };
};

// ------------------------------------------------------------------
// COMPUTE
// ------------------------------------------------------------------

export const computePersonalTrustScore = async (userId, { manual = false } = {}) => {
  const space = await ensurePersonalSpace(userId);
  const now = new Date();

  const [entries, obligations, goals, debts, repayments, earliestEntry] = await Promise.all([
    PersonalEntry.find({ userId }).select('_id occurredAt origin').lean(),
    PersonalObligation.find({ userId }).select('_id createdAt').lean(),
    PersonalGoal.find({ userId }).select('_id createdAt').lean(),
    PersonalDebt.find({ userId }).select('_id createdAt').lean(),
    PersonalDebtRepayment.find({ userId }).select('_id').lean(),
    PersonalEntry.findOne({ userId }).sort({ occurredAt: 1 }).select('occurredAt').lean(),
  ]);

  const eventCount = entries.length + obligations.length + goals.length + debts.length + repayments.length;
  const firstDates = [earliestEntry?.occurredAt, ...obligations.map((o) => o.createdAt), ...goals.map((g) => g.createdAt), ...debts.map((d) => d.createdAt)]
    .filter(Boolean).map((d) => new Date(d).getTime());
  const daysOfHistory = firstDates.length ? Math.floor((now.getTime() - Math.min(...firstDates)) / 864e5) : 0;

  const checklist = [];
  if (daysOfHistory < MIN_DAYS) checklist.push('days_60');
  if (eventCount < MIN_EVENTS) checklist.push('events_10');

  const components = {};
  const componentsUsed = [];
  const computed = {};

  if (daysOfHistory >= MIN_DAYS && eventCount >= MIN_EVENTS) {
    const [bill, savings, iou, verify, activity] = await Promise.all([
      billReliability(userId, now),
      savingsConsistency(userId, space),
      iouRepayment(userId),
      verification(userId),
      activityHistory(userId, now),
    ]);
    computed.billReliability = bill;
    computed.savingsConsistency = savings;
    computed.iouRepayment = iou;
    computed.verification = verify;
    computed.activityHistory = activity;

    for (const [name, c] of Object.entries(computed)) {
      if (!c || c.value === null || c.value === undefined) continue;
      components[name] = { value: c.value, weight: WEIGHTS[name], tier: c.tier, detail: c.detail };
      componentsUsed.push(name);
    }
  }

  const status = componentsUsed.length ? 'ready' : 'building';

  let score = null;
  let grade = null;
  let overallTier = 'self';
  let evidenceCapped = false;

  if (status === 'ready') {
    const weightSum = componentsUsed.reduce((s, n) => s + WEIGHTS[n], 0);
    const raw = componentsUsed.reduce((s, n) => s + components[n].value * WEIGHTS[n], 0) / weightSum;
    score = Math.round(raw * 10) / 10;
    overallTier = maxTier(componentsUsed.map((n) => components[n].tier));
    // Self-reported-only evidence can't buy a good grade — cap at 'C'.
    if (overallTier === 'self' && score > SELF_ONLY_SCORE_CAP) {
      score = SELF_ONLY_SCORE_CAP;
      evidenceCapped = true;
    }
    grade = gradeForScore(score);
  }

  // Upsert the single per-user doc; share fields are preserved across
  // recomputes so a live link survives the nightly refresh.
  const update = {
    status,
    score,
    grade,
    components,
    componentsUsed,
    overallTier,
    evidenceCapped,
    daysOfHistory,
    eventCount,
    checklist,
    computedAt: now,
    $inc: { version: 1 },
  };
  if (manual) update.lastManualComputeAt = now;

  const doc = await PersonalTrustScore.findOneAndUpdate(
    { userId },
    { $set: update },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return doc.toObject();
};

// ------------------------------------------------------------------
// READ (serve stored, refresh when stale)
// ------------------------------------------------------------------

export const getPersonalTrustScore = async (userId, { force = false } = {}) => {
  let doc = await PersonalTrustScore.findOne({ userId }).lean();
  if (force && doc?.lastManualComputeAt
      && Date.now() - new Date(doc.lastManualComputeAt).getTime() < MANUAL_RECOMPUTE_COOLDOWN_MS) {
    throw new AppError('Score was recomputed recently — try again later', 429);
  }
  const stale = !doc?.computedAt || Date.now() - new Date(doc.computedAt).getTime() > STALE_MS;
  if (!doc || stale || force) {
    doc = await computePersonalTrustScore(userId, { manual: force });
  }
  return doc;
};

// ------------------------------------------------------------------
// SHARE LINK
// ------------------------------------------------------------------

const pushLog = (doc, action) => {
  doc.shareLog = [...(doc.shareLog || []), { action, at: new Date() }].slice(-50);
};

export const sharePersonalTrustScore = async (userId) => {
  const doc = await PersonalTrustScore.findOne({ userId });
  if (!doc) throw new AppError('Compute your trust score first', 404);
  if (doc.status !== 'ready') throw new AppError('Trust score is still building', 409);

  const renewing = Boolean(doc.shareToken && doc.shareExpiresAt && new Date(doc.shareExpiresAt) > new Date());
  if (!renewing) {
    doc.shareToken = crypto.randomBytes(24).toString('hex');
    doc.shareExpiresAt = new Date(Date.now() + SHARE_TTL_MS);
  } else {
    // Renew the window on an existing live link rather than rotating it —
    // links already handed out keep working.
    doc.shareExpiresAt = new Date(Date.now() + SHARE_TTL_MS);
  }
  doc.sharedAt = new Date();
  doc.shareRevokedAt = null;
  pushLog(doc, renewing ? 'renewed' : 'created');
  await doc.save();
  return doc.toObject();
};

export const revokePersonalTrustScoreShare = async (userId) => {
  const doc = await PersonalTrustScore.findOne({ userId });
  if (!doc || !doc.shareToken) throw new AppError('No active share link', 404);
  doc.shareToken = undefined;
  doc.shareExpiresAt = null;
  doc.shareRevokedAt = new Date();
  pushLog(doc, 'revoked');
  await doc.save();
  return { revoked: true };
};

// ------------------------------------------------------------------
// PUBLIC VIEW — grade + components only, never transactions
// ------------------------------------------------------------------

export const getPublicPersonalTrustByToken = async (token) => {
  if (!token || typeof token !== 'string') {
    throw new AppError('This trust score link is invalid or has expired', 404);
  }
  const doc = await PersonalTrustScore.findOne({ shareToken: token }).lean();
  if (!doc || doc.shareRevokedAt || !doc.shareExpiresAt || new Date(doc.shareExpiresAt) <= new Date()) {
    throw new AppError('This trust score link is invalid or has expired', 404);
  }
  // Components are public-safe: values, weights and evidence tiers only —
  // `detail` counters stay private.
  const components = {};
  for (const [name, c] of Object.entries(doc.components || {})) {
    components[name] = { value: c.value, weight: c.weight, tier: c.tier };
  }
  return {
    status: doc.status,
    score: doc.score,
    grade: doc.grade,
    components,
    componentsUsed: doc.componentsUsed,
    overallTier: doc.overallTier,
    evidenceCapped: doc.evidenceCapped,
    computedAt: doc.computedAt,
    shareExpiresAt: doc.shareExpiresAt,
  };
};

export { WEIGHTS as TRUST_COMPONENT_WEIGHTS, MIN_DAYS as TRUST_MIN_DAYS, MIN_EVENTS as TRUST_MIN_EVENTS };

// ------------------------------------------------------------------
// JOIN GATE — groups may require a minimum Personal Trust grade
// ------------------------------------------------------------------
// Grade ordering mirrors TRUST_SCORE_GRADE_BANDS (best first). '' means
// the chama set no requirement.

const GRADE_RANK = { 'A+': 7, 'A': 6, 'B+': 5, 'B': 4, 'C': 3, 'D': 2, 'E': 1 };

/**
 * Throws 403 when `chama.join_requirements.min_personal_trust_grade` is
 * set and the user's Personal Trust score doesn't meet it. Users with no
 * score yet (still building) fail any requirement — they haven't earned
 * the grade being asked for.
 */
export const assertPersonalTrustGrade = async (chama, userId) => {
  const required = chama?.join_requirements?.min_personal_trust_grade;
  if (!required) return;
  const doc = await PersonalTrustScore.findOne({ userId }).select('status grade').lean();
  const have = doc?.status === 'ready' ? GRADE_RANK[doc.grade] || 0 : 0;
  if (have < (GRADE_RANK[required] || 0)) {
    throw new AppError(
      `This group requires Personal Trust grade ${required} or better. Keep recording in My Money to build your score.`,
      403
    );
  }
};
