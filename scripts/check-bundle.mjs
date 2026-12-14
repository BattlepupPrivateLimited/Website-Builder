/**
 * Bundle budget check (SPEC-0004 requirement 4): gzipped dist JS ≤ 130 kB,
 * CSS ≤ 8 kB. Warn-only by default (CI never fails on it, R2 Q7); pass
 * --strict to exit 1 when over budget. Run after `npm run build`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const BUDGETS = {
  js: { label: 'JS', limit: 130 * 1024 },
  css: { label: 'CSS', limit: 8 * 1024 },
};

const distAssets = join(process.cwd(), 'dist', 'assets');

function gzipTotals() {
  const totals = { js: 0, css: 0 };
  let files;
  try {
    files = readdirSync(distAssets);
  } catch {
    console.error('check-bundle: dist/assets not found — run `npm run build` first.');
    process.exit(2);
  }
  for (const file of files) {
    const path = join(distAssets, file);
    if (!statSync(path).isFile()) continue;
    const kind = file.endsWith('.js') ? 'js' : file.endsWith('.css') ? 'css' : null;
    if (!kind) continue;
    totals[kind] += gzipSync(readFileSync(path)).length;
  }
  return totals;
}

const strict = process.argv.includes('--strict');
const totals = gzipTotals();
let over = false;
for (const kind of /** @type {const} */ (Object.keys(BUDGETS))) {
  const { label, limit } = BUDGETS[kind];
  const size = totals[kind];
  const status = size <= limit ? 'ok' : 'OVER BUDGET';
  if (size > limit) over = true;
  console.log(
    `${label}: ${(size / 1024).toFixed(1)} kB gzip / ${(limit / 1024).toFixed(0)} kB budget — ${status}`,
  );
}
if (over) {
  console.log(
    strict
      ? 'check-bundle: --strict set, failing.'
      : 'check-bundle: warn-only (pass --strict to fail). Consider code-splitting.',
  );
  process.exit(strict ? 1 : 0);
}
console.log('check-bundle: within budget.');
