import crypto from 'crypto';
import env from '../../config/env.js';

// ========================================
// RISK SIGNAL PROVIDER — pluggable network signals
// ========================================
//
// RISK_PROVIDER env selects the implementation:
//   'stub'  — deterministic fake for dev/test (default in development)
//   'none'  — signals disabled; checks are skipped (default in production
//             until a vendor like Safaricom IMSI API is contracted)
//   <name>  — a real vendor module added under ./providers/<name>.js
//             implementing checkNumber()
//
// The real source is expected to be Safaricom's IMSI API (network age,
// hashed IMSI, last SIM-swap date) — onboarding requires company
// registration details and has lead time, so this stays 'none' in prod
// until approved. We never store the raw MSISDN/IMSI — only the hash.
// ========================================

// Stub resolves deterministically by phone suffix so tests and demos can
// hit every branch:
//   …0  → recent SIM swap (2 days ago) + established network
//   …1  → clean, established network
//   else → clean, new-ish network ('new' when …2, else 'unknown')
const stubProvider = {
  name: 'stub',

  async checkNumber({ phone }) {
    const digits = String(phone || '').replace(/\D/g, '');
    const last = digits.slice(-1);
    const networkAge = last === '1' ? 'established' : last === '2' ? 'new' : 'unknown';
    return {
      simSwap: {
        status: last === '0' ? 'swapped' : 'clean',
        lastSwapAt: last === '0' ? new Date(Date.now() - 2 * 24 * 3600 * 1000) : null,
      },
      networkAge,
      // Hashed IMSI stands in for the real vendor's opaque subscriber id —
      // stable per number, useless without the server-side pepper.
      imsiHash: crypto.createHash('sha256').update(`imsi-stub:${digits}`).digest('hex').slice(0, 32),
    };
  },
};

const PROVIDERS = { stub: stubProvider };

export const getRiskProvider = () => {
  const name = env.riskProvider || 'none';
  if (name === 'none' || name === 'off' || name === 'disabled') return null;
  return PROVIDERS[name] || null;
};

export const riskProviderName = () => env.riskProvider || 'none';
