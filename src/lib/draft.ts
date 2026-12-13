import { parsePage, parseProject } from '../core/serialize';
import type { PageFile, ProjectFile } from '../core/types';

/**
 * Draft persistence (M4, ADR-0006): the whole autosave draft — project,
 * pages, asset bytes, the last-explicit-save key and the bound folder's
 * name — lives in IndexedDB so asset bytes have room localStorage lacks.
 * The File System Access folder handle itself is stored alongside.
 *
 * The store is backed by a tiny key/value backend so tests run against a
 * memory backend; when IndexedDB is unavailable the in-memory backend is
 * used and the caller still mirrors project/pages to localStorage.
 */

export interface DraftData {
  project: ProjectFile;
  pages: Record<string, PageFile>;
  assets: Record<string, Uint8Array>;
  /** Canonical key of the last explicit folder/ZIP save, or null (Q34). */
  savedKey: string | null;
  folderName: string | null;
  /** Project id the bound folder was bound to (boot mismatch guard, review fix #6). */
  folderProjectId?: string | null;
  /** Monotonic save stamp (Date.now at write); newest valid draft wins. */
  savedAt?: number;
}

export interface StoredFolderHandle<T> {
  handle: T;
  projectId: string | null;
}

const CORRUPT_BACKUP_KEY = 'corrupt-backup';

export interface DraftBackend {
  get(store: string, key: string): Promise<unknown>;
  set(store: string, key: string, value: unknown): Promise<void>;
  delete(store: string, key: string): Promise<void>;
}

const DRAFT_KEY = 'current';
const HANDLE_KEY = 'project-folder';

/** In-memory backend: session-scoped drafts when IndexedDB is unavailable. */
export class MemoryDraftBackend implements DraftBackend {
  private stores = new Map<string, Map<string, unknown>>();
  private bucket(store: string): Map<string, unknown> {
    let bucket = this.stores.get(store);
    if (!bucket) {
      bucket = new Map();
      this.stores.set(store, bucket);
    }
    return bucket;
  }
  async get(store: string, key: string): Promise<unknown> {
    return this.bucket(store).get(key);
  }
  async set(store: string, key: string, value: unknown): Promise<void> {
    this.bucket(store).set(key, value);
  }
  async delete(store: string, key: string): Promise<void> {
    this.bucket(store).delete(key);
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('website-builder', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('draft')) db.createObjectStore('draft');
      if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** IndexedDB backend (Chromium-class browsers); rejects when unavailable. */
export class IdbDraftBackend implements DraftBackend {
  private async run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await openDb();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const request = fn(tx.objectStore(store));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        tx.oncomplete = () => db.close();
        tx.onerror = () => db.close();
        tx.onabort = () => db.close();
      });
    } catch (error) {
      db.close();
      throw error;
    }
  }
  get(store: string, key: string): Promise<unknown> {
    return this.run(store, 'readonly', (s) => s.get(key) as IDBRequest<unknown>);
  }
  /**
   * Writes resolve on transaction COMMIT, not request success — a request
   * success followed by tab close could otherwise lose a "saved" draft.
   */
  private async runWrite(store: string, fn: (s: IDBObjectStore) => IDBRequest<unknown>): Promise<void> {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        const request = fn(tx.objectStore(store));
        request.onerror = () => reject(request.error);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      });
    } finally {
      db.close();
    }
  }
  set(store: string, key: string, value: unknown): Promise<void> {
    return this.runWrite(store, (s) => s.put(value, key) as IDBRequest<unknown>);
  }
  delete(store: string, key: string): Promise<void> {
    return this.runWrite(store, (s) => s.delete(key) as IDBRequest<unknown>);
  }
}

export interface DraftStore {
  load(): Promise<DraftData | null>;
  save(data: DraftData): Promise<void>;
  clear(): Promise<void>;
  /** True (and backs up) when a stored draft exists but fails to parse. */
  hasCorruptDraft(): Promise<boolean>;
  loadFolderHandle<T>(): Promise<StoredFolderHandle<T> | null>;
  saveFolderHandle(handle: unknown, projectId: string | null): Promise<void>;
  clearFolderHandle(): Promise<void>;
  /** True when backed by real IndexedDB (vs the in-memory fallback). */
  persistent: boolean;
}

function parseDraft(raw: unknown): DraftData | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const draft = raw as Record<string, unknown>;
  try {
    const project = parseProject(JSON.stringify(draft.project));
    if (project.pages.length === 0) return null;
    const pages: Record<string, PageFile> = {};
    const storedPages = draft.pages as Record<string, unknown> | undefined;
    for (const entry of project.pages) {
      const stored = storedPages?.[entry.id];
      if (!stored) return null;
      const page = parsePage(JSON.stringify(stored));
      if (page.id !== entry.id || page.slug !== entry.slug) return null;
      pages[entry.id] = page;
    }
    const assets: Record<string, Uint8Array> = {};
    const storedAssets = draft.assets as Record<string, unknown> | undefined;
    if (storedAssets) {
      for (const [path, bytes] of Object.entries(storedAssets)) {
        if (bytes instanceof Uint8Array) assets[path] = bytes;
      }
    }
    return {
      project,
      pages,
      assets,
      savedKey: typeof draft.savedKey === 'string' ? draft.savedKey : null,
      folderName: typeof draft.folderName === 'string' ? draft.folderName : null,
      folderProjectId: typeof draft.folderProjectId === 'string' ? draft.folderProjectId : null,
      savedAt: typeof draft.savedAt === 'number' ? draft.savedAt : 0,
    };
  } catch {
    return null;
  }
}

function parseStoredHandle<T>(raw: unknown): StoredFolderHandle<T> | null {
  if (typeof raw !== 'object' || raw === null || !('handle' in raw)) return null;
  const stored = raw as { handle: T; projectId?: unknown };
  return { handle: stored.handle, projectId: typeof stored.projectId === 'string' ? stored.projectId : null };
}

export function createDraftStore(backend: DraftBackend, persistent: boolean): DraftStore {
  return {
    persistent,
    async load() {
      return parseDraft(await backend.get('draft', DRAFT_KEY));
    },
    async save(data) {
      await backend.set('draft', DRAFT_KEY, { ...data, savedAt: Date.now() });
    },
    async clear() {
      await backend.delete('draft', DRAFT_KEY);
    },
    async hasCorruptDraft() {
      const raw = await backend.get('draft', DRAFT_KEY);
      if (raw === null || raw === undefined || parseDraft(raw) !== null) return false;
      // Preserve the unreadable record (it may hold the only copy of asset
      // bytes) under a separate backend key before any fallback autosave
      // overwrites it — structured clone keeps Uint8Array bytes intact,
      // unlike a localStorage JSON dump (review minor).
      try {
        await backend.set('draft', CORRUPT_BACKUP_KEY, raw);
      } catch {
        // Best effort.
      }
      return true;
    },
    async loadFolderHandle<T>() {
      return parseStoredHandle<T>(await backend.get('handles', HANDLE_KEY));
    },
    async saveFolderHandle(handle, projectId) {
      await backend.set('handles', HANDLE_KEY, { handle, projectId });
    },
    async clearFolderHandle() {
      await backend.delete('handles', HANDLE_KEY);
    },
  };
}

/** Default store: IndexedDB when present, memory otherwise (never throws). */
export function createDefaultDraftStore(): DraftStore {
  try {
    if (typeof indexedDB !== 'undefined') return createDraftStore(new IdbDraftBackend(), true);
  } catch {
    // Fall through to memory.
  }
  return createDraftStore(new MemoryDraftBackend(), false);
}

/** SHA-256 hex of asset bytes for dedupe (Q14); FNV-1a fallback off-secure-contexts. */
export async function hashBytes(bytes: Uint8Array): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
      return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fall through to the synchronous fallback.
  }
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return `fnv:${hash.toString(16)}`;
}
