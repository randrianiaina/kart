// Offline support: the game files, the three.js modules, fonts and photo skies are kept in a cache
// so that local play (one screen, gamepads, computer drivers) works without a connection.
const CACHE = 'tana-rush-v4';
const CORE = [
  './', './index.html', './style.css', './manifest.webmanifest', './icon.svg',
  './src/main.js', './src/gfx.js', './src/input.js', './src/net.js', './src/char.js', './src/photo.js', './src/sfx.js', './src/style.js', './src/tracks.js',
  './src/modes/kart.js', './src/modes/platform.js', './src/modes/adventure.js',
  './assets/hdri/park.exr', './assets/hdri/sunset.exr', './assets/hdri/night.exr', './assets/hdri/forest.exr', './assets/hdri/sky.exr', './assets/real/anosy.bin', './assets/real/ivato.bin', './assets/real/ambohidratrimo.bin', './src/real.js', './src/cameras.js', './src/vehicles.js', './assets/cars/gt.glb',
];
const CDN = /^https:\/\/cdn\.jsdelivr\.net\//;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// The page sends the list of everything it loaded (CDN modules, fonts) once it is running.
self.addEventListener('message', (e) => {
  const urls = (e.data && e.data.warm) || [];
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(urls.filter((u) => CDN.test(u)).map((u) => c.match(u).then((hit) => hit || fetch(u, { mode: 'cors' }).then((r) => r.ok && c.put(u, r)).catch(() => {}))))).then(() => e.source && e.source.postMessage({ ready: true })));
});

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  const same = url.origin === location.origin;
  if (!same && !CDN.test(req.url)) return; // PeerJS signalling and anything else go straight to the network
  if (same && (req.mode === 'navigate' || /\.(js|css|html|webmanifest)$/.test(url.pathname))) {
    // our own code: network first so updates arrive, cache when offline
    e.respondWith(fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html'))));
    return;
  }
  // versioned CDN files and big assets: cache first
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok || r.type === 'opaque') { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return r; })));
});
