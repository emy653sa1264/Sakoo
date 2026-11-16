import { api, ApiError, getAccessToken, onSessionExpired, refreshSession, setAccessToken } from './api';

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function mockFetch(handler: Handler) {
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(handler(String(input), init ?? {})));
  vi.stubGlobal('fetch', fn);
  return fn;
}

const authHeader = (init: RequestInit) => new Headers(init.headers).get('Authorization');

beforeEach(() => setAccessToken(null));
afterEach(() => vi.unstubAllGlobals());

describe('api()', () => {
  it('prefixes /api/v1, sends JSON, includes credentials and the bearer token', async () => {
    setAccessToken('tok');
    const fetch = mockFetch(() => json(200, { ok: true }));
    const res = await api<{ ok: boolean }>('/things', { method: 'POST', body: { a: 1 }, query: { page: 2, q: undefined } });
    expect(res).toEqual({ ok: true });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('/api/v1/things?page=2');
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBe('{"a":1}');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(authHeader(init!)).toBe('Bearer tok');
  });

  it('returns undefined for 204', async () => {
    mockFetch(() => new Response(null, { status: 204 }));
    await expect(api('/x', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('surfaces server {code,message} on ApiError', async () => {
    mockFetch(() => json(409, { statusCode: 409, code: 'MOBILE_TAKEN', message: 'این شماره قبلاً ثبت شده است.' }));
    const err = await api('/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: 'MOBILE_TAKEN', message: 'این شماره قبلاً ثبت شده است.' });
  });

  it('maps network failure to NETWORK with a persian message', async () => {
    mockFetch(() => {
      throw new TypeError('Failed to fetch');
    });
    const err = await api('/x').catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 0, code: 'NETWORK', message: 'اتصال برقرار نشد. اینترنت را بررسی کنید.' });
  });

  it('concurrent 401s trigger exactly one refresh and all three requests are retried', async () => {
    setAccessToken('old');
    let refreshCalls = 0;
    const fetch = mockFetch(async (url, init) => {
      if (url === '/api/v1/auth/refresh') {
        refreshCalls++;
        await new Promise((r) => setTimeout(r, 10));
        return json(200, { accessToken: 'new', user: { id: 'u1' } });
      }
      return authHeader(init) === 'Bearer new' ? json(200, { url }) : json(401, { code: 'UNAUTHORIZED', message: 'x' });
    });
    const results = await Promise.all([api('/a'), api('/b'), api('/c')]);
    expect(results).toEqual([{ url: '/api/v1/a' }, { url: '/api/v1/b' }, { url: '/api/v1/c' }]);
    expect(refreshCalls).toBe(1);
    expect(getAccessToken()).toBe('new');
    expect(fetch).toHaveBeenCalledTimes(7);
  });

  it('failed refresh fires onSessionExpired once and rejects with ApiError(401)', async () => {
    setAccessToken('old');
    const expired = vi.fn();
    const off = onSessionExpired(expired);
    let refreshCalls = 0;
    mockFetch((url) => {
      if (url === '/api/v1/auth/refresh') {
        refreshCalls++;
        return json(401, { code: 'INVALID_REFRESH', message: 'نشست منقضی شده است.' });
      }
      return json(401, { code: 'UNAUTHORIZED', message: 'x' });
    });
    const errs = await Promise.all([api('/a').catch((e) => e), api('/b').catch((e) => e)]);
    for (const e of errs) expect(e).toMatchObject({ status: 401 });
    expect(errs[0]).toBeInstanceOf(ApiError);
    expect(refreshCalls).toBe(1);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
    off();
  });

  it('does not try to refresh on /auth/* 401s', async () => {
    const fetch = mockFetch(() => json(401, { code: 'INVALID_CREDENTIALS', message: 'رمز اشتباه است.' }));
    const err = await api('/auth/login', { method: 'POST', body: {} }).catch((e) => e);
    expect(err).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('refreshSession returns false without firing onSessionExpired (boot case)', async () => {
    const expired = vi.fn();
    const off = onSessionExpired(expired);
    mockFetch(() => json(401, { code: 'INVALID_REFRESH', message: 'x' }));
    await expect(refreshSession()).resolves.toBe(false);
    expect(expired).not.toHaveBeenCalled();
    off();
  });

  it('ACCOUNT_SUSPENDED on a live session ends the session (fires onSessionExpired)', async () => {
    setAccessToken('t');
    const expired = vi.fn();
    const off = onSessionExpired(expired);
    mockFetch(() => json(403, { code: 'ACCOUNT_SUSPENDED', message: 'حساب کاربری شما مسدود شده است.' }));
    await expect(api('/coach/dashboard')).rejects.toMatchObject({ status: 403, code: 'ACCOUNT_SUSPENDED' });
    expect(expired).toHaveBeenCalledTimes(1);
    off();
  });

  it('ACCOUNT_SUSPENDED from /auth/* (login form) does not fire onSessionExpired', async () => {
    const expired = vi.fn();
    const off = onSessionExpired(expired);
    mockFetch(() => json(403, { code: 'ACCOUNT_SUSPENDED', message: 'x' }));
    await expect(api('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({ code: 'ACCOUNT_SUSPENDED' });
    expect(expired).not.toHaveBeenCalled();
    off();
  });
});
