import { unzipSync, zipSync } from 'fflate';
import type { FileTree } from '../core/projectFiles';

/**
 * ZIP read/write via fflate (ADR-0006, Q1). Import guards run BEFORE any
 * inflation: the central directory is pre-parsed for entry count and
 * declared uncompressed sizes, so a crafted zip bomb is rejected from
 * metadata alone (review fix for the pre-inflation OOM hole).
 */

export const MAX_ZIP_ENTRIES = 10_000;
export const MAX_ZIP_TOTAL_BYTES = 200 * 1024 * 1024;

export interface ZipLimits {
  maxEntries: number;
  maxTotalBytes: number;
}

const encoder = new TextEncoder();

function assertSafeEntryName(name: string): void {
  if (
    name.startsWith('/') ||
    name.includes('\\') ||
    /^[a-zA-Z]:/.test(name) ||
    name.split('/').includes('..')
  ) {
    throw new Error(`Unsafe ZIP entry path: "${name}".`);
  }
}

/**
 * Parse the ZIP central directory (End Of Central Directory record at the
 * tail) and enforce entry-count/total-size limits from declared metadata.
 * Throws on malformed archives before fflate touches decompression.
 */
export function assertZipWithinLimits(data: Uint8Array, limits: ZipLimits = { maxEntries: MAX_ZIP_ENTRIES, maxTotalBytes: MAX_ZIP_TOTAL_BYTES }): void {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  // Find EOCD: signature 0x06054b50, scanning back over the max comment (64KiB).
  const min = Math.max(0, data.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = data.length - 22; i >= min; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('Could not read that ZIP file (corrupt or unsupported).');

  // Bound BOTH EOCD count fields: fflate reads entries-on-this-disk (+8)
  // while the total (+10) is what other tools write — a mismatch must not
  // smuggle extra entries past the pre-parse (review major).
  const diskEntries = view.getUint16(eocd + 8, true);
  const totalEntries = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  const declaredEntries = Math.max(diskEntries, totalEntries);
  if (declaredEntries > limits.maxEntries) {
    throw new Error(`ZIP contains too many entries (${declaredEntries} > ${limits.maxEntries}).`);
  }
  if (cdOffset + cdSize > data.length) throw new Error('Could not read that ZIP file (corrupt or unsupported).');

  let total = 0;
  let cursor = cdOffset;
  for (let n = 0; n < declaredEntries; n++) {
    if (cursor + 46 > data.length || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('Could not read that ZIP file (corrupt or unsupported).');
    }
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    total += uncompressedSize;
    if (total > limits.maxTotalBytes) {
      throw new Error('ZIP expands beyond the 200 MB safety limit.');
    }
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  if (cursor !== cdOffset + cdSize) {
    throw new Error('Could not read that ZIP file (corrupt or unsupported).');
  }
}

export function zipFiles(files: FileTree): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(files)) {
    assertSafeEntryName(path);
    entries[path] = typeof content === 'string' ? encoder.encode(content) : content;
  }
  return zipSync(entries, { level: 6 });
}

export function unzipBytes(data: Uint8Array, limits?: ZipLimits): Record<string, Uint8Array> {
  assertZipWithinLimits(data, limits);
  let inflated: Record<string, Uint8Array>;
  try {
    inflated = unzipSync(data);
  } catch {
    throw new Error('Could not read that ZIP file (corrupt or unsupported).');
  }
  const out: Record<string, Uint8Array> = {};
  let actualTotal = 0;
  for (const [name, bytes] of Object.entries(inflated)) {
    if (name.endsWith('/')) continue; // directory placeholder
    assertSafeEntryName(name);
    actualTotal += bytes.length;
    out[name] = bytes;
  }
  // Defence in depth: actuals must satisfy the same limits as declared.
  const effective = limits ?? { maxEntries: MAX_ZIP_ENTRIES, maxTotalBytes: MAX_ZIP_TOTAL_BYTES };
  if (Object.keys(out).length > effective.maxEntries || actualTotal > effective.maxTotalBytes) {
    throw new Error('ZIP exceeds safety limits (entry count or expanded size).');
  }
  return out;
}

export function downloadBytes(filename: string, bytes: Uint8Array, mime = 'application/zip'): void {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
