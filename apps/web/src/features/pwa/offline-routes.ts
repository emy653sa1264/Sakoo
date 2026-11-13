/**
 * Public routes whose navigations may fall back to the PRECACHED app shell (index.html) when offline.
 * Auth-gated routes (/login, /register, /panel/*, /profile, /staff-notice, /status) and anything unknown
 * are deliberately absent: they get the static offline page, so an authenticated shell is never served offline.
 * The router and the generated sw-offline.js both use this list (tests keep them in sync).
 */
export const PUBLIC_SHELL_ROUTES = [
  '/',
  '/coaches',
  '/clubs',
  '/certificates',
  '/club180',
  '/shop',
  '/about',
  '/contact',
  '/rules',
  '/terms',
  '/privacy',
  '/refund',
  '/faq',
] as const;

/**
 * MUST stay self-contained: sw-offline-source.ts embeds `isPublicShellRoute.toString()` into the worker.
 * Exact match after dropping trailing slashes; no prefix matching, so /panel/x or /coaches/abc are not public.
 */
export function isPublicShellRoute(pathname: string): boolean {
  const routes = ['/', '/coaches', '/clubs', '/certificates', '/club180', '/shop', '/about', '/contact', '/rules', '/terms', '/privacy', '/refund', '/faq'];
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return routes.includes(p);
}
