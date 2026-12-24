// Lets the game start with no signal. The network always wins when there is one, so a new
// version is never hidden behind an old copy.
const CACHE = 'flatlandz-2';
const FILES = ['./', 'index.html', 'css/style.css', 'manifest.webmanifest', 'vendor/three.min.js',
  'js/main.js', 'js/core.js', 'js/land.js', 'js/sim.js', 'js/script.js', 'js/slice.js', 'js/input.js', 'js/ui.js', 'js/audio.js', 'js/app.js',
  'js/view/assets.js', 'js/view/fx.js', 'js/view/glsl.js', 'js/view/painter.js', 'js/view/overlay.js',
  'assets/models.json', 'assets/models.bin', 'assets/brush.webp', 'assets/icon.svg', 'assets/icon-180.png',
  'assets/fonts/et-book-roman-old-style-figures.woff', 'assets/fonts/et-book-display-italic-old-style-figures.woff', 'assets/fonts/et-book-semi-bold-old-style-figures.woff'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('flatlandz-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = () => c.match(e.request, { ignoreSearch: true });
    try {
      const slow = new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000)), old = await hit();
      const r = await (old ? Promise.race([fetch(e.request, { cache: 'no-cache' }), slow]) : fetch(e.request));
      if (r.ok) c.put(e.request, r.clone());
      return r;
    } catch (err) { const r = await hit(); if (r) return r; throw err; }
  })());
});
