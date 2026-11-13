import { createClient } from '@sakko/contract';
import { ApiError, MSG_NETWORK_OR_SERVER, MSG_OFFLINE, errorFromResponse } from './errors';

export interface ApiClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  onSessionExpired?: () => void;
}

export interface RequestOptions {
  signal?: AbortSignal;
  /** Extra headers; x-sakko-client / x-requested-with can never be removed or overridden. */
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean | undefined>;
}

/** Auth endpoints. TODO(Task 7): check these against the generated contract paths (see the it.todo in client.test.ts). */
export const AUTH_PATHS = {
  login: '/api/auth/login',
  refresh: '/api/auth/refresh',
  logout: '/api/auth/logout',
  me: '/api/auth/me',
  otpRequest: '/api/auth/otp/request',
  otpVerify: '/api/auth/otp/verify',
} as const;

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const NO_REFRESH: string[] = [AUTH_PATHS.refresh, AUTH_PATHS.login];

type Attempt = () => Promise<Response>;

function isPassthroughBody(b: unknown): boolean {
  return (
    typeof b === 'string' ||
    b instanceof FormData ||
    b instanceof Blob ||
    b instanceof URLSearchParams ||
    b instanceof ArrayBuffer ||
    ArrayBuffer.isView(b) ||
    b instanceof ReadableStream
  );
}

/**
 * Same-origin API client. Every method THROWS ApiError on failure (one error semantics):
 * `request()` and `health.getHealth()` (which still returns typed data for both 200 and 503).
 * 401 TOKEN_EXPIRED triggers one shared POST /api/auth/refresh and a single retry. The session is
 * declared expired (onSessionExpired) ONLY when refresh answers 401/403; transient refresh failures
 * surface the original error. Aborts are rethrown untouched (never mapped to OFFLINE).
 * Stream bodies cannot be replayed, so they are never retried (the original 401 ApiError surfaces).
 */
function buildApiClient(opts: ApiClientOptions) {
  const baseUrl = opts.baseUrl ?? '';
  const doFetch: typeof fetch = opts.fetchImpl ?? ((...a) => globalThis.fetch(...a));
  let refreshing: Promise<boolean> | null = null;
  let refreshGen = 0; // bumped on every successful refresh

  const secure = (source: HeadersInit | undefined, method: string): Headers => {
    const h = new Headers(source);
    h.set('x-sakko-client', 'web');
    if (UNSAFE.has(method)) h.set('x-requested-with', 'sakko-web');
    return h;
  };

  async function run(attempt: Attempt, signal?: AbortSignal | null): Promise<Response> {
    try {
      return await attempt();
    } catch (e) {
      if (signal?.aborted || (e as { name?: string } | null)?.name === 'AbortError') throw e;
      throw new ApiError(0, 'OFFLINE', MSG_OFFLINE);
    }
  }

  /** One shared in-flight refresh. Resolves true on success; false otherwise (onSessionExpired only for 401/403). */
  function refresh(): Promise<boolean> {
    refreshing ??= (async () => {
      let status = 0;
      try {
        const res = await run(() =>
          doFetch(`${baseUrl}${AUTH_PATHS.refresh}`, { method: 'POST', headers: secure(undefined, 'POST'), credentials: 'include' }),
        );
        status = res.status;
        if (res.ok) {
          refreshGen++;
          return true;
        }
      } catch {
        // offline/thrown: transient
      }
      if (status === 401 || status === 403) opts.onSessionExpired?.();
      return false;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function exec(first: Attempt, retry: Attempt | null, pathname: string, signal?: AbortSignal | null): Promise<Response> {
    const genAtSend = refreshGen;
    const res = await run(first, signal);
    if (res.status !== 401 || NO_REFRESH.some((p) => pathname.endsWith(p))) return res;
    const err = await errorFromResponse(res);
    if (err.code !== 'TOKEN_EXPIRED') return res;
    if (!retry) throw err; // body cannot be replayed
    // A refresh that finished after this request was sent already renewed the cookie: just retry.
    if (refreshGen === genAtSend && !(await refresh())) throw err;
    return run(retry, signal);
  }

  /** Wrapper handed to the contract client (receives a Request). */
  function execRequest(req: Request): Promise<Response> {
    const copy = req.clone();
    const build = (r: Request): Attempt => () =>
      doFetch(new Request(r, { headers: secure(r.headers, r.method.toUpperCase()), credentials: 'include' }));
    return exec(build(req), build(copy), new URL(req.url, 'http://localhost').pathname, req.signal);
  }

  async function request<T = unknown>(method: string, path: string, body?: unknown, o: RequestOptions = {}): Promise<T> {
    const m = method.toUpperCase();
    const headers = new Headers(o.headers);
    let payload: BodyInit | undefined;
    if (body !== undefined) {
      if (isPassthroughBody(body)) payload = body as BodyInit;
      else {
        payload = JSON.stringify(body);
        headers.set('content-type', 'application/json');
      }
    }
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(o.query ?? {})) if (v !== undefined) qs.append(k, String(v));
    const url = `${baseUrl}${path}${qs.size ? `?${qs}` : ''}`;
    const attempt: Attempt = () =>
      doFetch(url, {
        method: m,
        headers: secure(headers, m),
        body: payload,
        credentials: 'include',
        signal: o.signal,
        // Node/undici (and Chromium) require duplex for streaming request bodies.
        ...(payload instanceof ReadableStream ? { duplex: 'half' } : {}),
      } as RequestInit);
    const res = await exec(attempt, payload instanceof ReadableStream ? null : attempt, path, o.signal);
    if (!res.ok) throw await errorFromResponse(res);
    if (res.status === 204) return undefined as T;
    try {
      return (await res.json()) as T;
    } catch {
      throw new ApiError(res.status, 'NETWORK_OR_SERVER_ERROR', MSG_NETWORK_OR_SERVER);
    }
  }

  // The raw openapi-fetch client (returns {error} bodies instead of throwing) stays private.
  const { health } = createClient({ baseUrl, fetch: execRequest });
  return { request, health, execRequest };
}

export function createApiClient(opts: ApiClientOptions = {}) {
  const { request, health } = buildApiClient(opts);
  return { request, health };
}

/** Test-only (not re-exported from the package index): also exposes the Request-level wrapper handed to the contract client. */
export const createApiClientForTest = buildApiClient;

export type ApiClient = ReturnType<typeof createApiClient>;
