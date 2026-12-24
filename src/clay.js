// The clay court of Antsirabe: red earth, jacarandas in flower, colonial houses and a full stand.
import { THREE, rng, canvasTex, RoundedBoxGeometry, MOBILE, makeCharacter } from './gfx.js';
import { natureReady, plantTrees } from './nature.js';
import { humansReady, makeCrowd } from './human.js';
import { Town, houseT, hues, HOUSE_COUNT, houseWidth, lanternT, hills, concrete, petals } from './ultra.js';

export const COURT = { L: 11.885, W: 4.115, D: 5.485, S: 6.4 }; // half length, half width in singles and doubles, service line
export const netAt = (x) => 0.914 + Math.min(1, Math.abs(x) / 5.03) * 0.156;

export function buildClay(scene, renderer, warm) {
  const { L, W, D, S } = COURT, r = rng(311), town = new Town('gold'), PX = 9.6, PZ = 18.4, K = 42;
  // clay with swept marks, darker where it has been watered, and the white tapes
  const clay = canvasTex(Math.round(PX * 2 * K), Math.round(PZ * 2 * K), (g, w, h) => {
    const X = (x) => (x + PX) * K, Z = (z) => (z + PZ) * K; g.fillStyle = '#bb7550'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { const x = r() * w, y = r() * h, q = 40 + r() * 170, k = r() < 0.55 ? '128,58,32' : '214,136,92', d = g.createRadialGradient(x, y, 0, x, y, q); d.addColorStop(0, `rgba(${k},.2)`); d.addColorStop(1, `rgba(${k},0)`); g.fillStyle = d; g.fillRect(x - q, y - q, 2 * q, 2 * q); }
    for (let i = 0; i < 520; i++) { const x = r() * w, y = r() * h; g.strokeStyle = r() < 0.5 ? 'rgba(232,170,128,.16)' : 'rgba(96,42,24,.14)'; g.lineWidth = 1 + r() * 2; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 6 * (r() - 0.5), y + 60, x + 14 * (r() - 0.5), y + 130, x + 10 * (r() - 0.5), y + 120 + r() * 160); g.stroke(); }
    for (let i = 0; i < 30000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(80,34,18,.28)' : 'rgba(240,186,146,.24)'; g.fillRect(r() * w, r() * h, 1.6, 1.6); }
    // sliding marks behind the baselines
    for (const s of [-1, 1]) for (let i = 0; i < 90; i++) { const x = X((r() + r() - 1) * 4.6), y = Z(s * (L + 0.9 + (r() - 0.5) * 2.4)); g.strokeStyle = `rgba(${r() < 0.6 ? '226,160,120' : '104,46,28'},.3)`; g.lineWidth = 3 + r() * 5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 46, y + (r() - 0.5) * 16); g.stroke(); }
    g.fillStyle = '#f4ece0'; const line = (x0, z0, x1, z1, e = 0.055) => g.fillRect(X(Math.min(x0, x1) - e), Z(Math.min(z0, z1) - e), (Math.abs(x1 - x0) + 2 * e) * K, (Math.abs(z1 - z0) + 2 * e) * K);
    for (const s of [-1, 1]) { line(-D, s * L, D, s * L, 0.06); line(s * W, -L, s * W, L); line(s * D, -L, s * D, L); line(-W, s * S, W, s * S); line(0, s * L, 0, s * (L - 0.16)); } line(0, -S, 0, S);
    for (let i = 0; i < 5200; i++) { g.fillStyle = 'rgba(176,96,60,.42)'; const q = 1 + r() * 3; g.fillRect(r() * w, r() * h, q, q); }
  });
  const nm = concrete().normal.clone(); nm.repeat.set(9, 17); nm.needsUpdate = true;
  const court = new THREE.Mesh(new THREE.PlaneGeometry(PX * 2, PZ * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: clay, color: warm ? new THREE.Color(1.5, 1.42, 1.32) : 0xffffff, normalMap: nm, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.96, userData: { bright: true } })); court.userData.noCast = true; scene.add(court);
  const C = concrete(), pm = C.map.clone(), pn = C.normal.clone(); pm.repeat.set(70, 70); pn.repeat.set(70, 70); pm.needsUpdate = pn.needsUpdate = true;
  const around = new THREE.Mesh(new THREE.PlaneGeometry(230, 230).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: pm, normalMap: pn, color: 0xd9a884, roughness: 0.95 })); around.position.y = -0.03; around.userData.noCast = true; scene.add(around);
  // net, posts, centre strap
  const mesh = canvasTex(64, 64, (g) => { g.clearRect(0, 0, 64, 64); g.strokeStyle = '#1c1a18'; g.lineWidth = 7; g.strokeRect(0, 0, 64, 64); }, true), white = new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.75 }), steel = new THREE.MeshStandardMaterial({ color: 0x2f4a3c, metalness: 0.4, roughness: 0.5 });
  const nw = 6.4, seg = 32, strip = (lo, hi, off) => { const p = [], uv = [], ix = []; for (let i = 0; i <= seg; i++) { const x = -nw + (2 * nw * i) / seg, y = netAt(x); p.push(x, y + lo(y), off, x, y + hi, off); uv.push(x * 14, (y + lo(y)) * 14, x * 14, (y + hi) * 14); if (i < seg) { const k = i * 2; ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const net = new THREE.Mesh(strip((y) => -y + 0.02, -0.03, 0), new THREE.MeshBasicMaterial({ map: mesh, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })); net.userData.noAO = true; scene.add(net);
  const tape = white.clone(); tape.side = THREE.DoubleSide; for (const o of [-0.016, 0.016]) scene.add(new THREE.Mesh(strip(() => -0.06, 0, o), tape)); const strap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.91, 0.04), white); strap.position.y = 0.455; scene.add(strap);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.12, 16), steel); p.position.set(s * nw, 0.56, 0); scene.add(p); }
  // green cloths on a wire fence at both ends, a low hedge line of flower boxes on the sides
  const cloth = new THREE.MeshStandardMaterial({ map: C.map, color: 0x4d7a5c, roughness: 0.95, side: THREE.DoubleSide }), wood = new THREE.MeshStandardMaterial({ color: 0x7a4c30, roughness: 0.85 });
  for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(PX * 2, 2.1), cloth); f.position.set(0, 1.05, s * PZ); f.userData.end = s; scene.add(f); for (let i = 0; i <= 8; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.35, 8), steel); p.position.set(-PX + (i * PX) / 4, 1.17, s * (PZ + 0.05)); p.userData.end = s; scene.add(p); } }
  const flower = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshStandardMaterial({ roughness: 0.8 }), 520), m = new THREE.Matrix4(), col = new THREE.Color(), FC = [0xd8432f, 0xf0b23c, 0xe9dfd0, 0xc65a86, 0x3f7a45, 0x4c8a4c]; let fi = 0;
  for (const s of [-1, 1]) for (let z = -15; z <= 15; z += 5) { if (s < 0 && Math.abs(z) < 3) continue; const b = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.42, 3.4, 2, 0.04), wood); b.position.set(s * (PX - 0.35), 0.21, z); scene.add(b); for (let i = 0; i < 38; i++) { m.makeScale(1, 0.8 + r() * 0.7, 1).setPosition(s * (PX - 0.35) + (r() - 0.5) * 0.42, 0.46 + r() * 0.14, z + (r() - 0.5) * 3.2); flower.setMatrixAt(fi, m); flower.setColorAt(fi++, col.setHex(FC[Math.floor(r() * 6)])); } } flower.count = fi; scene.add(flower);
  // stands on both sides, and the umpire on a high chair
  const conc = new THREE.MeshStandardMaterial({ map: C.map, normalMap: C.normal, color: 0xe4cbb0, roughness: 0.9 }), seats = [];
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const x = s * (PX + 1 + k * 0.95), b = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.5 * (k + 1), 25), conc); b.position.set(x, 0.25 * (k + 1), 0); scene.add(b); const pl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 25), wood); pl.position.set(x, 0.5 * (k + 1) + 0.03, 0); scene.add(pl); for (let z = -12; z <= 12; z += 0.62) if (r() < 0.82) seats.push([x + (r() - 0.5) * 0.15, 0.5 * (k + 1) - 0.32, z + (r() - 0.5) * 0.2]); }
  let fans = null; if (humansReady()) { fans = makeCrowd(renderer, MOBILE ? seats.filter((_, i) => i % 2) : seats, r); fans.userData.u.uJoy.value = 0.03; scene.add(fans); }
  const chair = new THREE.Group(); for (const [x, z] of [[-0.35, -0.4], [0.35, -0.4], [-0.35, 0.4], [0.35, 0.4]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.75, 10), white); l.position.set(x, 0.87, z); chair.add(l); } for (let i = 1; i < 5; i++) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.8), white); q.position.set(0.37, i * 0.35, 0); chair.add(q); } const seat = new THREE.Mesh(new RoundedBoxGeometry(0.85, 0.08, 0.95, 2, 0.03), wood); seat.position.y = 1.78; chair.add(seat); const back = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.8, 0.95, 2, 0.03), wood); back.position.set(-0.4, 2.2, 0); chair.add(back); chair.position.set(-7.6, 0, 0); scene.add(chair);
  if (humansReady()) { const u = makeCharacter(0x26374f, { sex: 'woman', trousers: true, shorts: 0xe8e2d4, trim: 0xf2f0ea, longSleeves: false }), h = u.userData.human; u.scale.setScalar(1.3); h.pose('Driving_Loop', 0.5, 1, 99); u.position.set(-7.75, 1.32, 0); scene.add(u); u.updateMatrixWorld(true); h.update(0); }
  // the quarter around: houses, jacarandas and their petals, hills
  const trees = []; for (const s of [-1, 1]) { for (let i = 0; i < 9; i++) trees.push([s * (17.2 + r() * 1.6), 0, -20 + i * 5.2 + r(), 0.92 + r() * 0.25, i % 4 !== 2, false]); }
  for (const s of [-1, 1]) { let x = -34; for (let i = 0; x < 34; i++) { const h = Math.floor(r() * HOUSE_COUNT), w = houseWidth(h); town.add(houseT(h), x + w / 2, 0, s * 33, s > 0 ? Math.PI : 0, hues(r, h)); x += w + 0.3 + (i % 3 === 2 ? 2 : 0); } let z = -28; while (z < 28) { const h = Math.floor(r() * HOUSE_COUNT), w = houseWidth(h); town.add(houseT(h), s * 29, 0, z + w / 2, -s * Math.PI / 2, hues(r, h)); z += w + 0.4; } for (const X of [-12, 0, 12]) trees.push([X + r() * 2, 0, s * (27 + r()), 1 + r() * 0.2, Math.abs(X) > 1, false]); for (const X of [-7, 7]) town.add(lanternT(), X, 0, s * 21, 0); }
  trees.push(...hills(scene, town, 0, 0, 60, 14, { count: 260, violet: 0.4 }).slice(0, 50));
  if (natureReady()) scene.add(plantTrees(trees, r, MOBILE));
  const fall = []; for (let i = 0; i < 420; i++) { const s = r() < 0.5 ? -1 : 1; fall.push(r() < 0.75 ? [s * (15.5 + r() * 5), 0.01, (r() - 0.5) * 46, r() * 6.28] : [(r() - 0.5) * 18, 0.012, s * (12.5 + r() * 5.5), r() * 6.28]); } scene.add(petals(fall, 0xb79ad6));
  town.flush(scene); return { fans };
}

// strings, frame and grip; the handle is at the origin, the head along +Y
export function makeRacket(color) {
  const G = new THREE.Group(), frame = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.25 }), grip = new THREE.MeshStandardMaterial({ color: 0x1c1a1a, roughness: 0.9 });
  const add = (g, mt, y) => { const o = new THREE.Mesh(g, mt); o.position.y = y; G.add(o); return o; };
  const ring = add(new THREE.TorusGeometry(0.137, 0.0165, 10, 40), frame, 0.53); ring.scale.y = 1.24; add(new THREE.CylinderGeometry(0.016, 0.018, 0.24, 12), grip, 0.05);
  for (const s of [-1, 1]) { const t = add(new THREE.CylinderGeometry(0.012, 0.014, 0.23, 8), frame, 0.27); t.position.x = s * 0.035; t.rotation.z = -s * 0.33; }
  const st = canvasTex(64, 64, (g) => { g.clearRect(0, 0, 64, 64); g.strokeStyle = '#f7f3e8'; g.lineWidth = 9; g.strokeRect(0, 0, 64, 64); }, true); st.repeat.set(13, 13);
  const s = add(new THREE.CircleGeometry(0.133, 32), new THREE.MeshBasicMaterial({ map: st, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }), 0.53); s.scale.y = 1.24; s.userData.noAO = true; return G;
}
