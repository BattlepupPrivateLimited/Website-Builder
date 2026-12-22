import { serializePage, serializeProject } from './serialize';
import type { PageFile, ProjectFile } from './types';

/**
 * Canonical dirtycheck key: project + pages in navigation order (Q34).
 * Kept apart from the bundle/file-tree helpers in projectFiles so autosave
 * does not pull project import/export code into the initial bundle.
 */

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
