import mongoose from 'mongoose';

import Chama from '../models/Chama.js';
import Business from '../models/Business.js';
import Committee from '../models/Committee.js';
import ChamaMembership from '../models/ChamaMembership.js';
import ContributionPlan from '../models/ContributionPlan.js';
import AppError from '../utils/AppError.js';
import { isModuleEnabled, WORKSPACE_MODULES } from '../constants/workspaceModules.constants.js';
import { isBillingEnforced } from '../constants/billing.constants.js';
import { checkBillingAccess } from '../modules/billing/index.js';

const isChamaDocument = (chama) => chama?.constructor?.modelName === 'Chama';

/**
 * requireModule('loans')
 *
 * Blocks a request when the chama behind it has switched that module off.
 * The error carries `code: 'MODULE_DISABLED'` (the error handler forwards
 * string codes) so the frontend can tell it apart from a permission error.
 *
 * Two ways it finds the chama:
 *
 *   1. req.chama - set by requireChamaMember. Mount this directly after it and
 *      the check costs no extra query:
 *
 *        router.use('/:chamaId/loans', requireChamaMember, requireModule('loans'));
 *
 *   2. By id - for the shared workspace routers (polls, announcements,
 *      meetings, chat) that serve chamas, contribution groups AND businesses
 *      and never load req.chama. It reads :workspaceId / :chamaId / :id and
 *      does one small lean query. If the id is not a Chama (a contribution
 *      group or business) the request passes straight through.
 *
 * Other notes
 *   - Platform admins (req.membership.isSystemAdmin) pass through so support
 *     can still inspect data a chama has since switched off.
 *   - Switching a module off hides and blocks it; it never deletes data.
 *     Switching it back on restores everything.
 */
export const requireModule = (moduleKey) => {
  if (!WORKSPACE_MODULES[moduleKey]) {
    // Fail loudly at startup if a route is wired to a typo'd key.
    throw new Error(`requireModule: unknown workspace module "${moduleKey}"`);
  }

  const middleware = async (req, _res, next) => {
    try {
      if (req.membership?.isSystemAdmin) return next();

      let chama = isChamaDocument(req.chama) ? req.chama : null;

      if (!chama) {
        const id = req.params?.chamaId || req.params?.workspaceId || req.params?.id;
        if (!id || !mongoose.Types.ObjectId.isValid(id)) return next();
        chama = await Chama.findById(id).select('chama_type workspace_config').lean();
        if (!chama) return next(); // not a chama: nothing to configure
      }

      return applyModuleCheck(req, chama, moduleKey, next);
    } catch (error) {
      return next(error);
    }
  };

  // Tag for the route-guard CI test (tests/moduleRouteGuards.test.js): it
  // walks the Express router stack and fails any chama-scoped route that has
  // no tagged module guard in its middleware chain.
  middleware.moduleKey = moduleKey;
  return middleware;
};

/**
 * Shared tail of every module guard once the chama document is known:
 * the enabled-module check, then the plan/billing check for writes.
 */
const applyModuleCheck = async (req, chama, moduleKey, next) => {
  try {
    if (!isModuleEnabled(chama, moduleKey)) {
      const error = new AppError(
        `${WORKSPACE_MODULES[moduleKey].label} is not enabled for this chama`,
        403
      );
      error.code = 'MODULE_DISABLED';
      error.module = moduleKey;
      return next(error);
    }

    // Platform subscription: a module outside the chama's plan, or a lapsed
    // subscription, blocks WRITES only. Reads always pass so records and
    // money history are never held hostage. Off unless BILLING_ENFORCEMENT=on.
    if (isBillingEnforced()) {
      const verdict = await checkBillingAccess({
        chamaId: chama._id,
        method: req.method,
        url: req.originalUrl,
        moduleKey,
      });
      if (verdict) {
        const error = new AppError(verdict.message, verdict.status);
        error.code = verdict.code;
        error.module = moduleKey;
        return next(error);
      }
    }

    return next();
  } catch (error) {
    return next(error);
  }
};

/**
 * Module guard for routers whose id param is NOT the chama id but points at
 * a resource owned by one (a business, committee, plan, membership). The
 * resolver maps req.params -> chama id; anything it cannot resolve (missing
 * param, non-chama owner, unknown document) passes through untouched, so
 * user-owned businesses and contribution groups are never blocked.
 *
 *   router.use('/:businessId', requireModuleForBusiness('businesses'));
 */
const guardByResolver = (moduleKey, resolveChamaId) => {
  const middleware = async (req, _res, next) => {
    try {
      if (req.membership?.isSystemAdmin) return next();

      const chamaId = await resolveChamaId(req);
      if (!chamaId || !mongoose.Types.ObjectId.isValid(chamaId)) return next();

      const chama = await Chama.findById(chamaId).select('chama_type workspace_config').lean();
      if (!chama) return next();

      return applyModuleCheck(req, chama, moduleKey, next);
    } catch (error) {
      return next(error);
    }
  };
  middleware.moduleKey = moduleKey;
  return middleware;
};

const validId = (value) => value && mongoose.Types.ObjectId.isValid(value);

/** :businessId -> owning chama. owner_chama_id is denormalized on Business;
 *  the owner_type/owner_id fallback covers rows written before the
 *  ownership backfill ran. */
export const requireModuleForBusiness = (moduleKey) => guardByResolver(moduleKey, async (req) => {
  const id = req.params?.businessId;
  if (!validId(id)) return null;
  const business = await Business.findById(id).select('owner_chama_id owner_type owner_id').lean();
  return business?.owner_chama_id || (business?.owner_type === 'chama' ? business.owner_id : null);
});

/** :committeeId -> committee.chama_id. */
export const requireModuleForCommittee = (moduleKey) => guardByResolver(moduleKey, async (req) => {
  const id = req.params?.committeeId || req.params?.id;
  if (!validId(id)) return null;
  const committee = await Committee.findById(id).select('chama_id').lean();
  return committee?.chama_id || null;
});

/** :membershipId -> ChamaMembership.chama_id (committee member routes). */
export const requireModuleForMembership = (moduleKey) => guardByResolver(moduleKey, async (req) => {
  const id = req.params?.membershipId || req.params?.id;
  if (!validId(id)) return null;
  const membership = await ChamaMembership.findById(id).select('chama_id').lean();
  return membership?.chama_id || null;
});

/** :planId -> owning chama (ContributionPlan.owner_type 'Chama' + owner_id). */
export const requireModuleForPlan = (moduleKey) => guardByResolver(moduleKey, async (req) => {
  const id = req.params?.planId;
  if (!validId(id)) return null;
  const plan = await ContributionPlan.findById(id).select('owner_type owner_id').lean();
  return plan?.owner_type === 'Chama' ? plan.owner_id : null;
});

export default requireModule;
