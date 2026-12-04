// Ofisin proqram kimi işləməsi üçün service worker. Hər şeyi əvvəl serverdən alır (yeniləmədən sonra köhnə kod qalmasın);
// server əlçatan deyilsə son açılmış səhifəni və ya «ofis əlçatan deyil» səhifəsini göstərir. API, axın və şəkillər keşlənmir.
const CACHE = 'ofis-v1';
const SHELL = ['/offline.html', '/icons/icon-192.png', '/css/tokens.css'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return; // canlı məlumat həmişə serverdən
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { if (r.ok) caches.open(CACHE).then(c => c.put(req, r.clone())); return r; })
      .catch(async () => (await caches.match(req)) || caches.match('/offline.html')));
    return;
  }
  // statik fayllar: şəbəkə əvvəl, alınmasa keşdən
  e.respondWith(fetch(req).then(r => { if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; })
    .catch(() => caches.match(req)));
});
