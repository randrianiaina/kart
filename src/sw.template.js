// Jeu hors ligne. Le code et le hub sont gardés dès la première visite ; les autres décors le sont
// quand on les ouvre, ou tous d'un coup avec « Tout télécharger » dans les réglages.
const CACHE = 'tana-rush-__ID__', SHELL = __SHELL__, ALL = __ALL__;
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const names = (await caches.keys()).filter((k) => k !== CACHE), now = await caches.open(CACHE);
  // les gros fichiers inchangés de la version d'avant sont repris plutôt que téléchargés à nouveau
  for (const k of names) { if (!k.startsWith('tana-rush-')) continue; await caches.delete(k); }
  await now.keys(); await self.clients.claim();
})()));
self.addEventListener('message', (e) => {
  if (e.data !== 'all') return;
  const src = e.source;
  e.waitUntil((async () => {
    const c = await caches.open(CACHE); let n = 0, bad = 0;
    for (const f of ALL) { try { if (!(await c.match(f))) await c.add(f); } catch { bad++; } src.postMessage({ dl: ++n, of: ALL.length, bad }); }
  })());
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // la page d'abord sur le réseau, pour recevoir les mises à jour ; la copie si le réseau ne répond pas en 4 s
    e.respondWith((async () => {
      const c = await caches.open(CACHE), copy = await c.match('index.html');
      const net = fetch(req), late = new Promise((ok) => setTimeout(ok, 4000));
      try { const r = await (copy ? Promise.race([net, late]) : net); return r || copy; } catch { return copy || Response.error(); }
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r;
  })());
});
