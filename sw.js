// Offline support: the game files, the three.js modules, fonts and photo skies are kept in a cache
// so that local play (one screen, gamepads, computer drivers) works without a connection.
const CACHE = 'tana-rush-v15';
// CDN files have versioned addresses: they are kept apart and survive game updates.
const LIBS = 'tana-rush-libs';
const CORE = [
  './', './index.html', './style.css', './manifest.webmanifest', './icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './src/main.js', './src/gfx.js', './src/input.js', './src/net.js', './src/char.js', './src/photo.js', './src/sfx.js', './src/style.js', './src/tracks.js',
  './src/modes/kart.js', './src/modes/platform.js', './src/modes/adventure.js', './src/modes/foot.js', './src/modes/fight.js',
  './assets/hdri/park.exr', './assets/hdri/sunset.exr', './assets/hdri/night.exr', './assets/hdri/forest.exr', './assets/hdri/sky.exr', './assets/real/anosy.bin', './assets/real/ivato.bin', './assets/real/ambohidratrimo.bin', './assets/real/fenoarivo.bin', './assets/real/ambohidratrimo-est.bin', './src/real.js', './src/cameras.js', './src/vehicles.js', './src/progress.js', './src/human.js', './src/nature.js', './assets/human/man0.glb', './assets/human/man1.glb', './assets/human/woman0.glb', './assets/human/woman1.glb', './assets/human/anims.bin', './assets/nature/asphalt.webp', './assets/nature/asphalt_n.webp', './assets/nature/cracks.webp', './assets/nature/grass.webp', './assets/nature/grass_n.webp', './assets/nature/paving.webp', './assets/nature/laterite.webp', './assets/nature/laterite_n.webp', './assets/nature/branch.webp', './assets/nature/jacaranda.webp', './assets/nature/bark.webp', './src/solo.js', './src/targets.js', './assets/cars/gt.glb',
  './ultra.css', './src/ultra.js', './src/hud.js', './src/karting.js', './src/sync.js', './src/batch.js', './src/variants.js', './src/pens.js', './src/wave.js', './src/court.js', './src/clay.js', './src/downhill.js', './src/modes/bmx.js', './src/bikes.js', './src/modes/moto.js', './src/modes/tennis.js', './assets/fonts/jetbrains-mono-latin-wght-normal.woff2', './assets/fonts/nunito-latin-wght-normal.woff2', './assets/fonts/rubik-latin-wght-normal.woff2', './assets/shots/adventure.webp', './assets/shots/fight.webp', './assets/shots/foot.webp', './assets/shots/kart.webp', './assets/shots/platform.webp', './assets/shots/bmx.webp', './assets/shots/moto.webp', './assets/shots/tennis.webp', './assets/shots/t-alasora.webp', './assets/shots/t-ambohidratrimo.webp', './assets/shots/t-ambohijanaka.webp', './assets/shots/t-ambohimanga.webp', './assets/shots/t-ambohimangakely.webp', './assets/shots/t-analakely.webp', './assets/shots/t-anosy.webp', './assets/shots/t-antsirabe.webp', './assets/shots/t-betsizaraina.webp', './assets/shots/t-bypass.webp', './assets/shots/t-fianarantsoa.webp', './assets/shots/t-iavoloha.webp', './assets/shots/t-ivato.webp', './assets/shots/t-masay.webp', './assets/shots/t-reel-ambohidratrimo-est.webp', './assets/shots/t-reel-ambohidratrimo.webp', './assets/shots/t-reel-anosy.webp', './assets/shots/t-reel-fenoarivo.webp', './assets/shots/t-reel-ivato.webp', './assets/shots/t-reel-mahamasina.webp', './assets/shots/t-rocade.webp', './assets/shots/t-toamasina.webp',
];
const CDN = /^https:\/\/cdn\.jsdelivr\.net\//;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== LIBS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// The page sends the list of everything it loaded (CDN modules, fonts) once it is running.
self.addEventListener('message', (e) => {
  const urls = (e.data && e.data.warm) || [];
  e.waitUntil(caches.open(LIBS).then((c) => Promise.all(urls.filter((u) => CDN.test(u)).map((u) => c.match(u).then((hit) => hit || fetch(u, { mode: 'cors' }).then((r) => r.ok && c.put(u, r)).catch(() => {}))))).then(() => e.source && e.source.postMessage({ ready: true })));
});

// On a very weak connection the page must not hang: after a few seconds the cached copy is used,
// and then for all the game's code, so that two versions are never mixed.
let slow = false;
const keep = (name, req, r) => { if (r.ok || r.type === 'opaque') { const cp = r.clone(); caches.open(name).then((c) => c.put(req, cp)); } return r; };
const cached = (req) => caches.match(req, { ignoreSearch: true });

async function code(req) {
  const page = req.mode === 'navigate';
  if (page) slow = false;
  const copy = await cached(req) || (page ? await caches.match('./index.html') : undefined);
  if (slow && copy) return copy;
  const net = fetch(req).then((r) => keep(CACHE, req, r));
  if (!copy) return net;
  const late = new Promise((done) => setTimeout(() => done(null), 4000));
  const first = await Promise.race([net.catch(() => null), late]);
  if (first) return first;
  if (page) slow = true;
  return copy;
}

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  const same = url.origin === location.origin;
  if (!same && !CDN.test(req.url)) return; // PeerJS signalling and anything else go straight to the network
  if (same && (req.mode === 'navigate' || /\.(js|css|html|webmanifest)$/.test(url.pathname))) {
    e.respondWith(code(req)); // our own code: network first so updates arrive, cache when offline
    return;
  }
  // versioned CDN files and big assets: cache first
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => keep(same ? CACHE : LIBS, req, r))));
});
