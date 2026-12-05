import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ORGANIZATION_TYPES,
  ORGANIZATION_FAMILIES,
  getOrganizationPresetKey,
} from '../constants/organizationTypes.constants.js';
import {
  WORKSPACE_PRESETS,
  PRESET_KEYS,
  validateModuleSelection,
  buildWorkspaceConfig,
} from '../constants/workspaceModules.constants.js';
import { templateSpecsFromConstants } from '../modules/workspaces/workspaceTemplate.service.js';

// The service imports mongoose models at module load; that's fine without a
// DB connection as long as we only call the pure helpers.

describe('workspace template specs', () => {
  it('covers every organization family + type exactly once', () => {
    const specs = templateSpecsFromConstants();
    const expected = ORGANIZATION_FAMILIES.reduce(
      (n, f) => n + (ORGANIZATION_TYPES[f.key] || []).length,
      0
    );
    assert.equal(specs.length, expected);
    const keys = specs.map((s) => `${s.family}/${s.type}`);
    assert.equal(new Set(keys).size, keys.length);
  });

  it('every spec resolves to a real preset whose modules validate', () => {
    for (const spec of templateSpecsFromConstants()) {
      assert.ok(PRESET_KEYS.includes(spec.preset), `${spec.family}/${spec.type} -> unknown preset ${spec.preset}`);
      const validation = validateModuleSelection(spec.modules);
      assert.ok(validation.ok, `${spec.family}/${spec.type} modules invalid: ${validation.errors}`);
      // The stored modules must equal the preset's own module set.
      assert.deepEqual([...spec.modules].sort(), [...WORKSPACE_PRESETS[spec.preset].modules].sort());
    }
  });

  it('preset key matches getOrganizationPresetKey for every pair', () => {
    for (const spec of templateSpecsFromConstants()) {
      assert.equal(spec.preset, getOrganizationPresetKey(spec.family, spec.type));
    }
  });
});

describe('buildWorkspaceConfig template_version', () => {
  it('stores template_version when provided, null otherwise', () => {
    const withVersion = buildWorkspaceConfig({ enabled: ['books'], templateVersion: 3 });
    assert.equal(withVersion.template_version, 3);
    const without = buildWorkspaceConfig({ enabled: ['books'] });
    assert.equal(without.template_version, null);
  });
});
