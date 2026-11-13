// One-off generator for apps/api/data/geo/{provinces,cities}.json.
// Usage: node scripts/build-geo-data.mjs <dir containing ostan.json and shahr.json from npm package iran-cities-json@2.0.0>
// Only mechanical clean-ups are applied (documented in data/geo/README.md); no name is invented.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = process.argv[2];
if (!src) throw new Error('usage: node scripts/build-geo-data.mjs <package dir>');
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../data/geo');
mkdirSync(out, { recursive: true });

const norm = (s) => s.normalize('NFC').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim();
// Source writes "و" glued to the next word in three province names ("چهارمحال وبختیاری"); standard orthography has a space.
const fixAnd = (s) => s.replace(/ و(بختیاری|بلوچستان|بویراحمد)/g, ' و $1');

const ostan = JSON.parse(readFileSync(join(src, 'ostan.json'), 'utf8'));
const shahr = JSON.parse(readFileSync(join(src, 'shahr.json'), 'utf8'));

const provinces = ostan.map((p) => ({ code: p.id, name: fixAnd(norm(p.name)) })).sort((a, b) => a.code - b.code);

const seen = new Set();
const dropped = [];
const cities = [];
for (const c of [...shahr].sort((a, b) => a.id - b.id)) {
  const name = norm(c.name);
  // "تبریز1-" .. "تبریز4-" are numbered districts of Tabriz, not cities.
  if (/\d-$/.test(name)) { dropped.push(`${c.id} ${name} (numbered district)`); continue; }
  const key = `${c.ostan}|${name}`;
  if (seen.has(key)) { dropped.push(`${c.id} ${name} (duplicate in province ${c.ostan})`); continue; }
  seen.add(key);
  cities.push({ code: c.id, provinceCode: c.ostan, name });
}

writeFileSync(join(out, 'provinces.json'), JSON.stringify(provinces, null, 1) + '\n');
writeFileSync(join(out, 'cities.json'), JSON.stringify(cities, null, 1) + '\n');
console.log(`provinces=${provinces.length} cities=${cities.length} dropped=${dropped.length}`);
for (const d of dropped) console.log('dropped:', d);
