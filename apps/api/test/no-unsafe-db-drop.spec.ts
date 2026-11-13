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

/** Whole-db Redis commands are banned everywhere; helpers use SCAN + UNLINK on owned, prefixed keys. */
const UNSAFE_REDIS: RegExp[] = [
  /flush(db|all)/i,
  /\b\w*(redis|client|conn|admin)\w*\s*\.\s*keys\s*\(/i,
  /\.\s*(call|send_command|sendCommand)\s*\(\s*['"`]keys['"`]/i,
  /redis\.call\(\s*['"`]keys['"`]/i,
  /\.\s*keys\s*\(\s*['"`]/, // any receiver: x.keys('*') (Object.keys(obj) / map.keys() take no string literal)
  /\[\s*['"`]keys['"`]\s*\]/, // redis['keys']('*')
  /Command\(\s*['"`]keys/i, // new Command('keys', ...)
  /sendCommand[\s\S]{0,200}keys|keys[\s\S]{0,200}sendCommand/i, // sendCommand(['KEYS', '*']) and variants
];
export const unsafeRedisHits = (text: string): string[] => UNSAFE_REDIS.filter((r) => r.test(text)).map(String);

describe('unsafe redis access', () => {
  it('the detector flags the dangerous spellings and leaves benign ones alone', () => {
    for (const bad of ['await redis.flushdb()', 'r.FLUSHALL()', 'await redis.keys("*")', 'adminRedis.keys(`x*`)', "client.call('KEYS', '*')", 'this.redis.flushDb()', "r.keys('*')", 'x.keys(`user:*`)', "redis['keys']('*')", "new Command('keys', ['*'])", "redis.sendCommand(new Command('KEYS', ['*']))", "r.sendCommand(['KEYS', '*'])", "const c = ['KEYS','*']; r.sendCommand(c)"]) {
      expect(unsafeRedisHits(bad)).not.toEqual([]);
    }
    for (const ok of ['Object.keys(x)', 'map.keys()', 'limiter.counts.keys()', 'await redis.scan(cursor)', 'await redis.unlink(k)', 'Object.keys(headers).length', 'const ks = [...m.keys()]', "const cmd = new Command('scan', ['0'])", 'redis.sendCommand(new Command("scan"))']) {
      expect(unsafeRedisHits(ok)).toEqual([]);
    }
  });

  it('no FLUSHDB / FLUSHALL / KEYS anywhere in test/ or src/', () => {
    const bad = files.filter((f) => f.rel !== SELF && unsafeRedisHits(f.text).length > 0).map((f) => f.rel);
    expect(bad).toEqual([]);
  });
});
