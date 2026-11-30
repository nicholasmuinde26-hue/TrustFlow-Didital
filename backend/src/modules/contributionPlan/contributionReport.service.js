import ContributionPlan from '../../models/ContributionPlan.js';
import ContributionObligation from '../../models/ContributionObligation.js';
import ContributionPayment from '../../models/ContributionPayment.js';
import ChamaMembership from '../../models/ChamaMembership.js';
import Chama from '../../models/Chama.js';
import ObligationDispute from '../../models/ObligationDispute.js';
import AppError from '../../utils/AppError.js';
import { resolveYearForView } from './financialYear.service.js';
import { monthStartOfIndex, monthIndexOf } from '../../models/Calendarperiods.js';

/**
 * ============================================================================
 * OBLIGATIONS RECONCILIATION REPORT
 * ============================================================================
 *
 * The treasurer's answer to "assessed vs collected" for a date window:
 * every obligation whose period (or due date, for one-offs) falls inside
 * [from, to], rolled up per plan and per member.
 *
 *   assessed    - total expected_amount charged (waived included; cancelled excluded)
 *   collected   - paid_amount actually applied to those obligations
 *   outstanding - still owed: expected - paid, on non-waived obligations
 *   waived      - expected_amount of obligations waived in the window (memo)
 *   reversed    - payments later reversed/refunded (memo; cash that left again)
 *   open_disputes - charges currently under question
 *
 * An obligation is not money: assessed is a claim, collected is confirmed
 * money applied, and the two are never conflated.
 * ============================================================================
 */

const num = (v) => Number(v?.toString?.() ?? v ?? 0) || 0;
const round2 = (v) => Math.round(v * 100) / 100;
const dateLabel = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

const OWE_BUCKET = (ob) => (ob.status === 'waived' || ob.status === 'cancelled' ? 0 : Math.max(0, num(ob.expected_amount) - num(ob.paid_amount)));

const parseDate = (v, label) => {
  const d = v ? new Date(v) : null;
  if (v && (!d || Number.isNaN(d.getTime()))) throw new AppError(`${label} must be a valid date.`, 400);
  return d;
};

/** Resolve the reporting window: explicit from/to, else a financial year, else trailing 12 months. */
const resolveWindow = async ({ chamaId, from, to, yearId, now }) => {
  let start = parseDate(from, 'from');
  let end = parseDate(to, 'to');
  let label = null;

  if ((!start || !end) && yearId) {
    const fy = await resolveYearForView(chamaId, yearId, now);
    if (fy?.start_date && fy?.end_date) {
      start = start || new Date(fy.start_date);
      end = end || new Date(fy.end_date);
      label = fy.label || `${dateLabel(fy.start_date)} to ${dateLabel(fy.end_date)}`;
    }
  }
  if (!start || !end) {
    if (!end) end = now;
    if (!start) start = monthStartOfIndex(monthIndexOf(now) - 11);
  }
  if (start >= end) throw new AppError('The report window must start before it ends.', 400);
  // `to` is inclusive of the whole day.
  const windowEnd = new Date(end);
  windowEnd.setUTCHours(23, 59, 59, 999);

  return {
    start,
    end: windowEnd,
    label: label || `${dateLabel(start)} to ${dateLabel(end)}`,
  };
};

const windowMatch = (window, planIds) => ({
  ...(planIds ? { plan_id: { $in: planIds } } : {}),
  status: { $ne: 'cancelled' },
  $or: [
    { period_start: { $lt: window.end }, period_end: { $gt: window.start } },
    { period_start: null, due_date: { $gte: window.start, $lte: window.end } },
    // Some one-offs carry neither period nor a due date inside the window but
    // were created inside it - include them so manual charges are never lost.
    { period_start: null, period_end: null, due_date: null, createdAt: { $gte: window.start, $lte: window.end } },
  ],
});

const blankTotals = () => ({ obligations: 0, assessed: 0, collected: 0, outstanding: 0, waived: 0, members: 0 });

const addTo = (t, ob) => {
  t.obligations += 1;
  if (ob.status === 'waived') {
    t.waived = round2(t.waived + num(ob.expected_amount));
    t.assessed = round2(t.assessed + num(ob.expected_amount));
    return;
  }
  t.assessed = round2(t.assessed + num(ob.expected_amount));
  t.collected = round2(t.collected + num(ob.paid_amount));
  t.outstanding = round2(t.outstanding + OWE_BUCKET(ob));
};

export const getObligationsReport = async ({ chamaId, from = null, to = null, yearId = null, planId = null, now = new Date() }) => {
  const window = await resolveWindow({ chamaId, from, to, yearId, now });

  const planFilter = planId
    ? { _id: planId, owner_type: 'Chama', owner_id: chamaId }
    : { owner_type: 'Chama', owner_id: chamaId };
  const plans = await ContributionPlan.find(planFilter)
    .select('_id name description behavior status')
    .lean();
  if (planId && !plans.length) throw new AppError('Contribution not found in this chama.', 404);
  const planIds = plans.map((p) => p._id);
  const planById = new Map(plans.map((p) => [String(p._id), p]));

  const obligations = planIds.length
    ? await ContributionObligation.find(windowMatch(window, planIds)).sort({ due_date: 1 }).lean()
    : [];

  const obIds = obligations.map((o) => o._id);
  const [payments, disputes] = obIds.length
    ? await Promise.all([
        ContributionPayment.find({
          obligation_id: { $in: obIds },
          status: { $in: ['completed', 'reversed', 'refunded'] },
        })
          .sort({ paid_at: -1 })
          .lean(),
        ObligationDispute.find({ obligation_id: { $in: obIds }, status: 'open' })
          .select('obligation_id')
          .lean(),
      ])
    : [[], []];

  const reversedByOb = new Map();
  const paymentsInWindow = [];
  for (const p of payments) {
    const k = String(p.obligation_id);
    if (['reversed', 'refunded'].includes(p.status)) {
      reversedByOb.set(k, round2((reversedByOb.get(k) || 0) + num(p.amount)));
    } else if (p.paid_at && p.paid_at >= window.start && p.paid_at <= window.end) {
      paymentsInWindow.push(p);
    }
  }
  const openDisputeObIds = new Set(disputes.map((d) => String(d.obligation_id)));

  // ---- per plan ----
  const byPlan = new Map();
  const grand = blankTotals();
  const memberAcc = new Map(); // participant_type:participant_id -> totals

  for (const ob of obligations) {
    const planKey = String(ob.plan_id);
    const planRow = byPlan.get(planKey) || { ...blankTotals(), plan_id: ob.plan_id, name: planById.get(planKey)?.name || 'Contribution', open_disputes: 0, reversed: 0 };
    addTo(planRow, ob);
    planRow.open_disputes += openDisputeObIds.has(String(ob._id)) ? 1 : 0;
    planRow.reversed = round2(planRow.reversed + (reversedByOb.get(String(ob._id)) || 0));
    byPlan.set(planKey, planRow);

    addTo(grand, ob);
    grand.open_disputes = (grand.open_disputes || 0) + (openDisputeObIds.has(String(ob._id)) ? 1 : 0);
    grand.reversed = round2((grand.reversed || 0) + (reversedByOb.get(String(ob._id)) || 0));

    const pKey = `${ob.participant_type}:${ob.participant_id}`;
    const mRow = memberAcc.get(pKey) || { ...blankTotals(), participant_type: ob.participant_type, participant_id: ob.participant_id, open_disputes: 0, reversed: 0 };
    addTo(mRow, ob);
    mRow.open_disputes += openDisputeObIds.has(String(ob._id)) ? 1 : 0;
    mRow.reversed = round2(mRow.reversed + (reversedByOb.get(String(ob._id)) || 0));
    memberAcc.set(pKey, mRow);
  }

  // ---- member names ----
  const memberIds = [...memberAcc.values()]
    .filter((m) => m.participant_type === 'ChamaMembership')
    .map((m) => m.participant_id);
  const memberships = memberIds.length
    ? await ChamaMembership.find({ _id: { $in: memberIds }, chama_id: chamaId })
        .populate('user_id', 'name phone')
        .lean()
    : [];
  const memberById = new Map(memberships.map((m) => [String(m._id), m]));

  const members = [...memberAcc.values()]
    .map((m) => {
      const mem = m.participant_type === 'ChamaMembership' ? memberById.get(String(m.participant_id)) : null;
      return {
        ...m,
        member_id: mem?._id || null,
        name: mem?.user_id?.name || (m.participant_type === 'ChamaMembership' ? 'Member' : m.participant_type),
        phone: mem?.user_id?.phone || null,
        role: mem?.role || null,
      };
    })
    .sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name));

  const chama = await Chama.findById(chamaId).select('name').lean();
  grand.members = members.filter((m) => m.participant_type === 'ChamaMembership').length;

  const paymentsDetail = paymentsInWindow.map((p) => {
    const ob = obligations.find((o) => String(o._id) === String(p.obligation_id));
    const mem = memberById.get(String(ob?.participant_id));
    return {
      paid_at: p.paid_at,
      member: mem?.user_id?.name || 'Member',
      contribution: planById.get(String(ob?.plan_id))?.name || '',
      period: ob?.period_key || '',
      method: p.payment_method || '',
      reference: p.reference || p.external_reference || '',
      amount: round2(num(p.amount)),
    };
  });

  return {
    window,
    chama_name: chama?.name || 'Chama',
    plan_id: planId || null,
    generated_at: now,
    plans: [...byPlan.values()].sort((a, b) => b.assessed - a.assessed),
    members,
    payments: paymentsDetail,
    totals: { ...grand, reversed: round2(grand.reversed || 0), open_disputes: grand.open_disputes || 0 },
  };
};

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvLine = (cells) => cells.map(csvCell).join(',');

export const reportToCsv = (r) => {
  const lines = [
    csvLine([r.chama_name]),
    csvLine(['Obligations reconciliation', r.window.label]),
    csvLine(['Generated', dateLabel(r.generated_at)]),
    '',
    csvLine(['By contribution']),
    csvLine(['Contribution', 'Obligations', 'Assessed', 'Collected', 'Outstanding', 'Waived', 'Reversed', 'Open disputes']),
    ...r.plans.map((p) => csvLine([p.name, p.obligations, p.assessed, p.collected, p.outstanding, p.waived, p.reversed, p.open_disputes])),
    csvLine(['Total', r.totals.obligations, r.totals.assessed, r.totals.collected, r.totals.outstanding, r.totals.waived, r.totals.reversed, r.totals.open_disputes]),
    '',
    csvLine(['By member']),
    csvLine(['Member', 'Obligations', 'Assessed', 'Collected', 'Outstanding', 'Waived', 'Reversed', 'Open disputes']),
    ...r.members.map((m) => csvLine([m.name, m.obligations, m.assessed, m.collected, m.outstanding, m.waived, m.reversed, m.open_disputes])),
    '',
    csvLine(['Confirmed payments in window']),
    csvLine(['Date', 'Member', 'Contribution', 'Period', 'Method', 'Reference', 'Amount']),
    ...r.payments.map((p) => csvLine([dateLabel(p.paid_at), p.member, p.contribution, p.period, p.method, p.reference, p.amount])),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
};

export const reportFilename = (r, ext) => {
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `obligations-report-${slug(r.window.label)}.${ext}`;
};

export default { getObligationsReport, reportToCsv, reportFilename };
