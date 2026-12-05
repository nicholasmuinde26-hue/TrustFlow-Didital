/**
 * Endpoint catalog generator
 * ===========================
 *
 * Dumps every route the Express app actually serves to
 * ChamaManager/shared/endpoints.json — the single catalog the web
 * frontend, mobile app, and gap audits can diff against.
 *
 * Uses the same Router.prototype patching technique as
 * checkApiContract.mjs: import app.js, walk the recorded mount chain,
 * and emit "METHOD /full/path" strings (sorted, deduped).
 *
 * Run from the backend package:
 *   node scripts/genEndpoints.mjs
 */

import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const Router = require('router');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '..');
const CHAMA_MANAGER = path.resolve(BACKEND_ROOT, '..');
const OUT_PATH = path.join(CHAMA_MANAGER, 'shared', 'endpoints.json');

// ---------------------------------------------------------------------------
// 1. Record every router.use / router.route registration
// ---------------------------------------------------------------------------

const RECORDS = [];
const origUse = Router.prototype.use;
const origRoute = Router.prototype.route;

const flatten = (args) => args.flat(Infinity);
const normPath = (p) => {
  if (Array.isArray(p)) p = p[0];
  if (p == null) return '/';
  const s = String(p);
  if (!s.startsWith('/')) return `/${s}`;
  return s.length > 1 ? s.replace(/\/+$/, '') : s;
};

Router.prototype.use = function (...args) {
  let offset = 0;
  let p = '/';
  const first = args[0];
  if (typeof first !== 'function') {
    let arg = first;
    while (Array.isArray(arg) && arg.length !== 0) arg = arg[0];
    if (typeof arg !== 'function') {
      offset = 1;
      p = first;
    }
  }
  RECORDS.push({ kind: 'use', router: this, path: normPath(p), handlers: flatten(args.slice(offset)) });
  return origUse.apply(this, args);
};

Router.prototype.route = function (p) {
  const route = origRoute.call(this, p);
  RECORDS.push({ kind: 'route', router: this, path: normPath(p), route });
  return route;
};

await import('../src/app.js');

// ---------------------------------------------------------------------------
// 2. Reconstruct full paths (mount-chain walk)
// ---------------------------------------------------------------------------

const isRouterFn = (fn) => typeof fn === 'function' && Array.isArray(fn.stack);

const mountsOf = new Map();
for (const rec of RECORDS) {
  if (rec.kind !== 'use') continue;
  rec.handlers.forEach((fn) => {
    if (isRouterFn(fn)) {
      if (!mountsOf.has(fn)) mountsOf.set(fn, []);
      mountsOf.get(fn).push(rec);
    }
  });
}

const joinPath = (...parts) => {
  const joined = parts.map(normPath).join('/').replace(/\/+/g, '/');
  return joined.startsWith('/') ? joined : `/${joined}`;
};

const prefixCache = new Map();
function routerPrefixes(routerFn) {
  if (prefixCache.has(routerFn)) return prefixCache.get(routerFn);
  const mounts = mountsOf.get(routerFn);
  if (!mounts || !mounts.length) return [''];
  const out = new Set();
  for (const mount of mounts) {
    for (const parentPrefix of routerPrefixes(mount.router)) {
      out.add(joinPath(parentPrefix, mount.path));
    }
  }
  const result = [...out];
  prefixCache.set(routerFn, result);
  return result;
}

function fullPathsFor(rec) {
  return routerPrefixes(rec.router).map((prefix) => joinPath(prefix, rec.path));
}

// ---------------------------------------------------------------------------
// 3. Emit the catalog
// ---------------------------------------------------------------------------

const endpoints = new Set();
for (const rec of RECORDS) {
  if (rec.kind !== 'route') continue;
  const methods = Object.keys(rec.route.methods || {}).filter((m) => m !== '_all');
  for (const fullPath of fullPathsFor(rec)) {
    for (const m of methods.length ? methods : ['*']) {
      endpoints.add(`${m.toUpperCase()} ${fullPath}`);
    }
  }
}

const sorted = [...endpoints].sort();

const catalog = {
  _comment:
    'Generated API surface of the ChamaManager backend. Regenerate with `node scripts/genEndpoints.mjs` from ChamaManager/backend after changing routes. Entries are "METHOD /path" with :param segments preserved.',
  generated_by: 'backend/scripts/genEndpoints.mjs',
  count: sorted.length,
  endpoints: sorted,
};

writeFileSync(OUT_PATH, JSON.stringify(catalog, null, 2) + '\n');
console.log(`genEndpoints: wrote ${sorted.length} endpoints to ${path.relative(CHAMA_MANAGER, OUT_PATH)}`);

// app.js keeps handles open (socket bridges, listeners) — exit explicitly.
process.exit(0);
