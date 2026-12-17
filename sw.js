/* Syllabus Tracker service worker
   - App shell is cached so the app opens offline.
   - index.html is network-first, so a new version shows up as soon as you are online.
   - Your study data lives in localStorage and is never touched by this file.
   Bump VERSION whenever you want to force-refresh the cached files. */
const VERSION = 'st-shell-v1';
const RUNTIME = 'st-runtime-v1';
const SHELL = ['./', 'index.html', 'manifest.json', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-48.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== RUNTIME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const staleWhileRevalidate = async (req, cacheName) => {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const net = fetch(req).then(r => { if (r && (r.ok || r.type === 'opaque')) cache.put(req, r.clone()); return r; }).catch(() => null);
  return hit || (await net) || Response.error();
};

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Page loads: network first (fresh code when online), cached copy when offline or slow.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const net = fetch(req).then(r => { if (r.ok) cache.put('index.html', r.clone()); return r; });
      const slow = new Promise(res => setTimeout(() => res(null), 3500));
      try {
        const r = await Promise.race([net.catch(() => null), slow]);
        if (r) return r;
      } catch (_) {}
      return (await cache.match('index.html')) || net;
    })());
    return;
  }

  // Our own files (icons, manifest)
  if (url.origin === self.location.origin) {
    e.respondWith(staleWhileRevalidate(req, VERSION));
    return;
  }

  // Fonts and the Firebase SDK files: cache so they load offline too.
  const cdn = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com' ||
    (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'));
  if (cdn) { e.respondWith(staleWhileRevalidate(req, RUNTIME)); return; }
  // Everything else (Firestore / auth API calls) goes straight to the network, untouched.
});
