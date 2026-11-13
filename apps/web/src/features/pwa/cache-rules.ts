export type CachePolicy = 'never' | 'network-first' | 'precache';

/**
 * Single source of truth for service-worker caching (docs/02 section 5.2).
 *
 * IMPORTANT: this function MUST stay self-contained (no imports, no outer variables). vite.config.ts
 * embeds `cachePolicyFor.toString()` into the generated sw.js as the NetworkFirst route matcher, so
 * the unit-tested table here is the real runtime routing.
 *
 * - never: not handled by the service worker at all (network only, nothing stored): every non-GET, every cross-origin URL,
 *   auth/registration/documents/panel/profile/admin, any /api path not allow-listed, signed storage URLs.
 * - network-first: ONLY the public GETs /api/settings/public, /api/geo/*, /api/sports (7 days, 50 entries).
 * - precache: the static app shell and assets.
 */
export function cachePolicyFor(url: URL, method: string, origin?: string): CachePolicy {
  if (method.toUpperCase() !== 'GET') return 'never';

  // Only OUR origin is ever cached: a cross-origin copy of an allow-listed path must not be. In the worker
  // `origin` defaults to the worker's own; outside a worker (unit tests) pass it explicitly.
  const own = origin ?? (typeof self !== 'undefined' && self.location ? self.location.origin : url.origin);
  if (url.origin !== own) return 'never';

  // Signed storage URLs (S3/MinIO presigned, GCS) carry the secret in the query: never store them.
  for (const key of url.searchParams.keys()) {
    if (/^(x-amz-(signature|credential|security-token)|x-goog-signature|signature|awsaccesskeyid)$/i.test(key)) return 'never';
  }
  if (/(^|[.-])(s3|minio|storage)([.-]|$)/i.test(url.hostname)) return 'never';

  const path = url.pathname;
  if (/^\/api(\/|$)/i.test(path)) {
    const allowed =
      path === '/api/settings/public' || path === '/api/sports' || path === '/api/sports/' || path.startsWith('/api/geo/');
    return allowed ? 'network-first' : 'never';
  }
  return 'precache';
}
