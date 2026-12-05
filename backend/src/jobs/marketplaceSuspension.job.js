/**
 * ============================================================================
 * MARKETPLACE SUSPENSION RECONCILIATION JOB
 * ============================================================================
 *
 * Nightly sweep that recomputes `suspended_by_module` on every marketplace
 * listing from its owning chama's current workspace modules. The
 * module-change service already syncs suspension at commit time; this job
 * is the drift repair for anything that slipped through (failed write,
 * manual DB edit, missed hook).
 * ============================================================================
 */

import { reconcileAllListingSuspension } from '../modules/marketplace/listingSuspension.service.js';

const INTERVAL_MS = 24 * 60 * 60 * 1000; // nightly

export function startMarketplaceSuspensionJob() {
  const run = async () => {
    try {
      const summary = await reconcileAllListingSuspension();
      if (summary.suspended || summary.restored || summary.failed) {
        console.log(
          `[MarketplaceSuspension] ${summary.chamas} chama(s) checked: ` +
          `${summary.suspended} suspended, ${summary.restored} restored, ${summary.failed} failed`
        );
      }
    } catch (error) {
      console.error('[MarketplaceSuspension] sweep failed:', error.message);
    }
  };

  // First run shortly after boot so a restart doesn't leave drift for a day.
  const bootTimer = setTimeout(run, 60 * 1000);
  bootTimer.unref?.();
  const interval = setInterval(run, INTERVAL_MS);
  interval.unref?.();
  return { stop: () => { clearTimeout(bootTimer); clearInterval(interval); } };
}
