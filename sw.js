// Offline play and updates.
//
// Every file is kept under its name and a fingerprint of its content (see tools/offline.mjs):
// - a version starts only when all its code is there, so two versions are never mixed;
// - an update downloads only the files that changed, which matters on a phone's data plan;
// - an interrupted download goes on from where it stopped.
// The code ("core") is fetched when the worker is installed. Scenery, characters and skies are
// fetched by the page (src/offline.js), which shows the progress and can wait.
/* files:start */
const VERSION = '48d1bd5ea0';
const FILES = {
  'assets/cars/gt.glb': ["fcf8492239ed",1249844,0],
  'assets/fonts/bricolage-grotesque-latin-ext-standard-normal.woff2': ["e1a04c169c02",53588,1],
  'assets/fonts/bricolage-grotesque-latin-standard-normal.woff2': ["a756882d8a78",131548,1],
  'assets/fonts/figtree-latin-400-normal.woff2': ["8f98dd642986",11384,1],
  'assets/fonts/figtree-latin-600-normal.woff2': ["367d71328791",11544,1],
  'assets/fonts/figtree-latin-700-normal.woff2': ["7ec4f08d09f9",11376,1],
  'assets/fonts/figtree-latin-ext-400-normal.woff2': ["3f58126100ed",6188,1],
  'assets/fonts/figtree-latin-ext-600-normal.woff2': ["066f04a662a3",6240,1],
  'assets/fonts/figtree-latin-ext-700-normal.woff2': ["b3252ef48dfb",6172,1],
  'assets/fonts/jetbrains-mono-latin-wght-normal.woff2': ["18be452724bf",40404,1],
  'assets/fonts/nunito-latin-wght-normal.woff2': ["ba344451eab2",39128,1],
  'assets/fonts/rubik-latin-wght-normal.woff2': ["691cd1d9b4c0",35348,1],
  'assets/hdri/forest.exr': ["6fff311b5f3d",312862,0],
  'assets/hdri/night.exr': ["9509f1b917db",154431,0],
  'assets/hdri/park.exr': ["00e78fd8fe0a",157842,0],
  'assets/hdri/sky.exr': ["a72412700b91",107757,0],
  'assets/human/anims.bin': ["f31b1a973b24",333572,0],
  'assets/human/man0.glb': ["a34d56e58f9c",1304192,0],
  'assets/human/man1.glb': ["0326980202d6",219468,0],
  'assets/human/woman0.glb': ["5d03bc61014f",1088784,0],
  'assets/human/woman1.glb': ["8b7721212287",138836,0],
  'assets/nature/asphalt.webp': ["90e30adf61f0",78874,0],
  'assets/nature/asphalt_n.webp': ["937cdc44a6f9",94578,0],
  'assets/nature/bark.webp': ["b40af85edba6",50904,0],
  'assets/nature/branch.webp': ["fa959f8b2d2a",85262,0],
  'assets/nature/cracks.webp': ["dc185c38916c",53148,0],
  'assets/nature/grass.webp': ["eaf02f1e4998",482246,0],
  'assets/nature/grass_n.webp': ["9577ab53c3fb",126984,0],
  'assets/nature/jacaranda.webp': ["eff58b76b79c",95168,0],
  'assets/nature/laterite.webp': ["3e237001dbad",42928,0],
  'assets/nature/laterite_n.webp': ["ae1d8bf9eb63",51288,0],
  'assets/nature/paving.webp': ["a91dc4f26319",48950,0],
  'assets/real/ambohidratrimo-est.bin': ["165db3d72b84",406262,0],
  'assets/real/ambohidratrimo.bin': ["d863d69fb0ab",1411126,0],
  'assets/real/anosy.bin': ["5b07d33e02f5",807880,0],
  'assets/real/fenoarivo.bin': ["575199b42984",135518,0],
  'assets/real/ivato.bin': ["24d7aba0421e",604274,0],
  'assets/shots/adventure.webp': ["a97c5a6aee17",57782,0],
  'assets/shots/bmx.webp': ["1f83d864558f",64922,0],
  'assets/shots/fight.webp': ["f549dba652f5",60346,0],
  'assets/shots/foot.webp': ["ead36e986c28",33538,0],
  'assets/shots/kart.webp': ["5b8e91ccdcbf",46346,0],
  'assets/shots/moto.webp': ["3a6fad8874f2",68566,0],
  'assets/shots/platform.webp': ["b7e257dfbe4d",17652,0],
  'assets/shots/t-alasora.webp': ["24e3f852e796",9682,0],
  'assets/shots/t-ambohidratrimo.webp': ["8141f0afb149",9774,0],
  'assets/shots/t-ambohijanaka.webp': ["887ebd6e406a",7968,0],
  'assets/shots/t-ambohimanga.webp': ["673de51fd02b",9458,0],
  'assets/shots/t-ambohimangakely.webp': ["e33df0b11580",10244,0],
  'assets/shots/t-analakely.webp': ["6558d565ec17",11628,0],
  'assets/shots/t-anosy.webp': ["457d2e34b15c",7354,0],
  'assets/shots/t-antsirabe.webp': ["f1c2c96e850f",12692,0],
  'assets/shots/t-betsizaraina.webp': ["5093c0d749f9",7512,0],
  'assets/shots/t-bypass.webp': ["e47aaac72126",9154,0],
  'assets/shots/t-fianarantsoa.webp': ["73323ecc66b1",14518,0],
  'assets/shots/t-iavoloha.webp': ["79014de6ed3f",9924,0],
  'assets/shots/t-ivato.webp': ["891ee9eb3caf",8676,0],
  'assets/shots/t-masay.webp': ["60cb7a758614",13196,0],
  'assets/shots/t-reel-ambohidratrimo-est.webp': ["328bf1da9892",9372,0],
  'assets/shots/t-reel-ambohidratrimo.webp': ["53f838fc1111",10886,0],
  'assets/shots/t-reel-anosy.webp': ["389eaf460f66",9266,0],
  'assets/shots/t-reel-fenoarivo.webp': ["587a5f46e15c",8266,0],
  'assets/shots/t-reel-ivato.webp': ["8ffd3a1eda6d",8398,0],
  'assets/shots/t-reel-mahamasina.webp': ["b5f4adfadf10",12834,0],
  'assets/shots/t-rocade.webp': ["b2f094bd1a65",8176,0],
  'assets/shots/t-toamasina.webp': ["5e80c6880c30",8076,0],
  'assets/shots/tennis.webp': ["56e4b84c649c",37972,0],
  'fonts.css': ["fb05e2fac0ea",3140,1],
  'icon.svg': ["fce7c2be84bf",418,1],
  'icons/apple-180.png': ["b0f1c6c52602",3578,1],
  'icons/icon-192.png': ["c5f05d7902a6",5846,1],
  'icons/icon-512.png': ["6635fc8fe578",18770,1],
  'icons/maskable-512.png': ["cb5a4b6cc543",11566,1],
  'index.html': ["0a49318bb9bc",21086,1],
  'lib/addons/environments/RoomEnvironment.js': ["85869bdd22f7",3606,1],
  'lib/addons/geometries/RoundedBoxGeometry.js': ["d20aeaf7077c",4625,1],
  'lib/addons/libs/fflate.module.js': ["209a4412eb48",89384,1],
  'lib/addons/libs/meshopt_decoder.module.js': ["01f48524f4ba",24850,1],
  'lib/addons/loaders/EXRLoader.js': ["9ab29edbe812",61180,1],
  'lib/addons/loaders/GLTFLoader.js': ["45139faddd5a",110273,1],
  'lib/addons/math/SimplexNoise.js': ["9b8d541b77b0",14351,1],
  'lib/addons/postprocessing/EffectComposer.js': ["d234e578618f",4651,1],
  'lib/addons/postprocessing/GTAOPass.js': ["980b036767c4",16582,1],
  'lib/addons/postprocessing/MaskPass.js': ["328cf7db0da5",2231,1],
  'lib/addons/postprocessing/OutputPass.js': ["32f879d21790",2524,1],
  'lib/addons/postprocessing/Pass.js': ["b3c6128340ea",1706,1],
  'lib/addons/postprocessing/RenderPass.js': ["6c9b8a539ea1",1941,1],
  'lib/addons/postprocessing/SMAAPass.js': ["f3508e3e17f4",49467,1],
  'lib/addons/postprocessing/ShaderPass.js': ["3b28a1ee27e0",1576,1],
  'lib/addons/postprocessing/UnrealBloomPass.js': ["3bd23a1097af",12410,1],
  'lib/addons/shaders/CopyShader.js': ["4e3346db194d",571,1],
  'lib/addons/shaders/GTAOShader.js': ["e1f5dd89bca4",12990,1],
  'lib/addons/shaders/LuminosityHighPassShader.js': ["9f4866f9abb2",1147,1],
  'lib/addons/shaders/OutputShader.js': ["4944cecd49c0",1490,1],
  'lib/addons/shaders/PoissonDenoiseShader.js': ["3dab419b2352",6614,1],
  'lib/addons/shaders/SMAAShader.js': ["3c7e942a25cb",14628,1],
  'lib/addons/utils/BufferGeometryUtils.js': ["c25b7930e570",31768,1],
  'lib/addons/utils/SkeletonUtils.js': ["ee412be1aa05",8802,1],
  'lib/peerjs.min.js': ["7604d8c31bec",86948,1],
  'lib/three.module.min.js': ["08fd7545d13d",691648,1],
  'manifest.webmanifest': ["5660c37d6b87",2821,1],
  'src/batch.js': ["961460948ba7",5715,1],
  'src/bikes.js': ["7cc971e5c6f4",22710,1],
  'src/cameras.js': ["6479b7b3dfe8",2909,1],
  'src/char.js': ["a880503db6f4",4597,1],
  'src/clay.js': ["9d5442ea10c3",11016,1],
  'src/controls.js': ["909cbd7de224",5338,1],
  'src/court.js': ["9b2a7578d4fd",8802,1],
  'src/downhill.js': ["fba2ff37a05e",16186,1],
  'src/gfx.js': ["c6a3fbc868c1",38603,1],
  'src/goalnet.js': ["1a6ae747787f",2661,1],
  'src/hud.js': ["1af69091cdce",15161,1],
  'src/human.js': ["4196929e0dcf",17404,1],
  'src/input.js': ["05a3471aec72",10357,1],
  'src/karting.js': ["c98c1ba55d73",9929,1],
  'src/light.js': ["56c43ef192cb",21229,1],
  'src/main.js': ["af4ec2a4556e",62340,1],
  'src/modes/adventure.js': ["4706acb2ecde",26472,1],
  'src/modes/bmx.js': ["aeb9fc5c7f0b",20965,1],
  'src/modes/fight.js': ["e71fced54ea7",47045,1],
  'src/modes/foot.js': ["72458129d3cb",63250,1],
  'src/modes/kart.js': ["0658b99d5bc2",91623,1],
  'src/modes/moto.js': ["bebc8c0cafc2",13602,1],
  'src/modes/platform.js': ["c2b14256d2dd",20769,1],
  'src/modes/tennis.js': ["5a24098e08de",41593,1],
  'src/nature.js': ["45625afb4a01",18389,1],
  'src/net.js': ["081b1dbfa446",4270,1],
  'src/offline.js': ["dabe6ae719c9",9558,1],
  'src/pens.js': ["79b4875dfe7d",10600,1],
  'src/photo.js': ["a8f17e3519b1",5499,1],
  'src/progress.js': ["976f9ab5b27a",15071,1],
  'src/real.js': ["a9a43dff284e",2104,1],
  'src/sfx.js': ["4b03f51a3f18",5482,1],
  'src/solo.js': ["a82c6a74739c",8864,1],
  'src/style.js': ["93ae7d3a7d8c",14402,1],
  'src/sync.js': ["afd247aa90c5",5600,1],
  'src/targets.js': ["d4235ed7a718",8242,1],
  'src/tracks.js': ["dc74ea070385",12499,1],
  'src/ultra.js': ["6a3d07a4a9b6",62547,1],
  'src/variants.js': ["ab2990e22a91",2936,1],
  'src/vehicles.js': ["ec82e8dedbf1",31793,1],
  'src/wave.js': ["1714b9e4c0fc",2567,1],
  'style.css': ["ae3fb3e59b47",32064,1],
  'ultra.css': ["2d1d3769abf7",16936,1],
};
/* files:end */
const STORE = 'tana-files';
const root = new URL('./', self.location).href;
const key = (p) => `${root}${p}?v=${FILES[p][0]}`;
const known = (url) => { if (!url.startsWith(root)) return null; const p = decodeURIComponent(url.slice(root.length).split(/[?#]/)[0]) || 'index.html'; return Object.hasOwn(FILES, p) ? p : null; };
const print = async (buf) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');

// Files are handled whole, as bytes: { body, type }.
const whole = async (r) => ({ body: await r.arrayBuffer(), type: r.headers.get('content-type') || 'application/octet-stream' });
const answer = (f) => new Response(f.body.slice(0), { headers: { 'content-type': f.type, 'content-length': f.body.byteLength } });

// Same file already kept by an earlier version of the game? Then nothing to download.
async function reuse(p) {
  for (const name of await caches.keys()) {
    if (!name.startsWith('tana-rush-v')) continue;
    const r = await (await caches.open(name)).match(root + p), f = r && (await whole(r)); if (f && (await print(f.body)) === FILES[p][0]) return f;
  }
  return null;
}
async function download(p) {
  const r = await fetch(root + (p === 'index.html' ? '' : p), { cache: 'no-cache' }); if (!r.ok) throw new Error(`${p}: ${r.status}`); const f = await whole(r);
  // while a new version is being put online, a server may still hand out the previous file
  if (FILES[p][2] && (await print(f.body)) !== FILES[p][0]) { const again = await fetch(key(p), { cache: 'reload' }).catch(() => null); if (again && again.ok) return whole(again); }
  return f;
}
const loading = new Map(); // one download per file, whoever asks
function obtain(p) {
  if (!loading.has(p)) loading.set(p, (async () => {
    const f = (await reuse(p)) || (await download(p)); try { await (await caches.open(STORE)).put(key(p), answer(f)); } catch (e) { /* no room left: play goes on online */ }
    return f;
  })().finally(() => loading.delete(p)));
  return loading.get(p);
}
const kept = async (p) => { try { return await (await caches.open(STORE)).match(key(p)); } catch (e) { return undefined; } };

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const todo = Object.keys(FILES).filter((p) => FILES[p][2]); let left = 3;
    const run = async () => { while (todo.length) { const p = todo.shift(); try { if (!(await kept(p))) await obtain(p); } catch (err) { if (left-- <= 0) throw err; todo.push(p); await new Promise((ok) => setTimeout(ok, 1500)); } } };
    await Promise.all([run(), run(), run(), run()]);
    if (!self.registration.active) self.skipWaiting(); // first visit; an update waits for the page's word
  })());
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// Drops what no version needs any more, once everything of this one is there.
async function tidy() {
  if (self.registration.installing || self.registration.waiting) return;
  const c = await caches.open(STORE), good = new Set(Object.keys(FILES).map(key)), keys = await c.keys(); if (keys.filter((r) => good.has(r.url)).length < good.size) return;
  await Promise.all(keys.filter((r) => !good.has(r.url)).map((r) => c.delete(r))); await Promise.all((await caches.keys()).filter((n) => n.startsWith('tana-rush')).map((n) => caches.delete(n)));
}
self.addEventListener('message', (e) => {
  const m = e.data || {}, port = e.ports[0];
  if (m.t === 'use') self.skipWaiting();
  if (m.t === 'version' && port) port.postMessage(VERSION);
  if (m.t === 'state' && port) e.waitUntil(caches.open(STORE).then((c) => c.keys()).then((ks) => { const have = new Set(ks.map((r) => r.url)); port.postMessage({ version: VERSION, files: Object.keys(FILES).map((p) => [p, FILES[p][1], have.has(key(p)) ? 1 : 0]) }); }));
  if (m.t === 'tidy') e.waitUntil(tidy());
});

self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const p = req.mode === 'navigate' && req.url.startsWith(root) && !known(req.url) && !/\.[a-z0-9]+$/i.test(new URL(req.url).pathname) ? 'index.html' : known(req.url);
  if (!p) return; // online play and anything else go straight to the network
  e.respondWith(kept(p).then((hit) => hit || obtain(p).then(answer)).catch(async () => {
    // no connection and not downloaded yet: the same file from an earlier version is better than nothing
    const old = await (await caches.open(STORE)).match(root + p, { ignoreSearch: true }) || await caches.match(root + p); return old || fetch(req);
  }));
});
