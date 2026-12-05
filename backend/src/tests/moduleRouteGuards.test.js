/**
 * Route-guard CI test
 * ====================
 *
 * Deny-by-default for workspace modules: every chama-scoped route must have
 * a tagged module guard (requireModule / requireModuleFor*) somewhere in its
 * middleware chain, or be explicitly allowlisted as intentionally open
 * (locked core modules, auth, provider webhooks).
 *
 * How it works
 * ------------
 * Express 5 does not expose mount paths on router layers after the fact, so
 * this test patches Router.prototype.use / .route BEFORE app.js is imported
 * and records every registration with its real path string. It then walks
 * the recorded tree, computes each route's full path and effective
 * middleware chain, and fails on any unguarded chama-scoped route.
 *
 * The allowlist (moduleRouteGuards.allowlist.json) may only SHRINK: an entry
 * that no longer matches an unguarded route fails the test, forcing cleanup.
 * To regenerate it while migrating, run:
 *   MODULE_GUARDS_UPDATE=1 node --test src/tests/moduleRouteGuards.test.js
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const Router = require('router');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALLOWLIST_PATH = path.join(__dirname, 'moduleRouteGuards.allowlist.json');

// ---------------------------------------------------------------------------
// 1. Record every router.use / router.METHOD registration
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
  RECORDS.push({
    kind: 'use',
    router: this,
    path: normPath(p),
    handlers: flatten(args.slice(offset)),
  });
  return origUse.apply(this, args);
};

Router.prototype.route = function (p) {
  const route = origRoute.call(this, p);
  RECORDS.push({ kind: 'route', router: this, path: normPath(p), route });
  return route;
};

// Importing app.js registers every route while the patches above are live.
const { default: app } = await import('../app.js');

// ---------------------------------------------------------------------------
// 2. Reconstruct the router tree
// ---------------------------------------------------------------------------

const isRouterFn = (fn) => typeof fn === 'function' && Array.isArray(fn.stack);
const tagged = (fn) => typeof fn === 'function' && typeof fn.moduleKey === 'string';

// router function -> the use-record that mounted it (first mount wins)
const mountOf = new Map();
for (const rec of RECORDS) {
  if (rec.kind !== 'use') continue;
  rec.handlers.forEach((fn, idx) => {
    if (isRouterFn(fn) && !mountOf.has(fn)) {
      mountOf.set(fn, { useRecord: rec, handlerIndex: idx });
    }
  });
}

const recordsOf = (routerFn) => RECORDS.filter((r) => r.router === routerFn);

// Segment-wise prefix match; any ":param" segment is a single-segment wildcard.
const segs = (p) =>
  normPath(p).split('/').filter(Boolean).map((s) => (s.startsWith(':') ? '*' : s));
const isPrefix = (prefix, full) => {
  const a = segs(prefix);
  const b = segs(full);
  return a.length <= b.length && a.every((s, i) => s === b[i]);
};

const joinPath = (...parts) => {
  const joined = parts.map(normPath).join('/').replace(/\/+/g, '/');
  return joined.startsWith('/') ? joined : `/${joined}`;
};

// Effective tagged guards for one route record.
function guardsFor(rec) {
  const guards = [];

  // (a) The route's own handler stack (route-level middleware).
  for (const layer of rec.route.stack || []) {
    if (tagged(layer.handle)) guards.push(layer.handle.moduleKey);
  }

  // (b) use-records inside the route's own router, registered before it.
  const ownIdx = RECORDS.indexOf(rec);
  for (const useRec of recordsOf(rec.router)) {
    const uIdx = RECORDS.indexOf(useRec);
    if (uIdx >= ownIdx) break;
    if (useRec.kind !== 'use') continue;
    if (!isPrefix(useRec.path, rec.path)) continue;
    for (const fn of useRec.handlers) if (tagged(fn)) guards.push(fn.moduleKey);
  }

  // (c) Ancestor mounts: walk up the mount chain. For each parent router,
  //     count tagged handlers that sit before the child router's mount.
  let childRouter = rec.router;
  let mount = mountOf.get(childRouter);
  const ancestorPrefix = [];
  while (mount) {
    const { useRecord, handlerIndex } = mount;
    const parent = useRecord.router;

    // Handlers earlier in the SAME use call run before the mounted router.
    useRecord.handlers.slice(0, handlerIndex).forEach((fn) => {
      if (tagged(fn)) guards.push(fn.moduleKey);
    });

    // Earlier use-records in the parent router whose path prefixes the mount.
    const mountSeq = RECORDS.indexOf(useRecord);
    for (const sibling of recordsOf(parent)) {
      const sIdx = RECORDS.indexOf(sibling);
      if (sIdx >= mountSeq) break;
      if (sibling.kind !== 'use') continue;
      if (sibling.path !== '/' && !isPrefix(sibling.path, useRecord.path)) continue;
      for (const fn of sibling.handlers) if (tagged(fn)) guards.push(fn.moduleKey);
    }

    ancestorPrefix.unshift(useRecord.path);
    childRouter = parent;
    mount = mountOf.get(parent);
  }

  return [...new Set(guards)];
}

function fullPathFor(rec) {
  const parts = [];
  let childRouter = rec.router;
  let mount = mountOf.get(childRouter);
  while (mount) {
    parts.unshift(mount.useRecord.path);
    childRouter = mount.useRecord.router;
    mount = mountOf.get(childRouter);
  }
  parts.push(rec.path);
  return joinPath(...parts);
}

// ---------------------------------------------------------------------------
// 3. Classify + check
// ---------------------------------------------------------------------------

// A route is chama-scoped when its URL carries an owner id param, or it sits
// under the /api/v1/chamas mount (whose inner paths use :id / :chamaId).
const OWNER_PARAM = /(^|\/):(chamaId|workspaceId|businessId|committeeId|membershipId|planId)(\/|$)/;
const isChamaScoped = (p) =>
  OWNER_PARAM.test(p) || p === '/api/v1/chamas' || p.startsWith('/api/v1/chamas/');

const routes = [];
for (const rec of RECORDS) {
  if (rec.kind !== 'route') continue;
  const fullPath = fullPathFor(rec);
  if (!isChamaScoped(fullPath)) continue;
  const methods = Object.keys(rec.route.methods || {}).filter((m) => m !== '_all');
  for (const method of methods.length ? methods : ['*']) {
    routes.push({ method: method.toUpperCase(), path: fullPath, guards: guardsFor(rec) });
  }
}

const unguarded = routes.filter((r) => r.guards.length === 0);
const guarded = routes.length - unguarded.length;

const allowlist = JSON.parse(readFileSync(ALLOWLIST_PATH, 'utf8'));
const allowSet = new Set(allowlist);

const unexpected = unguarded.filter((r) => !allowSet.has(`${r.method} ${r.path}`));
const stale = allowlist.filter((entry) => {
  const [method, ...rest] = entry.split(' ');
  const p = rest.join(' ');
  return !unguarded.some((r) => r.method === method.toUpperCase() && r.path === p);
});

if (process.env.MODULE_GUARDS_UPDATE === '1') {
  const next = [...new Set(unguarded.map((r) => `${r.method} ${r.path}`))].sort();
  writeFileSync(ALLOWLIST_PATH, JSON.stringify(next, null, 2) + '\n');
  console.log(`moduleRouteGuards: allowlist regenerated with ${next.length} entries`);
}

test('every chama-scoped route has a tagged module guard or is allowlisted', () => {
  assert.equal(
    unexpected.length,
    0,
    `Unguarded chama-scoped routes (add requireModule or allowlist deliberately):\n${unexpected
      .map((r) => `  ${r.method} ${r.path}`)
      .join('\n')}`
  );
});

test('allowlist only shrinks - no stale entries', () => {
  assert.equal(
    stale.length,
    0,
    `Allowlist entries that no longer match an unguarded route - remove them:\n${stale
      .map((s) => `  ${s}`)
      .join('\n')}`
  );
});

test('inventory sanity: the walk actually found the app', () => {
  assert.ok(routes.length > 100, `expected hundreds of routes, found ${routes.length}`);
  assert.ok(guarded > 50, `expected guarded routes to exist, found ${guarded}`);
});
