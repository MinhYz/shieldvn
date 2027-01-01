import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0;
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function drawShield(size) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x - cx) / (size * 0.44);
      const ny = y / (size - 1);
      // Rounded shield silhouette
      const topLimit = 0.08;
      const sideLimit = ny < 0.52 ? 0.92 : Math.max(0, 0.92 * (1 - ((ny - 0.52) / 0.44) ** 1.35));
      const inShield = ny >= topLimit && ny <= 0.96 && Math.abs(nx) <= sideLimit;
      if (!inShield) continue;

      const idx = (y * size + x) * 4;
      const border = ny < topLimit + 0.09 || Math.abs(Math.abs(nx) - sideLimit) < 0.14;
      // Teal-emerald gradient + crisp inner checkmark
      const r = border ? 16 : Math.round(6 + ny * 10);
      const g = border ? 185 : Math.round(148 - ny * 48);
      const b = border ? 129 : Math.round(136 - ny * 18);

      // Checkmark path
      const px = x / size;
      const py = y / size;
      const d1 = Math.abs((py - 0.52) - (px - 0.30) * 1.05);
      const inSeg1 = px >= 0.27 && px <= 0.45 && py >= 0.47 && py <= 0.67 && d1 < 0.09;
      const d2 = Math.abs((py - 0.66) + (px - 0.44) * 1.08);
      const inSeg2 = px >= 0.43 && px <= 0.74 && py >= 0.33 && py <= 0.67 && d2 < 0.09;

      if (inSeg1 || inSeg2) {
        buf[idx] = 248;
        buf[idx + 1] = 250;
        buf[idx + 2] = 252;
        buf[idx + 3] = 255;
      } else {
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
        buf[idx + 3] = 255;
      }
    }
  }
  return encodePng(size, size, buf);
}

for (const size of [16, 48, 128]) {
  writeFileSync(join(outDir, `icon-${size}.png`), drawShield(size));
}
console.log('[ShieldVN] Generated PNG icons: 16x16, 48x48, 128x128');
