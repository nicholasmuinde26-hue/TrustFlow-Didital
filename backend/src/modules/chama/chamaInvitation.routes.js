import express from "express";
import { protect } from "../../middleware/auth.middleware.js";
import { acceptInvite, previewInvite, getMyPendingRequests, getMyInvitations, respondToInvitation } from "./chamaOperations.service.js";
const router = express.Router();

// ========================================
// GET /api/v1/chama-invitations/mine/pending
// ========================================
//
// Two path segments ("mine/pending"), so it can't collide with the
// single-segment "/:token" route below regardless of declaration
// order — kept first here for readability.
//
// Requires auth: lets a user who requested to join a Chama check
// whether they're still waiting on Treasurer/Chairperson approval.
//
// ========================================

router.get("/mine/pending", protect, async (req, res, next) => {
  try {
    const requests = await getMyPendingRequests(req.user._id);
    res.json({ success: true, data: { requests } });
  } catch (error) {
    next(error);
  }
});

// ========================================
// GET /api/v1/chama-invitations/mine/invitations
// GET /api/v1/chama-invitations
// ========================================
//
// Phone-bound invite links addressed to the current user's account
// phone — the Chama-side counterpart of
// GET /contribution-groups/invitations. "pending" (default) returns
// only links still usable; ?status=all includes history. Declared
// before /:token so "mine" is never read as a token.
//
// ========================================

const myInvitationsHandler = async (req, res, next) => {
  try {
    const result = await getMyInvitations(req.user._id, { status: req.query.status });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

router.get("/mine/invitations", protect, myInvitationsHandler);
router.get("/", protect, myInvitationsHandler);

// ========================================
// PATCH /api/v1/chama-invitations/:invitationId/respond
// ========================================
//
// Accept/decline a phone-bound invite listed under /mine/invitations.
// Two-segment path — can't collide with /:token.
//
// ========================================

router.patch("/:invitationId/respond", protect, async (req, res, next) => {
  try {
    const result = await respondToInvitation(req.params.invitationId, req.user._id, req.body?.action);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

// ========================================
// GET /api/v1/chama-invitations/:token
// ========================================
//
// PUBLIC — deliberately no `protect` middleware. This is what the
// join-link landing page calls BEFORE the visitor has logged in, so
// it can show "You've been invited to join <Chama name>" and decide
// whether to offer "Create Account" or "Log In".
//
// ========================================

router.get("/:token", async (req, res, next) => {
  try {
    const preview = await previewInvite(req.params.token);
    res.json({ success: true, data: preview });
  } catch (error) {
    next(error);
  }
});

// ========================================
// POST /api/v1/chama-invitations/:token/accept
// ========================================
//
// Requires auth. Creates a PENDING ChamaMembership (a join request) —
// it does not grant membership immediately. See acceptInvite() in
// chamaOperations.service.js for why.
//
// ========================================

router.post("/:token/accept", protect, async (req, res, next) => {
  try {
    const membership = await acceptInvite(req.params.token, req.user._id);
    res.status(201).json({ success: true, data: { membership } });
  } catch (error) {
    next(error);
  }
});

export default router;
