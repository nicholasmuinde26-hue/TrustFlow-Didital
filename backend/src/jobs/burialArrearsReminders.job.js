import { chamasWithModule } from './moduleGate.js';
import { BurialChamaService } from '../modules/burialChama/index.js';

const DAY = 24 * 60 * 60 * 1000;
let timer = null;
let running = false;

// Daily sweep: reminds every burial-chama member with overdue contribution
// obligations. The service dedupes to once per member per calendar month via
// each obligation's reminder_log, so a daily run is safe — each member is
// nudged at most once a month, on the first sweep day they're overdue.
export async function runBurialArrearsReminders() {
  if (running) return;
  running = true;
  try {
    const chamas = await chamasWithModule('burial_welfare');
    for (const chama of chamas) {
      try {
        await BurialChamaService.dispatchArrearsReminders(chama._id, null);
      } catch (error) {
        // Missing profile or data issue — skip this chama, don't kill the sweep.
        console.warn(`[burial-arrears-reminders] chama ${chama._id}: ${error.message}`);
      }
    }
  } finally {
    running = false;
  }
}

export function startBurialArrearsRemindersJob() {
  if (timer) return timer;
  runBurialArrearsReminders().catch((error) =>
    console.error('[burial-arrears-reminders] initial run failed', error)
  );
  timer = setInterval(() =>
    runBurialArrearsReminders().catch((error) =>
      console.error('[burial-arrears-reminders] run failed', error)
    ),
  DAY);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}
