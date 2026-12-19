import { MAX_ZIP_TOTAL_BYTES } from './download';

/**
 * File System Access project-folder adapter (M4, SPEC-0003). Narrow local
 * typings keep this independent of lib.dom version differences; only the
 * directory/file operations the adapter actually uses are declared.
 */

export interface FsFileHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(data: BufferSource | string): Promise<void>;
    close(): Promise<void>;
  }>;
}

export interface FsDirectoryHandle {
  kind: 'directory';
  name: string;
  entries(): AsyncIterableIterator<[string, FsFileHandle | FsDirectoryHandle]>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FsDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FsFileHandle>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
  queryPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
}

type ShowDirectoryPicker = (options?: { mode?: 'read' | 'readwrite' }) => Promise<FsDirectoryHandle>;

export function supportsFileSystemAccess(): boolean {
  return typeof (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

/** Pick a project folder for reading + writing. Null when cancelled/unsupported. */
export async function pickProjectFolder(): Promise<FsDirectoryHandle | null> {
  const picker = (globalThis as { showDirectoryPicker?: ShowDirectoryPicker }).showDirectoryPicker;
  if (!picker) return null;
  try {
    return await picker({ mode: 'readwrite' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}

/** Request (if needed) readwrite permission on a restored/picked handle. */
export async function ensureReadWritePermission(handle: FsDirectoryHandle): Promise<boolean> {
  try {
    if (handle.queryPermission) {
      const state = await handle.queryPermission({ mode: 'readwrite' });
      if (state === 'granted') return true;
    }
    if (handle.requestPermission) {
      const state = await handle.requestPermission({ mode: 'readwrite' });
      return state === 'granted';
    }
    return true; // No permission API exposed (e.g. test fakes): treat as granted.
  } catch {
    return false;
  }
}

async function readFileBytes(handle: FsFileHandle): Promise<Uint8Array> {
  const file = await handle.getFile();
  return new Uint8Array(await file.arrayBuffer());
}

interface PendingFile {
  path: string;
  handle: FsFileHandle;
}

/** Recursively collect files under `dir` (nested page slugs live in subfolders). */
async function collectFiles(
  dir: FsDirectoryHandle,
  prefix: string,
  pending: PendingFile[],
  limitDepth: number,
): Promise<void> {
  if (limitDepth < 0) return;
  for await (const [name, entry] of dir.entries()) {
    if (entry.kind === 'file') pending.push({ path: `${prefix}/${name}`, handle: entry });
    else if (entry.kind === 'directory') await collectFiles(entry, `${prefix}/${name}`, pending, limitDepth - 1);
  }
}

/**
 * Read the managed project tree (project.json, pages (recursive),
 * assets (flat)) from a folder. Other files are ignored. Declared sizes are
 * summed before any bytes are read so an oversized tree fails fast.
 * Returns an empty tree when the folder has no `project.json`
 * (caller decides create-vs-error).
 */
export async function readProjectFolder(handle: FsDirectoryHandle): Promise<Record<string, Uint8Array>> {
  const pending: PendingFile[] = [];
  for await (const [name, entry] of handle.entries()) {
    if (entry.kind === 'file' && name === 'project.json') {
      pending.push({ path: 'project.json', handle: entry });
    } else if (entry.kind === 'directory' && name === 'pages') {
      await collectFiles(entry, 'pages', pending, 32);
    } else if (entry.kind === 'directory' && name === 'assets') {
      // Assets are flat (single segment under assets/); subfolders are skipped.
      for await (const [childName, child] of entry.entries()) {
        if (child.kind === 'file') pending.push({ path: `assets/${childName}`, handle: child });
      }
    }
  }

  let total = 0;
  for (const item of pending) {
    const file = await item.handle.getFile();
    total += file.size;
    if (total > MAX_ZIP_TOTAL_BYTES) throw new Error('Project folder exceeds the 200 MB safety limit.');
  }
  const out: Record<string, Uint8Array> = {};
  for (const item of pending) out[item.path] = await readFileBytes(item.handle);
  return out;
}

async function writeFileBytes(dir: FsDirectoryHandle, name: string, content: string | Uint8Array): Promise<void> {
  const fileHandle = await dir.getFileHandle(name, { create: true });
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(content as BufferSource);
  } finally {
    await writable.close().catch(() => undefined);
  }
}

async function ensureDir(root: FsDirectoryHandle, segments: string[]): Promise<FsDirectoryHandle> {
  let dir = root;
  for (const segment of segments) dir = await dir.getDirectoryHandle(segment, { create: true });
  return dir;
}

/**
 * Write the project file tree into a bound folder and delete stale managed
 * files (`pages/*.json`, `assets/*` not in the new tree, Q8). Files outside
 * the managed prefixes are never touched. Throws on permission/IO failure
 * so the caller keeps dirty state (Q27).
 */
export async function writeProjectFolder(
  handle: FsDirectoryHandle,
  files: Record<string, string | Uint8Array>,
): Promise<void> {
  // Assets and pages first, project.json last, stale cleanup only after
  // every write succeeded — a mid-write failure never leaves a new
  // project.json pointing at missing pages.
  await writeFileTree(handle, files);

  const wanted = new Set(Object.keys(files));
  const prune = async (dir: FsDirectoryHandle, prefix: string, recursive: boolean, depth = 32): Promise<void> => {
    for await (const [name, entry] of [...(await collectEntries(dir))]) {
      const path = `${prefix}/${name}`;
      if (entry.kind === 'file') {
        if (!wanted.has(path)) await dir.removeEntry(name);
      } else if (recursive && depth > 0) {
        await prune(entry, path, true, depth - 1);
        // Best effort: drop the now-empty stale subdirectory.
        try {
          await dir.removeEntry(name);
        } catch {
          // Non-empty (or unsupported): leave it.
        }
      }
    }
  };
  for (const managed of ['pages', 'assets'] as const) {
    let dir: FsDirectoryHandle;
    try {
      dir = await handle.getDirectoryHandle(managed);
    } catch {
      continue; // No such folder yet.
    }
    await prune(dir, managed, managed === 'pages');
  }
}

/**
 * Write every entry of a relative-path file map under `handle`, creating
 * subdirectories as needed (`project.json` last when present, so a
 * mid-write failure never leaves it pointing at missing files). Shared by
 * project save and site export-to-folder (SPEC-0006 R7) — writing only,
 * no pruning: callers decide what stale cleanup means for their tree.
 */
export async function writeFileTree(
  handle: FsDirectoryHandle,
  files: Record<string, string | Uint8Array>,
): Promise<void> {
  const ordered = Object.entries(files).sort(([a], [b]) =>
    a === 'project.json' ? 1 : b === 'project.json' ? -1 : a.localeCompare(b),
  );
  for (const [path, content] of ordered) {
    const segments = path.split('/');
    const dir = segments.length > 1 ? await ensureDir(handle, segments.slice(0, -1)) : handle;
    await writeFileBytes(dir, segments[segments.length - 1], content);
  }
}

/** All file paths under `handle`, relative, recursive (bounded depth). */
export async function listFileTreePaths(handle: FsDirectoryHandle): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: FsDirectoryHandle, prefix: string, depth: number): Promise<void> => {
    if (depth < 0) return;
    for (const [name, entry] of await collectEntries(dir)) {
      const path = prefix ? `${prefix}/${name}` : name;
      if (entry.kind === 'file') out.push(path);
      else await walk(entry, path, depth - 1);
    }
  };
  await walk(handle, '', 32);
  return out;
}

/**
 * Delete files under `handle` that are absent from `keep` and match
 * `shouldPrune`, then drop directories left empty. Returns removed paths.
 * Only ever called on the managed `dist-site/` export folder.
 */
export async function pruneFileTree(
  handle: FsDirectoryHandle,
  keep: ReadonlySet<string>,
  shouldPrune: (path: string) => boolean,
): Promise<string[]> {
  const removed: string[] = [];
  const walk = async (dir: FsDirectoryHandle, prefix: string, depth: number): Promise<void> => {
    for (const [name, entry] of await collectEntries(dir)) {
      const path = prefix ? `${prefix}/${name}` : name;
      if (entry.kind === 'file') {
        if (!keep.has(path) && shouldPrune(path)) {
          await dir.removeEntry(name);
          removed.push(path);
        }
      } else if (depth > 0) {
        await walk(entry, path, depth - 1);
        try {
          await dir.removeEntry(name);
        } catch {
          // Non-empty (unmanaged files remain): leave it.
        }
      }
    }
  };
  await walk(handle, '', 32);
  return removed;
}

const SITE_MANAGED_ROOT_FILES = new Set(['styles.css', 'runtime.js', 'robots.txt', 'sitemap.xml']);

/**
 * Which paths in an export folder are managed site outputs (SPEC-0006 R7):
 * every `.html` page, the shared stylesheet/runtime/robots/sitemap, and
 * everything under `assets/`. Anything else in `dist-site/` is the user's.
 */
export function isManagedSiteOutput(path: string): boolean {
  return SITE_MANAGED_ROOT_FILES.has(path) || path.startsWith('assets/') || path.endsWith('.html');
}

async function collectEntries(
  dir: FsDirectoryHandle,
): Promise<Array<[string, FsFileHandle | FsDirectoryHandle]>> {
  const out: Array<[string, FsFileHandle | FsDirectoryHandle]> = [];
  for await (const entry of dir.entries()) out.push(entry);
  return out;
}
