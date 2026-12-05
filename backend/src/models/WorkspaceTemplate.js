import mongoose from 'mongoose';

/**
 * ============================================================================
 * WORKSPACE TEMPLATE
 * ============================================================================
 *
 * A per-(family, type) starting set of workspace modules, editable without a
 * deploy. Seeded from the code constants (ORGANIZATION_PRESET_BY_TYPE ->
 * WORKSPACE_PRESETS); the constants remain the fallback when this collection
 * is empty or unreachable.
 *
 * Workspaces COPY the template's modules into their own workspace_config at
 * creation - they never link to it, so editing a template never silently
 * changes existing chamas. Rolling a template change out to existing
 * workspaces goes through the bulk-apply flow in
 * modules/workspaces/workspaceTemplate.service.js, which reuses the module
 * change service's open-data checks and audit trail.
 * ============================================================================
 */

const workspaceTemplateSchema = new mongoose.Schema(
  {
    family: { type: String, required: true, trim: true }, // chama | sacco | cooperative
    type: { type: String, required: true, trim: true }, // e.g. merry_go_round, community_sacco
    modules: { type: [String], required: true, default: [] }, // enabled module keys
    preset: { type: String, default: 'custom' }, // preset the modules were derived from
    version: { type: Number, required: true, default: 1 }, // bumped whenever modules change
    updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

workspaceTemplateSchema.index({ family: 1, type: 1 }, { unique: true });

export default mongoose.model('WorkspaceTemplate', workspaceTemplateSchema);
