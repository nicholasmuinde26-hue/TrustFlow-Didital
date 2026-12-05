import AppError from '../../utils/AppError.js';
import { effectiveLevel, LEVELS, levelLabel, getMyVerification } from './verification.service.js';

// ========================================
// REQUIRE VERIFICATION(level)
// ========================================
//
// Step-up gate: returns 403 VERIFICATION_REQUIRED with enough detail
// for the client to render a friendly "to do X we need Y" sheet instead
// of a dead-end error.
//
//   router.post('/payouts',
//     requireVerification(4, { chamaIdParam: 'chamaId' }), handler)
//
// minLevel: 0-4 (or 'L0'-'L4'). chamaIdParam names the route param (or
// query/body key fallback) holding the workspace id so workspace-scoped
// vouches (L2) count. Without a workspace, only the global level applies.
// ========================================

const parseLevel = (input) => {
  if (input === undefined || input === null || input === '') return null;
  const n = Number(String(input).replace(/^L/i, ''));
  return Number.isInteger(n) && n >= 0 && n <= 4 ? n : null;
};

export const requireVerification = (minLevel, { chamaIdParam = null } = {}) => {
  const required = parseLevel(minLevel);
  if (required === null) {
    throw new Error(`requireVerification: invalid level "${minLevel}"`);
  }

  return async (req, res, next) => {
    try {
      const userId = req.user?._id;
      if (!userId) {
        return res.status(401).json({ success: false, code: 'TOKEN_MISSING', message: 'Authentication required' });
      }

      let chamaId = null;
      if (chamaIdParam) {
        chamaId =
          req.params?.[chamaIdParam] ||
          req.query?.[chamaIdParam] ||
          req.body?.[chamaIdParam] ||
          null;
      }

      const have = await effectiveLevel(userId, chamaId);
      if (have >= required) return next();

      const err = new AppError(
        `This action needs ${LEVELS[required].label} (${LEVELS[required].key}). Your current level is ${levelLabel(have)}.`,
        403
      );
      err.code = 'VERIFICATION_REQUIRED';
      err.requiredLevel = LEVELS[required].key;
      err.currentLevel = LEVELS[have].key;

      // Attach next steps so the client can render the unlock sheet
      // without a second round-trip.
      try {
        const view = await getMyVerification(userId, { chamaId });
        err.nextSteps = view.nextSteps;
      } catch {
        // best-effort — the 403 still stands without it
      }

      return next(err);
    } catch (error) {
      return next(error);
    }
  };
};
