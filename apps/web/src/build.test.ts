import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cachePolicyFor } from '@/features/pwa/cache-rules';
import { swOfflineSource } from '@/features/pwa/sw-offline-source';

const webRoot = path.resolve(import.meta.dirname, '..');
const outDir = mkdtempSync(path.join(tmpdir(), 'sakko-web-build-'));
const read = (f: string) => readFileSync(path.join(outDir, f), 'utf8');

beforeAll(() => {
  const viteBin = path.join(path.dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin/vite.js');
  execFileSync(process.execPath, [viteBin, 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: webRoot,
    env: { ...process.env, NODE_ENV: 'production', BUILD_NUMBER: '4242' },
    stdio: 'pipe',
  });
}, 180_000);
afterAll(() => rmSync(outDir, { recursive: true, force: true }));

describe('built manifest', () => {
  it('has the brand values and installability fields', () => {
    const m = JSON.parse(read('manifest.webmanifest'));
    expect(m).toMatchObject({
      name: 'سکو',
      short_name: 'سکو',
      lang: 'fa',
      dir: 'rtl',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      theme_color: '#0B3D91',
      background_color: '#F7F9FC',
    });
    const sizes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
    expect(sizes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));
    for (const i of m.icons) expect(existsSync(path.join(outDir, i.src.replace(/^\//, '')))).toBe(true);
  });

  it('ships the offline page, the placeholder-icon README source and static html attributes', () => {
    expect(read('offline.html')).toContain('اتصال اینترنت برقرار نیست');
    expect(read('index.html')).toMatch(/<html lang="fa" dir="rtl">/);
    expect(readdirSync(outDir)).toContain('sw.js');
  });

  it('injects __APP_BUILD__ from BUILD_NUMBER', () => {
    const assets = readdirSync(path.join(outDir, 'assets')).filter((f) => f.endsWith('.js'));
    expect(assets.some((f) => /\b4242\b/.test(readFileSync(path.join(outDir, 'assets', f), 'utf8')))).toBe(true);
  });
});

describe('built sw.js', () => {
  it('precaches the shell and offline page, and falls back to offline.html for navigations', () => {
    const sw = read('sw.js');
    expect(sw).toContain('precacheAndRoute');
    expect(sw).toContain('offline.html');
    expect(sw).toContain('index.html');
    expect(read('sw-offline.js')).toBe(swOfflineSource());
    expect(read('sw-offline.js')).toContain('/offline.html');
    expect(read('sw-offline.js')).toContain('/index.html');
  });

  it('has exactly one runtime route, NetworkFirst, 7 days / 50 entries, and mentions no sensitive API prefix', () => {
    const sw = read('sw.js');
    expect(sw.match(/registerRoute/g)).toHaveLength(1);
    expect(sw.match(/NetworkFirst/g)).toHaveLength(1);
    expect(sw).toMatch(/maxEntries:50/);
    expect(sw).toMatch(/maxAgeSeconds:604800/); // 7 days
    for (const banned of ['StaleWhileRevalidate', 'CacheFirst', 'NetworkOnly', 'BackgroundSync']) expect(sw).not.toContain(banned);
    // Sensitive prefixes have no handler at all: they must not even be named in the worker.
    for (const p of ['/api/auth', '/api/panel', '/api/documents', '/api/registration', '/api/admin', '/api/profile']) {
      expect(sw, p).not.toContain(p);
    }
    // The only /api paths named are the three public GET prefixes.
    expect(sw.match(/\/api\/[a-z/-]+/g)?.sort()).toEqual(['/api/geo/', '/api/settings/public', '/api/sports', '/api/sports/']);
  });

  it('routes exactly like cachePolicyFor (the matcher in sw.js is the real function)', () => {
    const sw = read('sw.js');
    const m = sw.match(/registerRoute\((\(\{url:\w+,request:\w+\}\)=>.+?),new \w+\.NetworkFirst/s);
    expect(m, 'matcher not found in sw.js').not.toBeNull();
    const matcher = new Function('self', `return ${m![1]}`)({ location: { origin: 'https://sakuu.ir' } }) as (c: { url: URL; request: { method: string } }) => boolean;
    const base = 'https://sakuu.ir';
    const cases: [string, string][] = [
      ['GET', '/api/settings/public'], ['GET', '/api/geo/provinces'], ['GET', '/api/sports'], ['POST', '/api/sports'],
      ['GET', '/api/auth/me'], ['POST', '/api/auth/login'], ['GET', '/api/panel/student/home'], ['GET', '/api/documents'],
      ['GET', '/api/registration/x'], ['GET', '/api/admin/users'], ['GET', '/api/profile'], ['GET', '/api/foo'],
      ['GET', '/api/geo/provinces?X-Amz-Signature=a'], ['GET', 'https://evil.example/api/sports'], ['GET', '//evil.com/api/geo/provinces'], ['GET', 'https://s3.example.com/k.jpg'], ['GET', '/assets/a.js'], ['GET', '/'],
    ];
    for (const [method, p] of cases) {
      const url = new URL(p, base);
      expect(matcher({ url, request: { method } }), `${method} ${p}`).toBe(cachePolicyFor(url, method, base) === 'network-first');
    }
  });
});
