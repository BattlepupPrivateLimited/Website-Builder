import { migrateLegacyDocument } from '../core/project';
import { parseDocument, parsePage, parseProject } from '../core/serialize';
import type { BuilderDocument, PageFile, ProjectFile } from '../core/types';

const STORAGE_KEY = 'website-builder:document';
const PROJECT_KEY = 'website-builder:project-v2';

export interface StoredProject {
  project: ProjectFile;
  pages: Record<string, PageFile>;
}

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

/**
 * Load the M2 project autosave (v2 key). Falls back to migrating the legacy
 * single document, so pre-M2 drafts open as a one-page project.
 */
export function loadEditorData(): StoredProject | null {
  try {
    const raw = localStorage.getItem(PROJECT_KEY);
    if (raw) {
      const data = JSON.parse(raw) as StoredProject;
      const project = parseProject(JSON.stringify(data.project));
      const pages: Record<string, PageFile> = {};
      for (const [id, page] of Object.entries(data.pages ?? {})) {
        pages[id] = parsePage(JSON.stringify(page));
      }
      if (project.pages.every((entry) => pages[entry.id])) {
        return { project, pages };
      }
    }
  } catch {
    // Corrupt v2 data falls through to the legacy migration below.
  }
  const legacy = loadDocument();
  return legacy ? migrateLegacyDocument(legacy) : null;
}

export function saveEditorData(data: StoredProject): void {
  try {
    localStorage.setItem(PROJECT_KEY, JSON.stringify(data));
  } catch {
    // Best effort, as above.
  }
}
