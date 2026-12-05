import { getNotifications } from '../../realtime/pushNotifications';
import type { GoalSchedule } from './types';

/**
 * Local challenge reminders — scheduled on-device from the goal's server
 * schedule, so they cost nothing and work offline. One notification per
 * plan period, fired at 08:00 local on the period's due date.
 *
 * No-op when the binary lacks the notifications native module (Expo Go).
 */

const PREFIX = 'personal-goal-';

const goalPrefix = (goalId: string) => `${PREFIX}${goalId}-`;

async function cancelGoalNotifications(N: NonNullable<ReturnType<typeof getNotifications>>, goalId: string) {
  const prefix = goalPrefix(goalId);
  const scheduled = await N.getAllScheduledNotificationsAsync().catch(() => [] as any[]);
  await Promise.all(
    scheduled
      .filter((s: any) => typeof s.identifier === 'string' && s.identifier.startsWith(prefix))
      .map((s: any) => N.cancelScheduledNotificationAsync(s.identifier).catch(() => {})),
  );
}

/**
 * Re-sync local reminders for one goal: drop stale period notifications and
 * schedule the current period's due-date nudge. Call after the schedule
 * query resolves (or after creating a planned goal).
 */
export async function syncGoalReminder(goalId: string, schedule: GoalSchedule | null | undefined) {
  const N = getNotifications();
  if (!N) return;
  await cancelGoalNotifications(N, goalId);
  if (!schedule?.plan) return;

  const current = schedule.periods.find((p) => p.current);
  if (!current || current.met) return;

  // Fire at 08:00 local on the due date; if that's already past, the period
  // is effectively over — don't fire a stale reminder.
  const fireAt = new Date(current.end);
  fireAt.setHours(8, 0, 0, 0);
  if (fireAt.getTime() <= Date.now()) return;

  const remaining = Math.max(0, current.required - current.actual);
  if (remaining <= 0) return;

  const goalName = schedule.goal?.name || 'your goal';
  const kes = (n: number) => `KES ${Math.round(n).toLocaleString()}`;
  const due = new Date(current.end).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  await N.scheduleNotificationAsync({
    identifier: `${goalPrefix(goalId)}${current.key}`,
    content: {
      title: 'Savings challenge due',
      body: `${goalName}: ${kes(remaining)} to go by ${due} to keep your streak.`,
      sound: 'default',
    },
    trigger: {
      type: N.SchedulableTriggerInputTypes.DATE,
      date: fireAt,
      channelId: 'default',
    },
  }).catch(() => {});
}
