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

export const apiClient = createApiClient({
  baseUrl: import.meta.env.VITE_API_URL ?? '',
  onSessionExpired: () => onExpired?.(),
});
