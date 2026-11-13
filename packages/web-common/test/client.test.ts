import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from '../src/api';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const expired = () => json(401, { code: 'TOKEN_EXPIRED', message: 'expired' });

type Call = { url: string; method: string; headers: Headers; credentials?: string };
function stub(handler: (c: Call, n: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : null;
    const c: Call = {
      url: req ? req.url : String(input),
      method: (req ? req.method : (init?.method ?? 'GET')).toUpperCase(),
      headers: new Headers(req ? req.headers : init?.headers),
      credentials: req ? req.credentials : init?.credentials,
    };
    calls.push(c);
    return handler(c, calls.length);
  }) as typeof fetch;
  return { calls, fetchImpl };
}
const BASE = 'http://x';

afterEach(() => vi.restoreAllMocks());

describe('headers', () => {
  it('GET: x-sakko-client web, credentials include, no x-requested-with', async () => {
    const s = stub(() => json(200, { ok: 1 }));
    const api = createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl });
    await api.request('GET', '/api/thing');
    expect(s.calls[0].headers.get('x-sakko-client')).toBe('web');
    expect(s.calls[0].headers.get('x-requested-with')).toBeNull();
    expect(s.calls[0].credentials).toBe('include');
  });
  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('%s adds x-requested-with', async (m) => {
    const s = stub(() => json(200, {}));
    const api = createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl });
    await api.request(m, '/api/thing', { a: 1 });
    expect(s.calls[0].headers.get('x-requested-with')).toBe('sakko-web');
    expect(s.calls[0].headers.get('x-sakko-client')).toBe('web');
  });
  it('contract client (openapi-fetch) also gets the headers', async () => {
    const s = stub(() => json(200, { status: 'ok', mongo: true, redis: true }));
    const api = createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl });
    expect((await api.health.getHealth()).status).toBe('ok');
    expect(s.calls[0].headers.get('x-sakko-client')).toBe('web');
    expect(s.calls[0].credentials).toBe('include');
  });
  it('baseUrl defaults to empty string (relative path)', async () => {
    const s = stub(() => json(200, {}));
    await createApiClient({ fetchImpl: s.fetchImpl }).request('GET', '/api/thing');
    expect(s.calls[0].url).toBe('/api/thing');
  });
});

describe('errors', () => {
  it('parses {code,message,details} into ApiError', async () => {
    const s = stub(() => json(422, { code: 'VALIDATION', message: 'بد', details: { field: 'x' } }));
    const err = await createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl })
      .request('POST', '/api/thing', {})
      .catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 422, code: 'VALIDATION', message: 'بد', details: { field: 'x' } });
  });
  it('non-JSON error body -> NETWORK_OR_SERVER_ERROR with response status', async () => {
    const s = stub(() => new Response('<html>502</html>', { status: 502 }));
    const err = await createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl }).request('GET', '/a').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 502,
      code: 'NETWORK_OR_SERVER_ERROR',
      message: 'خطا در ارتباط با سرور؛ لطفاً دوباره تلاش کنید',
    });
  });
  it('200 with non-JSON body -> NETWORK_OR_SERVER_ERROR', async () => {
    const s = stub(() => new Response('nope', { status: 200 }));
    const err = await createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl }).request('GET', '/a').catch((e) => e);
    expect(err).toMatchObject({ code: 'NETWORK_OR_SERVER_ERROR' });
  });
  it('fetch TypeError -> OFFLINE status 0', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('failed');
    }) as typeof fetch;
    const err = await createApiClient({ baseUrl: BASE, fetchImpl }).request('GET', '/a').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 0, code: 'OFFLINE', message: 'اتصال اینترنت برقرار نیست' });
  });
  it('navigator.onLine false -> OFFLINE without calling fetch', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const s = stub(() => json(200, {}));
    const err = await createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl }).request('GET', '/a').catch((e) => e);
    expect(err).toMatchObject({ code: 'OFFLINE' });
    expect(s.calls).toHaveLength(0);
  });
});

describe('refresh', () => {
  it('three concurrent 401s -> exactly one refresh, each retried once', async () => {
    let refreshes = 0;
    const s = stub((c) => {
      if (c.url.endsWith('/api/auth/refresh')) {
        refreshes++;
        return json(200, {});
      }
      return c.headers.get('x-test-retry') ? json(200, { ok: true }) : expired();
    });
    // mark second attempts: first call per path 401, subsequent 200
    const seen = new Set<string>();
    const fetchImpl = ((i: RequestInfo | URL, init?: RequestInit) => {
      const url = String(i instanceof Request ? i.url : i);
      if (!url.endsWith('/api/auth/refresh')) {
        if (!seen.has(url)) {
          seen.add(url);
          s.calls.push({ url, method: 'GET', headers: new Headers() });
          return Promise.resolve(expired());
        }
        s.calls.push({ url, method: 'GET', headers: new Headers() });
        return Promise.resolve(json(200, { ok: true }));
      }
      return s.fetchImpl(i, init);
    }) as typeof fetch;
    const api = createApiClient({ baseUrl: BASE, fetchImpl });
    const r = await Promise.all([api.request('GET', '/a'), api.request('GET', '/b'), api.request('GET', '/c')]);
    expect(r).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(refreshes).toBe(1);
    expect(s.calls.filter((c) => !c.url.endsWith('/refresh'))).toHaveLength(6);
  });
  it('refresh is POST with no body, cookie based, with the web headers', async () => {
    let first = true;
    const s = stub((c) => {
      if (c.url.endsWith('/api/auth/refresh')) return json(200, {});
      if (first) {
        first = false;
        return expired();
      }
      return json(200, {});
    });
    await createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl }).request('GET', '/a');
    const r = s.calls.find((c) => c.url.endsWith('/api/auth/refresh'))!;
    expect(r.method).toBe('POST');
    expect(r.headers.get('x-requested-with')).toBe('sakko-web');
    expect(r.credentials).toBe('include');
  });
  it('refresh failure -> onSessionExpired once, original rejects with ApiError', async () => {
    const onSessionExpired = vi.fn();
    const s = stub((c) =>
      c.url.endsWith('/api/auth/refresh') ? json(401, { code: 'TOKEN_EXPIRED', message: 'r' }) : expired(),
    );
    const api = createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl, onSessionExpired });
    const rs = await Promise.allSettled([api.request('GET', '/a'), api.request('GET', '/b'), api.request('GET', '/c')]);
    for (const r of rs) {
      expect(r.status).toBe('rejected');
      expect((r as PromiseRejectedResult).reason).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
      expect((r as PromiseRejectedResult).reason).toBeInstanceOf(ApiError);
    }
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(s.calls.filter((c) => c.url.endsWith('/refresh'))).toHaveLength(1);
  });
  it('retries only once: a second 401 is surfaced, no loop', async () => {
    const s = stub((c) => (c.url.endsWith('/api/auth/refresh') ? json(200, {}) : expired()));
    const err = await createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl }).request('GET', '/a').catch((e) => e);
    expect(err).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    expect(s.calls.filter((c) => !c.url.endsWith('/refresh'))).toHaveLength(2);
    expect(s.calls.filter((c) => c.url.endsWith('/refresh'))).toHaveLength(1);
  });
  it('401 with another code does not refresh', async () => {
    const s = stub(() => json(401, { code: 'UNAUTHENTICATED', message: 'x' }));
    const err = await createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl }).request('GET', '/a').catch((e) => e);
    expect(err).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(s.calls).toHaveLength(1);
  });
  it('non-401 errors are never retried', async () => {
    const s = stub(() => json(500, { code: 'X', message: 'x' }));
    await createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl }).request('GET', '/a').catch(() => {});
    expect(s.calls).toHaveLength(1);
  });
  it.each(['/api/auth/refresh', '/api/auth/login'])('401 TOKEN_EXPIRED on %s never triggers a refresh', async (p) => {
    const onSessionExpired = vi.fn();
    const s = stub(() => expired());
    const err = await createApiClient({ baseUrl: BASE, fetchImpl: s.fetchImpl, onSessionExpired })
      .request('POST', p, {})
      .catch((e) => e);
    expect(err).toMatchObject({ status: 401 });
    expect(s.calls).toHaveLength(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
  it('a body is re-sent on retry', async () => {
    const bodies: string[] = [];
    let first = true;
    const fetchImpl = (async (i: RequestInfo | URL, init?: RequestInit) => {
      if (String(i).endsWith('/api/auth/refresh')) return json(200, {});
      bodies.push(String(init?.body));
      if (first) {
        first = false;
        return expired();
      }
      return json(200, {});
    }) as typeof fetch;
    await createApiClient({ baseUrl: BASE, fetchImpl }).request('POST', '/a', { n: 1 });
    expect(bodies).toEqual(['{"n":1}', '{"n":1}']);
  });
});
