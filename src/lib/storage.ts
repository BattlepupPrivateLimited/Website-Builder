import type { BuilderDocument } from '../core/types';

const STORAGE_KEY = 'website-builder:document';

export function loadDocument(): BuilderDocument | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BuilderDocument;
    return parsed.version === 1 && parsed.root ? parsed : null;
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
