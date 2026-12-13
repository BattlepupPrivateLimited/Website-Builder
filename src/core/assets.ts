import type { AssetEntry, PageFile, ProjectFile, PropertyValue, SceneNode } from './types';
import { isTokenRef } from './tokens';

/**
 * Project assets (M4, SPEC-0003): manifest entries live in `project.json`
 * (undoable), file bytes live outside editor history keyed by manifest path.
 *
 * Import dedupe is by content: same SHA-256 hash + size reuses the existing
 * path even under a different original name. Different content with the same
 * sanitized name gets a `-1`, `-2`, … suffix before the extension. Paths are
 * always `assets/<file>` with a sanitized file name; the original imported
 * name is kept in the manifest for display.
 */

export type AssetManifest = readonly AssetEntry[];

function assert(cond: boolean, message: string): void {
  if (!cond) throw new Error(message);
}

/** A manifest path is exactly `assets/<file>` — one safe segment, no traversal. */
export function assertValidAssetPath(path: string): void {
  assert(path.startsWith('assets/'), `Invalid asset path: "${path}". Expected "assets/<file>".`);
  const file = path.slice('assets/'.length);
  assert(file !== '' && !file.includes('/') && !file.includes('\\'), `Invalid asset path: "${path}".`);
  assert(file !== '.' && file !== '..' && !file.startsWith('.'), `Invalid asset path: "${path}".`);
  assert(!/[<>:"|?*\u0000-\u001f]/.test(file), `Invalid asset path: "${path}".`);
}

/** Basename of an imported file name (either separator, display form). */
export function assetDisplayName(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop()?.trim() ?? '';
  return base;
}

/**
 * Make a file name safe to use as the single segment under `assets/`:
 * basename only, no leading dots, unsafe characters replaced with `-`.
 * Returns '' when nothing usable remains (caller substitutes a fallback).
 */
export function sanitizeAssetFileName(name: string): string {
  let base = assetDisplayName(name).replace(/[<>:"|?*\u0000-\u001f]/g, '-');
  base = base.replace(/^[.\s]+/, '').replace(/\s+$/, '');
  // Collapse interior whitespace runs so paths stay single-token friendly.
  base = base.replace(/\s+/g, ' ');
  return base;
}

function withSuffix(fileName: string, n: number): string {
  const dot = fileName.lastIndexOf('.');
  if (dot > 0) return `${fileName.slice(0, dot)}-${n}${fileName.slice(dot)}`;
  return `${fileName}-${n}`;
}

export interface AssetCandidate {
  name: string;
  size: number;
  /** SHA-256 hex when available; dedupe requires it. */
  hash?: string;
  mime?: string;
}

export interface PlannedAssetImport {
  entry: AssetEntry;
  /** True when an existing manifest entry already holds this content. */
  deduped: boolean;
}

/**
 * Plan one import against the current manifest. Pure: hashing happens in the
 * platform layer (crypto.subtle), so core stays synchronous and testable.
 */
export function planAssetImport(existing: AssetManifest, candidate: AssetCandidate): PlannedAssetImport {
  if (!candidate.name.trim()) throw new Error('Asset file name must not be empty.');
  if (!Number.isFinite(candidate.size) || candidate.size < 0) throw new Error('Asset size must be non-negative.');

  if (candidate.hash) {
    const hit = existing.find((e) => e.hash === candidate.hash && e.size === candidate.size);
    if (hit) return { entry: hit, deduped: true };
  }

  const display = assetDisplayName(candidate.name) || 'file';
  const safeBase = sanitizeAssetFileName(candidate.name) || 'file';
  const taken = new Set(existing.map((e) => e.path));
  let fileName = safeBase;
  let n = 0;
  while (taken.has(`assets/${fileName}`)) {
    n += 1;
    fileName = withSuffix(safeBase, n);
  }
  const entry: AssetEntry = { path: `assets/${fileName}`, name: display, size: candidate.size };
  if (candidate.hash) entry.hash = candidate.hash;
  if (candidate.mime) entry.mime = candidate.mime;
  return { entry, deduped: false };
}

/** Remove one manifest entry by path. Returns the input when absent. */
export function removeAssetEntry(manifest: AssetManifest, path: string): AssetEntry[] {
  if (!manifest.some((e) => e.path === path)) return [...manifest];
  return manifest.filter((e) => e.path !== path);
}

/**
 * Normalize a property value to a project asset path, or null when it is not
 * one (external URLs, data URIs, anchors and page paths never count).
 * Accepts `assets/x`, `./assets/x` and `/assets/x` spellings (Q26).
 */
export function normalizeAssetRef(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let v = value.trim();
  if (v === '' || v.startsWith('#') || v.startsWith('data:')) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith('//')) return null; // scheme / protocol-relative
  while (v.startsWith('./')) v = v.slice(2);
  if (v.startsWith('/')) v = v.slice(1);
  if (!v.startsWith('assets/')) return null;
  try {
    assertValidAssetPath(v);
  } catch {
    return null;
  }
  return v;
}

/** Rewrite an asset reference relative to a page at `depth` folders below root. */
export function relativizeAssetRef(value: string, depth: number): string {
  const path = normalizeAssetRef(value);
  if (!path) return value;
  // Percent-encode per segment so `#`, `%`, `?` and spaces in file names
  // cannot truncate or corrupt the reference (review fix #9).
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return depth > 0 ? `${'../'.repeat(depth)}${encoded}` : encoded;
}

function walkValues(node: SceneNode, visit: (value: PropertyValue) => void): void {
  const visitProps = (props: Record<string, PropertyValue>) => {
    for (const value of Object.values(props)) visit(value);
  };
  visitProps(node.props);
  if (node.overrides) for (const bucket of Object.values(node.overrides)) visitProps(bucket);
  if (node.component?.overrides) visitProps(node.component.overrides);
  for (const child of node.children) walkValues(child, visit);
  if (node.component?.slots) {
    for (const slotChildren of Object.values(node.component.slots)) {
      for (const child of slotChildren) walkValues(child, visit);
    }
  }
}

/**
 * Count references to each asset path across the whole project: every string
 * prop (base, breakpoint overrides, instance overrides) and slot child in
 * pages and component definitions, plus page `socialImage` and the project
 * `favicon`. Drives the delete-block guard and export warnings (Q16/Q17/Q26).
 */
export function collectAssetReferenceCounts(
  project: ProjectFile,
  pages: Record<string, PageFile>,
): Map<string, number> {
  const counts = new Map<string, number>();
  const visit = (value: PropertyValue | string | undefined) => {
    if (value === undefined || isTokenRef(value)) return;
    const path = normalizeAssetRef(value);
    if (path) counts.set(path, (counts.get(path) ?? 0) + 1);
    // custom-css escape hatch: url(assets/…) references count too (review fix #11) —
    // a whole-value match would miss `background-image: url(assets/x.png)`.
    if (typeof value === 'string' && value.includes('url(')) {
      for (const match of value.matchAll(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g)) {
        const inner = normalizeAssetRef(match[2]);
        if (inner) counts.set(inner, (counts.get(inner) ?? 0) + 1);
      }
    }
  };
  const walkRoot = (root: SceneNode) => walkValues(root, visit);
  for (const page of Object.values(pages)) {
    walkRoot(page.root);
    visit(page.socialImage);
  }
  for (const def of project.components) walkRoot(def.root);
  visit(project.settings.favicon);
  return counts;
}
