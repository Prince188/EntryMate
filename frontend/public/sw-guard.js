/* EntryMate Guard service worker.
 * Scope: /guard (registered only from /guard pages).
 * Strategy: cache-first for immutable hashed Vite /assets/* & images;
 * network-first for navigation/HTML; NEVER intercept API or Socket.IO.
 */
const CACHE_NAME = 'entrymate-guard-v2';
const APP_SHELL = ['/guard', '/guard.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL).catch(() => undefined))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('entrymate-guard-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io')) return;

  const isImmutableAsset = url.pathname.startsWith('/assets/') || /\.(?:png|jpg|jpeg|svg|webp|ico|woff2?|ttf|webmanifest)$/i.test(url.pathname);
  if (isImmutableAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => undefined);
          }
          return res;
        });
      })
    );
    return;
  }

  const isGuardScope = url.pathname === '/guard' || url.pathname.startsWith('/guard/') || url.pathname === '/guard.html';
  if (!isGuardScope) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => undefined);
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const shell = await caches.match('/guard') || await caches.match('/guard.html');
          if (shell) return shell;
        }
        return new Response('Offline', { status: 503, statusText: 'Offline', headers: { 'Content-Type': 'text/plain' } });
      })
  );
});
