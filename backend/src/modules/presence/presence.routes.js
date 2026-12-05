import express from "express";

import WorkspacePresence from "../../models/WorkspacePresence.js";
import User from "../../models/User.js";
import AppError from "../../utils/AppError.js";
import { protect } from "../../middleware/auth.middleware.js";
import { requireChamaMember } from "../../middleware/chama.middleware.js";

const router = express.Router();

// Presence windows — the web client polls every 15s and pings every 30s,
// so "online" needs to tolerate a couple of missed pings.
const ONLINE_WINDOW_MS = 90 * 1000;
const AWAY_WINDOW_MS = 15 * 60 * 1000;
const MAX_RESULTS = 500;

const presenceGuard = [protect, requireChamaMember];

// GET /api/v1/workspaces/:workspaceId/presence
// Returns [{ id, name, status }] for everyone seen in this workspace
// recently — id is the USER id (chat's direct-conversation lookup
// compares it against userId, not membershipId).
router.get("/:workspaceId/presence", ...presenceGuard, async (req, res, next) => {
  try {
    const since = new Date(Date.now() - AWAY_WINDOW_MS);
    const rows = await WorkspacePresence.find({
      workspace_id: req.params.workspaceId,
      last_seen_at: { $gte: since },
    })
      .sort({ last_seen_at: -1 })
      .limit(MAX_RESULTS)
      .lean();

    const users = await User.find({ _id: { $in: rows.map((r) => r.user_id) } })
      .select("name")
      .lean();
    const nameById = new Map(users.map((u) => [String(u._id), u.name]));

    const now = Date.now();
    const presence = rows.map((row) => {
      const age = now - new Date(row.last_seen_at).getTime();
      return {
        id: row.user_id,
        name: nameById.get(String(row.user_id)) || "Member",
        status: age <= ONLINE_WINDOW_MS ? "online" : "away",
        last_seen_at: row.last_seen_at,
      };
    });

    res.json({ success: true, data: { presence } });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/workspaces/:workspaceId/presence/ping
// "I'm here" heartbeat — upserts the caller's last_seen_at.
router.post("/:workspaceId/presence/ping", ...presenceGuard, async (req, res, next) => {
  try {
    if (!req.user?._id) throw new AppError("Authentication required", 401);
    await WorkspacePresence.findOneAndUpdate(
      { workspace_id: req.params.workspaceId, user_id: req.user._id },
      { $set: { last_seen_at: new Date() } },
      { upsert: true }
    );
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

export default router;
