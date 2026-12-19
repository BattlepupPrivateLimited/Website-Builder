/**
 * Bundle budget check (SPEC-0004 requirement 4, refined by SPEC-0008 A1):
 * gzipped INITIAL JS (the entry graph reachable from dist/index.html via
 * static imports) <= 130 kB, CSS <= 8 kB. Lazy chunks (dynamic import())
 * are reported separately and not counted — they load on demand, which is
 * the standard initial-payload definition. Warn-only by default; pass
 * --strict to exit 1 when over budget. Run after `npm run build`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const BUDGETS = {
  js: { label: 'JS (initial)', limit: 130 * 1024 },
  css: { label: 'CSS', limit: 8 * 1024 },
};

const distDir = join(process.cwd(), 'dist');
const distAssets = join(distDir, 'assets');

function listAssetFiles() {
  try {
    return readdirSync(distAssets).filter((file) => statSync(join(distAssets, file)).isFile());
  } catch {
    console.error('check-bundle: dist/assets not found — run `npm run build` first.');
    process.exit(2);
  }
}

/** Entry JS files referenced by index.html, plus their static-import closure. */
function initialJsFiles(allFiles) {
  const indexPath = join(distDir, 'index.html');
  if (!existsSync(indexPath)) return new Set(allFiles.filter((f) => f.endsWith('.js')));
  const indexHtml = readFileSync(indexPath, 'utf8');
  const queue = [...indexHtml.matchAll(/<script[^>]+src="[^"]*assets\/([^"]+\.js)"/g)].map((m) => m[1]);
  const seen = new Set();
  const available = new Set(allFiles);
  // Static imports only: `import ... from "./x.js"` / bare `import "./x.js"`.
  // Dynamic `import("./x.js")` never matches (the `(` is excluded).
  const staticImport = /(?<![\w$])import\s*(?:[^'"();]*?\sfrom\s*)?["']\.\/([^"']+\.js)["']/g;
  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file) || !available.has(file)) continue;
    seen.add(file);
    const code = readFileSync(join(distAssets, file), 'utf8');
    for (const match of code.matchAll(staticImport)) queue.push(match[1]);
  }
  return seen;
}

function gzipSize(file) {
  return gzipSync(readFileSync(join(distAssets, file))).length;
}

const strict = process.argv.includes('--strict');
const allFiles = listAssetFiles();
const jsFiles = allFiles.filter((f) => f.endsWith('.js'));
const initial = initialJsFiles(allFiles);
const totals = { js: 0, css: 0 };
let lazyJs = 0;
for (const file of allFiles) {
  if (file.endsWith('.js')) {
    const size = gzipSize(file);
    if (initial.has(file)) totals.js += size;
    else lazyJs += size;
  } else if (file.endsWith('.css')) {
    totals.css += gzipSize(file);
  }
}

let over = false;
for (const kind of /** @type {const} */ (Object.keys(BUDGETS))) {
  const { label, limit } = BUDGETS[kind];
  const size = totals[kind];
  const status = size <= limit ? 'ok' : 'OVER BUDGET';
  if (size > limit) over = true;
  console.log(`${label}: ${(size / 1024).toFixed(1)} kB gzip / ${(limit / 1024).toFixed(0)} kB budget — ${status}`);
}
console.log(`JS (lazy chunks, on demand): ${(lazyJs / 1024).toFixed(1)} kB gzip across ${jsFiles.length - initial.size} file(s)`);
if (over) {
  console.log(
    strict
      ? 'check-bundle: --strict set, failing.'
      : 'check-bundle: warn-only (pass --strict to fail). Consider code-splitting.',
  );
  process.exit(strict ? 1 : 0);
}
console.log('check-bundle: within budget.');
