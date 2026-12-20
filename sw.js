// Keeps the app on the device so it opens with no internet.
// Bump V when you upload a new version of the files.
const V = 'bags-v4';
const FILES = ['./', 'index.html', 'app.js', 'store.js', 'firebase.js', 'config.js', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png', 'landscape.svg', 'inter-300.woff2', 'inter-400.woff2', 'inter-500.woff2', 'inter-600.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r }).catch(() => hit);
    if (hit) { e.waitUntil(net); return hit }
    return net;
  }));
});
