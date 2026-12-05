import { isModuleEnabled } from '../constants/workspaceModules.constants.js';
import Chama from '../models/Chama.js';

/**
 * Module gate for background jobs.
 *
 * A switched-off module must not keep working behind the scenes: hiding a
 * feature in the UI while a job still runs rounds, opens report periods or
 * sends notifications would leak it. Jobs that only reconcile money already
 * in flight (payment intents, disbursement status checks, ledger integrity)
 * deliberately do NOT use this - those must keep running so real money is
 * never stranded by a module switch.
 */

/** Chama docs (lean) that have `moduleKey` enabled. */
export async function chamasWithModule(moduleKey, query = { status: 'active' }) {
  const chamas = await Chama.find(query)
    .select('_id chama_type workspace_config status')
    .lean();
  return chamas.filter((chama) => isModuleEnabled(chama, moduleKey));
}

/** String-id set for cheap per-document membership checks in a sweep. */
export async function enabledChamaIdSet(moduleKey, query = { status: 'active' }) {
  const chamas = await chamasWithModule(moduleKey, query);
  return new Set(chamas.map((chama) => String(chama._id)));
}

/** In-memory filter for jobs/services that already hold chama docs. */
export const filterByModule = (moduleKey, chamas) =>
  (chamas || []).filter((chama) => isModuleEnabled(chama, moduleKey));
