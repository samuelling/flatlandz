// Lets the game start with no signal. The network always wins when there is one, so a new
// version is never hidden behind an old copy.
const CACHE = 'flatlandz-6';
const FILES = ['./', 'index.html', 'css/style.css', 'manifest.webmanifest', 'vendor/three.min.js',
  'js/main.js', 'js/core.js', 'js/land.js', 'js/sim.js', 'js/minds.js', 'js/laws.js', 'js/other.js', 'js/script.js', 'js/slice.js', 'js/input.js', 'js/ui.js', 'js/audio.js', 'js/app.js',
  'js/view/assets.js', 'js/view/fx.js', 'js/view/glsl.js', 'js/view/painter.js', 'js/view/overlay.js', 'js/view/odd.js',
  'assets/models.json', 'assets/models.bin', 'assets/herd.json', 'assets/herd.bin', 'assets/brush.webp', 'assets/icon.svg', 'assets/icon-180.png',
  'assets/sound/a-choir.mp3', 'assets/sound/a-glass.mp3', 'assets/sound/a-lead.mp3', 'assets/sound/a-piano.mp3', 'assets/sound/a-pulse.mp3', 'assets/sound/a-strings.mp3', 'assets/sound/a-wood.mp3', 'assets/sound/b-choir.mp3', 'assets/sound/b-glass.mp3', 'assets/sound/b-lead.mp3', 'assets/sound/b-piano.mp3', 'assets/sound/b-pulse.mp3', 'assets/sound/b-strings.mp3', 'assets/sound/b-wood.mp3', 'assets/sound/d-choir.mp3', 'assets/sound/d-glass.mp3', 'assets/sound/d-lead.mp3', 'assets/sound/d-piano.mp3', 'assets/sound/d-pulse.mp3', 'assets/sound/d-strings.mp3', 'assets/sound/d-wood.mp3', 'assets/sound/c-choir.mp3', 'assets/sound/c-glass.mp3', 'assets/sound/c-lead.mp3', 'assets/sound/c-piano.mp3', 'assets/sound/c-pulse.mp3', 'assets/sound/c-strings.mp3', 'assets/sound/c-wood.mp3', 'assets/sound/hall.mp3', 'assets/sound/kit.mp3', 'assets/sound/score.json',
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
