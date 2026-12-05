import mongoose from 'mongoose';
import PersonalSpace from '../../models/PersonalSpace.js';
import PersonalEntry from '../../models/PersonalEntry.js';
import PersonalGoal from '../../models/PersonalGoal.js';
import PersonalObligation from '../../models/PersonalObligation.js';
import PersonalBudget from '../../models/PersonalBudget.js';
import PersonalDebt from '../../models/PersonalDebt.js';
import PersonalGoalContribution from '../../models/PersonalGoalContribution.js';
import PersonalDebtRepayment from '../../models/PersonalDebtRepayment.js';
import PersonalDebtShare from '../../models/PersonalDebtShare.js';
import MemberWallet from '../../models/MemberWallet.js';
import AppError from '../../utils/AppError.js';
import { PERSONAL_PLAN_KINDS, PERSONAL_PLAN_FREQUENCIES } from '../../models/PersonalGoal.js';
import { DEBT_SHARE_STATES } from '../../models/PersonalDebt.js';
import { normalizePhone as normalizeIouPhone, findUserByPhone } from './personal.ious.service.js';

const toNum = (v) => (v === null || v === undefined ? 0 : Number(v.toString()));
const dec = (n) => mongoose.Types.Decimal128.fromString(String(n));

// ========================================
// SPACE PROVISIONING (idempotent)
// ========================================

export const ensurePersonalSpace = async (userId) => {
  let space = await PersonalSpace.findOne({ userId }).lean();
  if (space) return space;
  try {
    space = await PersonalSpace.create({ userId });
  } catch (err) {
    // Lost a race on the unique index — the other request won; read theirs.
    if (err?.code === 11000) {
      space = await PersonalSpace.findOne({ userId }).lean();
    } else {
      throw err;
    }
  }
  return space;
};

const requireWritableSpace = async (userId) => {
  const space = await PersonalSpace.findOne({ userId });
  if (!space) throw new AppError('Personal Space not provisioned', 404);
  if (space.status !== 'active') {
    throw new AppError(`Personal Space is ${space.status}`, 403);
  }
  return space;
};

// ========================================
// SPACE / ONBOARDING
// ========================================

export const getSpace = async (userId) => {
  const space = await ensurePersonalSpace(userId);
  return space;
};

export const updateSpace = async (userId, updates = {}) => {
  const space = await requireWritableSpace(userId);
  const allowed = ['currency', 'timezone', 'incomeDayOfWeek', 'reminderHour', 'personalSmsReminders'];
  for (const key of allowed) {
    if (updates[key] !== undefined) space.settings[key] = updates[key];
  }
  if (updates.onboarding && typeof updates.onboarding === 'object') {
    const allowedOnboarding = ['primaryGoal', 'incomeType', 'biggestChallenge', 'savePreference'];
    for (const key of allowedOnboarding) {
      if (updates.onboarding[key] !== undefined) space.onboarding[key] = updates.onboarding[key];
    }
    if (!space.onboarding.completedAt) space.onboarding.completedAt = new Date();
  }
  await space.save();
  return space.toObject();
};

// ========================================
// ENTRIES (income / expense)
// ========================================

export const listEntries = async (userId, { entryType, category, source, from, to, page = 1, limit = 50 } = {}) => {
  const space = await ensurePersonalSpace(userId);
  const query = { spaceId: space._id };
  if (entryType) query.entryType = entryType;
  if (category) query.category = category;
  if (source) query.source = source;
  if (from || to) {
    query.occurredAt = {};
    if (from) query.occurredAt.$gte = new Date(from);
    if (to) query.occurredAt.$lte = new Date(to);
  }
  const currentPage = Math.max(Number(page) || 1, 1);
  const pageLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const [entries, total] = await Promise.all([
    PersonalEntry.find(query).sort({ occurredAt: -1 }).skip((currentPage - 1) * pageLimit).limit(pageLimit).lean(),
    PersonalEntry.countDocuments(query),
  ]);
  return {
    entries: entries.map((e) => ({ ...e, amount: toNum(e.amount) })),
    pagination: { page: currentPage, limit: pageLimit, total, totalPages: Math.ceil(total / pageLimit) || 1 },
  };
};

export const createEntry = async (userId, data = {}) => {
  const space = await requireWritableSpace(userId);
  const { entryType, category, amount, source, occurredAt, note, goalId, reference, origin } = data;
  if (!['income', 'expense'].includes(entryType)) throw new AppError('entryType must be income or expense', 400);
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) throw new AppError('amount must be a positive number', 400);

  // If linked to a goal, it must be the user's own active goal and only
  // income entries count toward progress.
  let goal = null;
  if (goalId) {
    goal = await PersonalGoal.findOne({ _id: goalId, userId, status: 'active' });
    if (!goal) throw new AppError('Goal not found', 404);
    if (entryType !== 'income') throw new AppError('Only income entries can contribute to a goal', 400);
  }

  // If linked to a debt, it must be the user's own active debt and only
  // expense entries count as repayments (for 'borrowed') — a 'lent' debt is
  // repaid BY the counterparty, so the user's record is an income entry.
  let debt = null;
  if (data.debtId) {
    debt = await PersonalDebt.findOne({ _id: data.debtId, userId, status: 'active' });
    if (!debt) throw new AppError('Debt not found', 404);
  }

  const ref = (reference || '').trim() || null;
  let entry;
  try {
    entry = await PersonalEntry.create({
      spaceId: space._id,
      userId,
      entryType,
      category: category || (entryType === 'income' ? 'other_income' : 'other'),
      amount: dec(amt),
      currency: space.settings.currency,
      source: source || 'cash',
      occurredAt: occurredAt ? new Date(occurredAt) : new Date(),
      note: note || null,
      goalId: goal?._id || null,
      debtId: debt?._id || null,
      reference: ref,
      origin: ['manual', 'ussd', 'sms_import', 'api'].includes(origin) ? origin : 'manual',
    });
  } catch (err) {
    // Duplicate (userId, reference) — automated retries (USSD, SMS import)
    // must be safe. Return the existing record flagged as a duplicate so
    // callers can show "already recorded" instead of an error.
    if (err?.code === 11000 && ref) {
      const existing = await PersonalEntry.findOne({ userId, reference: ref }).lean();
      if (existing) return { ...existing, amount: toNum(existing.amount), duplicate: true };
    }
    throw err;
  }

  // Debt bookkeeping: repayment reduces outstanding; settlement auto-detected.
  if (debt) {
    const isRepayment = debt.direction === 'borrowed' ? entryType === 'expense' : entryType === 'income';
    if (isRepayment) {
      const next = toNum(debt.outstanding) - amt;
      debt.outstanding = dec(Math.max(0, next));
      if (next <= 0) { debt.status = 'settled'; debt.outstanding = dec(0); }
      await debt.save();
      // Shared repayment timeline — both sides see the same history.
      await PersonalDebtRepayment.create({
        debtId: debt._id,
        userId: debt.userId,
        amount: dec(amt),
        paidAt: entry.occurredAt || new Date(),
        note: entry.note || null,
        source: 'entry',
        recordedByUserId: userId,
        entryId: entry._id,
      }).catch((err) => console.error('[personal] repayment write failed:', err.message));
    }
  }

  // Goal progress: income entries tagged to a goal add to savedAmount, and
  // the contribution ledger records the same movement for streaks/trust.
  if (goal) {
    goal.savedAmount = dec(toNum(goal.savedAmount) + amt);
    if (toNum(goal.savedAmount) >= toNum(goal.targetAmount) && goal.status === 'active') {
      goal.status = 'completed';
      goal.completedAt = new Date();
    }
    await goal.save();
    await PersonalGoalContribution.create({
      goalId: goal._id,
      userId,
      amount: dec(amt),
      at: entry.occurredAt || new Date(),
      source: 'entry',
      entryId: entry._id,
    }).catch((err) => console.error('[personal] contribution write failed:', err.message));
  }

  return { ...entry.toObject(), amount: toNum(entry.amount) };
};

export const updateEntry = async (userId, entryId, data = {}) => {
  const space = await requireWritableSpace(userId);
  const entry = await PersonalEntry.findOne({ _id: entryId, spaceId: space._id });
  if (!entry) throw new AppError('Entry not found', 404);

  const editable = ['entryType', 'category', 'source', 'occurredAt', 'note', 'reference'];
  for (const key of editable) {
    if (data[key] !== undefined) entry[key] = data[key];
  }
  if (data.amount !== undefined) {
    const amt = Number(data.amount);
    if (!Number.isFinite(amt) || amt <= 0) throw new AppError('amount must be a positive number', 400);
    entry.amount = dec(amt);
  }
  // goalId changes are handled explicitly — unlinking doesn't claw back
  // goal progress (the user may have moved money physically).
  if (data.goalId !== undefined) entry.goalId = data.goalId || null;
  // Empty references must stay null — the partial unique index treats any
  // string (including '') as an idempotency key.
  if (data.reference !== undefined) entry.reference = data.reference?.trim() || null;

  await entry.save();
  return { ...entry.toObject(), amount: toNum(entry.amount) };
};

export const deleteEntry = async (userId, entryId) => {
  const space = await requireWritableSpace(userId);
  const entry = await PersonalEntry.findOne({ _id: entryId, spaceId: space._id });
  if (!entry) throw new AppError('Entry not found', 404);
  await entry.deleteOne();
  return { deleted: true };
};

// ========================================
// GOALS
// ========================================

export const listGoals = async (userId, { status } = {}) => {
  const space = await ensurePersonalSpace(userId);
  const query = { spaceId: space._id };
  if (status) query.status = status;
  const goals = await PersonalGoal.find(query).sort({ createdAt: -1 }).lean();
  return goals.map((g) => ({ ...g, targetAmount: toNum(g.targetAmount), savedAmount: toNum(g.savedAmount) }));
};

// Validate + normalise a challenge plan. Returns null when no plan given.
const validatePlan = (plan) => {
  if (plan === undefined || plan === null) return null;
  if (typeof plan !== 'object') throw new AppError('plan must be an object', 400);
  const { kind, amount, percent, frequency, startDate, graceDays } = plan;
  if (!PERSONAL_PLAN_KINDS.includes(kind)) {
    throw new AppError(`plan.kind must be one of ${PERSONAL_PLAN_KINDS.join(', ')}`, 400);
  }
  const start = startDate ? new Date(startDate) : new Date();
  if (Number.isNaN(start.getTime())) throw new AppError('plan.startDate is invalid', 400);

  const out = {
    kind,
    startDate: start,
    graceDays: Math.min(Math.max(Number(graceDays) || 0, 0), 30),
    frequency: kind === 'week_52' ? 'weekly' : (PERSONAL_PLAN_FREQUENCIES.includes(frequency) ? frequency : 'weekly'),
    amount: null,
    percent: null,
    lastReminderPeriodKey: null,
  };
  if (kind === 'percent_of_income') {
    const p = Number(percent);
    if (!Number.isFinite(p) || p <= 0 || p > 100) throw new AppError('plan.percent must be 1-100', 400);
    out.percent = p;
  } else {
    const a = Number(amount);
    if (!Number.isFinite(a) || a <= 0) throw new AppError('plan.amount must be a positive number', 400);
    out.amount = dec(a);
  }
  return out;
};

export const createGoal = async (userId, data = {}) => {
  const space = await requireWritableSpace(userId);
  const { name, type, targetAmount, targetDate, source, note } = data;
  if (!name?.trim()) throw new AppError('Goal name is required', 400);
  const target = Number(targetAmount);
  if (!Number.isFinite(target) || target <= 0) throw new AppError('targetAmount must be a positive number', 400);
  return PersonalGoal.create({
    spaceId: space._id,
    userId,
    name: name.trim(),
    type: type || 'general',
    targetAmount: dec(target),
    targetDate: targetDate ? new Date(targetDate) : null,
    source: source || 'mixed',
    note: note || null,
    plan: validatePlan(data.plan),
  });
};

export const updateGoal = async (userId, goalId, data = {}) => {
  const space = await requireWritableSpace(userId);
  const goal = await PersonalGoal.findOne({ _id: goalId, spaceId: space._id });
  if (!goal) throw new AppError('Goal not found', 404);
  const editable = ['name', 'type', 'targetDate', 'source', 'note', 'status'];
  for (const key of editable) {
    if (data[key] !== undefined) goal[key] = data[key];
  }
  if (data.targetAmount !== undefined) {
    const t = Number(data.targetAmount);
    if (!Number.isFinite(t) || t <= 0) throw new AppError('targetAmount must be a positive number', 400);
    goal.targetAmount = dec(t);
  }
  if (data.plan !== undefined) goal.plan = validatePlan(data.plan);
  if (goal.status === 'completed' && !goal.completedAt) goal.completedAt = new Date();
  await goal.save();
  return { ...goal.toObject(), targetAmount: toNum(goal.targetAmount), savedAmount: toNum(goal.savedAmount) };
};

export const deleteGoal = async (userId, goalId) => {
  const space = await requireWritableSpace(userId);
  const goal = await PersonalGoal.findOne({ _id: goalId, spaceId: space._id });
  if (!goal) throw new AppError('Goal not found', 404);
  // Unlink entries rather than delete them — the money record stands.
  await PersonalEntry.updateMany({ goalId: goal._id }, { $set: { goalId: null } });
  await PersonalGoalContribution.deleteMany({ goalId: goal._id });
  await goal.deleteOne();
  return { deleted: true };
};

// Manual progress adjustment (user says "I moved KES X into this goal").
export const adjustGoalProgress = async (userId, goalId, delta) => {
  const space = await requireWritableSpace(userId);
  const goal = await PersonalGoal.findOne({ _id: goalId, spaceId: space._id });
  if (!goal) throw new AppError('Goal not found', 404);
  const d = Number(delta);
  if (!Number.isFinite(d) || d === 0) throw new AppError('delta must be a non-zero number', 400);
  const next = toNum(goal.savedAmount) + d;
  if (next < 0) throw new AppError('Adjustment would make saved amount negative', 400);
  goal.savedAmount = dec(next);
  if (next >= toNum(goal.targetAmount) && goal.status === 'active') {
    goal.status = 'completed';
    goal.completedAt = new Date();
  } else if (next < toNum(goal.targetAmount) && goal.status === 'completed') {
    goal.status = 'active';
    goal.completedAt = null;
  }
  await goal.save();
  // Signed ledger row — streaks and the trust score read net movement.
  await PersonalGoalContribution.create({
    goalId: goal._id,
    userId,
    amount: dec(d),
    at: new Date(),
    source: 'manual',
  }).catch((err) => console.error('[personal] contribution write failed:', err.message));
  return { ...goal.toObject(), targetAmount: toNum(goal.targetAmount), savedAmount: toNum(goal.savedAmount) };
};

// ========================================
// CHALLENGES — templates, schedule, streaks
// ========================================
// A plan turns a goal into a recurring commitment. Periods are weekly when
// the user set incomeDayOfWeek (anchored to that weekday) or monthly
// otherwise; week_52 implies weekly periods numbered 1..52 where week n
// requires n × the base amount.

const WEEKDAY_INDEX = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3,
  thursday: 4, friday: 5, saturday: 6,
};

export const CHALLENGE_TEMPLATES = [
  {
    key: 'week_52',
    name: '52-week challenge',
    description: 'Save a little more each week for a year. Week 1 is small — week 52 is the biggest.',
    goalType: 'general',
    plan: { kind: 'week_52', amount: 500, frequency: 'weekly', graceDays: 2 },
    // Sum of week n × 500 for n = 1..52.
    suggestedTarget: 689000,
  },
  {
    key: 'rent_reserve',
    name: 'Rent reserve',
    description: 'Set aside part of every paycheck so rent month is never a scramble.',
    goalType: 'rent',
    plan: { kind: 'fixed_interval', amount: 5000, frequency: 'monthly', graceDays: 3 },
    suggestedTarget: 60000,
  },
  {
    key: 'school_fees',
    name: 'School fees',
    description: 'A monthly pot for fees and uniforms, ready before the term starts.',
    goalType: 'school_fees',
    plan: { kind: 'fixed_interval', amount: 3000, frequency: 'monthly', graceDays: 3 },
    suggestedTarget: 36000,
  },
  {
    key: 'emergency_fund',
    name: 'Emergency fund',
    description: 'Automatically skim a share of recorded income into a safety net.',
    goalType: 'emergency_fund',
    plan: { kind: 'percent_of_income', percent: 10, frequency: 'monthly', graceDays: 5 },
    suggestedTarget: 50000,
  },
];

export const getChallengeTemplates = async () => CHALLENGE_TEMPLATES;

// ---- timezone helpers (no tz library — two-pass Intl offset) -------------
const dtfCache = new Map();
const getDtf = (timeZone) => {
  if (!dtfCache.has(timeZone)) {
    dtfCache.set(timeZone, new Intl.DateTimeFormat('en-US', {
      timeZone, hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'long',
    }));
  }
  return dtfCache.get(timeZone);
};

const zonedParts = (date, timeZone) => {
  const parts = {};
  for (const p of getDtf(timeZone).formatToParts(date)) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
    hour: Number(parts.hour) % 24, minute: Number(parts.minute),
    weekday: parts.weekday?.toLowerCase(),
  };
};

// Exposed for the reminders job — current wall-clock parts in the user's tz.
export const localParts = (date, timeZone) => zonedParts(date, timeZone || 'Africa/Nairobi');

const tzOffsetMs = (date, timeZone) => {
  const p = zonedParts(date, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, Number(date.getUTCSeconds())) - Math.floor(date.getTime() / 1000) * 1000;
};

// Local wall-clock (y, m, d, h) in `timeZone` → UTC instant.
const zonedToUtc = (y, mo, d, h, timeZone) => {
  const guess = Date.UTC(y, mo - 1, d, h, 0, 0);
  let off = tzOffsetMs(new Date(guess), timeZone);
  let utc = guess - off;
  // Second pass settles DST-edge cases.
  off = tzOffsetMs(new Date(utc), timeZone);
  utc = guess - off;
  return new Date(utc);
};

// ---- period math ---------------------------------------------------------
// A period is { index, start, end, key }. index is 0-based from plan start.
const periodStartFor = (plan, space, index) => {
  const tz = space?.settings?.timezone || 'Africa/Nairobi';
  const startLocal = zonedParts(new Date(plan.startDate), tz);
  if (plan.frequency === 'monthly') {
    const total = startLocal.year * 12 + (startLocal.month - 1) + index;
    const y = Math.floor(total / 12);
    const m = (total % 12) + 1;
    return zonedToUtc(y, m, 1, 0, tz);
  }
  // weekly — anchor weekday: incomeDayOfWeek when set, else startDate's.
  const anchorName = space?.settings?.incomeDayOfWeek || startLocal.weekday;
  const anchorDow = WEEKDAY_INDEX[String(anchorName || '').toLowerCase()];
  const startDow = new Date(Date.UTC(startLocal.year, startLocal.month - 1, startLocal.day)).getUTCDay();
  const dow = anchorDow ?? startDow;
  // First period starts on the first `dow` on/after plan.startDate's local date.
  const firstStartLocal = new Date(Date.UTC(startLocal.year, startLocal.month - 1, startLocal.day + ((dow - startDow + 7) % 7)));
  const firstStart = zonedToUtc(firstStartLocal.getUTCFullYear(), firstStartLocal.getUTCMonth() + 1, firstStartLocal.getUTCDate(), 0, tz);
  return new Date(firstStart.getTime() + index * 7 * 864e5);
};

const nextPeriodStart = (plan, space, index) => periodStartFor(plan, space, index + 1);

// Locate the period containing `now` (and how many completed periods precede).
const locatePeriod = (plan, space, now) => {
  // Binary-search-free approach: periods are uniform enough — walk forward
  // from a reasonable guess. startDate could be years back for monthly.
  let lo = 0;
  let hi = 1;
  while (periodStartFor(plan, space, hi).getTime() <= now.getTime() && hi < 1200) hi *= 2;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (periodStartFor(plan, space, mid).getTime() <= now.getTime()) lo = mid; else hi = mid;
  }
  const start = periodStartFor(plan, space, lo);
  const end = nextPeriodStart(plan, space, lo);
  return { index: lo, start, end, key: `${plan.frequency}-${start.toISOString()}` };
};

const requiredForPeriod = (plan, periodIndex, incomeInPeriod) => {
  if (plan.kind === 'percent_of_income') {
    return (toNum(plan.percent) / 100) * incomeInPeriod;
  }
  const base = toNum(plan.amount);
  return plan.kind === 'week_52' ? base * (periodIndex + 1) : base;
};

// Full schedule: every period from plan start through the current one, with
// expected vs actual, plus streak (one freeze per calendar month).
export const computeGoalSchedule = async (goal, space, now = new Date()) => {
  const plan = goal.plan;
  if (!plan) return null;

  const current = locatePeriod(plan, space, now);
  const periodCount = current.index + 1;

  // Period boundaries computed once — Intl calls are too expensive to repeat
  // inside the contribution-bucketing loops below.
  const bounds = [];
  for (let i = 0; i < periodCount; i++) {
    bounds.push({ start: periodStartFor(plan, space, i), end: nextPeriodStart(plan, space, i) });
  }
  const bucketOf = (t) => {
    for (let i = 0; i < periodCount; i++) {
      if (t >= bounds[i].start.getTime() && t < bounds[i].end.getTime()) return i;
    }
    return -1;
  };

  const [contributions, incomeEntries] = await Promise.all([
    PersonalGoalContribution.find({ goalId: goal._id }).select('amount at').lean(),
    plan.kind === 'percent_of_income'
      ? PersonalEntry.find({
          userId: goal.userId, entryType: 'income',
          occurredAt: { $gte: new Date(plan.startDate) },
        }).select('amount occurredAt').lean()
      : Promise.resolve([]),
  ]);

  const contribByPeriod = new Array(periodCount).fill(0);
  for (const c of contributions) {
    const i = bucketOf(new Date(c.at).getTime());
    if (i >= 0) contribByPeriod[i] += toNum(c.amount);
  }

  const incomeByPeriod = new Array(periodCount).fill(0);
  for (const e of incomeEntries) {
    const i = bucketOf(new Date(e.occurredAt).getTime());
    if (i >= 0) incomeByPeriod[i] += toNum(e.amount);
  }

  const periods = [];
  for (let i = 0; i < periodCount; i++) {
    const { start, end } = bounds[i];
    const required = requiredForPeriod(plan, i, incomeByPeriod[i]);
    const actual = Math.max(0, contribByPeriod[i]);
    const isCurrent = i === current.index;
    const completed = end.getTime() <= now.getTime();
    // Grace days extend the window before a period counts as missed.
    const lateAfter = new Date(end.getTime() + (plan.graceDays || 0) * 864e5);
    const judged = completed && now.getTime() > lateAfter.getTime();
    periods.push({
      index: i,
      key: `${plan.frequency}-${start.toISOString()}`,
      start: start.toISOString(),
      end: end.toISOString(),
      dueAt: end.toISOString(),
      lateAfter: lateAfter.toISOString(),
      required: Math.round(required * 100) / 100,
      actual: Math.round(actual * 100) / 100,
      income: Math.round(incomeByPeriod[i] * 100) / 100,
      met: actual >= required - 0.005,
      current: isCurrent,
      completed,
      judged, // past grace — a miss here breaks the streak unless frozen
    });
  }

  // Streak: walk completed+judged periods backwards. One freeze per calendar
  // month absorbs a single missed period without breaking the run.
  let streak = 0;
  let freezesUsed = 0;
  const frozenMonths = new Set();
  for (let i = periods.length - 1; i >= 0; i--) {
    const p = periods[i];
    if (!p.completed) continue; // current period doesn't count yet
    if (!p.judged) continue;    // inside grace — undecided, neither counts nor breaks
    if (p.met) { streak++; continue; }
    const monthKey = p.start.slice(0, 7);
    if (!frozenMonths.has(monthKey)) {
      frozenMonths.add(monthKey);
      freezesUsed++;
      continue; // freeze absorbs the miss
    }
    break;
  }

  const judgedPeriods = periods.filter((p) => p.judged);
  const metCount = judgedPeriods.filter((p) => p.met).length;
  const currentPeriod = periods[current.index];
  const currentStarted = currentPeriod && new Date(currentPeriod.start).getTime() <= now.getTime();
  const dueNow = currentStarted && currentPeriod && !currentPeriod.met
    ? currentPeriod.required - currentPeriod.actual
    : 0;

  return {
    plan: {
      kind: plan.kind,
      amount: toNum(plan.amount) || null,
      percent: plan.percent ?? null,
      frequency: plan.frequency,
      startDate: new Date(plan.startDate).toISOString(),
      graceDays: plan.graceDays || 0,
    },
    periods,
    summary: {
      currentStreak: streak,
      freezesUsed,
      periodsJudged: judgedPeriods.length,
      periodsMet: metCount,
      amountDueNow: Math.round(Math.max(0, dueNow) * 100) / 100,
      nextDueAt: currentPeriod?.end || null,
    },
  };
};

export const getGoalSchedule = async (userId, goalId) => {
  const space = await ensurePersonalSpace(userId);
  const goal = await PersonalGoal.findOne({ _id: goalId, userId });
  if (!goal) throw new AppError('Goal not found', 404);
  if (!goal.plan) throw new AppError('Goal has no challenge plan', 400);
  const schedule = await computeGoalSchedule(goal, space);
  return {
    goal: { ...goal.toObject(), targetAmount: toNum(goal.targetAmount), savedAmount: toNum(goal.savedAmount) },
    ...schedule,
  };
};

// ========================================
// OBLIGATIONS
// ========================================

const nextOccurrence = (date, recurring) => {
  const d = new Date(date);
  if (recurring === 'weekly') d.setDate(d.getDate() + 7);
  else if (recurring === 'monthly') d.setMonth(d.getMonth() + 1);
  else if (recurring === 'yearly') d.setFullYear(d.getFullYear() + 1);
  else return null;
  return d;
};

export const listObligations = async (userId, { status, upcoming = false } = {}) => {
  const space = await ensurePersonalSpace(userId);
  const query = { spaceId: space._id };
  if (status) query.status = status;
  if (upcoming) query.status = { $in: ['upcoming', 'due_soon', 'overdue'] };
  const items = await PersonalObligation.find(query).sort({ dueDate: 1 }).lean();
  return items.map((o) => ({ ...o, amount: toNum(o.amount) }));
};

export const createObligation = async (userId, data = {}) => {
  const space = await requireWritableSpace(userId);
  const { title, category, amount, dueDate, recurring, note } = data;
  if (!title?.trim()) throw new AppError('title is required', 400);
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) throw new AppError('amount must be a positive number', 400);
  if (!dueDate || Number.isNaN(new Date(dueDate).getTime())) throw new AppError('dueDate is required', 400);
  return PersonalObligation.create({
    spaceId: space._id,
    userId,
    title: title.trim(),
    category: category || 'other',
    amount: dec(amt),
    currency: space.settings.currency,
    dueDate: new Date(dueDate),
    recurring: recurring || 'none',
    note: note || null,
  });
};

export const updateObligation = async (userId, obligationId, data = {}) => {
  const space = await requireWritableSpace(userId);
  const ob = await PersonalObligation.findOne({ _id: obligationId, spaceId: space._id });
  if (!ob) throw new AppError('Obligation not found', 404);
  const editable = ['title', 'category', 'dueDate', 'recurring', 'note', 'status'];
  for (const key of editable) {
    if (data[key] !== undefined) ob[key] = data[key];
  }
  if (data.amount !== undefined) {
    const amt = Number(data.amount);
    if (!Number.isFinite(amt) || amt <= 0) throw new AppError('amount must be a positive number', 400);
    ob.amount = dec(amt);
  }
  if (data.status === 'paid' && !ob.paidAt) ob.paidAt = new Date();
  await ob.save();
  return { ...ob.toObject(), amount: toNum(ob.amount) };
};

// Mark paid: recurring obligations spawn the next occurrence automatically.
export const markObligationPaid = async (userId, obligationId) => {
  const space = await requireWritableSpace(userId);
  const ob = await PersonalObligation.findOne({ _id: obligationId, spaceId: space._id });
  if (!ob) throw new AppError('Obligation not found', 404);
  ob.status = 'paid';
  ob.paidAt = new Date();
  await ob.save();

  let next = null;
  const following = nextOccurrence(ob.dueDate, ob.recurring);
  if (following) {
    next = await PersonalObligation.create({
      spaceId: space._id,
      userId,
      title: ob.title,
      category: ob.category,
      amount: ob.amount,
      currency: ob.currency,
      dueDate: following,
      recurring: ob.recurring,
      note: ob.note,
    });
  }
  return { paid: true, next: next ? { ...next.toObject(), amount: toNum(next.amount) } : null };
};

export const deleteObligation = async (userId, obligationId) => {
  const space = await requireWritableSpace(userId);
  const ob = await PersonalObligation.findOne({ _id: obligationId, spaceId: space._id });
  if (!ob) throw new AppError('Obligation not found', 404);
  await ob.deleteOne();
  return { deleted: true };
};

// ========================================
// DASHBOARD SUMMARY
// ========================================
// All amounts user-recorded. The response deliberately separates sources so
// the UI can never present recorded cash as platform-held money.
// ========================================

export const getSummary = async (userId) => {
  const space = await ensurePersonalSpace(userId);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [monthAgg, allAgg, sourceAgg, upcomingObs, goals, overdueCount, wallet] = await Promise.all([
    PersonalEntry.aggregate([
      { $match: { spaceId: space._id, occurredAt: { $gte: monthStart } } },
      { $group: { _id: '$entryType', total: { $sum: { $toDouble: '$amount' } } } },
    ]),
    PersonalEntry.aggregate([
      { $match: { spaceId: space._id } },
      { $group: { _id: '$entryType', total: { $sum: { $toDouble: '$amount' } } } },
    ]),
    PersonalEntry.aggregate([
      { $match: { spaceId: space._id } },
      { $group: { _id: { type: '$entryType', source: '$source' }, total: { $sum: { $toDouble: '$amount' } } } },
    ]),
    PersonalObligation.find({
      spaceId: space._id,
      status: { $in: ['upcoming', 'due_soon', 'overdue'] },
    }).sort({ dueDate: 1 }).limit(10).lean(),
    PersonalGoal.find({ spaceId: space._id, status: 'active' }).sort({ targetDate: 1 }).limit(5).lean(),
    PersonalObligation.countDocuments({ spaceId: space._id, status: 'overdue' }),
    // Verified member wallet — platform-held, member-owned, one per user.
    // NOT workspace-scoped: the same wallet follows the member across chamas.
    MemberWallet.findOne({ user_id: userId }).lean(),
  ]);

  const sumBy = (agg, type) => toNum(agg.find((a) => a._id === type)?.total);
  const monthIncome = sumBy(monthAgg, 'income');
  const monthExpense = sumBy(monthAgg, 'expense');
  const totalIncome = sumBy(allAgg, 'income');
  const totalExpense = sumBy(allAgg, 'expense');
  const recordedNet = totalIncome - totalExpense;

  // Recorded balance split by where the money physically is.
  const bySource = {};
  for (const row of sourceAgg) {
    const key = `${row._id.type}:${row._id.source}`;
    bySource[key] = toNum(row.total);
  }
  const recordedBySource = ['cash', 'mpesa', 'bank', 'card', 'other'].map((src) => ({
    source: src,
    income: bySource[`income:${src}`] || 0,
    expense: bySource[`expense:${src}`] || 0,
    net: (bySource[`income:${src}`] || 0) - (bySource[`expense:${src}`] || 0),
  }));

  // Unpaid obligations drive available-to-spend. Overdue count included.
  const unpaidObligations = upcomingObs.reduce((s, o) => s + toNum(o.amount), 0);
  const availableToSpend = recordedNet - unpaidObligations;

  const thirtyDays = new Date(now.getTime() + 30 * 864e5);
  const obligations30d = upcomingObs
    .filter((o) => new Date(o.dueDate) <= thirtyDays)
    .reduce((s, o) => s + toNum(o.amount), 0);

  return {
    currency: space.settings.currency,
    recorded: {
      // Everything below is USER-RECORDED — not verified, not platform-held.
      net: recordedNet,
      totalIncome,
      totalExpense,
      bySource: recordedBySource,
      monthIncome,
      monthExpense,
    },
    obligations: {
      upcoming: upcomingObs.map((o) => ({ ...o, amount: toNum(o.amount) })),
      unpaidTotal: unpaidObligations,
      dueNext30Days: obligations30d,
      overdueCount,
    },
    goals: goals.map((g) => ({
      id: String(g._id),
      name: g.name,
      type: g.type,
      targetAmount: toNum(g.targetAmount),
      savedAmount: toNum(g.savedAmount),
      progress: toNum(g.targetAmount) > 0 ? Math.min(100, Math.round((toNum(g.savedAmount) / toNum(g.targetAmount)) * 100)) : 0,
      targetDate: g.targetDate,
      source: g.source,
    })),
    // Verified wallet balance — real platform-held money, member-owned.
    // Kept strictly separate from `recorded` (user-entered tracking data).
    wallet: {
      exists: Boolean(wallet),
      balance: wallet ? toNum(wallet.balance) : 0,
      reservedBalance: wallet ? toNum(wallet.reserved_balance) : 0,
      availableBalance: wallet ? Math.max(0, toNum(wallet.balance) - toNum(wallet.reserved_balance)) : 0,
      owner: 'member',
      heldBy: 'platform',
      currency: space.settings.currency,
    },
    availableToSpend,
    disclaimer: 'Recorded figures are user-entered estimates. Wallet balance is verified platform-held money owned by you.',
  };
};

// ========================================
// EXPORT (CSV)
// ========================================

const csvEscape = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const exportEntriesCsv = async (userId) => {
  const space = await ensurePersonalSpace(userId);
  const entries = await PersonalEntry.find({ spaceId: space._id }).sort({ occurredAt: -1 }).limit(50000).lean();
  const header = ['date', 'type', 'category', 'amount', 'currency', 'source', 'note', 'reference'];
  const rows = entries.map((e) => [
    e.occurredAt ? new Date(e.occurredAt).toISOString().slice(0, 10) : '',
    e.entryType, e.category, toNum(e.amount), e.currency, e.source, e.note, e.reference,
  ]);
  return [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
};

// ========================================
// BUDGETS
// ========================================
// Spend is computed live from entries — budgets measure, never move money.

const periodStart = (period) => {
  const now = new Date();
  if (period === 'weekly') {
    const d = new Date(now);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday start
    d.setHours(0, 0, 0, 0);
    return d;
  }
  return new Date(now.getFullYear(), now.getMonth(), 1);
};

export const listBudgets = async (userId) => {
  const space = await ensurePersonalSpace(userId);
  const budgets = await PersonalBudget.find({ spaceId: space._id, active: true }).lean();

  // Spend per category in each budget's current period.
  const enriched = await Promise.all(budgets.map(async (b) => {
    const start = periodStart(b.period);
    const match = {
      spaceId: space._id,
      entryType: 'expense',
      occurredAt: { $gte: start },
    };
    if (!b.isOverall) match.category = b.category;
    const spent = await PersonalEntry.aggregate([
      { $match: match },
      { $group: { _id: null, total: { $sum: { $toDouble: '$amount' } } } },
    ]);
    const spentNum = toNum(spent[0]?.total);
    const limitNum = toNum(b.amount);
    return {
      ...b,
      amount: limitNum,
      spent: spentNum,
      remaining: limitNum - spentNum,
      percentUsed: limitNum > 0 ? Math.min(999, Math.round((spentNum / limitNum) * 100)) : 0,
      overBudget: spentNum > limitNum,
    };
  }));
  return enriched;
};

export const createBudget = async (userId, data = {}) => {
  const space = await requireWritableSpace(userId);
  const { category, period, amount, note, isOverall } = data;
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) throw new AppError('amount must be a positive number', 400);
  if (!['weekly', 'monthly'].includes(period || 'monthly')) throw new AppError('period must be weekly or monthly', 400);
  try {
    return await PersonalBudget.create({
      spaceId: space._id,
      userId,
      category: isOverall ? 'overall' : (category || 'other'),
      period: period || 'monthly',
      amount: dec(amt),
      currency: space.settings.currency,
      isOverall: Boolean(isOverall),
      note: note || null,
    });
  } catch (err) {
    if (err?.code === 11000) throw new AppError('A budget already exists for this category and period — edit or delete it first', 409);
    throw err;
  }
};

export const deleteBudget = async (userId, budgetId) => {
  const space = await requireWritableSpace(userId);
  const budget = await PersonalBudget.findOne({ _id: budgetId, spaceId: space._id });
  if (!budget) throw new AppError('Budget not found', 404);
  await budget.deleteOne();
  return { deleted: true };
};

// ========================================
// DEBTS
// ========================================

export const listDebts = async (userId, { status, direction } = {}) => {
  const space = await ensurePersonalSpace(userId);
  const query = { spaceId: space._id };
  if (status) query.status = status;
  if (direction) query.direction = direction;
  const debts = await PersonalDebt.find(query).sort({ createdAt: -1 }).lean();
  return debts.map((d) => ({
    ...d,
    principal: toNum(d.principal),
    outstanding: toNum(d.outstanding),
    overdue: d.dueDate && new Date(d.dueDate) < new Date() && d.status === 'active',
  }));
};

export const createDebt = async (userId, data = {}) => {
  const space = await requireWritableSpace(userId);
  const { direction, counterparty, counterpartyUserId, counterpartyPhone, principal, reason, dueDate, note } = data;
  if (!['borrowed', 'lent'].includes(direction)) throw new AppError('direction must be borrowed or lent', 400);
  if (!counterparty?.trim()) throw new AppError('counterparty is required', 400);
  const amt = Number(principal);
  if (!Number.isFinite(amt) || amt <= 0) throw new AppError('principal must be a positive number', 400);

  // Normalise the phone and auto-link a registered counterparty when the
  // number matches a user account.
  const phone = normalizeIouPhone(counterpartyPhone);
  let linkedUserId = counterpartyUserId || null;
  if (!linkedUserId && phone) {
    const match = await findUserByPhone(phone);
    if (match && String(match._id) !== String(userId)) linkedUserId = match._id;
  }

  return PersonalDebt.create({
    spaceId: space._id,
    userId,
    direction,
    counterparty: counterparty.trim(),
    counterpartyUserId: linkedUserId,
    counterpartyPhone: phone,
    principal: dec(amt),
    outstanding: dec(amt),
    currency: space.settings.currency,
    reason: reason || null,
    dueDate: dueDate ? new Date(dueDate) : null,
    note: note || null,
  });
};

export const updateDebt = async (userId, debtId, data = {}) => {
  const space = await requireWritableSpace(userId);
  const debt = await PersonalDebt.findOne({ _id: debtId, spaceId: space._id });
  if (!debt) throw new AppError('Debt not found', 404);
  const editable = ['counterparty', 'reason', 'dueDate', 'note', 'status'];
  for (const key of editable) {
    if (data[key] !== undefined) debt[key] = data[key];
  }
  if (data.counterpartyPhone !== undefined) {
    const phone = normalizeIouPhone(data.counterpartyPhone);
    debt.counterpartyPhone = phone;
    // Re-match the registered counterparty when the phone changes.
    if (phone) {
      const match = await findUserByPhone(phone);
      if (match && String(match._id) !== String(userId)) debt.counterpartyUserId = match._id;
    }
  }
  // Owner may resolve a dispute back to shared/acknowledged.
  if (data.shareState !== undefined) {
    if (!DEBT_SHARE_STATES.includes(data.shareState)) {
      throw new AppError(`shareState must be one of ${DEBT_SHARE_STATES.join(', ')}`, 400);
    }
    debt.shareState = data.shareState;
    if (data.shareState === 'acknowledged' && !debt.acknowledgedAt) debt.acknowledgedAt = new Date();
    if (data.shareState !== 'disputed') { debt.disputedAt = null; debt.disputeNote = null; }
  }
  if (data.principal !== undefined) {
    const p = Number(data.principal);
    if (!Number.isFinite(p) || p <= 0) throw new AppError('principal must be a positive number', 400);
    // Adjust outstanding by the same delta so repayments stay consistent.
    const delta = p - toNum(debt.principal);
    debt.principal = dec(p);
    debt.outstanding = dec(Math.max(0, toNum(debt.outstanding) + delta));
  }
  await debt.save();
  return { ...debt.toObject(), principal: toNum(debt.principal), outstanding: toNum(debt.outstanding) };
};

export const deleteDebt = async (userId, debtId) => {
  const space = await requireWritableSpace(userId);
  const debt = await PersonalDebt.findOne({ _id: debtId, spaceId: space._id });
  if (!debt) throw new AppError('Debt not found', 404);
  // Unlink repayment entries — the money records stand on their own.
  await PersonalEntry.updateMany({ debtId: debt._id }, { $set: { debtId: null } });
  await PersonalDebtRepayment.deleteMany({ debtId: debt._id });
  await PersonalDebtShare.deleteMany({ debtId: debt._id });
  await debt.deleteOne();
  return { deleted: true };
};

// Counterparty acknowledges the debt record (digital acknowledgement).
export const acknowledgeDebt = async (counterpartyUserId, debtId) => {
  const debt = await PersonalDebt.findOne({ _id: debtId, counterpartyUserId, status: 'active' });
  if (!debt) throw new AppError('Debt not found', 404);
  debt.acknowledgedAt = new Date();
  debt.acknowledgedByUserId = counterpartyUserId;
  if (debt.shareState === 'draft' || debt.shareState === 'shared') debt.shareState = 'acknowledged';
  await debt.save();
  return { acknowledged: true };
};

// Debts where THIS user is the counterparty (they owe / are owed).
export const listDebtsWithMe = async (userId) => {
  const debts = await PersonalDebt.find({ counterpartyUserId: userId, status: 'active' }).lean();
  return debts.map((d) => ({
    ...d,
    principal: toNum(d.principal),
    outstanding: toNum(d.outstanding),
    // From the counterparty's perspective the direction flips.
    directionFromMyView: d.direction === 'borrowed' ? 'lent' : 'borrowed',
    acknowledged: Boolean(d.acknowledgedAt),
  }));
};

// ========================================
// FINANCIAL CALENDAR
// ========================================
// Merges obligations (due dates), goal deadlines and large recorded entries
// into a single month view. Everything is user-recorded data.

export const getCalendar = async (userId, { month } = {}) => {
  const space = await ensurePersonalSpace(userId);
  const base = month && /^\d{4}-\d{2}$/.test(month)
    ? new Date(`${month}-01T00:00:00`)
    : new Date();
  const start = new Date(base.getFullYear(), base.getMonth(), 1);
  const end = new Date(base.getFullYear(), base.getMonth() + 1, 1);

  const [obligations, goals, bigEntries] = await Promise.all([
    PersonalObligation.find({
      spaceId: space._id,
      dueDate: { $gte: start, $lt: end },
      status: { $ne: 'waived' },
    }).lean(),
    PersonalGoal.find({
      spaceId: space._id,
      targetDate: { $gte: start, $lt: end },
      status: { $in: ['active', 'completed'] },
    }).lean(),
    // Only surface entries >= KES 5,000 so the calendar isn't noise.
    PersonalEntry.find({
      spaceId: space._id,
      occurredAt: { $gte: start, $lt: end },
    }).lean(),
  ]);

  const events = [];
  for (const o of obligations) {
    events.push({
      id: `ob-${o._id}`, kind: 'obligation', date: o.dueDate,
      title: o.title, amount: toNum(o.amount), currency: o.currency,
      status: o.status, category: o.category, recurring: o.recurring,
    });
  }
  for (const g of goals) {
    events.push({
      id: `goal-${g._id}`, kind: 'goal_deadline', date: g.targetDate,
      title: g.name, amount: toNum(g.targetAmount), currency: g.currency,
      status: g.status, progress: toNum(g.targetAmount) > 0 ? Math.round((toNum(g.savedAmount) / toNum(g.targetAmount)) * 100) : 0,
    });
  }
  for (const e of bigEntries) {
    if (toNum(e.amount) < 5000) continue;
    events.push({
      id: `entry-${e._id}`, kind: e.entryType, date: e.occurredAt,
      title: e.note || e.category.replace(/_/g, ' '), amount: toNum(e.amount),
      currency: e.currency, category: e.category, source: e.source,
    });
  }

  events.sort((a, b) => new Date(a.date) - new Date(b.date));

  return {
    month: `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}`,
    events,
  };
};

// ========================================
// INSIGHTS (deterministic — no AI, no invention)
// ========================================
// Every figure is computed directly from PersonalEntry / PersonalGoal /
// PersonalObligation records. These are observations and arithmetic, never
// predictions presented as facts.

export const getInsights = async (userId) => {
  const space = await ensurePersonalSpace(userId);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dayOfMonth = now.getDate();

  const [thisMonth, lastMonth, categories, goals, upcomingObs, debts] = await Promise.all([
    PersonalEntry.aggregate([
      { $match: { spaceId: space._id, occurredAt: { $gte: monthStart } } },
      { $group: { _id: '$entryType', total: { $sum: { $toDouble: '$amount' } } } },
    ]),
    PersonalEntry.aggregate([
      { $match: { spaceId: space._id, occurredAt: { $gte: lastMonthStart, $lt: monthStart } } },
      { $group: { _id: '$entryType', total: { $sum: { $toDouble: '$amount' } } } },
    ]),
    PersonalEntry.aggregate([
      { $match: { spaceId: space._id, entryType: 'expense', occurredAt: { $gte: monthStart } } },
      { $group: { _id: '$category', total: { $sum: { $toDouble: '$amount' } } } },
      { $sort: { total: -1 } },
      { $limit: 5 },
    ]),
    PersonalGoal.find({ spaceId: space._id, status: 'active' }).lean(),
    PersonalObligation.find({
      spaceId: space._id,
      status: { $in: ['upcoming', 'due_soon', 'overdue'] },
      dueDate: { $gte: now },
    }).sort({ dueDate: 1 }).lean(),
    PersonalDebt.find({ spaceId: space._id, status: 'active' }).lean(),
  ]);

  const sumBy = (agg, t) => toNum(agg.find((a) => a._id === t)?.total);
  const mIncome = sumBy(thisMonth, 'income');
  const mExpense = sumBy(thisMonth, 'expense');
  const lmIncome = sumBy(lastMonth, 'income');
  const lmExpense = sumBy(lastMonth, 'expense');

  const insights = [];
  const monthNet = mIncome - mExpense;

  // 1. Savings rate
  if (mIncome > 0) {
    const rate = Math.round((monthNet / mIncome) * 100);
    insights.push({
      id: 'savings_rate', tone: rate >= 20 ? 'good' : rate >= 0 ? 'warn' : 'bad',
      title: `You're keeping ${rate}% of this month's income`,
      detail: rate >= 20
        ? 'A healthy savings rate. Keep it up.'
        : rate >= 0
          ? 'Positive but thin — look at your top expense categories below.'
          : 'Spending exceeds income this month. Review upcoming bills before adding new spending.',
      metric: { label: 'Savings rate', value: `${rate}%` },
    });
  } else {
    insights.push({
      id: 'no_income', tone: 'warn',
      title: 'No income recorded this month',
      detail: 'Record your income as it arrives — even small amounts — so available-to-spend stays accurate.',
    });
  }

  // 2. Month-over-month spending change (only when last month had data)
  if (lmExpense > 0 && mExpense > 0) {
    const change = Math.round(((mExpense - lmExpense) / lmExpense) * 100);
    if (Math.abs(change) >= 15) {
      insights.push({
        id: 'spend_trend', tone: change > 0 ? 'warn' : 'good',
        title: `Spending is ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% vs last month`,
        detail: change > 0
          ? 'Compare categories below to see where the increase came from.'
          : 'Nice — spending is trending down.',
        metric: { label: 'vs last month', value: `${change > 0 ? '+' : ''}${change}%` },
      });
    }
  }

  // 3. Obligation coverage — can recorded money cover what's due?
  const obligations30d = upcomingObs
    .filter((o) => new Date(o.dueDate) <= new Date(now.getTime() + 30 * 864e5))
    .reduce((s, o) => s + toNum(o.amount), 0);
  const allTimeNet = await PersonalEntry.aggregate([
    { $match: { spaceId: space._id } },
    { $group: { _id: '$entryType', total: { $sum: { $toDouble: '$amount' } } } },
  ]);
  const recordedNet = sumBy(allTimeNet, 'income') - sumBy(allTimeNet, 'expense');
  if (obligations30d > 0) {
    const coverage = recordedNet >= obligations30d;
    insights.push({
      id: 'obligation_coverage', tone: coverage ? 'good' : 'bad',
      title: coverage
        ? `Recorded funds cover your next 30 days of bills (${Math.round((obligations30d / Math.max(recordedNet, 1)) * 100)}%)`
        : `Recorded funds may not cover bills due in 30 days — short by ~${Math.round(obligations30d - recordedNet).toLocaleString()}`,
      detail: coverage
        ? 'Your recorded position covers upcoming obligations.'
        : 'Consider prioritizing income or trimming discretionary spending.',
      metric: { label: 'Due in 30 days', value: obligations30d.toLocaleString() },
    });
  }

  // 4. Goal forecast — linear projection at current savings velocity
  for (const g of goals.slice(0, 3)) {
    const remaining = toNum(g.targetAmount) - toNum(g.savedAmount);
    if (remaining <= 0) continue;
    // Velocity: goal-tagged income over the last 90 days.
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 864e5);
    const tagged = await PersonalEntry.aggregate([
      { $match: { spaceId: space._id, goalId: g._id, entryType: 'income', occurredAt: { $gte: ninetyDaysAgo } } },
      { $group: { _id: null, total: { $sum: { $toDouble: '$amount' } } } },
    ]);
    const monthlyRate = (toNum(tagged[0]?.total) / 3);
    if (monthlyRate > 0) {
      const monthsToGoal = Math.ceil(remaining / monthlyRate);
      const onTrack = !g.targetDate || new Date(g.targetDate) > new Date(now.getTime() + monthsToGoal * 30 * 864e5);
      insights.push({
        id: `goal_${g._id}`, tone: onTrack ? 'good' : 'warn',
        title: `"${g.name}": ~${monthsToGoal} month${monthsToGoal === 1 ? '' : 's'} away at current pace`,
        detail: onTrack
          ? `Saving ~${Math.round(monthlyRate).toLocaleString()}/month toward this goal.`
          : 'At the current pace you may miss the target date — consider increasing contributions.',
        metric: { label: 'Monthly pace', value: Math.round(monthlyRate).toLocaleString() },
      });
    }
  }

  // 5. Debt pressure
  const activeDebts = debts.filter((d) => d.status === 'active');
  const borrowedOutstanding = activeDebts.filter((d) => d.direction === 'borrowed').reduce((s, d) => s + toNum(d.outstanding), 0);
  if (borrowedOutstanding > 0 && mIncome > 0) {
    const monthsToClear = Math.ceil(borrowedOutstanding / Math.max(monthNet, 1));
    if (monthsToClear > 6) {
      insights.push({
        id: 'debt_pressure', tone: 'warn',
        title: `At current net savings, debts would take ~${monthsToClear} months to clear`,
        detail: 'Focus on high-interest or overdue debts first.',
        metric: { label: 'Borrowed outstanding', value: borrowedOutstanding.toLocaleString() },
      });
    }
  }

  // 6. Top expense category
  if (categories.length > 0) {
    const top = categories[0];
    const topTotal = toNum(top.total);
    insights.push({
      id: 'top_category', tone: 'info',
      title: `Top expense this month: ${top._id.replace(/_/g, ' ')}`,
      detail: `KES ${Math.round(topTotal).toLocaleString()} — ${mExpense > 0 ? Math.round((topTotal / mExpense) * 100) : 0}% of recorded spending.`,
      metric: { label: 'Amount', value: Math.round(topTotal).toLocaleString() },
    });
  }

  const toneOrder = { bad: 0, warn: 1, info: 2, good: 3 };
  insights.sort((a, b) => toneOrder[a.tone] - toneOrder[b.tone]);

  return {
    generatedAt: now,
    currency: space.settings.currency,
    insights,
    disclaimer: 'Insights are deterministic calculations from your recorded entries — not financial advice.',
  };
};
