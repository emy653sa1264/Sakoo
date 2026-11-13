import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { paths } from '@sakko/contract';
import { AUTH_PATHS, ApiError, createApiClient } from '../src/api';
import { createApiClientForTest } from '../src/api/client';
import * as publicApi from '../src/api';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const expired = () => json(401, { code: 'TOKEN_EXPIRED', message: 'expired' });
const REFRESH = '/api/auth/refresh';

type Call = {
  path: string;
  method: string;
  headers: Headers;
  credentials?: string;
  body: unknown;
  signal?: AbortSignal | null;
};
/** One stub: records every call; handler(call, perPathCount) decides the response. */
function stub(handler: (c: Call, n: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const counts = new Map<string, number>();
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : null;
    const url = new URL(req ? req.url : String(input), 'http://x');
    const c: Call = {
      path: url.pathname + url.search,
      method: (req ? req.method : (init?.method ?? 'GET')).toUpperCase(),
      headers: new Headers(req ? req.headers : init?.headers),
      credentials: req ? req.credentials : init?.credentials,
      body: req ? await req.clone().text() : init?.body,
      signal: req ? req.signal : init?.signal,
    };
    calls.push(c);
    counts.set(c.path, (counts.get(c.path) ?? 0) + 1);
    return handler(c, counts.get(c.path)!);
  }) as typeof fetch;
  return { calls, fetchImpl, count: (suffix: string) => calls.filter((c) => c.path.endsWith(suffix)).length };
}
const BASE = 'http://x';
const mk = (s: { fetchImpl: typeof fetch }, extra: { onSessionExpired?: () => void } = {}) =>
  createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl, ...extra });

/** 401 TOKEN_EXPIRED on the first hit of every non-refresh path, 200 afterwards; refresh answers `refreshRes`. */
const expireOnce = (refreshRes: () => Response | Promise<Response>) => (c: Call, n: number) =>
  c.path.endsWith(REFRESH) ? refreshRes() : n === 1 ? expired() : json(200, { ok: true });

describe('AUTH_PATHS', () => {
  it('has all entries', () =>
    expect(Object.keys(AUTH_PATHS).sort()).toEqual(['login', 'logout', 'me', 'otpRequest', 'otpVerify', 'refresh']));
  it('every AUTH_PATHS entry is a key of the generated contract paths', () => {
    // Compile time: every value must be a key of the generated `paths` type.
    const typed: (keyof paths)[] = Object.values(AUTH_PATHS);
    // Runtime: the same check against the committed OpenAPI document the types are generated from.
    const doc = JSON.parse(readFileSync(resolve(process.cwd(), '../contract/openapi.json'), 'utf8')) as { paths: object };
    for (const p of typed) expect(Object.keys(doc.paths)).toContain(p);
  });
});

describe('headers', () => {
  it('GET: x-sakko-client web, credentials include, no x-requested-with', async () => {
    const s = stub(() => json(200, { ok: 1 }));
    await mk(s).request('GET', '/api/thing');
    expect(s.calls[0].headers.get('x-sakko-client')).toBe('web');
    expect(s.calls[0].headers.get('x-requested-with')).toBeNull();
    expect(s.calls[0].credentials).toBe('include');
  });
  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('%s adds x-requested-with', async (m) => {
    const s = stub(() => json(200, {}));
    await mk(s).request(m, '/api/thing', { a: 1 });
    expect(s.calls[0].headers.get('x-requested-with')).toBe('sakko-web');
    expect(s.calls[0].headers.get('x-sakko-client')).toBe('web');
  });
  it('caller headers cannot override the security headers but can add others', async () => {
    const s = stub(() => json(200, {}));
    await mk(s).request('POST', '/api/thing', {}, {
      headers: { 'x-sakko-client': 'evil', 'X-Requested-With': 'evil', 'x-extra': '1' },
    });
    expect(s.calls[0].headers.get('x-sakko-client')).toBe('web');
    expect(s.calls[0].headers.get('x-requested-with')).toBe('sakko-web');
    expect(s.calls[0].headers.get('x-extra')).toBe('1');
  });
  it('contract health client also gets the headers and returns typed data for 200 and 503', async () => {
    const s = stub((_c, n) =>
      n === 1 ? json(200, { status: 'ok', mongo: true, redis: true }) : json(503, { status: 'degraded', mongo: false, redis: true }),
    );
    const api = mk(s);
    expect((await api.health.getHealth()).status).toBe('ok');
    expect((await api.health.getHealth()).status).toBe('degraded');
    expect(s.calls[0].headers.get('x-sakko-client')).toBe('web');
    expect(s.calls[0].credentials).toBe('include');
  });
  it('does not expose the raw contract http client', () => {
    expect('http' in mk(stub(() => json(200, {})))).toBe(false);
  });
  it('baseUrl defaults to empty string (relative path)', async () => {
    let seen = '';
    const fetchImpl = (async (i: RequestInfo | URL) => {
      seen = String(i);
      return json(200, {});
    }) as typeof fetch;
    await createApiClient({ fetchImpl }).request('GET', '/api/thing');
    expect(seen).toBe('/api/thing');
  });
});

describe('request body and options', () => {
  it('plain object -> JSON with content-type', async () => {
    const s = stub(() => json(200, {}));
    await mk(s).request('POST', '/a', { n: 1 });
    expect(s.calls[0].body).toBe('{"n":1}');
    expect(s.calls[0].headers.get('content-type')).toBe('application/json');
  });
  it('arrays are JSON too', async () => {
    const s = stub(() => json(200, {}));
    await mk(s).request('POST', '/a', [1, 2]);
    expect(s.calls[0].body).toBe('[1,2]');
  });
  it('FormData passes through untouched, no manual content-type', async () => {
    const s = stub(() => json(200, {}));
    const fd = new FormData();
    fd.append('f', 'v');
    await mk(s).request('POST', '/a', fd);
    expect(s.calls[0].body).toBe(fd);
    expect(s.calls[0].headers.get('content-type')).toBeNull();
  });
  it.each([
    ['string', 'raw'],
    ['Blob', new Blob(['x'])],
    ['URLSearchParams', new URLSearchParams({ a: '1' })],
    ['ArrayBuffer', new ArrayBuffer(2)],
  ])('%s passes through untouched', async (_n, body) => {
    const s = stub(() => json(200, {}));
    await mk(s).request('POST', '/a', body);
    expect(s.calls[0].body).toBe(body);
    expect(s.calls[0].headers.get('content-type')).toBeNull();
  });
  it('query is appended, undefined skipped', async () => {
    const s = stub(() => json(200, {}));
    await mk(s).request('GET', '/a', undefined, { query: { q: 'x y', n: 2, b: false, skip: undefined } });
    expect(s.calls[0].path).toBe('/a?q=x+y&n=2&b=false');
  });
  it('204 resolves undefined', async () => {
    const s = stub(() => new Response(null, { status: 204 }));
    expect(await mk(s).request('DELETE', '/a')).toBeUndefined();
  });
});

describe('errors', () => {
  it('parses {code,message,details} into ApiError', async () => {
    const s = stub(() => json(422, { code: 'VALIDATION', message: 'بد', details: { field: 'x' } }));
    const err = await mk(s).request('POST', '/a', {}).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 422, code: 'VALIDATION', message: 'بد', details: { field: 'x' } });
  });
  it('non-JSON error body -> NETWORK_OR_SERVER_ERROR with response status', async () => {
    const s = stub(() => new Response('<html>502</html>', { status: 502 }));
    const err = await mk(s).request('GET', '/a').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 502,
      code: 'NETWORK_OR_SERVER_ERROR',
      message: 'خطا در ارتباط با سرور؛ لطفاً دوباره تلاش کنید',
    });
  });
  it('200 with non-JSON body -> NETWORK_OR_SERVER_ERROR', async () => {
    const s = stub(() => new Response('nope', { status: 200 }));
    expect(await mk(s).request('GET', '/a').catch((e) => e)).toMatchObject({ code: 'NETWORK_OR_SERVER_ERROR' });
  });
  it('429 with Retry-After seconds', async () => {
    const s = stub(() => json(429, { code: 'RATE_LIMITED', message: 'slow' }, { 'retry-after': '30' }));
    expect(await mk(s).request('GET', '/a').catch((e) => e)).toMatchObject({ status: 429, retryAfterSeconds: 30 });
  });
  it('Retry-After HTTP-date -> seconds, clamped at 0', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    try {
      const future = new Date('2030-01-01T00:01:00Z').toUTCString();
      const past = new Date('2029-01-01T00:00:00Z').toUTCString();
      let k = 0;
      const s = stub(() => json(503, { code: 'X', message: 'x' }, { 'retry-after': ++k === 1 ? future : past }));
      const api = mk(s);
      expect(await api.request('GET', '/a').catch((e) => e)).toMatchObject({ status: 503, retryAfterSeconds: 60 });
      expect(await api.request('GET', '/b').catch((e) => e)).toMatchObject({ retryAfterSeconds: 0 });
    } finally {
      vi.useRealTimers();
    }
  });
  it('5xx without Retry-After has none; copies details', async () => {
    const s = stub(() => json(500, { code: 'BOOM', message: 'x', details: [1] }));
    const err = (await mk(s).request('GET', '/a').catch((e) => e)) as ApiError;
    expect(err.retryAfterSeconds).toBeUndefined();
    expect(err.details).toEqual([1]);
  });
  it('fetch TypeError -> OFFLINE status 0', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('failed');
    }) as typeof fetch;
    const err = await createApiClient({ baseUrl: BASE, fetchImpl }).request('GET', '/a').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 0, code: 'OFFLINE', message: 'اتصال اینترنت برقرار نیست' });
  });
  it('navigator.onLine is not trusted: fetch is still attempted', async () => {
    const spy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const s = stub(() => json(200, { ok: 1 }));
    expect(await mk(s).request('GET', '/a')).toEqual({ ok: 1 });
    spy.mockRestore();
  });
  it('aborted request rejects with the original AbortError, not ApiError, and never expires the session', async () => {
    const onSessionExpired = vi.fn();
    const fetchImpl = ((_i: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_res, rej) => {
        init?.signal?.addEventListener('abort', () => rej(init.signal!.reason));
      })) as typeof fetch;
    const ac = new AbortController();
    const p = createApiClient({ baseUrl: BASE, fetchImpl, onSessionExpired }).request('GET', '/a', undefined, {
      signal: ac.signal,
    });
    ac.abort();
    const err = (await p.catch((e) => e)) as Error;
    expect(err).not.toBeInstanceOf(ApiError);
    expect(err.name).toBe('AbortError');
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
  it('a thrown error named AbortError is rethrown as is', async () => {
    const abort = new DOMException('x', 'AbortError');
    const fetchImpl = (async () => {
      throw abort;
    }) as typeof fetch;
    expect(await createApiClient({ baseUrl: BASE, fetchImpl }).request('GET', '/a').catch((e) => e)).toBe(abort);
  });
});

describe('refresh', () => {
  it('three concurrent 401s -> exactly one refresh, each retried once', async () => {
    const s = stub(expireOnce(() => json(200, {})));
    const api = mk(s);
    const r = await Promise.all([api.request('GET', '/a'), api.request('GET', '/b'), api.request('GET', '/c')]);
    expect(r).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(s.count(REFRESH)).toBe(1);
    expect(s.calls).toHaveLength(7);
  });
  it('refresh is POST with no body, cookie based, with the web headers', async () => {
    const s = stub(expireOnce(() => json(200, {})));
    await mk(s).request('GET', '/a');
    const r = s.calls.find((c) => c.path.endsWith(REFRESH))!;
    expect(r.method).toBe('POST');
    expect(r.body).toBeUndefined();
    expect(r.headers.get('x-requested-with')).toBe('sakko-web');
    expect(r.credentials).toBe('include');
  });
  it.each([401, 403])('refresh answering %i -> onSessionExpired once, all callers reject with the original ApiError', async (st) => {
    const onSessionExpired = vi.fn();
    const s = stub((c) => (c.path.endsWith(REFRESH) ? json(st, { code: 'X', message: 'r' }) : expired()));
    const api = mk(s, { onSessionExpired });
    const rs = await Promise.allSettled([api.request('GET', '/a'), api.request('GET', '/b'), api.request('GET', '/c')]);
    for (const r of rs) {
      expect(r.status).toBe('rejected');
      const reason = (r as PromiseRejectedResult).reason;
      expect(reason).toBeInstanceOf(ApiError);
      expect(reason).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    }
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(s.count(REFRESH)).toBe(1);
  });
  it.each([500, 503, 429])('refresh answering %i is transient: no onSessionExpired, original error', async (st) => {
    const onSessionExpired = vi.fn();
    const s = stub((c) => (c.path.endsWith(REFRESH) ? json(st, { code: 'X', message: 'r' }) : expired()));
    const err = await mk(s, { onSessionExpired }).request('GET', '/a').catch((e) => e);
    expect(err).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
  it('refresh fetch throwing is transient: no onSessionExpired', async () => {
    const onSessionExpired = vi.fn();
    const fetchImpl = (async (i: RequestInfo | URL) => {
      if (String(i).endsWith(REFRESH)) throw new TypeError('down');
      return expired();
    }) as typeof fetch;
    const err = await createApiClient({ baseUrl: BASE, fetchImpl, onSessionExpired }).request('GET', '/a').catch((e) => e);
    expect(err).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
  it('the shared refresh clears on settle: a later call can refresh again', async () => {
    let refreshes = 0;
    const s = stub((c, n) => {
      if (c.path.endsWith(REFRESH)) return ++refreshes === 1 ? json(503, { code: 'X', message: 'x' }) : json(200, {});
      return n === 1 ? expired() : json(200, { ok: true });
    });
    const api = mk(s);
    expect(await api.request('GET', '/a').catch((e) => e)).toMatchObject({ code: 'TOKEN_EXPIRED' });
    expect(await api.request('GET', '/b')).toEqual({ ok: true });
    expect(refreshes).toBe(2);
  });
  it('refresh success followed by a second 401 is returned, no loop', async () => {
    const s = stub((c) => (c.path.endsWith(REFRESH) ? json(200, {}) : expired()));
    const err = await mk(s).request('GET', '/a').catch((e) => e);
    expect(err).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    expect(s.count('/a')).toBe(2);
    expect(s.count(REFRESH)).toBe(1);
  });
  it('a late 401 whose refresh already completed retries without refreshing again', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const s = stub(async (c, n) => {
      if (c.path.endsWith(REFRESH)) return json(200, {});
      if (c.path === '/slow' && n === 1) {
        await gate; // sent before the refresh, answered after it
        return expired();
      }
      return n === 1 ? expired() : json(200, { ok: true });
    });
    const api = mk(s);
    const slow = api.request('GET', '/slow');
    await api.request('GET', '/fast'); // 401 -> refresh -> retry
    release();
    expect(await slow).toEqual({ ok: true });
    expect(s.count(REFRESH)).toBe(1);
  });
  it('401 with another code does not refresh', async () => {
    const s = stub(() => json(401, { code: 'UNAUTHENTICATED', message: 'x' }));
    expect(await mk(s).request('GET', '/a').catch((e) => e)).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(s.calls).toHaveLength(1);
  });
  it('non-401 errors are never retried', async () => {
    const s = stub(() => json(500, { code: 'X', message: 'x' }));
    await mk(s).request('GET', '/a').catch(() => {});
    expect(s.calls).toHaveLength(1);
  });
  it.each([AUTH_PATHS.refresh, AUTH_PATHS.login])('401 TOKEN_EXPIRED on %s never triggers a refresh', async (p) => {
    const onSessionExpired = vi.fn();
    const s = stub(() => expired());
    const err = await mk(s, { onSessionExpired }).request('POST', p, {}).catch((e) => e);
    expect(err).toMatchObject({ status: 401 });
    expect(s.calls).toHaveLength(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
  it('JSON body is replayed on retry', async () => {
    const s = stub(expireOnce(() => json(200, {})));
    await mk(s).request('POST', '/a', { n: 1 });
    expect(s.calls.filter((c) => c.path === '/a').map((c) => c.body)).toEqual(['{"n":1}', '{"n":1}']);
  });
  it('FormData body is replayed on retry', async () => {
    const s = stub(expireOnce(() => json(200, {})));
    const fd = new FormData();
    fd.append('f', 'v');
    await mk(s).request('POST', '/a', fd);
    expect(s.calls.filter((c) => c.path === '/a').map((c) => c.body)).toEqual([fd, fd]);
  });
  it('stream body is not retried; the original 401 ApiError surfaces', async () => {
    const s = stub(expireOnce(() => json(200, {})));
    const err = await mk(s).request('POST', '/a', new ReadableStream()).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    expect(s.count('/a')).toBe(1);
    expect(s.count(REFRESH)).toBe(0);
  });
  it('a Request input (contract client path) keeps its body on retry', async () => {
    const s = stub(expireOnce(() => json(200, {})));
    const res = await createApiClientForTest({ baseUrl: BASE, fetchImpl: s.fetchImpl }).execRequest(
      new Request(`${BASE}/api/thing`, { method: 'POST', body: '{"k":2}', headers: { 'content-type': 'application/json' } }),
    );
    expect(res.status).toBe(200);
    expect(s.calls.filter((c) => c.path === '/api/thing').map((c) => c.body)).toEqual(['{"k":2}', '{"k":2}']);
    expect(s.calls[0].headers.get('x-requested-with')).toBe('sakko-web');
  });
  it('unsafeFetch is not part of the public client or package API', () => {
    const api = mk(stub(() => json(200, {})));
    expect('unsafeFetch' in api).toBe(false);
    expect('createApiClientForTest' in publicApi).toBe(false);
  });
  it('ReadableStream bodies are sent with duplex: half', async () => {
    let init: (RequestInit & { duplex?: string }) | undefined;
    const fetchImpl = (async (_i: RequestInfo | URL, i?: RequestInit) => {
      init = i;
      return json(200, {});
    }) as typeof fetch;
    await createApiClient({ baseUrl: BASE, fetchImpl }).request('POST', '/a', new ReadableStream());
    expect(init?.duplex).toBe('half');
  });
  it('Retry-After that is not a safe integer is ignored', async () => {
    const s = stub(() => json(503, { code: 'X', message: 'x' }, { 'retry-after': '99999999999999999999' }));
    const err = (await mk(s).request('GET', '/a').catch((e) => e)) as ApiError;
    expect(err.retryAfterSeconds).toBeUndefined();
  });
});
