/* Keeps the two pages on this phone so the site opens with no signal. It never refreshes a page by itself: a page is only
   re-fetched when you open it, and (with signal) the newest copy is shown and saved for next time. The shared data (/api/*) is
   not touched here; the page keeps its own copy of the lists. */
const CACHE = 'trip-pages-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const keyOf = u => { const x = new URL(u); return x.origin + x.pathname; };
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await Promise.race([fetch(r), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]);
      if (res && res.ok && !res.redirected && res.type === 'basic') cache.put(keyOf(r.url), res.clone());
      return res;
    } catch {
      const hit = await cache.match(keyOf(r.url));
      if (hit) return hit;
      throw new Error('offline');
    }
  })());
});
