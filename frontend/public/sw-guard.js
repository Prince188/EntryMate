/* EntryMate Guard service worker.
 * Scope: /guard (registered only from /guard pages).
 * Strategy: network-first for navigation/assets; NEVER intercept API or Socket.IO.
 */
const CACHE_NAME = 'entrymate-guard-v1';
const APP_SHELL = ['/guard', '/guard.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL).catch(() => undefined))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never intercept API or real-time traffic.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io')) return;

  // Only handle guard-scope navigations/assets.
  const isGuardScope = url.pathname === '/guard' || url.pathname.startsWith('/guard/') || url.pathname === '/guard.html';
  const isStaticAsset = /\.(?:js|css|png|jpg|jpeg|svg|webp|ico|woff2?|ttf|webmanifest)$/i.test(url.pathname);
  if (!isGuardScope && !isStaticAsset) return;
  // For static assets, only handle ones requested by guard pages (best-effort: allow same-origin assets).
  // Network-first so the app stays up-to-date.
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => undefined);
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
