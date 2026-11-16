// Post-build bundle budget: fails the build when any JS chunk in dist/assets exceeds the limit.
// Usage: node scripts/check-bundle.mjs [limitKB=500]
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const limitKB = Number(process.argv[2] ?? 500);
const dir = fileURLToPath(new URL('../dist/assets/', import.meta.url));
const chunks = readdirSync(dir)
  .filter((f) => f.endsWith('.js'))
  .map((f) => ({ f, kb: statSync(join(dir, f)).size / 1000 }))
  .sort((a, b) => b.kb - a.kb);

if (!chunks.length) {
  console.error('check-bundle: no JS chunks found in dist/assets — run vite build first.');
  process.exit(1);
}
const over = chunks.filter((c) => c.kb > limitKB);
const top = chunks
  .slice(0, 3)
  .map((c) => `${c.f} ${c.kb.toFixed(1)} kB`)
  .join(', ');
if (over.length) {
  console.error(`check-bundle: ${over.length} chunk(s) over ${limitKB} kB: ${over.map((c) => `${c.f} ${c.kb.toFixed(1)} kB`).join(', ')}`);
  process.exit(1);
}
console.log(`check-bundle: ${chunks.length} chunks, all ≤ ${limitKB} kB (largest: ${top})`);
