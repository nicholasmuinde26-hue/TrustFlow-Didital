/**
 * ============================================================================
 * PERSONAL REMINDERS JOB
 * ============================================================================
 * Hourly sweep over PersonalGoals that carry a challenge `plan`. For users
 * who opted in (PersonalSpace.settings.personalSmsReminders) and have a
 * reminderHour set, sends ONE SMS per plan period — near the period's due
 * date — nudging them to meet the amount and keep their streak alive.
 *
 * Mobile app users get the same nudges for free via local notifications
 * computed from GET /personal/goals/:id/schedule — this job is the SMS
 * channel for no-app / USSD users only, so it stays strictly opt-in.
 *
 * Non-custodial: the challenge is a record + reminder; we never hold funds.
 * ============================================================================
 */

import PersonalGoal from '../models/PersonalGoal.js';
import PersonalSpace from '../models/PersonalSpace.js';
import User from '../models/User.js';
import { computeGoalSchedule, localParts } from '../modules/personal/personal.service.js';
import { sweepIouReminders } from '../modules/personal/personal.ious.service.js';
import { sendSms, isSmsChannelConfigured } from '../services/notifications/sms.service.js';

const SWEEP_INTERVAL_MS = Number(process.env.PERSONAL_REMINDERS_INTERVAL_MS) || 60 * 60 * 1000; // hourly
const BATCH_SIZE = Number(process.env.PERSONAL_REMINDERS_BATCH_SIZE) || 100;
// Remind during the last N days of a period (due date included, grace aside).
const REMIND_WINDOW_MS = Number(process.env.PERSONAL_REMINDERS_WINDOW_MS) || 2 * 24 * 60 * 60 * 1000;

let sweepInProgress = false;

const fmtKes = (n) => `KES ${Math.round(Number(n) || 0).toLocaleString()}`;
const fmtDate = (d) => new Date(d).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });

const sweepPersonalReminders = async () => {
  if (sweepInProgress) return;
  sweepInProgress = true;
  try {
    if (!isSmsChannelConfigured()) return;

    const goals = await PersonalGoal.find({
      status: 'active',
      'plan.kind': { $exists: true, $ne: null },
    }).limit(BATCH_SIZE);
    if (goals.length === 0) return;

    const now = new Date();
    const spaces = await PersonalSpace.find({ _id: { $in: goals.map((g) => g.spaceId) } }).lean();
    const spaceById = new Map(spaces.map((s) => [String(s._id), s]));
    const userIds = [...new Set(goals.map((g) => String(g.userId)))];
    const users = await User.find({ _id: { $in: userIds } }).select('phone name').lean();
    const userById = new Map(users.map((u) => [String(u._id), u]));

    for (const goal of goals) {
      try {
        const space = spaceById.get(String(goal.spaceId));
        const settings = space?.settings || {};
        // SMS reminders are strictly opt-in — mobile users get local
        // notifications instead and never see an SMS charge.
        if (settings.personalSmsReminders !== true) continue;

        const tz = settings.timezone || 'Africa/Nairobi';
        const reminderHour = Number.isInteger(Number(settings.reminderHour)) ? Number(settings.reminderHour) : 9;
        if (localParts(now, tz).hour !== reminderHour) continue;

        const user = userById.get(String(goal.userId));
        if (!user?.phone) continue;

        const schedule = await computeGoalSchedule(goal, space, now);
        const current = schedule?.periods?.find((p) => p.current);
        if (!current || current.met) continue;

        const endsIn = new Date(current.end).getTime() - now.getTime();
        if (endsIn > REMIND_WINDOW_MS || endsIn < -((goal.plan?.graceDays || 0) * 864e5)) continue;
        if (current.key === goal.plan?.lastReminderPeriodKey) continue;

        const due = Math.max(0, current.required - current.actual);
        const msg = `ChamaManager My Money: "${goal.name}" — save ${fmtKes(due)} by ${fmtDate(current.end)} to keep your streak. Open the app or dial USSD to log it.`;
        await sendSms({ to: user.phone, message: msg });

        goal.plan.lastReminderPeriodKey = current.key;
        await goal.save();
      } catch (err) {
        console.error(`[personal-reminders] goal ${goal._id} failed:`, err.message);
      }
    }
  } catch (error) {
    console.error('[personal-reminders] Sweep failed:', error.message);
  } finally {
    sweepInProgress = false;
  }
};

// IOU due-date reminders ride the same hourly sweep — separate in-flight
// guard so a slow goal sweep can't starve debt reminders.
let iouSweepInProgress = false;
const sweepIous = async () => {
  if (iouSweepInProgress) return;
  iouSweepInProgress = true;
  try {
    await sweepIouReminders();
  } catch (error) {
    console.error('[personal-reminders] IOU sweep failed:', error.message);
  } finally {
    iouSweepInProgress = false;
  }
};

export const startPersonalRemindersJob = () => {
  console.log(`[personal-reminders] Personal reminders job started (every ${SWEEP_INTERVAL_MS / 1000}s)`);
  const run = () => { sweepPersonalReminders(); sweepIous(); };
  run(); // catch up on boot rather than waiting a full interval
  const timer = setInterval(run, SWEEP_INTERVAL_MS);
  timer.unref?.();
  return timer;
};
