import mongoose from 'mongoose';
import ContributionPlan from '../../models/ContributionPlan.js';
import ContributionObligation from '../../models/ContributionObligation.js';
import ContributionPayment from '../../models/ContributionPayment.js';
import ObligationDispute from '../../models/ObligationDispute.js';
import AppError from '../../utils/AppError.js';
import { listYears, resolveYearForView } from './financialYear.service.js';
import {
  parseMonthKey,
  monthStartOfIndex,
  monthKeyOfDate,
  monthKeyOfIndex,
  monthLabelOfIndex,
  monthIndexOf,
  monthIndexesBetween,
  periodsForPlan,
  isCalendarAligned,
} from '../../models/Calendarperiods.js';
import { memberAmountFor, planAmount } from './contributioncalendar.service.js';
import { behaviorMeta, behaviorFromLegacy } from '../../constants/contributionBehavior.constants.js';

/**
 * ============================================================================
 * CONTRIBUTIONS DASHBOARD + MEMBER MONTH VIEW
 * ============================================================================
 *
 * Two read models that treat every contribution the chama runs as an equal:
 * no plan is special-cased by name or type. Create a new contribution and it
 * appears here, with figures, the moment it exists.
 *
 *   getContributionDashboard  leadership: every plan, one month, with figures
 *   getMemberMonthView        member: my rows for one month + a year matrix
 *
 * "Month" means the month a period BELONGS to (an obligation whose period
 * overlaps the month), so monthly plans line up exactly, a quarterly plan
 * shows in each month its quarter covers, and rolling weekly plans show every
 * obligation falling due in the month.
 * ============================================================================
 */

const num = (v) => Number(v?.toString?.() ?? v ?? 0) || 0;
const round2 = (v) => Math.round(v * 100) / 100;
const pct = (paid, expected) => (expected > 0 ? Math.min(100, Math.round((paid / expected) * 100)) : null);
const effectiveBehavior = (plan) => plan.behavior || behaviorFromLegacy(plan);

export const resolveMonth = (key, now) => {
  const k = key || monthKeyOfDate(now);
  const parsed = parseMonthKey(k);
  if (!parsed) throw new AppError('Month must look like 2026-09.', 400);
  const start = monthStartOfIndex(parsed.index);
  const end = monthStartOfIndex(parsed.index + 1);
  const currentKey = monthKeyOfDate(now);
  return {
    key: k,
    label: monthLabelOfIndex(parsed.index),
    index: parsed.index,
    start,
    end,
    is_current: k === currentKey,
    is_future: start > now,
  };
};

/** The months to offer in the toggle: the financial year, else the last 12 months. */
export const monthOptions = (fy, now, selected) => {
  const currentIndex = monthIndexOf(now);
  let indexes;
  if (fy?.start_date && fy?.end_date) {
    indexes = monthIndexesBetween(fy.start_date, fy.end_date);
  } else {
    indexes = Array.from({ length: 12 }, (_, i) => currentIndex - 11 + i);
  }
  if (!indexes.includes(selected.index)) indexes = [...indexes, selected.index].sort((a, b) => a - b);
  return indexes.map((i) => ({
    key: monthKeyOfIndex(i),
    label: monthLabelOfIndex(i),
    is_current: i === currentIndex,
    is_future: i > currentIndex,
  }));
};

export const fyView = (fy) =>
  fy && { id: fy._id, label: fy.label, start_date: fy.start_date, end_date: fy.end_date, status: fy.status };

export const plansForMonth = (chamaId, month, statuses = ['active', 'paused', 'completed']) =>
  ContributionPlan.find({
    owner_type: 'Chama',
    owner_id: chamaId,
    status: { $in: statuses },
    start_date: { $lt: month.end },
    $or: [{ end_date: null }, { end_date: { $gte: month.start } }],
  })
    .sort({ 'display.sort_order': 1, createdAt: 1 })
    .lean();

export const monthObligationMatch = (planIds, month) => ({
  plan_id: { $in: planIds },
  status: { $ne: 'cancelled' },
  $or: [
    { period_start: { $lt: month.end }, period_end: { $gt: month.start } },
    { period_start: null, due_date: { $gte: month.start, $lt: month.end } },
  ],
});

export const planCore = (plan) => {
  const behavior = effectiveBehavior(plan);
  return {
    id: plan._id,
    name: plan.name,
    description: plan.description || '',
    behavior,
    behavior_label: behaviorMeta(behavior).label,
    display: plan.display || { color: null, icon: null, sort_order: 0 },
    status: plan.status,
    frequency: plan.frequency,
    contribution_type: plan.contribution_type,
    amount: plan.amount ? plan.amount.toString() : null,
    is_system_plan: Boolean(plan.system_key),
    // When the money rules last moved - members see "rule changed on <date>"
    // rather than a silently different amount. Null = never changed.
    last_rule_change: plan.material_change?.changed_at
      ? { at: plan.material_change.changed_at, fields: plan.material_change.fields || [] }
      : null,
    // A rule change waiting on officer sign-off - members see the charge is
    // about to change rather than being silently different tomorrow.
    pending_change: plan.pending_change?.status === 'pending'
      ? { requested_at: plan.pending_change.requested_at, fields: plan.pending_change.body ? Object.keys(plan.pending_change.body) : [] }
      : null,
  };
};

// ---------------------------------------------------------------------------
// LEADERSHIP DASHBOARD
// ---------------------------------------------------------------------------

export const getContributionDashboard = async ({
  chamaId,
  month = null,
  yearId = null,
  statuses = undefined,
  now = new Date(),
}) => {
  const m = resolveMonth(month, now);
  const fy = await resolveYearForView(chamaId, yearId, now);
  const years = await listYears(chamaId);
  const plans = await plansForMonth(chamaId, m, statuses);
  const planIds = plans.map((p) => p._id);

  const base = {
    month: { key: m.key, label: m.label, start: m.start, end: m.end, is_current: m.is_current, is_future: m.is_future },
    months: monthOptions(fy, now, m),
    financial_year: fyView(fy),
    years: years.map(fyView),
    generated_at: now,
  };
  if (!planIds.length) {
    return {
      ...base,
      plans: [],
      by_behavior: [],
      totals: { expected: 0, paid: 0, outstanding: 0, collected_in_month: 0, percent_collected: null, overdue_members: 0, open_disputes: 0, plans: 0 },
    };
  }

  const expectedExpr = { $cond: [{ $eq: ['$status', 'waived'] }, 0, { $toDouble: '$expected_amount' }] };
  const paidExpr = { $toDouble: '$paid_amount' };

  const [obligationRows, paymentRows] = await Promise.all([
    ContributionObligation.aggregate([
      { $match: monthObligationMatch(planIds, m) },
      {
        $group: {
          _id: '$plan_id',
          expected: { $sum: expectedExpr },
          // Paid is capped at what was expected so one overpaying member cannot
          // hide someone else's shortfall; the excess is reported as overpaid.
          paid: { $sum: { $min: [paidExpr, expectedExpr] } },
          overpaid: { $sum: { $max: [0, { $subtract: [paidExpr, expectedExpr] }] } },
          outstanding: { $sum: { $max: [0, { $subtract: [expectedExpr, paidExpr] }] } },
          participants: { $addToSet: '$participant_id' },
          paid_count: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, 1, 0] } },
          partial_count: { $sum: { $cond: [{ $eq: ['$status', 'partially_paid'] }, 1, 0] } },
          overdue_count: { $sum: { $cond: [{ $eq: ['$status', 'overdue'] }, 1, 0] } },
          pending_count: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
          waived_count: { $sum: { $cond: [{ $eq: ['$status', 'waived'] }, 1, 0] } },
          next_due: { $min: '$due_date' },
        },
      },
    ]),
    ContributionPayment.aggregate([
      { $match: { plan_id: { $in: planIds }, status: 'completed', paid_at: { $gte: m.start, $lt: m.end } } },
      { $group: { _id: '$plan_id', total: { $sum: { $toDouble: '$amount' } }, count: { $sum: 1 } } },
    ]),
  ]);
  const obByPlan = new Map(obligationRows.map((r) => [String(r._id), r]));
  const payByPlan = new Map(paymentRows.map((r) => [String(r._id), r]));

  // Open disputes per plan - leaders should see contested charges, not just
  // raw paid/unpaid figures.
  const monthObligations = await ContributionObligation.find(monthObligationMatch(planIds, m))
    .select('_id plan_id')
    .lean();
  const obPlanById = new Map(monthObligations.map((o) => [String(o._id), String(o.plan_id)]));
  const openDisputes = monthObligations.length
    ? await ObligationDispute.find({
        obligation_id: { $in: monthObligations.map((o) => o._id) },
        status: 'open',
      })
        .select('obligation_id')
        .lean()
    : [];
  const disputesByPlan = new Map();
  for (const d of openDisputes) {
    const planId = obPlanById.get(String(d.obligation_id));
    if (planId) disputesByPlan.set(planId, (disputesByPlan.get(planId) || 0) + 1);
  }

  const planViews = plans.map((plan) => {
    const ob = obByPlan.get(String(plan._id));
    const pay = payByPlan.get(String(plan._id));
    const expected = round2(ob?.expected ?? 0);
    const paid = round2(ob?.paid ?? 0);
    return {
      ...planCore(plan),
      has_obligations: Boolean(ob),
      expected,
      paid,
      outstanding: round2(ob?.outstanding ?? 0),
      overpaid: round2(ob?.overpaid ?? 0),
      collected_in_month: round2(pay?.total ?? 0),
      payments_in_month: pay?.count ?? 0,
      percent_collected: pct(paid, expected),
      open_disputes: disputesByPlan.get(String(plan._id)) || 0,
      members: {
        total: ob?.participants?.length ?? 0,
        paid: ob?.paid_count ?? 0,
        partial: ob?.partial_count ?? 0,
        pending: ob?.pending_count ?? 0,
        overdue: ob?.overdue_count ?? 0,
        waived: ob?.waived_count ?? 0,
      },
      next_due: ob?.next_due ?? null,
    };
  });

  const sum = (key) => round2(planViews.reduce((a, p) => a + p[key], 0));
  const totalsExpected = sum('expected');
  const totalsPaid = sum('paid');

  const groups = new Map();
  for (const p of planViews) {
    const g = groups.get(p.behavior) || { behavior: p.behavior, label: p.behavior_label, plans: 0, expected: 0, paid: 0, outstanding: 0 };
    g.plans += 1;
    g.expected = round2(g.expected + p.expected);
    g.paid = round2(g.paid + p.paid);
    g.outstanding = round2(g.outstanding + p.outstanding);
    groups.set(p.behavior, g);
  }

  return {
    ...base,
    plans: planViews,
    by_behavior: [...groups.values()],
    totals: {
      expected: totalsExpected,
      paid: totalsPaid,
      outstanding: sum('outstanding'),
      collected_in_month: sum('collected_in_month'),
      percent_collected: pct(totalsPaid, totalsExpected),
      overdue_members: planViews.reduce((a, p) => a + p.members.overdue, 0),
      open_disputes: planViews.reduce((a, p) => a + p.open_disputes, 0),
      plans: planViews.length,
    },
  };
};

// ---------------------------------------------------------------------------
// MEMBER MONTH VIEW
// ---------------------------------------------------------------------------

const rowState = (ob) => {
  if (ob.status === 'waived') return 'waived';
  if (ob.status === 'paid') return 'paid';
  if (ob.status === 'overdue') return 'overdue';
  if (ob.status === 'partially_paid') return 'partial';
  return 'pending';
};

export const cellStatus = (expected, paid, statuses) => {
  if (statuses.length && statuses.every((s) => s === 'waived')) return 'waived';
  if (expected > 0 && paid >= expected) return 'paid';
  if (statuses.includes('overdue')) return 'overdue';
  if (paid > 0) return 'partial';
  return 'pending';
};

export const getMemberMonthView = async ({ chamaId, membership, month = null, yearId = null, now = new Date() }) => {
  const m = resolveMonth(month, now);
  const fy = await resolveYearForView(chamaId, yearId, now);
  const participantId = membership._id;

  const base = {
    month: { key: m.key, label: m.label, start: m.start, end: m.end, is_current: m.is_current, is_future: m.is_future },
    months: monthOptions(fy, now, m),
    financial_year: fyView(fy),
    generated_at: now,
  };

  // ---- this month ----
  const plans = await plansForMonth(chamaId, m);
  const planIds = plans.map((p) => p._id);
  const planById = new Map(plans.map((p) => [String(p._id), p]));

  const obligations = planIds.length
    ? await ContributionObligation.find({ ...monthObligationMatch(planIds, m), participant_id: participantId }).sort({ due_date: 1 }).lean()
    : [];

  const payments = obligations.length
    ? await ContributionPayment.find({ obligation_id: { $in: obligations.map((o) => o._id) }, status: 'completed' })
        .sort({ paid_at: 1 })
        .lean()
    : [];
  const payByOb = new Map();
  for (const p of payments) {
    const k = String(p.obligation_id);
    if (!payByOb.has(k)) payByOb.set(k, []);
    payByOb.get(k).push({
      id: p._id,
      amount: num(p.amount),
      method: p.payment_method,
      reference: p.reference,
      paid_at: p.paid_at,
    });
  }

  // Latest dispute per obligation, so a charge under question is visibly
  // marked rather than silently looking like any other due.
  const disputeRows = obligations.length
    ? await ObligationDispute.find({ obligation_id: { $in: obligations.map((o) => o._id) } })
        .sort({ createdAt: -1 })
        .select('obligation_id status reason resolution_note resolved_at')
        .lean()
    : [];
  const disputeByOb = new Map();
  for (const d of disputeRows) {
    const k = String(d.obligation_id);
    if (!disputeByOb.has(k)) disputeByOb.set(k, d); // newest first wins
  }

  const items = obligations.map((ob) => {
    const plan = planById.get(String(ob.plan_id));
    const expected = ob.status === 'waived' ? 0 : num(ob.expected_amount);
    const paid = num(ob.paid_amount);
    const dispute = disputeByOb.get(String(ob._id)) || null;
    return {
      ...planCore(plan),
      plan_id: ob.plan_id,
      obligation_id: ob._id,
      dispute: dispute
        ? {
            id: dispute._id,
            status: dispute.status,
            reason: dispute.reason,
            resolution_note: dispute.resolution_note,
            resolved_at: dispute.resolved_at,
          }
        : null,
      period_key: ob.period_key || null,
      due_date: ob.due_date,
      status: ob.status,
      state: rowState(ob),
      expected: round2(expected),
      paid: round2(paid),
      outstanding: round2(Math.max(0, expected - paid)),
      advance_in: round2(num(ob.advance_amount)),
      carried_out: round2(num(ob.carried_out_amount)),
      paid_at: ob.paid_at || null,
      payments: payByOb.get(String(ob._id)) || [],
    };
  });

  const totals = {
    expected: round2(items.reduce((a, i) => a + i.expected, 0)),
    paid: round2(items.reduce((a, i) => a + i.paid, 0)),
    outstanding: round2(items.reduce((a, i) => a + i.outstanding, 0)),
    overdue: items.filter((i) => i.state === 'overdue').length,
    contributions: items.length,
  };

  // ---- year matrix: every month x every contribution ----
  const windowStart = fy?.start_date ? new Date(fy.start_date) : monthStartOfIndex(monthIndexOf(now) - 11);
  const windowEnd = fy?.end_date ? new Date(fy.end_date) : monthStartOfIndex(monthIndexOf(now) + 1);

  const yearObs = await ContributionObligation.find({
    participant_id: participantId,
    status: { $ne: 'cancelled' },
    $or: [
      { period_start: { $lte: windowEnd }, period_end: { $gte: windowStart } },
      { period_start: null, due_date: { $gte: windowStart, $lte: windowEnd } },
    ],
  }).lean();

  const yearPlanIds = [...new Set(yearObs.map((o) => String(o.plan_id)))];
  const yearPlans = yearPlanIds.length
    ? await ContributionPlan.find({ _id: { $in: yearPlanIds }, owner_type: 'Chama', owner_id: chamaId }).lean()
    : [];
  const yearPlanById = new Map(yearPlans.map((p) => [String(p._id), p]));

  const matrixPlans = new Map();
  for (const ob of yearObs) {
    const plan = yearPlanById.get(String(ob.plan_id));
    if (!plan) continue; // not this chama's plan
    const key = ob.period_key || monthKeyOfDate(ob.period_start || ob.due_date);
    let row = matrixPlans.get(String(plan._id));
    if (!row) {
      row = { ...planCore(plan), plan_id: plan._id, cells: {}, totals: { expected: 0, paid: 0 } };
      matrixPlans.set(String(plan._id), row);
    }
    const cell = row.cells[key] || { expected: 0, paid: 0, statuses: [] };
    cell.expected += ob.status === 'waived' ? 0 : num(ob.expected_amount);
    cell.paid += num(ob.paid_amount);
    cell.statuses.push(ob.status);
    row.cells[key] = cell;
  }
  const matrixRows = [...matrixPlans.values()].map((row) => {
    const cells = {};
    for (const [key, c] of Object.entries(row.cells)) {
      cells[key] = { expected: round2(c.expected), paid: round2(c.paid), status: cellStatus(c.expected, c.paid, c.statuses) };
      row.totals.expected += c.expected;
      row.totals.paid += c.paid;
    }
    return { ...row, cells, totals: { expected: round2(row.totals.expected), paid: round2(row.totals.paid) } };
  });

  return {
    ...base,
    items,
    totals,
    matrix: { months: base.months, plans: matrixRows },
  };
};

// ---------------------------------------------------------------------------
// MEMBER "WHAT I OWE" VIEW
// ---------------------------------------------------------------------------
//
// One aggregated, actionable answer to "what do I owe right now?" - every
// unpaid obligation the member has across ALL the chama's plans, bucketed
// by urgency, with the rule that created each charge, what's been paid,
// and any open dispute. Paid/waived/cancelled obligations are counted but
// not listed; recent payments are attached so the member can reconcile.
// ---------------------------------------------------------------------------

const DAY_MS_OWED = 86400000;

export const getMemberOwedView = async ({ chamaId, membership, now = new Date() }) => {
  const participantId = membership._id;

  // Every plan that could own an obligation - not just this month's, since
  // arrears and future-dated dues both belong in the picture.
  const plans = await ContributionPlan.find({
    owner_type: 'Chama',
    owner_id: chamaId,
    status: { $ne: 'archived' },
  })
    .select('_id name description behavior contribution_type frequency amount amount_mode system_key display status schedule start_date end_date material_change applies_to member_amount_overrides paused_period_keys')
    .lean();
  const planIds = plans.map((p) => p._id);
  const planById = new Map(plans.map((p) => [String(p._id), p]));

  const empty = {
    generated_at: now,
    totals: { outstanding: 0, due_now: 0, due: 0, overdue: 0, upcoming: 0, under_dispute: 0, settled: 0, waived: 0 },
    buckets: { due: [], overdue: [], under_dispute: [], upcoming: [] },
    recent_payments: [],
  };
  if (!planIds.length) return empty;

  const obligations = await ContributionObligation.find({
    plan_id: { $in: planIds },
    participant_id: participantId,
    status: { $ne: 'cancelled' },
  })
    .sort({ due_date: 1, createdAt: 1 })
    .limit(500)
    .lean();
  if (!obligations.length) return empty;

  const obIds = obligations.map((o) => o._id);
  const [payments, disputeRows] = await Promise.all([
    ContributionPayment.find({ obligation_id: { $in: obIds }, status: 'completed' })
      .sort({ paid_at: -1 })
      .limit(200)
      .lean(),
    ObligationDispute.find({ obligation_id: { $in: obIds } })
      .sort({ createdAt: -1 })
      .select('obligation_id status reason resolution_note resolved_at createdAt')
      .lean(),
  ]);

  const payByOb = new Map();
  for (const p of payments) {
    const k = String(p.obligation_id);
    if (!payByOb.has(k)) payByOb.set(k, []);
    payByOb.get(k).push(p);
  }
  const disputeByOb = new Map();
  for (const d of disputeRows) {
    const k = String(d.obligation_id);
    if (!disputeByOb.has(k)) disputeByOb.set(k, d); // newest first wins
  }

  const graceOf = (plan) => (Number(plan?.schedule?.grace_days) || 0) * DAY_MS_OWED;

  const totals = { outstanding: 0, due_now: 0, due: 0, overdue: 0, upcoming: 0, under_dispute: 0, settled: 0, waived: 0 };
  const buckets = { due: [], overdue: [], under_dispute: [], upcoming: [] };
  const recentPayments = [];

  for (const ob of obligations) {
    const plan = planById.get(String(ob.plan_id));
    const expected = ob.status === 'waived' ? 0 : num(ob.expected_amount);
    const paid = num(ob.paid_amount);
    const outstanding = round2(Math.max(0, expected - paid));
    const dispute = disputeByOb.get(String(ob._id)) || null;
    const obPayments = payByOb.get(String(ob._id)) || [];

    const item = {
      obligation_id: ob._id,
      plan_id: ob.plan_id,
      ...planCore(plan),
      purpose: plan?.description || plan?.name || '',
      period_key: ob.period_key || null,
      period_start: ob.period_start || null,
      period_end: ob.period_end || null,
      due_date: ob.due_date || null,
      expected: round2(expected),
      paid: round2(paid),
      outstanding,
      advance_in: round2(num(ob.advance_amount)),
      carried_out: round2(num(ob.carried_out_amount)),
      status: ob.status,
      state: rowState(ob),
      dispute: dispute
        ? {
            id: dispute._id,
            status: dispute.status,
            reason: dispute.reason,
            resolution_note: dispute.resolution_note,
            resolved_at: dispute.resolved_at,
            raised_at: dispute.createdAt,
          }
        : null,
      payment_count: obPayments.length,
      last_payment: obPayments[0]
        ? { amount: num(obPayments[0].amount), method: obPayments[0].payment_method, paid_at: obPayments[0].paid_at, reference: obPayments[0].reference }
        : null,
    };

    // Payment history feeds the reconciliation strip, newest first.
    for (const p of obPayments.slice(0, 3)) {
      recentPayments.push({
        obligation_id: ob._id,
        plan_name: item.name,
        amount: num(p.amount),
        method: p.payment_method,
        reference: p.reference,
        paid_at: p.paid_at,
      });
    }

    if (ob.status === 'waived') {
      totals.waived += 1;
      continue;
    }
    if (outstanding <= 0) {
      totals.settled += 1;
      continue;
    }

    totals.outstanding = round2(totals.outstanding + outstanding);

    const dueDate = ob.due_date ? new Date(ob.due_date) : null;
    const effectiveDue = dueDate ? dueDate.getTime() + graceOf(plan) : null;
    const openDispute = dispute?.status === 'open';

    let bucket;
    if (openDispute) bucket = 'under_dispute';
    else if (effectiveDue != null && effectiveDue < now.getTime()) bucket = 'overdue';
    else if (dueDate && dueDate.getTime() <= now.getTime()) bucket = 'due';
    else bucket = 'upcoming';

    item.bucket = bucket;
    buckets[bucket].push(item);
    totals[bucket] = round2(totals[bucket] + outstanding);
    if (bucket === 'due' || bucket === 'overdue' || bucket === 'under_dispute') {
      totals.due_now = round2(totals.due_now + outstanding);
    }
  }

  recentPayments.sort((a, b) => new Date(b.paid_at) - new Date(a.paid_at));

  // ---- forecast: the next few periods the schedule WILL open ----
  //
  // Generated obligations only exist once a period opens; this projects the
  // member's share forward using the same memberAmountFor rules (custom
  // amounts, exemptions, paused periods) so "what will I owe next month"
  // is answerable today. Estimates only - nothing is persisted.
  const FORECAST_PERIODS = 3;
  const forecastItems = [];
  const fy = await resolveYearForView(chamaId, null, now);
  if (fy?.start_date && fy?.end_date) {
    for (const plan of plans) {
      if (plan.status !== 'active' || !isCalendarAligned(plan)) continue;
      const base = planAmount(plan);
      if (!base) continue;
      if (plan.applies_to?.mode === 'selected'
        && !(plan.applies_to.participant_ids || []).some((id) => String(id) === String(participantId))) continue;
      const skipKeys = new Set(plan.paused_period_keys || []);
      const future = periodsForPlan({ plan, fy })
        .filter((p) => p.start > now && !skipKeys.has(p.key))
        .slice(0, FORECAST_PERIODS);
      for (const p of future) {
        const owed = num(memberAmountFor(plan, participantId, p, base));
        if (owed <= 0) continue;
        forecastItems.push({
          plan_id: plan._id,
          name: plan.name,
          purpose: plan.description || plan.name || '',
          period_key: p.key,
          period_label: p.label,
          due_date: p.due_date,
          amount: round2(owed),
          is_estimate: true,
        });
      }
    }
  }
  forecastItems.sort((a, b) => new Date(a.due_date) - new Date(b.due_date));

  return {
    generated_at: now,
    totals,
    buckets,
    forecast: {
      horizon_periods: FORECAST_PERIODS,
      items: forecastItems,
      total: round2(forecastItems.reduce((a, i) => a + i.amount, 0)),
    },
    recent_payments: recentPayments.slice(0, 20),
  };
};