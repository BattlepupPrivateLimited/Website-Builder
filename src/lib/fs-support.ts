/**
 * Feature probe for the File System Access API. Kept in its own tiny module
 * so UI that only needs the boolean (toolbar capability flag) does not pull
 * the folder adapter into the initial bundle.
 */
export function supportsFileSystemAccess(): boolean {
  return typeof (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}
