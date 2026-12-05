/**
 * API contract check (mobile -> backend)
 * =======================================
 *
 * Fails when chama-mobile calls an API path the backend does not serve.
 * This is the check that would have caught the
 * `/workspaces/:id/leadership/pending-counts` bug (backend only mounts
 * `/chamas/:id/leadership/pending-counts`).
 *
 * How it works
 * ------------
 * 1. Patches Router.prototype.use/.route (same technique as
 *    src/tests/moduleRouteGuards.test.js) and imports app.js, so every
 *    route is recorded with its real mount path.
 * 2. Scans chama-mobile/src + chama-mobile/app for `api.<method>(...)`
 *    calls, resolves simple `const base = (id) => `...`` helper prefixes,
 *    and normalizes `${...}` / `:param` segments to wildcards.
 * 3. Any mobile call with no matching backend route fails, unless it is
 *    listed in apiContract.allowlist.json (path -> reason).
 *
 * Run from the backend package (needs backend/node_modules + .env):
 *   node scripts/checkApiContract.mjs
 */

import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const Router = require('router');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '..');
const CHAMA_MANAGER = path.resolve(BACKEND_ROOT, '..');
const MOBILE_SRC = path.join(CHAMA_MANAGER, 'chama-mobile');
const ALLOWLIST_PATH = path.join(__dirname, 'apiContract.allowlist.json');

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
// 2. Reconstruct full paths (mount-chain walk, same as the guard test)
// ---------------------------------------------------------------------------

const isRouterFn = (fn) => typeof fn === 'function' && Array.isArray(fn.stack);

// routerFn -> ALL use-records that mounted it (a router can be mounted at
// several prefixes, e.g. auditRoutes under both /chamas and
// /contribution-groups — every variant must be checked).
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

// All path prefixes under which a router is reachable.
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

// method + normalized path -> true
const backendRoutes = new Set();
for (const rec of RECORDS) {
  if (rec.kind !== 'route') continue;
  const methods = Object.keys(rec.route.methods || {}).filter((m) => m !== '_all');
  for (const fullPathRaw of fullPathsFor(rec)) {
    // Mobile paths are relative to EXPO_PUBLIC_API_URL which already ends in
    // /api/v1 — strip that prefix so both sides compare like-for-like.
    const fullPath = fullPathRaw.replace(/^\/api\/v1/, '') || '/';
    for (const m of methods.length ? methods : ['*']) {
      backendRoutes.add(`${m.toUpperCase()} ${fullPath}`);
    }
  }
}

const toSegments = (p) =>
  normPath(p)
    .split('/')
    .filter(Boolean)
    .map((s) => (s.startsWith(':') || s === '*' ? '*' : s));

// method -> list of backend segment arrays
const backendIndex = new Map();
for (const entry of backendRoutes) {
  const sp = entry.indexOf(' ');
  const method = entry.slice(0, sp);
  const segs = toSegments(entry.slice(sp + 1));
  if (!backendIndex.has(method)) backendIndex.set(method, []);
  backendIndex.get(method).push(segs);
}

// A mobile '*' (runtime ${...}) matches any single backend segment;
// a mobile literal must equal the backend segment unless the backend
// segment is itself a :param wildcard.
const backendHas = (method, mobilePath) => {
  const msegs = toSegments(mobilePath);
  const candidates = backendIndex.get(method) || [];
  return candidates.some((bsegs) => {
    if (bsegs.length !== msegs.length) return false;
    return msegs.every((m, i) => m === '*' || bsegs[i] === '*' || m === bsegs[i]);
  });
};

// ---------------------------------------------------------------------------
// 3. Scan mobile sources for api.<method>(...) calls
// ---------------------------------------------------------------------------

const SKIP_DIRS = new Set(['node_modules', '.git', 'android', 'ios', 'dist', 'web-build']);
const files = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(ts|tsx|js|jsx)$/.test(name)) files.push(p);
  }
}
walk(path.join(MOBILE_SRC, 'src'));
walk(path.join(MOBILE_SRC, 'app'));

const CALL_RE = /api\.(get|post|put|patch|delete)\(\s*([`'"])([\s\S]*?)\2/g;
// api.get(someIdentifier, ...) — resolved against const helpers below.
const CALL_IDENT_RE = /api\.(get|post|put|patch|delete)\(\s*([A-Za-z_$][\w$]*)\s*[,)]/g;
// const name = <initializer up to ; or newline>
const HELPER_DEF_RE = /(?:const|let|var)\s+(\w+)\s*=\s*([^;\n]+)/g;
const STRING_RE = /([`'"])((?:\\.|(?!\1)[^\\])*)\1/g;

const unresolved = [];
const checked = [];

// name -> candidate path templates. A helper may have several candidates
// (e.g. `cond ? '/a' : '/b'`); every quoted string in the initializer is a
// candidate — non-path literals simply never match a backend route.
function collectHelpers(src) {
  const helpers = new Map();
  for (const m of src.matchAll(HELPER_DEF_RE)) {
    const name = m[1];
    const init = m[2];
    const cands = [];
    for (const s of init.matchAll(STRING_RE)) {
      // Only absolute-path literals can be API path helpers — comparison
      // strings like 'contribution-group' or '' are noise.
      if (s[2].startsWith('/')) cands.push(s[2]);
    }
    if (cands.length) {
      if (!helpers.has(name)) helpers.set(name, []);
      helpers.get(name).push(...cands);
    }
  }
  return helpers;
}

// Expand ${helper(...)} / ${helper} interpolations into candidate paths.
// Returns an array — one entry per combination of helper candidates.
function expandPath(template, helpers, depth = 0) {
  if (depth > 6) return [template];
  const re = /\$\{(\w+)(\([^)]*\))?\}/g;
  let m;
  while ((m = re.exec(template))) {
    const cands = helpers.get(m[1]);
    if (!cands) continue;
    const out = [];
    for (const c of cands) {
      const replaced = template.slice(0, m.index) + c + template.slice(m.index + m[0].length);
      out.push(...expandPath(replaced, helpers, depth + 1));
    }
    return [...new Set(out)];
  }
  return [template.replace(/\$\{[^}]*\}/g, '*')];
}

function normalizeMobilePath(raw) {
  let p = raw.split('?')[0].trim();
  if (!p.startsWith('/')) p = `/${p}`;
  return p;
}

for (const file of files) {
  const src = readFileSync(file, 'utf8');
  const helpers = collectHelpers(src);
  const rel = path.relative(CHAMA_MANAGER, file);

  const record = (method, candidates, line) => {
    for (const mobilePath of candidates.map(normalizeMobilePath)) {
      checked.push({ method, mobilePath, rel, line });
      if (!backendHas(method, mobilePath)) {
        unresolved.push({ method, mobilePath, rel, line });
      }
    }
  };

  for (const m of src.matchAll(CALL_RE)) {
    const method = m[1].toUpperCase();
    const line = src.slice(0, m.index).split('\n').length;
    record(method, expandPath(m[3], helpers), line);
  }

  // api.get(someConst, ...) — identifier first arg resolved via helpers.
  for (const m of src.matchAll(CALL_IDENT_RE)) {
    const method = m[1].toUpperCase();
    const name = m[2];
    const cands = helpers.get(name);
    if (!cands) continue; // runtime value — cannot resolve statically
    const line = src.slice(0, m.index).split('\n').length;
    record(method, cands.flatMap((c) => expandPath(c, helpers)), line);
  }
}

// ---------------------------------------------------------------------------
// 5. Nav-registry contract: every mobile nav item needs a valid module key
//    and a reachable screen; every router.push target needs a route file.
// ---------------------------------------------------------------------------

// Canonical module catalog = backend WORKSPACE_MODULES keys. Nav items must
// reference real module keys, not just keys that happen to have web routes.
const MODULES_CONSTANTS_PATH = path.join(
  BACKEND_ROOT, 'src', 'constants', 'workspaceModules.constants.js'
);
const modulesSrc = readFileSync(MODULES_CONSTANTS_PATH, 'utf8');
const MODULE_KEYS = new Set(
  [...modulesSrc.matchAll(/^ {2}([a-z_]+):\s*\{/gm)].map((m) => m[1])
);

const NAV_REGISTRY_PATH = path.join(MOBILE_SRC, 'src', 'navigation', 'mobileNavRegistry.ts');
const registrySrc = readFileSync(NAV_REGISTRY_PATH, 'utf8');

// { key: 'x', tab: '...', module: 'y'|null, ..., tier: N, ... } — one per line.
const NAV_ITEM_RE = /key:\s*'([^']+)'[\s\S]*?module:\s*(?:'([^']+)'|null)[\s\S]*?tier:\s*(\d)/g;
const navItems = [];
for (const m of registrySrc.matchAll(NAV_ITEM_RE)) {
  navItems.push({ key: m[1], module: m[2] ?? null, tier: Number(m[3]) });
}

// Screens reachable without a `case` in a tab switch: hardcoded tiles, tab
// surfaces, or deliberate web handoffs. Value is the app/ route (no ext) or
// a sentinel. Anything not listed here must have a `case 'key':` in app/.
const NAV_INLINE_ROUTES = {
  overview: 'TAB',            // (tabs)/index — the home tab itself
  wallet: 'wallet',
  contributions: 'contributions',
  savings: 'savings',
  'savings-shareout': 'savings-shareout',
  ledger: 'ledger',                 // chama.tsx + money.tsx tool cards -> /ledger
  transactions: 'transactions',
  'record-contribution': 'record-contribution', // group tool card -> /record-contribution
  'finance-reports': 'finance-reports',
  'audit-log': 'chama/audit-log',
  'bank-accounts': 'bank-accounts',   // money.tsx finance tools -> /bank-accounts
  reconciliation: 'reconciliation',
  adjustments: 'adjustments',
  'shareout-policy': 'shareout-policy',
  'burial-command': 'chama/command-centre', // burial officials dashboard -> /chama/command-centre
  loans: 'loans',
  payouts: 'payouts',
  withdrawals: 'withdrawals',
  mgr: 'mgr',
  statements: 'statements',
  fines: 'fines',                    // money.tsx service tile -> /fines
  'chama-contributions': 'chama-contributions', // money.tsx service tile -> /chama-contributions
  chat: 'TAB',                // (tabs)/chat
  notifications: 'TAB',       // inbox segment of (tabs)/chat
  announcements: 'TAB',       // announcements segment of (tabs)/chat
  profile: 'profile',
  security: 'settings',       // app-lock toggle lives in /settings
  billing: 'billing',         // me.tsx -> /billing (in-app billing screen)
};

const appFiles = [];
(function walkApp(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walkApp(p);
    else if (/\.tsx$/.test(name)) appFiles.push(p);
  }
})(path.join(MOBILE_SRC, 'app'));

const appSrcAll = appFiles.map((f) => readFileSync(f, 'utf8')).join('\n');
const hasCase = (key) => new RegExp(`case\\s+['"]${key}['"]\\s*:`).test(appSrcAll);

// Expo-router route table: app/foo/bar.tsx -> /foo/bar, [id].tsx -> /*,
// index.tsx -> parent dir, _layout/+html skipped.
const APP_DIR = path.join(MOBILE_SRC, 'app');
const appRouteSegs = [];
for (const f of appFiles) {
  let rel = path.relative(APP_DIR, f).replace(/\\/g, '/').replace(/\.tsx$/, '');
  if (rel.startsWith('_') || rel.includes('/_') || rel.startsWith('+')) continue;
  // Route groups like (auth)/(tabs) don't appear in URLs — drop them.
  const segs = rel.split('/').filter((s) => s && s !== 'index' && !s.startsWith('('));
  if (!segs.length) continue;
  appRouteSegs.push(segs.map((s) => (s.startsWith('[') && s.endsWith(']') ? '*' : s)));
}

const routeExists = (routePath) => {
  const tsegs = routePath.split('/').filter(Boolean);
  return appRouteSegs.some(
    (asegs) =>
      asegs.length === tsegs.length &&
      asegs.every((a, i) => a === '*' || tsegs[i] === '*' || a === tsegs[i])
  );
};

const navFailures = [];
for (const item of navItems) {
  if (item.module && !MODULE_KEYS.has(item.module)) {
    navFailures.push({ kind: 'module', item, detail: `module '${item.module}' not in backend WORKSPACE_MODULES` });
  }
  if (item.tier === 3) continue; // read-only/future tier — not required to be wired
  if (hasCase(item.key)) continue;
  const inline = NAV_INLINE_ROUTES[item.key];
  if (inline === 'TAB' || inline === 'WEB') continue;
  if (inline && routeExists(inline)) continue;
  navFailures.push({
    kind: 'screen',
    item,
    detail: inline ? `mapped route '/${inline}' has no app/ screen` : 'no case handler and no inline route mapping',
  });
}

// Every literal router.push('/x') target must resolve to a route file.
const PUSH_RE = /router\.push\(\s*[`'"]([^`'"]+)[`'"]/g;
const pushTargets = new Set();
for (const f of [...appFiles, ...files]) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(PUSH_RE)) {
    // Route groups like (auth)/(tabs) appear in push strings but not in URLs.
    const p = m[1]
      .split('?')[0]
      .split('/')
      .filter((s) => s && !s.startsWith('('))
      .map((s) => s.replace(/\$\{[^}]*\}/g, '*'))
      .join('/');
    pushTargets.add(p.startsWith('/') ? p : `/${p}`);
  }
}

const pushFailures = [];
for (const target of pushTargets) {
  if (!routeExists(target)) pushFailures.push(target);
}

// ---------------------------------------------------------------------------
// 6. Compare + report
// ---------------------------------------------------------------------------

let allowlist = {};
try {
  const raw = JSON.parse(readFileSync(ALLOWLIST_PATH, 'utf8'));
  allowlist = Array.isArray(raw) ? Object.fromEntries(raw.map((e) => [e, ''])) : raw;
} catch {
  // no allowlist yet
}

const failures = unresolved.filter((u) => !((u.method + ' ' + u.mobilePath) in allowlist));
const allowed = unresolved.length - failures.length;

console.log(`apiContract: ${checked.length} mobile calls checked, ${backendRoutes.size} backend routes`);
if (allowed) console.log(`apiContract: ${allowed} unmatched call(s) allowlisted`);

const navAllowFailures = navFailures.filter((n) => !((`NAV ${n.item.key}`) in allowlist));
const pushAllowFailures = pushFailures.filter((t) => !((`PUSH ${t}`) in allowlist));

if (navAllowFailures.length || pushAllowFailures.length) {
  console.error('\nNav contract failures:\n');
  for (const n of navAllowFailures) {
    console.error(`  NAV ${n.item.key} (${n.kind})`);
    console.error(`    ${n.detail}`);
  }
  for (const t of pushAllowFailures) {
    console.error(`  PUSH ${t}`);
    console.error(`    router.push target has no app/ screen`);
  }
  console.error(
    '\nFix the registry/case/route, or add a "NAV <key>" / "PUSH <path>" entry' +
      '\nto backend/scripts/apiContract.allowlist.json with a reason.'
  );
  process.exit(1);
}

if (failures.length) {
  console.error('\nMobile calls with NO matching backend route:\n');
  for (const f of failures) {
    console.error(`  ${f.method} ${f.mobilePath}`);
    console.error(`    ${f.rel}:${f.line}`);
  }
  console.error(
    '\nFix the path, mount the route on the backend, or add an entry to' +
      '\nbackend/scripts/apiContract.allowlist.json with a reason.'
  );
  process.exit(1);
}

console.log('apiContract: OK');
// app.js keeps handles open (socket bridges, listeners) — exit explicitly.
process.exit(0);
