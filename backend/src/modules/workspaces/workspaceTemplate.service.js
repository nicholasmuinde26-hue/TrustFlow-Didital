import WorkspaceTemplate from '../../models/WorkspaceTemplate.js';
import Chama from '../../models/Chama.js';
import AuditLog from '../../models/AuditLog.js';
import {
  ORGANIZATION_TYPES,
  ORGANIZATION_FAMILIES,
  getOrganizationPresetKey,
  getDefaultTerminology,
  isOrganizationTypeValid,
} from '../../constants/organizationTypes.constants.js';
import {
  WORKSPACE_PRESETS,
  PRESET_KEYS,
  buildWorkspaceConfig,
  getEnabledModules,
  validateModuleSelection,
  sanitizeModuleLabels,
} from '../../constants/workspaceModules.constants.js';
import {
  getBlockedModules,
  broadcastWorkspaceModulesChanged,
  presetFor,
  AUDIT_RESOURCE_TYPE,
} from './workspacemodulechange.service.js';
import { createAuditLog } from '../../services/audit.service.js';
import { syncListingSuspensionForChama } from '../marketplace/listingSuspension.service.js';
import { AUDIT_ACTIONS } from '../../constants/audit.constants.js';
import AppError from '../../utils/AppError.js';

/**
 * ============================================================================
 * WORKSPACE TEMPLATES
 * ============================================================================
 *
 * Templates are the database layer between the code catalog and each
 * workspace's own workspace_config:
 *
 *   Catalog (code) -> WorkspaceTemplate (db, per family+type)
 *                   -> workspace_config (copied at creation, never linked)
 *
 * The code constants stay the fallback: when the collection is empty or
 * unreachable, resolution returns the preset-derived module set exactly as
 * before, so workspace creation never depends on the database being seeded.
 *
 * Editing a template does NOT touch existing workspaces. Rolling a change
 * out is an explicit bulk-apply that goes through the same open-data checks
 * and audit trail as a single workspace module change.
 * ============================================================================
 */

// Every (family, type) pair the platform knows about, with the preset the
// code constants currently map it to. This is the seed source AND the
// fallback source - both come from the same place so they can never drift.
export function templateSpecsFromConstants() {
  const specs = [];
  for (const family of ORGANIZATION_FAMILIES) {
    for (const type of ORGANIZATION_TYPES[family.key] || []) {
      const preset = getOrganizationPresetKey(family.key, type.key);
      const modules = WORKSPACE_PRESETS[preset]?.modules;
      if (!Array.isArray(modules)) continue;
      specs.push({ family: family.key, type: type.key, preset, modules: [...modules] });
    }
  }
  return specs;
}

const sameModules = (a, b) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && [...a].sort().join() === [...b].sort().join();

/**
 * Upsert every (family, type) template from the code constants. Additive:
 * creates missing rows, updates modules/preset when they changed (bumping
 * `version` so bulk-apply can tell workspaces are behind), and leaves
 * untouched rows alone. Safe to run on every boot or on demand.
 */
export async function seedTemplates({ adminUserId = null } = {}) {
  const specs = templateSpecsFromConstants();
  const result = { created: 0, updated: 0, unchanged: 0, version: null };

  for (const spec of specs) {
    const validation = validateModuleSelection(spec.modules);
    if (!validation.ok) {
      // A bad constant preset must not break seeding for the others.
      result.unchanged += 1;
      continue;
    }

    const existing = await WorkspaceTemplate.findOne({ family: spec.family, type: spec.type });
    if (!existing) {
      await WorkspaceTemplate.create({
        family: spec.family,
        type: spec.type,
        modules: validation.enabled,
        preset: spec.preset,
        version: 1,
        updated_by: adminUserId,
      });
      result.created += 1;
      continue;
    }

    const changed = !sameModules(existing.modules, validation.enabled) || existing.preset !== spec.preset;
    if (changed) {
      existing.modules = validation.enabled;
      existing.preset = spec.preset;
      existing.version = (existing.version || 1) + 1;
      existing.updated_by = adminUserId;
      await existing.save();
      result.updated += 1;
    } else {
      result.unchanged += 1;
    }
  }

  const newest = await WorkspaceTemplate.findOne().sort({ version: -1 }).select('version').lean();
  result.version = newest?.version ?? null;
  return result;
}

/** The stored template for a family+type, or null when none exists. */
export async function getTemplate(family, type) {
  return WorkspaceTemplate.findOne({ family, type }).lean();
}

/**
 * Resolve the module set a NEW workspace of this family+type should start
 * with. Database template wins; the code constants are the fallback when
 * the collection is empty or the read fails. Never throws for a missing
 * template - callers get `null` only for an unknown family/type.
 */
export async function resolveTemplateModules(family, type) {
  try {
    const doc = await getTemplate(family, type);
    if (doc) {
      return {
        modules: doc.modules,
        preset: doc.preset,
        version: doc.version,
        source: 'db',
        templateId: doc._id,
      };
    }
  } catch {
    // Collection unreachable - fall through to constants.
  }

  const preset = getOrganizationPresetKey(family, type);
  const modules = WORKSPACE_PRESETS[preset]?.modules;
  if (!Array.isArray(modules)) return null;
  return { modules: [...modules], preset, version: null, source: 'constants', templateId: null };
}

/**
 * Build a workspace_config for a new workspace from its template. Returns
 * null when the family/type has no module set at all (caller falls back to
 * its legacy logic).
 */
export async function buildConfigFromTemplate({
  family,
  type,
  terminology = null,
  configuredBy = null,
} = {}) {
  const resolved = await resolveTemplateModules(family, type);
  if (!resolved) return null;

  const validation = validateModuleSelection(resolved.modules);
  if (!validation.ok) {
    // A corrupt template must not brick workspace creation - fall back to
    // the constants for the same family/type.
    const preset = getOrganizationPresetKey(family, type);
    const fallback = WORKSPACE_PRESETS[preset]?.modules;
    if (!Array.isArray(fallback)) return null;
    const config = buildWorkspaceConfig({
      preset,
      enabled: fallback,
      terminology: terminology || getDefaultTerminology(family),
      configuredBy,
      templateVersion: null,
    });
    return { config, modules: fallback, chamaType: fallback.includes('burial_welfare') ? 'burial' : 'standard', source: 'constants-fallback' };
  }

  const config = buildWorkspaceConfig({
    preset: PRESET_KEYS.includes(resolved.preset) ? resolved.preset : 'custom',
    enabled: validation.enabled,
    terminology: terminology || getDefaultTerminology(family),
    configuredBy,
    templateVersion: resolved.version,
  });
  return {
    config,
    modules: validation.enabled,
    chamaType: validation.enabled.includes('burial_welfare') ? 'burial' : 'standard',
    source: resolved.source,
    templateVersion: resolved.version,
  };
}

// ---------------------------------------------------------------------------
// BULK APPLY
// ---------------------------------------------------------------------------

const diffFor = (current, target) => ({
  enable: target.filter((key) => !current.includes(key)),
  disable: current.filter((key) => !target.includes(key)),
});

const candidateQuery = ({ family, type, status = 'active' } = {}) => {
  const query = {};
  if (status) query.status = status;
  if (family) query.organization_family = family;
  if (type) query.organization_type = type;
  return query;
};

/**
 * Per-workspace diff for a template roll-out. Read-only - this is the
 * dry-run preview. Each entry reports what WOULD change and any blocker
 * that would refuse it.
 */
export async function previewTemplateApply({ family = null, type = null, status = 'active' } = {}) {
  const chamas = await Chama.find(candidateQuery({ family, type, status }))
    .select('_id name chama_type organization_family organization_type workspace_config')
    .lean();

  const results = [];
  for (const chama of chamas) {
    const fam = chama.organization_family || 'chama';
    const typ = chama.organization_type || 'custom';
    const template = await getTemplate(fam, typ);
    if (!template) {
      results.push({ chama_id: chama._id, name: chama.name, status: 'no_template', family: fam, type: typ });
      continue;
    }
    if (chama.workspace_config?.template_version === template.version) {
      results.push({
        chama_id: chama._id, name: chama.name, status: 'up_to_date',
        family: fam, type: typ, template_version: template.version,
      });
      continue;
    }

    const current = getEnabledModules(chama);
    const target = [...new Set([...current, ...template.modules])]; // additive only in preview
    const validation = validateModuleSelection(target);
    if (!validation.ok) {
      results.push({
        chama_id: chama._id, name: chama.name, status: 'invalid',
        family: fam, type: typ, errors: validation.errors,
      });
      continue;
    }

    const { enable, disable } = diffFor(current, validation.enabled);
    const blocked = disable.length ? await getBlockedModules(chama, disable) : {};
    results.push({
      chama_id: chama._id,
      name: chama.name,
      status: 'pending',
      family: fam,
      type: typ,
      template_version: template.version,
      enable,
      disable,
      blocked: Object.keys(blocked),
    });
  }
  return results;
}

/**
 * Apply a template to existing workspaces.
 *
 * - dryRun (default true): returns the per-chama preview, writes nothing.
 * - Additive by default: modules are only ever switched ON. Switching
 *   modules off requires allowRemovals: true AND a secondApproverId (the
 *   second approver is recorded in every audit entry).
 * - Processes chamas sequentially in batches of `batchSize`.
 * - Each applied chama gets an audit log containing its previous
 *   workspace_config (for rollback) and its new template_version stamp.
 * - Chamas already at this template version are skipped, so re-runs are
 *   idempotent.
 */
export async function applyTemplateToWorkspaces({
  family = null,
  type = null,
  status = 'active',
  allowRemovals = false,
  secondApproverId = null,
  adminUser = null,
  dryRun = true,
  batchSize = 10,
} = {}) {
  if (!dryRun && allowRemovals && !secondApproverId) {
    throw new AppError('Removing modules via a template apply requires a second approver.', 400);
  }

  const chamas = await Chama.find(candidateQuery({ family, type, status }))
    .select('_id name chama_type organization_family organization_type workspace_config')
    .sort({ createdAt: 1 });

  const results = [];
  for (let i = 0; i < chamas.length; i += batchSize) {
    const batch = chamas.slice(i, i + batchSize);
    for (const chama of batch) {
      results.push(await applyToOne(chama, { allowRemovals, secondApproverId, adminUser, dryRun }));
    }
  }
  return results;
}

async function applyToOne(chama, { allowRemovals, secondApproverId, adminUser, dryRun }) {
  const fam = chama.organization_family || 'chama';
  const typ = chama.organization_type || 'custom';
  const base = { chama_id: chama._id, name: chama.name, family: fam, type: typ };

  const template = await getTemplate(fam, typ);
  if (!template) return { ...base, status: 'no_template' };
  if (chama.workspace_config?.template_version === template.version) {
    return { ...base, status: 'up_to_date', template_version: template.version };
  }

  const current = getEnabledModules(chama);
  const targetKeys = allowRemovals
    ? [...template.modules]
    : [...new Set([...current, ...template.modules])];

  const validation = validateModuleSelection(targetKeys);
  if (!validation.ok) {
    return { ...base, status: 'invalid', errors: validation.errors };
  }
  const target = validation.enabled;
  const { enable, disable } = diffFor(current, target);

  if (enable.length === 0 && disable.length === 0) {
    if (dryRun) return { ...base, status: 'pending', enable, disable, template_version: template.version };
    // Modules already match; just stamp the version so re-runs skip it.
    await Chama.updateOne(
      { _id: chama._id },
      { $set: { 'workspace_config.template_version': template.version } }
    );
    return { ...base, status: 'stamped', template_version: template.version };
  }

  // Open-data checks - the same guard a single-chama change goes through.
  const blocked = await getBlockedModules(chama, disable);
  const hits = disable.filter((key) => blocked[key]);
  if (hits.length) {
    return {
      ...base,
      status: 'blocked',
      enable,
      disable,
      blocked: Object.fromEntries(hits.map((k) => [k, blocked[k]])),
    };
  }

  if (dryRun) {
    return { ...base, status: 'pending', enable, disable, template_version: template.version };
  }

  const terminology = chama.workspace_config?.terminology || getDefaultTerminology(fam);
  const config = buildWorkspaceConfig({
    preset: presetFor(target),
    enabled: target,
    terminology: { ...terminology, module_labels: sanitizeModuleLabels(terminology.module_labels) },
    configuredBy: adminUser?._id || null,
    templateVersion: template.version,
  });
  const nextType = target.includes('burial_welfare') ? 'burial' : 'standard';

  const previousConfig = chama.workspace_config?.toObject ? chama.workspace_config.toObject() : chama.workspace_config;
  await Chama.updateOne(
    { _id: chama._id },
    { $set: { workspace_config: config, chama_type: nextType } }
  );
  await broadcastWorkspaceModulesChanged(chama._id, target, nextType);
  try {
    await syncListingSuspensionForChama(chama._id);
  } catch (error) {
    console.error(`[templateApply] listing suspension sync failed for chama ${chama._id}: ${error.message}`);
  }

  await createAuditLog({
    actorUserId: adminUser?._id || null,
    scopeType: 'CHAMA',
    chamaId: chama._id,
    action: AUDIT_ACTIONS.WORKSPACE_MODULES_CHANGED,
    resourceType: AUDIT_RESOURCE_TYPE,
    resourceId: chama._id,
    before: { modules: current, chama_type: chama.chama_type, workspace_config: previousConfig },
    after: { modules: target, chama_type: nextType },
    metadata: {
      template_apply: true,
      template_id: String(template._id),
      template_family: fam,
      template_type: typ,
      template_version: template.version,
      previous_template_version: chama.workspace_config?.template_version ?? null,
      previous_workspace_config: previousConfig,
      previous_chama_type: chama.chama_type,
      enable,
      disable,
      removals_allowed: allowRemovals,
      second_approver_id: secondApproverId ? String(secondApproverId) : null,
    },
  });

  return { ...base, status: 'applied', enable, disable, template_version: template.version };
}

/**
 * Roll a chama back to the workspace_config captured in a template-apply
 * audit record. Pass the audit log id, or omit it to use the most recent
 * template-apply entry for the chama.
 */
export async function rollbackTemplateApply({ chamaId, auditLogId = null, adminUser = null } = {}) {
  const query = { chamaId, 'metadata.template_apply': true };
  const log = auditLogId
    ? await AuditLog.findOne({ _id: auditLogId, chamaId })
    : await AuditLog.findOne(query).sort({ createdAt: -1 });
  if (!log) throw new AppError('No template apply audit record found for this chama', 404);

  const previous = log.metadata?.previous_workspace_config;
  if (!previous) throw new AppError('That audit record does not contain a restorable config', 400);

  const previousType = log.metadata?.previous_chama_type || 'standard';
  await Chama.updateOne(
    { _id: chamaId },
    { $set: { workspace_config: previous, chama_type: previousType } }
  );
  await broadcastWorkspaceModulesChanged(chamaId, getEnabledModules({ workspace_config: previous }), previousType);

  await createAuditLog({
    actorUserId: adminUser?._id || null,
    scopeType: 'CHAMA',
    chamaId,
    action: AUDIT_ACTIONS.WORKSPACE_MODULES_CHANGED,
    resourceType: AUDIT_RESOURCE_TYPE,
    resourceId: chamaId,
    after: { modules: getEnabledModules({ workspace_config: previous }), chama_type: previousType },
    metadata: {
      template_rollback: true,
      rollback_of_audit_id: String(log._id),
      template_version: previous.template_version ?? null,
    },
  });

  return { chama_id: chamaId, status: 'rolled_back', audit_log_id: log._id };
}

/** Admin: list templates with their modules resolved for display. */
export async function listTemplates() {
  const docs = await WorkspaceTemplate.find({}).sort({ family: 1, type: 1 }).lean();
  return docs.map((doc) => ({
    id: doc._id,
    family: doc.family,
    type: doc.type,
    modules: doc.modules,
    preset: doc.preset,
    version: doc.version,
    updated_at: doc.updatedAt,
  }));
}

/** Admin: update a template's module set. Validated like any module save. */
export async function updateTemplate({ family, type, modules, adminUser = null } = {}) {
  if (!isOrganizationTypeValid(family, type)) {
    throw new AppError('Choose a valid organization family and type.', 400);
  }
  const validation = validateModuleSelection(modules);
  if (!validation.ok) {
    throw new AppError(`Workspace modules are not valid: ${validation.errors.join('; ')}`, 400);
  }

  const doc = await WorkspaceTemplate.findOneAndUpdate(
    { family, type },
    {
      $set: {
        modules: validation.enabled,
        preset: presetFor(validation.enabled),
        updated_by: adminUser?._id || null,
      },
      $inc: { version: 1 },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return { id: doc._id, family: doc.family, type: doc.type, modules: doc.modules, preset: doc.preset, version: doc.version };
}

export default {
  templateSpecsFromConstants,
  seedTemplates,
  getTemplate,
  resolveTemplateModules,
  buildConfigFromTemplate,
  previewTemplateApply,
  applyTemplateToWorkspaces,
  rollbackTemplateApply,
  listTemplates,
  updateTemplate,
};
