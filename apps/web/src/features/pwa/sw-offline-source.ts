import { isPublicShellRoute } from './offline-routes';

/**
 * Source of public/dist `sw-offline.js`, imported by the generated service worker (workbox importScripts).
 * Navigations go to the network; when that fails, public routes get the precached app shell and everything
 * else the static offline page. It never stores anything (no caches.put/open) and ignores non-navigations,
 * so /api traffic is untouched by it.
 */
export function swOfflineSource(): string {
  return `// GENERATED from src/features/pwa/sw-offline-source.ts by vite.config.ts - do not edit.
const isPublicShellRoute = ${isPublicShellRoute.toString()};
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(request).catch(async () => {
      const name = isPublicShellRoute(url.pathname) ? '/index.html' : '/offline.html';
      const page = await caches.match(name, { ignoreSearch: true });
      return page ?? new Response('اتصال اینترنت برقرار نیست', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }),
  );
});
`;
}
