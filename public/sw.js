// Keeps the app itself openable with no signal. Progress and puzzles live in
// the page's own storage; API calls are never cached here.
const CACHE = 'chess-__VERSION__';
const SHELL = ['/', '/app.js', '/styles.css', '/site.webmanifest', '/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('chess-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !SHELL.includes(url.pathname)) return;
  e.respondWith((async () => {
    const cached = await caches.match(url.pathname, { cacheName: CACHE });
    // Weak gym signal: give the network three seconds, then use the saved copy.
    try {
      const fresh = await fetch(e.request, cached ? { signal: AbortSignal.timeout(3000) } : {});
      if (fresh.ok) return fresh;
      return cached || fresh;
    } catch (error) { if (cached) return cached; throw error; }
  })());
});
