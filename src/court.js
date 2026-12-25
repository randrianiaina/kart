// The 3-a-side court of Toamasina: worn concrete by the sea, walls that keep the ball in play.
import { mirrorSurface } from './light.js';
import { THREE, rng, canvasTex, RoundedBoxGeometry, MOBILE } from './gfx.js';
import { natureReady, plantTrees } from './nature.js';
import { humansReady, makeCrowd } from './human.js';
import { Town, palmT, houseT, hues, HOUSE_COUNT, seaMaterial, pirogue, concrete, sandTex } from './ultra.js';

export const CUT = 3.2; // the corners are cut at 45 degrees
export function buildCourt(F, scene, goal, bar) {
  const { L, W } = F, r = rng(77), town = new Town('coast'), O = 0.35;
  const SD = sandTex(), sand = SD.map.clone(), sn = SD.normal.clone(); sand.repeat.set(105, 30); sn.repeat.set(105, 30); sand.needsUpdate = sn.needsUpdate = true;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 120).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: sand, normalMap: sn, roughness: 1 })); ground.position.set(0, -0.05, 28); ground.userData.noCast = true; scene.add(ground);
  // beach sloping under the water
  const beach = new THREE.Mesh(new THREE.PlaneGeometry(420, 26, 60, 6).rotateX(-Math.PI / 2), ground.material); { const p = beach.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, -0.05 - Math.max(0, (13 - p.getZ(i)) / 26) ** 1.5 * 2.2 + Math.sin(p.getX(i) * 0.12) * 0.12); beach.geometry.computeVertexNormals(); } beach.position.set(0, 0, -45); beach.userData.noCast = true; scene.add(beach);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1500, 700).rotateX(-Math.PI / 2), seaMaterial(-47)); sea.position.set(0, -0.62, -397); sea.userData.noCast = true; mirrorSurface(scene, sea, -0.62); scene.add(sea);
  // the slab with its worn lines
  const S = 44, pw = 2 * (L + 1.6), ph = 2 * (W + 0.8), C = concrete();
  const t = canvasTex(Math.round(pw * S), Math.round(ph * S), (g, w, h) => {
    const X = (x) => (x + pw / 2) * S, Z = (z) => (z + ph / 2) * S; g.fillStyle = '#b3a08c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) { const x = r() * w, y = r() * h, q = 30 + r() * 190, k = r() < 0.5 ? '92,66,46' : '214,196,170', gr = g.createRadialGradient(x, y, 0, x, y, q); gr.addColorStop(0, `rgba(${k},.2)`); gr.addColorStop(1, `rgba(${k},0)`); g.fillStyle = gr; g.fillRect(x - q, y - q, 2 * q, 2 * q); }
    g.strokeStyle = 'rgba(66,48,36,.5)'; g.lineWidth = 2.5; for (let x = -15; x <= 15; x += 5) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), h); g.stroke(); } g.beginPath(); g.moveTo(0, Z(-3.2)); g.lineTo(w, Z(-3.2)); g.moveTo(0, Z(3.2)); g.lineTo(w, Z(3.2)); g.stroke();
    for (let i = 0; i < 26; i++) { let x = r() * w, y = r() * h, a = r() * 6.3; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 14; k++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * 22; y += Math.sin(a) * 22; g.lineTo(x, y); } g.lineWidth = 1 + r() * 2; g.strokeStyle = 'rgba(58,40,28,.38)'; g.stroke(); }
    g.strokeStyle = 'rgba(246,238,222,.9)'; g.lineWidth = 0.13 * S; g.beginPath(); g.moveTo(X(0), Z(-W)); g.lineTo(X(0), Z(W)); g.stroke(); g.beginPath(); g.arc(X(0), Z(0), 2.7 * S, 0, 7); g.stroke();
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(s * L), Z(-goal - 1.7)); g.lineTo(X(s * (L - F.box)), Z(-goal - 1.7)); g.lineTo(X(s * (L - F.box)), Z(goal + 1.7)); g.lineTo(X(s * L), Z(goal + 1.7)); g.stroke(); g.beginPath(); g.arc(X(s * (L - F.box)), Z(0), 1.5 * S, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke(); }
    // the paint has worn off where people play
    for (let i = 0; i < 9000; i++) { g.fillStyle = r() < 0.7 ? 'rgba(150,128,106,.5)' : 'rgba(84,62,46,.3)'; const q = 1 + r() * 4.5; g.fillRect(r() * w, r() * h, q, q); }
  });
  const nm = C.normal.clone(); nm.repeat.set(pw / 3, ph / 3); nm.needsUpdate = true;
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, normalMap: nm, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.9, userData: { bright: true } })); slab.userData.noCast = true; scene.add(slab);
  // low walls, higher wire fence above, white marks on the joints
  const conc = new THREE.MeshStandardMaterial({ map: C.map, normalMap: C.normal, color: 0xcdbca6, roughness: 0.92 }), white = new THREE.MeshStandardMaterial({ color: 0xf3ead9, roughness: 0.7 }), steel = new THREE.MeshStandardMaterial({ color: 0x5b5350, metalness: 0.7, roughness: 0.5 });
  const mesh = canvasTex(64, 64, (g) => { g.clearRect(0, 0, 64, 64); g.strokeStyle = '#6a605a'; g.lineWidth = 3.4; g.beginPath(); g.moveTo(0, 32); g.lineTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.closePath(); g.stroke(); }, true);
  const wall = (x0, z0, x1, z1, h, fence) => {
    const len = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(-(z1 - z0), x1 - x0), G = new THREE.Group(); G.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); G.rotation.y = a; scene.add(G);
    const g = new THREE.BoxGeometry(len + O, h, O), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (i < 8 ? 0.1 : len / 3), uv.getY(i) * (h / 3)); const w = new THREE.Mesh(g, conc); w.position.set(0, h / 2, 0); G.add(w); const cap = new THREE.Mesh(new RoundedBoxGeometry(len + O + 0.1, 0.1, O + 0.12, 2, 0.03), conc); cap.position.y = h + 0.03; G.add(cap);
    const n = Math.max(1, Math.round(len / 5)); for (let i = 0; i <= n; i++) { const x = -len / 2 + (i * len) / n; if (i && i < n) for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, h, 0.01), white); m.position.set(x, h / 2, s * (O / 2 + 0.006)); G.add(m); } if (fence) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, fence, 8), steel); p.position.set(x, h + fence / 2, 0); G.add(p); } }
    if (fence) { const mt = mesh.clone(); mt.repeat.set(len * 4, fence * 4); mt.needsUpdate = true; const f = new THREE.Mesh(new THREE.PlaneGeometry(len, fence), new THREE.MeshStandardMaterial({ map: mt, alphaTest: 0.35, side: THREE.DoubleSide, metalness: 0.4, roughness: 0.6 })); f.position.y = h + fence / 2; f.userData.noAO = true; G.add(f); const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 8).rotateZ(Math.PI / 2), steel); rail.position.y = h + fence; G.add(rail); }
  };
  const X = L + O / 2, Z = W + O / 2, c = CUT;
  wall(-X + c, -Z, X - c, -Z, 1.15, 1.5); for (const s of [-1, 1]) { wall(s * (X - c), -Z, s * X, -Z + c, 1.15, 1.5); wall(s * X, -Z + c, s * X, -goal - 0.1, 1.15, 1.5); wall(s * X, goal + 0.1, s * X, Z - c, 1.0, 0); wall(s * X, Z - c, s * (X - c), Z, 0.85, 0); } wall(X - c, Z, -X + c, Z, 0.8, 0);
  // life around: spectators on benches and along the fence, palms, boats, the first houses of the boulevard
  const bench = new THREE.MeshStandardMaterial({ color: 0x7b563a, roughness: 0.85 }), seats = [];
  for (const [x, n] of [[-10, 6], [7, 5], [0, 3]]) { const b = new THREE.Mesh(new RoundedBoxGeometry(n * 0.8 + 0.4, 0.12, 0.5, 2, 0.03), bench); b.position.set(x, 0.45, -Z - 1.7); scene.add(b); for (const e of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.45, 0.4), bench); l.position.set(x + e * n * 0.35, 0.22, -Z - 1.7); scene.add(l); } for (let i = 0; i < n; i++) seats.push([x + (i - (n - 1) / 2) * 0.8 + (r() - 0.5) * 0.2, 0.02, -Z - 2.2 - r() * 0.5]); }
  for (let i = 0; i < 26; i++) { const s = r() < 0.5 ? -1 : 1; seats.push([s * (X + 1.4 + r() * 2.5), 0, -Z + 2 + r() * (2 * Z - 4)]); }
  let fans = null; if (humansReady()) { fans = makeCrowd(scene.userData.renderer, seats, r, false); scene.add(fans); }
  const at = [[-24, -15], [-9, -19], [4, -16.5], [9, -20], [15, -17], [25, -14], [31, -21], [-33, -20], [-41, -13], [40, -15], [-19, -23], [48, -22], [-52, -21], [-27, 2], [27, 5]]; at.forEach(([x, z], i) => town.add(palmT(i), x, -0.1, z, r() * 6.28, { scale: 1 + r() * 0.35 }));
  for (let i = 0; i < 24; i++) { const s = i % 2 ? 1 : -1, x = s * (56 + r() * 140); town.add(palmT(i), x, -0.1, -14 - r() * 14, r() * 6.28, { scale: 0.95 + r() * 0.4 }); }
  for (let i = 0; i < 12; i++) { const s = i % 2 ? 1 : -1, h = Math.floor(r() * HOUSE_COUNT); town.add(houseT(h), s * (38 + Math.floor(i / 2) * 10.5), 0, -4 + r() * 3 + (i % 3) * 2, s * -0.5, hues(r, h)); }
  [[-22, -62, 0.4], [-6, -74, -0.3], [14, -66, 0.2], [34, -84, 0.5], [-48, -80, 0.1], [62, -70, -0.4], [-30, -36.5, 1.2], [29, -37, 1.7]].forEach(([x, z, a], i) => { const b = pirogue(i); b.position.set(x, z > -40 ? -0.02 : -0.55, z); b.rotation.y = a; scene.add(b); });
  if (natureReady()) scene.add(plantTrees([[20, 0, -14, 0.55, false, false], [23, 0, -12.5, 0.45, false, false], [-21, 0, -13, 0.5, false, false], [34, 0, -10, 0.9, false, false], [-36, 0, -9, 0.85, false, false], [-44, 0, 3, 1, false, false], [44, 0, 4, 1, false, false]].map((q) => [q[0], -0.4, q[2], q[3], q[4], q[5]]), r, MOBILE));
  town.flush(scene); return fans;
}
