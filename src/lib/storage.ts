import { migrateLegacyDocument } from '../core/project';
import { parseDocument, parsePage, parseProject } from '../core/serialize';
import type { BuilderDocument, PageFile, ProjectFile } from '../core/types';

const STORAGE_KEY = 'website-builder:document';
const PROJECT_KEY = 'website-builder:project-v2';
const CORRUPT_BACKUP_KEY = 'website-builder:project-v2-corrupt';

export interface StoredProject {
  project: ProjectFile;
  pages: Record<string, PageFile>;
}

export type LoadEditorDataResult =
  | { kind: 'stored' | 'legacy'; data: StoredProject }
  | { kind: 'corrupt' }
  | { kind: 'empty' };

export function loadDocument(): BuilderDocument | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return parseDocument(raw);
  } catch {
    return null;
  }
}

export function saveDocument(document: BuilderDocument): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(document));
  } catch {
    // Storage can be unavailable (private mode, quota). Autosave is best effort.
  }
}

function preserveCorrupt(raw: string): LoadEditorDataResult {
  try {
    localStorage.setItem(CORRUPT_BACKUP_KEY, raw);
  } catch {
    // Best effort: the in-memory session still starts fresh.
  }
  return { kind: 'corrupt' };
}

/**
 * Load the M2 project autosave (v2 key), migrating the legacy document when
 * no v2 data exists. A present-but-invalid v2 payload is reported as
 * 'corrupt' (and preserved under a backup key) rather than silently falling
 * back — falling back would let the next autosave destroy the project.
 * Project/page cross-references (ids, slugs) must agree; orphans are dropped.
 */
export function loadEditorData(): LoadEditorDataResult {
  let raw: string | null;
  try {
    raw = localStorage.getItem(PROJECT_KEY);
  } catch {
    return { kind: 'empty' };
  }

  if (raw !== null) {
    try {
      const data = JSON.parse(raw) as StoredProject;
      const project = parseProject(JSON.stringify(data.project));
      if (project.pages.length === 0) throw new Error('Project has no pages.');
      const pages: Record<string, PageFile> = {};
      for (const entry of project.pages) {
        const storedPage = data.pages?.[entry.id];
        if (!storedPage) throw new Error(`Missing page file for entry "${entry.id}".`);
        const page = parsePage(JSON.stringify(storedPage));
        if (page.id !== entry.id || page.slug !== entry.slug) {
          throw new Error(`Page "${entry.id}" disagrees with its project entry.`);
        }
        pages[entry.id] = page;
      }
      return { kind: 'stored', data: { project, pages } };
    } catch {
      return preserveCorrupt(raw);
    }
  }

  const legacy = loadDocument();
  return legacy ? { kind: 'legacy', data: migrateLegacyDocument(legacy) } : { kind: 'empty' };
}

export function saveEditorData(data: StoredProject): void {
  try {
    localStorage.setItem(PROJECT_KEY, JSON.stringify(data));
  } catch {
    // Best effort, as above.
  }
}
