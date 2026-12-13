/**
 * Generates the PWA icons and favicon without any image dependencies.
 * Run with: npm run icons
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const iconDir = resolve(root, 'public', 'icons');
mkdirSync(iconDir, { recursive: true });

// ------------------------------------------------------------ PNG encoding

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(size, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    Buffer.from(pixels.buffer, pixels.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1,
    );
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// -------------------------------------------------------------- icon art

const BG_TOP = [124, 108, 246];
const BG_BOTTOM = [58, 47, 143];

function roundRectSdf(x, y, cx, cy, w, h, r) {
  const qx = Math.abs(x - cx) - (w / 2 - r);
  const qy = Math.abs(y - cy) - (h / 2 - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

function segmentDistance(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0
      ? 0
      : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lengthSq));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

/** Node-tree glyph in normalized 0..1 space. */
function insideGlyph(x, y) {
  const half = 0.0175;
  const shapes = [
    roundRectSdf(x, y, 0.5, 0.29, 0.34, 0.18, 0.055),
    roundRectSdf(x, y, 0.29, 0.7, 0.28, 0.16, 0.045),
    roundRectSdf(x, y, 0.71, 0.7, 0.28, 0.16, 0.045),
  ];
  const lines = [
    segmentDistance(x, y, 0.5, 0.38, 0.5, 0.5),
    segmentDistance(x, y, 0.5, 0.5, 0.29, 0.5),
    segmentDistance(x, y, 0.5, 0.5, 0.71, 0.5),
    segmentDistance(x, y, 0.29, 0.5, 0.29, 0.62),
    segmentDistance(x, y, 0.71, 0.5, 0.71, 0.62),
  ];
  return Math.min(...shapes) <= 0 || Math.min(...lines) <= half;
}

function renderIcon(size, { maskable = false, rounded = true } = {}) {
  const pixels = new Uint8Array(size * size * 4);
  const scale = maskable ? 0.76 : 1;
  const samples = 3;
  const total = samples * samples;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let covered = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = (x + (sx + 0.5) / samples) / size;
          const py = (y + (sy + 0.5) / samples) / size;

          const bgInside =
            maskable || !rounded || roundRectSdf(px, py, 0.5, 0.5, 1, 1, 0.22) <= 0;
          if (!bgInside) continue;

          let cr = BG_TOP[0] + (BG_BOTTOM[0] - BG_TOP[0]) * py;
          let cg = BG_TOP[1] + (BG_BOTTOM[1] - BG_TOP[1]) * py;
          let cb = BG_TOP[2] + (BG_BOTTOM[2] - BG_TOP[2]) * py;

          const gx = (px - 0.5) / scale + 0.5;
          const gy = (py - 0.5) / scale + 0.5;
          if (gx >= 0 && gx <= 1 && gy >= 0 && gy <= 1 && insideGlyph(gx, gy)) {
            cr = 255;
            cg = 255;
            cb = 255;
          }

          r += cr;
          g += cg;
          b += cb;
          covered++;
        }
      }

      const index = (y * size + x) * 4;
      pixels[index] = covered ? Math.round(r / covered) : 0;
      pixels[index + 1] = covered ? Math.round(g / covered) : 0;
      pixels[index + 2] = covered ? Math.round(b / covered) : 0;
      pixels[index + 3] = Math.round((covered / total) * 255);
    }
  }

  return encodePng(size, pixels);
}

const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#7c6cf6"/>
      <stop offset="1" stop-color="#3a2f8f"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="14" fill="url(#bg)"/>
  <g fill="#fff">
    <rect x="21" y="13" width="22" height="12" rx="3.5"/>
    <rect x="10" y="39" width="18" height="10" rx="3"/>
    <rect x="36" y="39" width="18" height="10" rx="3"/>
  </g>
  <g stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none">
    <path d="M32 25v7M32 32H19v7M32 32h13v7"/>
  </g>
</svg>
`;

writeFileSync(resolve(iconDir, 'icon-192.png'), renderIcon(192));
writeFileSync(resolve(iconDir, 'icon-512.png'), renderIcon(512));
writeFileSync(resolve(iconDir, 'icon-512-maskable.png'), renderIcon(512, { maskable: true }));
writeFileSync(resolve(iconDir, 'apple-touch-icon.png'), renderIcon(180, { rounded: false }));
writeFileSync(resolve(root, 'public', 'favicon.svg'), FAVICON);

console.log('Generated public/favicon.svg and PWA icons in public/icons/.');
