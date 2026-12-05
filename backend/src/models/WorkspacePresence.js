import mongoose from "mongoose";

// Lightweight "who's around" heartbeat for workspace presence. One doc
// per (workspace, user); ping upserts last_seen_at, the list endpoint
// derives online/away from its recency. Deliberately not tied to any
// membership collection — requireChamaMember already proved the caller
// belongs to the workspace before a ping is written.
const schema = new mongoose.Schema(
  {
    workspace_id: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    last_seen_at: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true }
);

schema.index({ workspace_id: 1, user_id: 1 }, { unique: true });
schema.index({ workspace_id: 1, last_seen_at: -1 });

export default mongoose.models.WorkspacePresence || mongoose.model("WorkspacePresence", schema);
