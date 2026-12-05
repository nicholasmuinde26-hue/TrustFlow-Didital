/**
 * Web frontend API contract check
 * =================================
 *
 * Sister script to checkApiContract.mjs (which covers chama-mobile).
 * Scans chama-manager-frontend/src for `api.<method>(...)` calls and
 * reports any path with no matching backend route in
 * ChamaManager/shared/endpoints.json (regenerate it first with
 * genEndpoints.mjs).
 *
 * Run from the backend package:
 *   node scripts/checkWebApiContract.mjs
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '..');
const CHAMA_MANAGER = path.resolve(BACKEND_ROOT, '..');
const FRONTEND_SRC = path.join(CHAMA_MANAGER, 'frontend', 'chama-manager-frontend', 'src');
const ENDPOINTS_PATH = path.join(CHAMA_MANAGER, 'shared', 'endpoints.json');

// ---------------------------------------------------------------------------
// 1. Load the generated backend catalog
// ---------------------------------------------------------------------------

const catalog = JSON.parse(readFileSync(ENDPOINTS_PATH, 'utf8'));

const toSegments = (p) =>
  p
    .split('/')
    .filter(Boolean)
    .map((s) => (s.startsWith(':') || s === '*' ? '*' : s));

const backendIndex = new Map(); // method -> [segment arrays]
for (const entry of catalog.endpoints) {
  const sp = entry.indexOf(' ');
  const method = entry.slice(0, sp);
  const segs = toSegments(entry.slice(sp + 1));
  if (!backendIndex.has(method)) backendIndex.set(method, []);
  backendIndex.get(method).push(segs);
}

const backendHas = (method, frontendPath) => {
  // Frontend paths are relative to VITE_API_URL which ends in /api/v1.
  const full = `/api/v1${frontendPath.startsWith('/') ? '' : '/'}${frontendPath.split('?')[0]}`;
  const fsegs = toSegments(full);
  const candidates = backendIndex.get(method) || [];
  return candidates.some((bsegs) => {
    // A trailing '*' in the frontend path comes from an unresolved ${param}
    // inside a generic api wrapper (e.g. `api.patch(`/admin/support${url}`)`).
    // Let it absorb the remaining backend segments so deeper real routes match.
    if (fsegs[fsegs.length - 1] === '*' && bsegs.length >= fsegs.length - 1) {
      const head = fsegs.slice(0, -1);
      return bsegs.length >= head.length && head.every((f, i) => f === '*' || bsegs[i] === '*' || f === bsegs[i]);
    }
    if (bsegs.length !== fsegs.length) return false;
    return fsegs.every((f, i) => f === '*' || bsegs[i] === '*' || f === bsegs[i]);
  });
};

// ---------------------------------------------------------------------------
// 2. Scan frontend sources for api.<method>(...) calls
// ---------------------------------------------------------------------------

const SKIP_DIRS = new Set(['node_modules', 'dist']);
const files = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(js|jsx|ts|tsx)$/.test(name)) files.push(p);
  }
}
walk(FRONTEND_SRC);

const CALL_RE = /api\.(get|post|put|patch|delete)\(\s*([`'"])([\s\S]*?)\2/g;
const CALL_IDENT_RE = /api\.(get|post|put|patch|delete)\(\s*([A-Za-z_$][\w$]*)\s*[,)]/g;
const HELPER_DEF_RE = /(?:const|let|var)\s+(\w+)\s*=\s*([^;\n]+)/g;
const STRING_RE = /([`'"])((?:\\.|(?!\1)[^\\])*)\1/g;

function collectHelpers(src) {
  const helpers = new Map();
  for (const m of src.matchAll(HELPER_DEF_RE)) {
    const cands = [];
    for (const s of m[2].matchAll(STRING_RE)) {
      if (s[2].startsWith('/')) cands.push(s[2]);
    }
    if (cands.length) {
      if (!helpers.has(m[1])) helpers.set(m[1], []);
      helpers.get(m[1]).push(...cands);
    }
  }
  return helpers;
}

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
  // Unresolved ${param}: expand to a path segment. When it isn't already
  // preceded by '/', treat it as a new segment (e.g. `/admin/support${url}`
  // -> `/admin/support/*`) so it can still match `/:param` backend routes.
  return [
    template.replace(/\$\{[^}]*\}/g, (m, offset) =>
      offset > 0 && template[offset - 1] !== '/' ? '/*' : '*',
    ),
  ];
}

const normalizePath = (raw) => {
  let p = raw.split('?')[0].trim();
  if (!p.startsWith('/')) p = `/${p}`;
  return p;
};

const unmatched = [];
const checked = [];

for (const file of files) {
  const src = readFileSync(file, 'utf8');
  const helpers = collectHelpers(src);
  const rel = path.relative(CHAMA_MANAGER, file);

  const record = (method, candidates, line) => {
    for (const fp of candidates.map(normalizePath)) {
      checked.push({ method, fp, rel, line });
      if (!backendHas(method, fp)) unmatched.push({ method, fp, rel, line });
    }
  };

  for (const m of src.matchAll(CALL_RE)) {
    record(m[1].toUpperCase(), expandPath(m[3], helpers), src.slice(0, m.index).split('\n').length);
  }
  for (const m of src.matchAll(CALL_IDENT_RE)) {
    const cands = helpers.get(m[2]);
    if (!cands) continue;
    record(m[1].toUpperCase(), cands.flatMap((c) => expandPath(c, helpers)), src.slice(0, m.index).split('\n').length);
  }
}

// Deduplicate identical method+path reports, keep first location.
const seen = new Set();
const unique = unmatched.filter((u) => {
  const key = `${u.method} ${u.fp}`;
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});

console.log(`webApiContract: ${checked.length} calls checked against ${catalog.count} backend endpoints`);
if (!unique.length) {
  console.log('webApiContract: OK — every frontend call has a backend route');
  process.exit(0);
}

const byFile = new Map();
for (const u of unique) {
  if (!byFile.has(u.rel)) byFile.set(u.rel, []);
  byFile.get(u.rel).push(u);
}
console.log(`\n${unique.length} unmatched call(s):\n`);
for (const [rel, list] of [...byFile.entries()].sort()) {
  console.log(rel);
  for (const u of list) console.log(`  ${u.method} ${u.fp}  (line ${u.line})`);
}
process.exit(1);
