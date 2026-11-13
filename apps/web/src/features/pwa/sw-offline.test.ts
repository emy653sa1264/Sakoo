import { describe, expect, it, vi } from 'vitest';
import { LEGAL_LINKS, NAV_ITEMS } from '@/app/nav';
import { PUBLIC_SHELL_ROUTES, isPublicShellRoute } from './offline-routes';
import { swOfflineSource } from './sw-offline-source';

const ORIGIN = 'https://sakuu.ir';
const SHELL = new Response('shell');
const OFFLINE = new Response('offline');

type Listener = (event: { request: { mode: string; url: string }; respondWith: (p: Promise<Response>) => void }) => void;

/** Evaluates the generated worker script in a stub environment and returns a way to fire fetch events. */
function loadWorker(source: string, opts: { networkFails: boolean; missing?: string[] }) {
  let listener: Listener | undefined;
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, l: Listener) => {
      expect(type).toBe('fetch');
      listener = l;
    },
  };
  const networkResponse = new Response('network');
  const fetchStub = vi.fn(async () => {
    if (opts.networkFails) throw new TypeError('offline');
    return networkResponse;
  });
  const matched: string[] = [];
  // Only `match` exists: any attempt to store something (put/open/add) would throw.
  const caches = {
    match: vi.fn(async (name: string) => {
      matched.push(name);
      if (opts.missing?.includes(name)) return undefined;
      return name === '/index.html' ? SHELL : OFFLINE;
    }),
  };
  new Function('self', 'fetch', 'caches', source)(self, fetchStub, caches);
  const fire = async (mode: string, url: string) => {
    let responded: Promise<Response> | undefined;
    listener!({ request: { mode, url }, respondWith: (p) => (responded = p) });
    return responded;
  };
  return { fire, fetchStub, caches, matched, networkResponse };
}

describe('sw-offline.js behaviour', () => {
  const source = swOfflineSource();

  it('registers exactly one fetch listener and never stores anything itself', () => {
    expect(source).not.toMatch(/caches\.(put|open|add|delete)|\.put\(|\.addAll\(/);
    loadWorker(source, { networkFails: false });
  });

  it('navigation + network OK: the network response is passed through untouched', async () => {
    const w = loadWorker(source, { networkFails: false });
    const res = await w.fire('navigate', `${ORIGIN}/coaches`);
    expect(await res).toBe(w.networkResponse);
    expect(w.caches.match).not.toHaveBeenCalled();
  });

  it.each(PUBLIC_SHELL_ROUTES)('offline navigation to public route %s gets the precached shell', async (route) => {
    const w = loadWorker(source, { networkFails: true });
    expect(await (await w.fire('navigate', `${ORIGIN}${route}`))).toBe(SHELL);
    expect(w.matched).toEqual(['/index.html']);
  });

  it.each(['/login', '/register', '/panel', '/panel/student/home', '/profile', '/staff-notice', '/status', '/nope', '/coaches/123', '/api/auth/me'])(
    'offline navigation to %s gets offline.html, never the shell',
    async (path) => {
      const w = loadWorker(source, { networkFails: true });
      expect(await (await w.fire('navigate', `${ORIGIN}${path}?x=1`))).toBe(OFFLINE);
      expect(w.matched).toEqual(['/offline.html']);
    },
  );

  it('falls back to a plain 503 when even the offline page is missing', async () => {
    const w = loadWorker(source, { networkFails: true, missing: ['/offline.html'] });
    const res = (await (await w.fire('navigate', `${ORIGIN}/login`)))!;
    expect(res.status).toBe(503);
  });

  it.each([
    ['cors', `${ORIGIN}/api/sports`],
    ['no-cors', `${ORIGIN}/assets/app.js`],
    ['same-origin', `${ORIGIN}/api/auth/me`],
    ['', `${ORIGIN}/api/panel/student/home`],
  ])('does not intercept non-navigation requests (mode %j, %s)', async (mode, url) => {
    const w = loadWorker(source, { networkFails: true });
    expect(await w.fire(mode, url)).toBeUndefined();
    expect(w.fetchStub).not.toHaveBeenCalled();
    expect(w.caches.match).not.toHaveBeenCalled();
  });

  it('does not intercept cross-origin navigations', async () => {
    const w = loadWorker(source, { networkFails: true });
    expect(await w.fire('navigate', 'https://evil.example/coaches')).toBeUndefined();
  });
});

describe('public shell route list', () => {
  it('is one list: the self-contained matcher agrees with the exported constant', () => {
    for (const r of PUBLIC_SHELL_ROUTES) {
      expect(isPublicShellRoute(r)).toBe(true);
      if (r !== '/') expect(isPublicShellRoute(`${r}/`)).toBe(true);
    }
    expect(isPublicShellRoute('/coaches/1')).toBe(false);
    expect(isPublicShellRoute('/COACHES')).toBe(false);
  });

  it('contains every public nav and legal item', () => {
    for (const i of [...NAV_ITEMS, ...LEGAL_LINKS]) expect(PUBLIC_SHELL_ROUTES, i.to).toContain(i.to);
  });

  it('contains no auth-gated route', () => {
    for (const r of ['/login', '/register', '/panel', '/panel/student/home', '/profile', '/staff-notice', '/status']) {
      expect(isPublicShellRoute(r), r).toBe(false);
      expect(PUBLIC_SHELL_ROUTES as readonly string[]).not.toContain(r);
    }
  });
});
