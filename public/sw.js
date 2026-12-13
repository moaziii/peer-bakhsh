/* Service worker: offline app shell + background sync trigger.
   - App shell and static assets: stale-while-revalidate.
   - /api/public/*: network-first with cache fallback (so counters/contact info show offline).
   - Other /api/*: never cached (personal data).
   - 'pb-sync' background-sync tag wakes open clients to flush the IndexedDB outbox. */
const VERSION = 'pb-v5';
const SHELL = ['/', '/index.html', '/css/app.css', '/css/design.css', '/js/art.js', '/js/fx.js', '/js/app.js', '/js/i18n.js', '/js/util.js', '/js/public.js', '/js/wizard.js', '/js/admin.js', '/js/pos.js', '/js/store_admin.js', '/js/purchase_admin.js', '/js/accounts_admin.js', '/js/helpline_admin.js', '/js/public3.js', '/js/dict5.js', '/js/card.js', '/js/qr.js', '/js/receipt.js', '/js/dict.js', '/js/dict2.js', '/js/dict3.js', '/js/dict4.js', '/manifest.webmanifest', '/favicon.ico', '/img/logo-256.png', '/img/logo-512.png', '/img/icon-192.png', '/icons/icon.svg'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.origin !== location.origin) {
    if (/fonts\.(googleapis|gstatic)\.com/.test(url.host)) e.respondWith(caches.open(VERSION).then(async c => (await c.match(req)) || fetch(req).then(r => { c.put(req, r.clone()); return r; }).catch(() => Response.error())));
    return;
  }
  if (url.pathname.startsWith('/api/public/')) {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(VERSION).then(c => c.put(req, cp)); return r; }).catch(() => caches.match(req)));
    return;
  }
  if (url.pathname.startsWith('/api/')) return;
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(r => { if (r.ok) { const cp = r.clone(); caches.open(VERSION).then(c => c.put(req, cp)); } return r; }).catch(() => hit || caches.match('/index.html'));
    return hit || net;
  }));
});
self.addEventListener('sync', e => {
  if (e.tag === 'pb-sync') e.waitUntil(self.clients.matchAll().then(cs => cs.forEach(c => c.postMessage({ type: 'flush-outbox' }))));
});
