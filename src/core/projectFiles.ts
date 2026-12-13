import { assetDisplayName, assertValidAssetPath } from './assets';
import { parsePage, parseProject, serializePage, serializeProject } from './serialize';
import type { AssetEntry, PageFile, ProjectFile } from './types';

/**
 * Project bundle <-> on-disk file tree (M4, SPEC-0003), pure and sync:
 *
 * ```text
 * project.json
 * pages/<slug>.json        (home page: pages/index.json)
 * assets/<file>
 * ```
 *
 * A bundle is the parsed project + pages plus asset bytes keyed by manifest
 * path. `projectToFiles` is strict about faithful saves: a manifest entry
 * without bytes blocks the save by name (Q33). `filesToProject` tolerates
 * one wrapping top-level folder and derives manifest entries for asset
 * files the manifest does not mention; manifest entries whose file is
 * absent stay in the manifest without bytes (export warns, save blocks).
 */

export interface ProjectBundle {
  project: ProjectFile;
  pages: Record<string, PageFile>;
  /** Asset bytes by manifest path (`assets/<file>`). */
  assets: Record<string, Uint8Array>;
}

export type FileTree = Record<string, string | Uint8Array>;

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export function pageFilePath(slug: string): string {
  return slug === '' ? 'pages/index.json' : `pages/${slug}.json`;
}

function decodeText(bytes: Uint8Array, path: string): string {
  try {
    return decoder.decode(bytes);
  } catch {
    throw new Error(`"${path}" is not valid UTF-8 text.`);
  }
}

function toBytes(content: string | Uint8Array): Uint8Array {
  return typeof content === 'string' ? encoder.encode(content) : content;
}

/**
 * Canonical dirtycheck key: project + pages in navigation order (Q34).
 * `presentAssetPaths`, when given, joins the key so filling missing asset
 * bytes (dedupe re-import) correctly flips dirty state (review fix #15).
 */
export function snapshotKey(
  project: ProjectFile,
  pages: Record<string, PageFile>,
  presentAssetPaths?: Iterable<string>,
): string {
  const parts = [serializeProject(project)];
  for (const entry of project.pages) {
    const page = pages[entry.id];
    if (page) parts.push(serializePage(page));
  }
  const extra = Object.keys(pages)
    .filter((id) => !project.pages.some((e) => e.id === id))
    .sort();
  for (const id of extra) parts.push(serializePage(pages[id]));
  if (presentAssetPaths) {
    const presentSet = new Set(presentAssetPaths);
    const present = (project.assets ?? [])
      .map((a) => a.path)
      .filter((path) => presentSet.has(path))
      .sort();
    parts.push(`assets-present:${present.join(',')}`);
  }
  return parts.join('\n');
}

/** Manifest asset paths that currently have bytes loaded. */
export function presentManifestAssetPaths(
  project: ProjectFile,
  assetBytes: Record<string, Uint8Array>,
): string[] {
  return (project.assets ?? []).map((a) => a.path).filter((path) => assetBytes[path] !== undefined);
}

export function bundleFromSnapshot(
  project: ProjectFile,
  pages: Record<string, PageFile>,
  assetBytes: Record<string, Uint8Array>,
): ProjectBundle {
  return { project, pages, assets: { ...assetBytes } };
}

/**
 * Serialize a bundle to the project file tree. Only manifest-listed assets
 * are written (orphaned bytes from an undone import stay out, Q24); a
 * manifest entry without bytes is an error naming the missing paths (Q33).
 */
export function projectToFiles(bundle: ProjectBundle): FileTree {
  const files: FileTree = { 'project.json': serializeProject(bundle.project) };
  for (const entry of bundle.project.pages) {
    const page = bundle.pages[entry.id];
    if (!page) throw new Error(`Missing page file for entry "${entry.id}".`);
    const path = pageFilePath(entry.slug);
    // Defence in depth: '' (home) and "index" slugs collide at pages/index.json.
    if (path in files) throw new Error(`Duplicate page file path "${path}" — slug "index" is reserved for the home page.`);
    files[path] = serializePage(page);
  }
  const missing: string[] = [];
  for (const asset of bundle.project.assets ?? []) {
    const bytes = bundle.assets[asset.path];
    if (!bytes) {
      missing.push(asset.path);
      continue;
    }
    files[asset.path] = bytes;
  }
  if (missing.length > 0) {
    throw new Error(
      `Cannot save project: asset file(s) missing bytes: ${missing.join(', ')}. Re-import them to save.`,
    );
  }
  return files;
}

/** Strip one wrapping folder (`mysite/project.json` -> `project.json`) when unambiguous (Q19). */
function unwrap(files: Record<string, Uint8Array>): Record<string, Uint8Array> {
  if ('project.json' in files) return files;
  const candidates = Object.keys(files).filter((k) => /^[^/]+\/project\.json$/.test(k));
  if (candidates.length !== 1) return files;
  const prefix = candidates[0].slice(0, candidates[0].length - 'project.json'.length);
  const out: Record<string, Uint8Array> = {};
  for (const [path, bytes] of Object.entries(files)) {
    if (path.startsWith(prefix)) out[path.slice(prefix.length)] = bytes;
  }
  return out;
}

export interface FilesToProjectOptions {
  /** Content hashes by asset path, computed by the platform layer (crypto.subtle). */
  hashes?: Record<string, string>;
}

/**
 * Parse a project file tree (from a folder or a ZIP) into a bundle.
 * Throws readable errors for missing/mismatched project or page files.
 */
export function filesToProject(input: Record<string, Uint8Array>, options: FilesToProjectOptions = {}): ProjectBundle {
  const files = unwrap(input);
  for (const path of Object.keys(files)) {
    const segments = path.split('/');
    if (path.startsWith('/') || path.includes('\\') || segments.includes('..') || segments.includes('')) {
      throw new Error(`Unsafe path in project files: "${path}".`);
    }
  }
  const projectRaw = files['project.json'];
  if (!projectRaw) throw new Error('No project.json found. Is this a Website Builder project folder/ZIP?');
  const project = parseProject(decodeText(projectRaw, 'project.json'));
  if (project.pages.length === 0) throw new Error('Project has no pages.');

  const pages: Record<string, PageFile> = {};
  for (const entry of project.pages) {
    const path = pageFilePath(entry.slug);
    const raw = files[path];
    if (!raw) throw new Error(`Missing page file "${path}" for slug "${entry.slug}".`);
    const page = parsePage(decodeText(raw, path));
    if (page.id !== entry.id || page.slug !== entry.slug) {
      throw new Error(`Page file "${path}" disagrees with its project entry (id/slug mismatch).`);
    }
    pages[entry.id] = page;
  }

  // Assets: manifest entries keep their metadata (size refreshed from the
  // bytes when present); unlisted files under assets/ gain derived entries;
  // manifest entries with no file stay listed but byte-less.
  const assets: Record<string, Uint8Array> = {};
  for (const [path, bytes] of Object.entries(files)) {
    if (!path.startsWith('assets/')) continue;
    // Junk files (.DS_Store, ._ AppleDouble) must not make a project unopenable.
    const fileName = path.slice('assets/'.length);
    if (fileName.startsWith('.') || fileName.startsWith('._')) continue;
    assertValidAssetPath(path);
    assets[path] = bytes;
  }
  const manifest: AssetEntry[] = [];
  const seen = new Set<string>();
  for (const entry of project.assets ?? []) {
    seen.add(entry.path);
    const bytes = assets[entry.path];
    const next: AssetEntry = { ...entry, ...(bytes ? { size: bytes.length } : {}) };
    if (!next.hash && options.hashes?.[entry.path]) next.hash = options.hashes[entry.path];
    manifest.push(next);
  }
  for (const path of Object.keys(assets).sort()) {
    if (seen.has(path)) continue;
    const entry: AssetEntry = {
      path,
      name: assetDisplayName(path.slice('assets/'.length)) || path.slice('assets/'.length),
      size: assets[path].length,
    };
    if (options.hashes?.[path]) entry.hash = options.hashes[path];
    manifest.push(entry);
  }
  const nextProject: ProjectFile =
    manifest.length > 0 ? { ...project, assets: manifest } : { ...project, assets: undefined };
  if (nextProject.assets === undefined) delete nextProject.assets;

  // Referenced-but-unlisted asset paths are not errors here: export warns
  // (Q17) and the manifest simply does not claim them.
  return { project: nextProject, pages, assets };
}

export { toBytes as fileTreeToBytes };
