import { createClient } from '@sakko/contract';
import { ApiError, MSG_NETWORK_OR_SERVER, MSG_OFFLINE, errorFromResponse } from './errors';

export interface ApiClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  onSessionExpired?: () => void;
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const REFRESH_PATH = '/api/auth/refresh';
const NO_REFRESH_PATHS = [REFRESH_PATH, '/api/auth/login'];

export function createApiClient(opts: ApiClientOptions = {}) {
  const baseUrl = opts.baseUrl ?? '';
  const doFetch: typeof fetch = opts.fetchImpl ?? ((...a) => globalThis.fetch(...a));
  let refreshing: Promise<boolean> | null = null;

  const offline = () => new ApiError(0, 'OFFLINE', MSG_OFFLINE);

  async function send(input: Request | string, init?: RequestInit): Promise<Response> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw offline();
    const method = (input instanceof Request ? input.method : (init?.method ?? 'GET')).toUpperCase();
    const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
    headers.set('x-sakko-client', 'web');
    if (UNSAFE.has(method)) headers.set('x-requested-with', 'sakko-web');
    try {
      return input instanceof Request
        ? await doFetch(new Request(input, { headers, credentials: 'include' }))
        : await doFetch(input, { ...init, headers, credentials: 'include' });
    } catch {
      throw offline();
    }
  }

  /** One shared in-flight refresh; failure notifies the app exactly once. */
  function refresh(): Promise<boolean> {
    refreshing ??= (async () => {
      try {
        const res = await send(`${baseUrl}${REFRESH_PATH}`, { method: 'POST' });
        if (res.ok) return true;
      } catch {
        // treated as a failed refresh
      }
      opts.onSessionExpired?.();
      return false;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  /** Headers/credentials, single-flight refresh + one retry on 401 TOKEN_EXPIRED. Returns non-ok responses as-is. */
  async function exec(input: Request | string, init?: RequestInit): Promise<Response> {
    const retryInput = input instanceof Request ? input.clone() : input;
    const res = await send(input, init);
    if (res.status !== 401) return res;
    const url = new URL(input instanceof Request ? input.url : input, 'http://localhost');
    if (NO_REFRESH_PATHS.some((p) => url.pathname.endsWith(p))) return res;
    const err = await errorFromResponse(res);
    if (err.code !== 'TOKEN_EXPIRED') return res;
    if (!(await refresh())) throw err;
    return send(retryInput, init);
  }

  async function request<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await exec(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw await errorFromResponse(res);
    if (res.status === 204) return undefined as T;
    try {
      return (await res.json()) as T;
    } catch {
      throw new ApiError(res.status, 'NETWORK_OR_SERVER_ERROR', MSG_NETWORK_OR_SERVER);
    }
  }

  const contract = createClient({ baseUrl, fetch: (req: Request) => exec(req) });
  return { ...contract, request };
}

export type ApiClient = ReturnType<typeof createApiClient>;
