import crypto from 'crypto';
import env from '../../config/env.js';

// ========================================
// IDENTITY PROVIDER — pluggable registry vendor
// ========================================
//
// IDENTITY_PROVIDER env selects the implementation:
//   'stub'  — deterministic fake for dev/test (default in development)
//   'none'  — step-up disabled; start endpoint returns 503 (default in
//             production until a real vendor is contracted)
//   <name>  — a real vendor module added under ./providers/<name>.js
//             implementing start() per identity.service.js
//
// Real vendors NEVER receive more than the ID number + its hash for the
// duration of the check; we store no images and no raw number.
// ========================================

// The stub resolves synchronously so the full start→result→L4 path is
// exercisable without a vendor. Deterministic outcomes by ID suffix so
// tests and demos can hit every branch:
//   …00  → manual_review   (documents need a human look)
//   …99  → failed          (registry says no match)
//   else → verified        (registry match)
const stubProvider = {
  name: 'stub',

  async start({ idNumber }) {
    const suffix = String(idNumber || '').slice(-2);
    const status = suffix === '00' ? 'manual_review' : suffix === '99' ? 'failed' : 'verified';
    return {
      providerRef: `stub-${crypto.randomBytes(8).toString('hex')}`,
      immediate: {
        status,
        reason: status === 'verified' ? 'stub_registry_match' : `stub_${status}`,
      },
    };
  },
};

const PROVIDERS = { stub: stubProvider };

export const getIdentityProvider = () => {
  const name = env.identityProvider || 'none';
  if (name === 'none' || name === 'off' || name === 'disabled') return null;
  return PROVIDERS[name] || null;
};

export const identityProviderName = () => env.identityProvider || 'none';
