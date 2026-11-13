import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = join(__dirname, '..');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    if (n === 'node_modules' || n === 'dist') return [];
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });
const files = [...walk(join(root, 'test')), ...walk(join(root, 'src'))].map((f) => ({
  rel: relative(root, f).split(sep).join('/'),
  text: readFileSync(f, 'utf8'),
}));
const HELPER = 'test/helpers/mongo.ts';
const SELF = 'test/no-unsafe-db-drop.spec.ts';

describe('unsafe database access', () => {
  it('scans a non-trivial set of files', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it('dropDatabase( appears only in the guarded helper', () => {
    const bad = files.filter((f) => f.rel !== HELPER && f.rel !== SELF && /dropDatabase\s*\(/.test(f.text)).map((f) => f.rel);
    expect(bad).toEqual([]);
  });

  it('no file outside the helper connects with a URI built from process.env.MONGO_URI', () => {
    const bad = files
      .filter((f) => f.rel !== HELPER && f.rel !== SELF)
      .filter((f) => /process\.env\.MONGO_URI/.test(f.text) && /mongoose\.connect\s*\(|new\s+MongoClient\s*\(|createConnection\s*\(/.test(f.text))
      .map((f) => f.rel);
    expect(bad).toEqual([]);
  });
});
