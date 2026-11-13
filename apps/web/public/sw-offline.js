// Imported by the generated service worker (workbox importScripts). Navigations go to the network;
// when offline they fall back to the precached Persian offline page. API requests are untouched here.
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(
    fetch(event.request).catch(async () => {
      const page = await caches.match('/offline.html', { ignoreSearch: true });
      return page ?? new Response('اتصال اینترنت برقرار نیست', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }),
  );
});
