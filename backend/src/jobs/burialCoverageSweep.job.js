import { chamasWithModule } from './moduleGate.js';
import ChamaMembership from '../models/ChamaMembership.js';
import { BurialChamaService } from '../modules/burialChama/index.js';

const DAY = 24 * 60 * 60 * 1000;
let timer = null;

// Daily reassessment of burial cover. getMemberCoverage recomputes and
// persists each member's status and emits BURIAL_COVERAGE_CHANGED when it
// transitions — this sweep makes sure waiting-period endings and arrears
// drift are caught even when the member never opens the app.
export async function runBurialCoverageSweep() {
  const chamas = await chamasWithModule('burial_welfare');
  const chamaIds = chamas.map((c) => c._id);
  if (!chamaIds.length) return;

  const memberships = await ChamaMembership.find({
    chama_id: { $in: chamaIds },
    status: 'active'
  }).select('_id').lean();

  for (const membership of memberships) {
    try {
      await BurialChamaService.getMemberCoverage(membership._id, { includeDependants: false });
    } catch (error) {
      // Missing profile or deleted membership — skip, don't kill the sweep.
      console.warn(`[burial-coverage-sweep] membership ${membership._id}: ${error.message}`);
    }
  }
}

export function startBurialCoverageSweepJob() {
  if (timer) return timer;
  runBurialCoverageSweep().catch((error) =>
    console.error('[burial-coverage-sweep] initial run failed', error)
  );
  timer = setInterval(() =>
    runBurialCoverageSweep().catch((error) =>
      console.error('[burial-coverage-sweep] run failed', error)
    ),
  DAY);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}
