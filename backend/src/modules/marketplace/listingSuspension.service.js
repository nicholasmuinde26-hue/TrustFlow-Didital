import Chama from '../../models/Chama.js';
import MarketplaceListing from '../../models/MarketplaceListing.js';
import { isModuleEnabled } from '../../constants/workspaceModules.constants.js';

/**
 * ============================================================================
 * LISTING SUSPENSION (module switch-off)
 * ============================================================================
 *
 * When a chama switches off `businesses` or `marketplace`, its marketplace
 * listings are flagged suspended_by_module - hidden from public queries but
 * never deleted or unpublished. Switching both modules back on restores
 * ONLY the listings carrying the flag, so anything a merchant unpublished
 * manually stays unpublished.
 *
 * Two triggers keep the flag honest:
 *   1. syncListingSuspensionForChama() - called by the module-change service
 *      right after a workspace module change commits.
 *   2. marketplaceSuspension.job.js - nightly sweep that recomputes every
 *      chama that owns listings, fixing any drift (missed hook, manual DB
 *      edit, failed write).
 * ============================================================================
 */

/** Both modules must be on for listings to be publicly visible. */
export const marketplaceModulesEnabled = (chama) =>
  isModuleEnabled(chama, 'businesses') && isModuleEnabled(chama, 'marketplace');

/**
 * Single-chama purchasability check for cart/checkout paths that already
 * know the owning chama (denormalized owner_chama_id). Unknown/deleted
 * chamas return true - a missing workspace must not brick commerce for
 * user-owned businesses, and orphaned listings are a data problem, not a
 * module problem.
 */
export async function marketplaceEnabledForChamaId(chamaId) {
  if (!chamaId) return true;
  const chama = await Chama.findById(chamaId).select('workspace_config chama_type').lean();
  if (!chama) return true;
  return marketplaceModulesEnabled(chama);
}

/**
 * Recompute suspended_by_module for every listing owned by one chama.
 * Idempotent - safe to call after every module change and from the sweep.
 */
export async function syncListingSuspensionForChama(chamaId) {
  const chama = await Chama.findById(chamaId).select('workspace_config chama_type').lean();
  if (!chama) return { suspended: 0, restored: 0 };

  if (!marketplaceModulesEnabled(chama)) {
    const result = await MarketplaceListing.updateMany(
      { owner_chama_id: chamaId, suspended_by_module: { $ne: true } },
      { $set: { suspended_by_module: true } }
    );
    return { suspended: result.modifiedCount || 0, restored: 0 };
  }

  const result = await MarketplaceListing.updateMany(
    { owner_chama_id: chamaId, suspended_by_module: true },
    { $set: { suspended_by_module: false } }
  );
  return { suspended: 0, restored: result.modifiedCount || 0 };
}

/**
 * Nightly reconciliation: every chama that owns at least one listing gets
 * its suspension state recomputed. Also repairs listings whose
 * owner_chama_id drifted (see backfillMarketplaceOwnership.js).
 */
export async function reconcileAllListingSuspension({ batchSize = 200 } = {}) {
  const ownerIds = await MarketplaceListing.distinct('owner_chama_id', { owner_chama_id: { $ne: null } });
  const summary = { chamas: ownerIds.length, suspended: 0, restored: 0, failed: 0 };

  for (let i = 0; i < ownerIds.length; i += batchSize) {
    const batch = ownerIds.slice(i, i + batchSize);
    for (const chamaId of batch) {
      try {
        const r = await syncListingSuspensionForChama(chamaId);
        summary.suspended += r.suspended;
        summary.restored += r.restored;
      } catch (error) {
        summary.failed += 1;
        console.error(`[listingSuspension] failed for chama ${chamaId}: ${error.message}`);
      }
    }
  }
  return summary;
}
