import PersonalSpace from '../../models/PersonalSpace.js';
import PersonalGoal from '../../models/PersonalGoal.js';
import PersonalObligation from '../../models/PersonalObligation.js';
import PersonalDebt from '../../models/PersonalDebt.js';
import PersonalTrustScore from '../../models/PersonalTrustScore.js';
import PersonalNudgeState from '../../models/PersonalNudgeState.js';
import WorkspaceRequest from '../../models/WorkspaceRequest.js';
import { computeGoalSchedule, ensurePersonalSpace } from './personal.service.js';

// ========================================
// PERSONAL SUGGESTIONS — solo→group bridge
// ========================================
// GET /personal/suggestions computes at most ONE nudge from live signals:
// a savings streak, a solo challenge, repeated lending to the same
// circle, or a trust grade good enough to open doors. The solo user's
// personal records NEVER leave Personal Space — the nudge only points
// at the existing group flows (create/join/browse).
//
// Rules (per the bridge spec):
//   - never nudge while a bill is overdue
//   - at most one nudge per 7 days across all keys
//   - dismissals snooze a key for 30 days; clicks snooze for 14
//   - the funnel (shown → clicked → requested → approved) is tracked on
//     PersonalNudgeState + WorkspaceRequest so we can measure conversion
// ========================================

const WEEK_MS = 7 * 864e5;
const DISMISS_SNOOZE_MS = 30 * 864e5;
const CLICK_SNOOZE_MS = 14 * 864e5;
const STREAK_WEEKS_FOR_GROUP = 13; // ~3 months of met periods
const MIN_LENT_TO_SAME_CIRCLE = 2;
const TRUST_GRADES_THAT_HELP = new Set(['B', 'B+', 'A', 'A+', 'A++']);

const NUDGE_DEFS = {
  streak_3m: {
    priority: 1,
    title: 'Start a savings group with people you trust',
    body: 'You have kept a savings streak for about 3 months. A chama adds accountability — same discipline, shared pot.',
    ctaLabel: 'Start a chama',
    ctaRoute: '/chamas/new',
  },
  repeat_lending: {
    priority: 2,
    title: 'Run this as a group',
    body: 'You keep lending to the same circle. A chama or contribution group turns informal IOUs into a tracked record both sides see.',
    ctaLabel: 'Explore groups',
    ctaRoute: '/chamas/new',
  },
  solo_challenge: {
    priority: 3,
    title: 'Make this a group challenge',
    body: 'You are running a solo savings challenge. Invite friends to contribute on the same schedule — streaks are better together.',
    ctaLabel: 'Start a contribution group',
    ctaRoute: '/contribution-groups/new',
  },
  trust_grade: {
    priority: 4,
    title: 'Your score can help you join groups',
    body: 'Your Personal Trust Score is strong enough that some groups may fast-track members with verified history. Join with a code or browse public groups.',
    ctaLabel: 'Find a group',
    ctaRoute: '/chamas/join',
  },
};

const normCounterparty = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

/** All currently-eligible nudge keys for this user, best first. */
const candidateKeys = async (userId, space) => {
  const keys = [];

  const plannedGoals = await PersonalGoal.find({
    userId, status: 'active', 'plan.kind': { $exists: true, $ne: null },
  }).select('_id plan').lean();

  let hasStreak = false;
  let hasChallenge = plannedGoals.length > 0;
  for (const goal of plannedGoals) {
    const schedule = await computeGoalSchedule(goal, space).catch(() => null);
    if ((schedule?.summary?.currentStreak || 0) >= STREAK_WEEKS_FOR_GROUP) hasStreak = true;
  }
  if (hasStreak) keys.push('streak_3m');
  if (hasChallenge) keys.push('solo_challenge');

  // Repeated lending to the same counterparty (>= MIN_LENT_TO_SAME_CIRCLE).
  const lent = await PersonalDebt.find({ userId, direction: 'lent', status: 'active' })
    .select('counterparty').lean();
  const counts = new Map();
  for (const d of lent) {
    const k = normCounterparty(d.counterparty);
    if (k) counts.set(k, (counts.get(k) || 0) + 1);
  }
  if ([...counts.values()].some((n) => n >= MIN_LENT_TO_SAME_CIRCLE)) keys.push('repeat_lending');

  const trust = await PersonalTrustScore.findOne({ userId, status: 'ready' }).select('grade').lean();
  if (trust?.grade && TRUST_GRADES_THAT_HELP.has(trust.grade)) keys.push('trust_grade');

  return keys.sort((a, b) => NUDGE_DEFS[a].priority - NUDGE_DEFS[b].priority);
};

const stateMap = async (userId) => {
  const rows = await PersonalNudgeState.find({ userId }).lean();
  return new Map(rows.map((r) => [r.key, r]));
};

const isSuppressed = (state, now) => {
  if (!state) return false;
  if (state.snoozeUntil && new Date(state.snoozeUntil) > now) return true;
  if (state.dismissedAt && !state.snoozeUntil) return true;
  return false;
};

/** Latest WorkspaceRequest for funnel reporting. */
const latestRequest = async (userId) =>
  WorkspaceRequest.findOne({ requestedBy: userId }).sort({ createdAt: -1 }).select('status requestNumber entityType createdAt').lean();

export const getSuggestions = async (userId) => {
  const space = await ensurePersonalSpace(userId);
  const now = new Date();

  // Never nudge during money stress — an overdue bill always wins.
  const overdue = await PersonalObligation.countDocuments({ userId, status: 'overdue' });
  if (overdue > 0) {
    return { nudges: [], suppressed: 'overdue_bill', funnel: await funnelFor(userId, null) };
  }

  // One nudge per week, measured from the last time ANY nudge was shown.
  const states = await stateMap(userId);
  const lastShown = [...states.values()]
    .map((s) => s.shownAt && new Date(s.shownAt).getTime())
    .filter(Boolean)
    .sort((a, b) => b - a)[0];
  if (lastShown && now.getTime() - lastShown < WEEK_MS) {
    return { nudges: [], suppressed: 'weekly_cap', funnel: await funnelFor(userId, null) };
  }

  const candidates = await candidateKeys(userId, space);
  const eligible = candidates.find((key) => !isSuppressed(states.get(key), now));
  if (!eligible) return { nudges: [], funnel: await funnelFor(userId, null) };

  const def = NUDGE_DEFS[eligible];
  const nudge = { key: eligible, ...def };

  // Record the impression (shownAt) — the funnel's top step.
  await PersonalNudgeState.findOneAndUpdate(
    { userId, key: eligible },
    { $set: { shownAt: now }, $setOnInsert: { userId, key: eligible } },
    { upsert: true }
  );

  return { nudges: [nudge], funnel: await funnelFor(userId, eligible) };
};

const funnelFor = async (userId, shownKey) => {
  const request = await latestRequest(userId);
  let stage = 'active';
  if (request?.status === 'APPROVED') stage = 'approved';
  else if (request && ['PENDING', 'UNDER_REVIEW'].includes(request.status)) stage = 'workspace_requested';
  else if (shownKey) {
    const state = await PersonalNudgeState.findOne({ userId, key: shownKey }).lean();
    if (state?.clickedAt) stage = 'clicked';
    else stage = 'shown';
  }
  return {
    stage,
    request: request ? { status: request.status, entityType: request.entityType, requestNumber: request.requestNumber } : null,
  };
};

export const clickSuggestion = async (userId, key) => {
  if (!NUDGE_DEFS[key]) throw new Error('Unknown nudge');
  const now = new Date();
  const doc = await PersonalNudgeState.findOneAndUpdate(
    { userId, key },
    {
      $set: { clickedAt: now, snoozeUntil: new Date(now.getTime() + CLICK_SNOOZE_MS) },
      $setOnInsert: { userId, key, shownAt: now },
    },
    { upsert: true, new: true }
  );
  return { key, clickedAt: doc.clickedAt, cta: NUDGE_DEFS[key] };
};

export const dismissSuggestion = async (userId, key) => {
  if (!NUDGE_DEFS[key]) throw new Error('Unknown nudge');
  const now = new Date();
  await PersonalNudgeState.findOneAndUpdate(
    { userId, key },
    {
      $set: { dismissedAt: now, snoozeUntil: new Date(now.getTime() + DISMISS_SNOOZE_MS) },
      $setOnInsert: { userId, key },
    },
    { upsert: true }
  );
  return { dismissed: true, snoozeDays: 30 };
};
