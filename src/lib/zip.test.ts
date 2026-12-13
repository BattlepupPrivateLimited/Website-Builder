import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { assertZipWithinLimits, unzipBytes, zipFiles } from './zip';

describe('zipFiles/unzipBytes', () => {
  it('round-trips text and binary entries', () => {
    const bytes = zipFiles({ 'index.html': '<h1>Hi</h1>', 'assets/a.bin': new Uint8Array([0, 1, 2, 255]) });
    const back = unzipBytes(bytes);
    expect(new TextDecoder().decode(back['index.html'])).toBe('<h1>Hi</h1>');
    expect(back['assets/a.bin']).toEqual(new Uint8Array([0, 1, 2, 255]));
  });

  it('rejects path-traversal and absolute entry names', () => {
    const evil = zipSync({ '../evil.txt': new TextEncoder().encode('x') });
    expect(() => unzipBytes(evil)).toThrow(/Unsafe ZIP entry path/);
    expect(() => zipFiles({ '/abs.txt': 'x' })).toThrow(/Unsafe ZIP entry path/);
  });

  it('rejects corrupt archives with a readable error', () => {
    expect(() => unzipBytes(new Uint8Array([1, 2, 3]))).toThrow(/Could not read/);
  });

  it('rejects oversized archives from central-directory metadata before inflation (review blocker 2)', () => {
    const good = zipFiles({ 'a.txt': 'hello' });
    // Forge the declared uncompressed size in the central directory header.
    const forged = new Uint8Array(good);
    const view = new DataView(forged.buffer, forged.byteOffset, forged.byteLength);
    let cd = -1;
    for (let i = forged.length - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x06054b50) break;
      if (view.getUint32(i, true) === 0x02014b50) {
        cd = i;
        break;
      }
    }
    // Central headers precede EOCD; scan from the end for the first one.
    expect(cd).toBe(-1); // first central header is found below by scanning forward
    let offset = -1;
    for (let i = 0; i < forged.length - 4; i++) {
      if (view.getUint32(i, true) === 0x02014b50) {
        offset = i;
        break;
      }
    }
    expect(offset).toBeGreaterThanOrEqual(0);
    view.setUint32(offset + 24, 0x7fffffff, true); // declared uncompressed size
    expect(() => assertZipWithinLimits(forged)).toThrow(/200 MB/);
    expect(() => unzipBytes(forged)).toThrow(/200 MB/);
  });

  it('rejects archives whose EOCD disk-entry count disagrees with the total (review major)', () => {
    const good = zipFiles({ 'a.txt': 'a', 'b.txt': 'b', 'c.txt': 'c' });
    const forged = new Uint8Array(good);
    const view = new DataView(forged.buffer, forged.byteOffset, forged.byteLength);
    let eocd = -1;
    for (let i = forged.length - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    expect(eocd).toBeGreaterThanOrEqual(0);
    // Inflate only the disk-count field fflate actually reads (+8); the
    // pre-parse must still reject via that field or the cdSize mismatch.
    view.setUint16(eocd + 8, 0xffff, true);
    expect(() => unzipBytes(forged)).toThrow(/too many entries|Could not read/);
  });

  it('honours injectable limits for entry count', () => {
    const bytes = zipFiles({ 'a.txt': 'a', 'b.txt': 'b' });
    expect(() => unzipBytes(bytes, { maxEntries: 1, maxTotalBytes: 1024 })).toThrow(/too many entries/);
    expect(unzipBytes(bytes, { maxEntries: 10, maxTotalBytes: 1024 })['a.txt']).toBeDefined();
  });
});
