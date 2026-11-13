// Generates PLACEHOLDER PWA icons (flat primary square + a plain white triangle). No logo, no text.
// Pure Node (zlib only). Run: pnpm --filter web icons. Replace the PNGs when real logo files exist.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const out = path.resolve(import.meta.dirname, '../public/icons');
const PRIMARY = [0x0b, 0x3d, 0x91];
const WHITE = [0xff, 0xff, 0xff];

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

/** scale = size of the triangle relative to the canvas (maskable keeps it inside the 80% safe zone). */
function png(size, scale) {
  const rows = [];
  const half = (size * scale) / 2;
  const cx = size / 2;
  const top = size / 2 - half;
  const bottom = size / 2 + half;
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 3);
    for (let x = 0; x < size; x++) {
      let inside = false;
      if (y >= top && y <= bottom) {
        const w = ((y - top) / (bottom - top)) * half; // triangle widens towards the base
        inside = Math.abs(x - cx) <= w;
      }
      const [r, g, b] = inside ? WHITE : PRIMARY;
      row.set([r, g, b], 1 + x * 3);
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, 'icon-192.png'), png(192, 0.5));
writeFileSync(path.join(out, 'icon-512.png'), png(512, 0.5));
writeFileSync(path.join(out, 'icon-maskable-512.png'), png(512, 0.4));
console.log('placeholder icons written to', out);
