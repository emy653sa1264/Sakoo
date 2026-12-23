import type { RegistrationStatus, Role } from '@seko/shared';

/** Mirrors the API `MeDto` (apps/api/src/users/user.schema.ts). */
export interface Me {
  id: string;
  mobile: string;
  firstName?: string;
  lastName?: string;
  roles: { role: Role; status: RegistrationStatus; coachCode?: string }[];
  activeRole?: Role;
}

export interface AuthResponse {
  accessToken: string;
  user: Me;
}

export interface StoredFileDto {
  id: string;
  mime: string;
  size: number;
  originalName: string;
}

export const API_BASE = '/api/v1';
export const NETWORK_MESSAGE = 'اتصال برقرار نشد. اینترنت را بررسی کنید.';
const UNKNOWN_MESSAGE = 'خطای غیرمنتظره‌ای رخ داد. دوباره تلاش کنید.';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/* ---------- token store ---------- */

let accessToken: string | null = null;

export function setAccessToken(t: string | null) {
  accessToken = t;
}
export function getAccessToken() {
  return accessToken;
}

/* ---------- session expiry ---------- */

const expiredListeners = new Set<() => void>();

/** Called once per failed refresh triggered by a 401. Returns an unsubscribe fn. */
export function onSessionExpired(cb: () => void): () => void {
  expiredListeners.add(cb);
  return () => expiredListeners.delete(cb);
}

/* ---------- under-18 approval ---------- */

const consentListeners = new Set<(e: ApiError) => void>();
const CONSENT_CODES = new Set(['BIRTH_DATE_REQUIRED', 'GUARDIAN_REQUIRED', 'GUARDIAN_APPROVAL_REQUIRED', 'GUARDIAN_REJECTED']);

/** Called when a payment is refused until an age or a parent's approval is given. Returns an unsubscribe fn. */
export function onConsentRefused(cb: (e: ApiError) => void): () => void {
  consentListeners.add(cb);
  return () => consentListeners.delete(cb);
}

/* ---------- single-flight refresh ---------- */

let refreshing: Promise<boolean> | null = null;
const notified = new WeakSet<Promise<boolean>>();

/** Exchanges the httpOnly refresh cookie for a new access token. Concurrent callers share one request. */
export function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });
        if (!res.ok) {
          setAccessToken(null);
          return false;
        }
        const body = (await res.json()) as AuthResponse;
        setAccessToken(body.accessToken);
        return true;
      } catch {
        setAccessToken(null);
        return false;
      } finally {
        // Let every waiter of this flight observe the result before a new flight can start.
        queueMicrotask(() => {
          refreshing = null;
        });
      }
    })();
  }
  return refreshing;
}

/** Refresh caused by a 401: on failure, notify session-expired listeners once per flight. */
async function refreshAfter401(): Promise<boolean> {
  const flight = refreshSession();
  const ok = await flight;
  if (!ok && !notified.has(flight)) {
    notified.add(flight);
    for (const cb of [...expiredListeners]) cb();
  }
  return ok;
}

/* ---------- request ---------- */

export interface ApiInit {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  form?: FormData;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
}

export function buildUrl(path: string, query?: ApiInit['query']): string {
  const url = `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  const s = qs.toString();
  return s ? `${url}?${s}` : url;
}

async function toApiError(res: Response): Promise<ApiError> {
  let code = `HTTP_${res.status}`;
  let message = UNKNOWN_MESSAGE;
  try {
    const body = (await res.json()) as { code?: unknown; message?: unknown };
    if (typeof body.code === 'string') code = body.code;
    if (typeof body.message === 'string') message = body.message;
  } catch {
    /* non-JSON error body */
  }
  const error = new ApiError(res.status, code, message);
  if (res.status === 403 && CONSENT_CODES.has(code)) for (const cb of [...consentListeners]) cb(error);
  return error;
}

async function send(path: string, init: ApiInit): Promise<Response> {
  const headers = new Headers();
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(init.body);
  }
  headers.set('Accept', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  try {
    return await fetch(buildUrl(path, init.query), {
      method: init.method ?? 'GET',
      headers,
      body,
      credentials: 'include',
      signal: init.signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK', NETWORK_MESSAGE);
  }
}

const isAuthPath = (path: string) => path.replace(/^\//, '').startsWith('auth/');

/**
 * Calls the SEKO API. Prefixes `/api/v1`, JSON by default, cookie credentials, bearer token.
 * On 401 (except `/auth/*`) refreshes once (shared across concurrent calls) and retries once.
 */
export async function api<T = unknown>(path: string, init: ApiInit = {}): Promise<T> {
  let res = await send(path, init);
  if (res.status === 401 && !isAuthPath(path)) {
    if (await refreshAfter401()) res = await send(path, init);
  }
  if (!res.ok) {
    const err = await toApiError(res);
    // An admin suspended this account mid-session: every call will fail, so end the session (→ login page).
    if (err.code === 'ACCOUNT_SUSPENDED' && !isAuthPath(path)) for (const cb of [...expiredListeners]) cb();
    throw err;
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/* ---------- upload with progress ---------- */

export type UploadKind = 'photo' | 'document' | 'video';

function xhrUpload(kind: UploadKind, file: File, onProgress?: (pct: number) => void) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', buildUrl('/files', { kind }));
    xhr.withCredentials = true;
    if (accessToken) xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK', NETWORK_MESSAGE));
    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}

/** Uploads a file to `POST /files?kind=` with progress (0–100). */
export async function uploadFile(
  kind: UploadKind,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<StoredFileDto> {
  let res = await xhrUpload(kind, file, onProgress);
  if (res.status === 401 && (await refreshAfter401())) res = await xhrUpload(kind, file, onProgress);
  if (res.status < 200 || res.status >= 300) {
    let code = `HTTP_${res.status}`;
    let message = UNKNOWN_MESSAGE;
    try {
      const b = JSON.parse(res.body) as { code?: string; message?: string };
      code = b.code ?? code;
      message = b.message ?? message;
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, code, message);
  }
  onProgress?.(100);
  return JSON.parse(res.body) as StoredFileDto;
}

/** Same-origin URL for a stored file (served by `GET /files/:id`). */
export const fileUrl = (id: string) => `${API_BASE}/files/${id}`;
