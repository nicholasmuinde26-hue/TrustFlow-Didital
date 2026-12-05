import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WORKSPACE_MODULES,
  WORKSPACE_PRESETS,
  MODULE_KEYS,
  getEnabledModules,
  isModuleEnabled,
  validateModuleSelection,
} from '../constants/workspaceModules.constants.js';

// Modules that were ungated before the catalog existed. A workspace whose
// stored config predates them must keep them on; an explicit flag wins.
const LATE_KEYS = ['fines', 'ussd', 'ai_assistant', 'marketplace', 'year_end'];

test('catalog contains every previously-ungated feature', () => {
  for (const key of LATE_KEYS) {
    assert.ok(WORKSPACE_MODULES[key], `missing catalog key ${key}`);
    assert.ok(MODULE_KEYS.includes(key));
  }
});

test('presets keep the late-added modules on', () => {
  for (const [preset, { modules }] of Object.entries(WORKSPACE_PRESETS)) {
    for (const key of ['fines', 'ussd', 'ai_assistant', 'year_end']) {
      assert.ok(modules.includes(key), `${preset} preset lost ${key}`);
    }
  }
});

test('marketplace only rides presets that include businesses', () => {
  for (const [preset, { modules }] of Object.entries(WORKSPACE_PRESETS)) {
    if (modules.includes('businesses')) {
      assert.ok(modules.includes('marketplace'), `${preset} has businesses but no marketplace`);
    } else {
      assert.ok(!modules.includes('marketplace'), `${preset} has marketplace without businesses`);
    }
  }
});

test('stored config predating new keys resolves them as enabled', () => {
  const chama = {
    workspace_config: {
      preset: 'standard',
      modules: {
        contributions: { enabled: true },
        loans: { enabled: true },
        businesses: { enabled: true },
        // fines/ussd/ai_assistant/marketplace/year_end absent entirely
      },
    },
  };
  const enabled = getEnabledModules(chama);
  for (const key of LATE_KEYS) {
    assert.ok(enabled.includes(key), `${key} should default on for legacy configs`);
  }
});

test('explicit disabled flag on a late key is respected', () => {
  const chama = {
    workspace_config: {
      modules: {
        contributions: { enabled: true },
        fines: { enabled: false },
      },
    },
  };
  const enabled = getEnabledModules(chama);
  assert.ok(!enabled.includes('fines'));
  assert.ok(enabled.includes('ussd')); // other absent keys still default on
});

test('marketplace does not default on without businesses', () => {
  const chama = {
    workspace_config: {
      modules: {
        contributions: { enabled: true },
        meetings: { enabled: true },
      },
    },
  };
  const enabled = getEnabledModules(chama);
  assert.ok(!enabled.includes('marketplace'));
  assert.ok(enabled.includes('fines'));
});

test('burial_welfare excludes lending/savings via incompatible_with', () => {
  const chama = {
    workspace_config: {
      modules: {
        contributions: { enabled: true },
        burial_welfare: { enabled: true },
        loans: { enabled: true },
        savings: { enabled: true },
        savings_shareout: { enabled: true },
        withdrawals: { enabled: true },
      },
    },
  };
  const enabled = getEnabledModules(chama);
  for (const key of ['loans', 'savings', 'savings_shareout', 'withdrawals']) {
    assert.ok(!enabled.includes(key), `${key} must not coexist with burial_welfare`);
  }
  assert.ok(enabled.includes('burial_welfare'));
});

test('legacy burial preset still excludes lending modules', () => {
  const enabled = getEnabledModules({ chama_type: 'burial' });
  for (const key of ['loans', 'savings', 'savings_shareout', 'withdrawals']) {
    assert.ok(!enabled.includes(key), `${key} leaked into burial preset`);
  }
  assert.ok(enabled.includes('burial_welfare'));
});

test('validateModuleSelection rejects incompatible pairs', () => {
  const result = validateModuleSelection({
    contributions: true,
    burial_welfare: true,
    loans: true,
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('cannot be enabled together')));
});

test('validateModuleSelection rejects marketplace without businesses', () => {
  const result = validateModuleSelection({
    contributions: true,
    marketplace: true,
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('needs')));
});

test('isModuleEnabled reads the resolved list', () => {
  const chama = { workspace_config: { modules: { contributions: { enabled: true } } } };
  assert.equal(isModuleEnabled(chama, 'contributions'), true);
  assert.equal(isModuleEnabled(chama, 'loans'), false);
});
