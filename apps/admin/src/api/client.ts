import { createApiClient } from '@sakko/web-common';

/**
 * The AuthProvider registers what happens when the session is truly expired (refresh answered 401/403).
 * The client itself adds credentials: 'include' and the x-sakko-client / x-requested-with headers;
 * never add them by hand.
 */
let onExpired: (() => void) | null = null;
export function setSessionExpiredHandler(fn: (() => void) | null): void {
  onExpired = fn;
}

/** VITE_API_URL is a dev-only convenience; production is always same-origin. */
export function apiBase(env: { DEV: boolean; VITE_API_URL?: string }): string {
  return env.DEV ? (env.VITE_API_URL ?? '') : '';
}

export const apiClient = createApiClient({
  baseUrl: apiBase(import.meta.env),
  onSessionExpired: () => onExpired?.(),
});
