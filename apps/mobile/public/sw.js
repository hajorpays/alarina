/*
 * MyAlárinà web app service worker. It keeps ONLY the app itself on the device (its code, fonts
 * and bundled images) so it opens fast and survives a bad connection. It never touches the API:
 * member photos, profiles and messages are never stored here (ADR 0016/0027), so nothing private
 * is left behind on a shared phone or computer.
 */
const CACHE = 'alarina-app-v1';
const SHELL = '/index.html';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Only this site's own files. The API (another origin) always goes straight to the network.
  if (url.origin !== self.location.origin) return;
  // When the API is served under this site's own /api (Railway, docs/railway.md), never touch it.
  if (url.pathname.startsWith('/api/')) return;
  // The legal pages are separate static pages, not the app: never saved as the app's start page.
  if (url.pathname === '/legal' || url.pathname.startsWith('/legal/')) return;

  // Pages: always the newest version when online; the saved copy only when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE).then((c) => c.put(SHELL, copy));
          }
          return res;
        })
        .catch(() => caches.match(SHELL)),
    );
    return;
  }

  // Built files have a content hash in their name, so a saved copy is never stale.
  if (url.pathname.startsWith('/_expo/static/') || url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              void caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
