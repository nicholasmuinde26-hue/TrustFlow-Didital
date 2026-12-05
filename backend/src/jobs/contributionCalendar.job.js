import { runCalendarForChama } from '../modules/contributionPlan/index.js';
import { chamasWithModule } from './moduleGate.js';

let running = false;

async function execute() {
  if (running) return;
  running = true;
  try {
    // Only chamas with contributions enabled get calendar runs - a switched
    // off module must not keep generating obligations or notifications.
    const chamas = await chamasWithModule('contributions');
    for (const chama of chamas) {
      try {
        await runCalendarForChama({ chamaId: chama._id });
      } catch (err) {
        console.error(`[ContributionCalendarJob] Failed for chama ${chama._id}:`, err);
      }
    }
  } catch (error) {
    console.error('[ContributionCalendarJob] Error fetching chamas:', error);
  } finally {
    running = false;
  }
}

export const startContributionCalendarJob = () => {
  // Run on startup
  execute();
  // Then every hour (3600000ms)
  setInterval(execute, 3600000);
};
