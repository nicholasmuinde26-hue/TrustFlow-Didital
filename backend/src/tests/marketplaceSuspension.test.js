import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { buildWorkspaceConfig } from '../constants/workspaceModules.constants.js';
import { marketplaceModulesEnabled } from '../modules/marketplace/listingSuspension.service.js';

const chamaWith = (enabled) => ({
  workspace_config: buildWorkspaceConfig({ enabled }),
  chama_type: 'standard',
});

describe('marketplaceModulesEnabled', () => {
  it('true only when BOTH businesses and marketplace are enabled', () => {
    assert.equal(marketplaceModulesEnabled(chamaWith(['businesses', 'marketplace'])), true);
    assert.equal(marketplaceModulesEnabled(chamaWith(['businesses'])), false);
    assert.equal(marketplaceModulesEnabled(chamaWith(['marketplace'])), false);
    assert.equal(marketplaceModulesEnabled(chamaWith([])), false);
  });

  it('respects an explicit disabled flag on either module', () => {
    const config = buildWorkspaceConfig({ enabled: ['businesses', 'marketplace', 'loans'] });
    config.modules.marketplace.enabled = false;
    assert.equal(marketplaceModulesEnabled({ workspace_config: config, chama_type: 'standard' }), false);
  });
});
