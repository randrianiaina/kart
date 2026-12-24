// The vehicles: how they drive and how they look.
import { THREE, RoundedBoxGeometry, makeKart, faceMaterial, glow, paintMat, helmeted, canvasTex, photoTexture } from './gfx.js';
import { humansReady } from './human.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// top (m/s), accel and brake (m/s²), grip: lateral acceleration the tyres hold (m/s²),
// agil: arcade steering, off: share of top speed kept off the road, wb: wheelbase (m)
export const VEHICLES = {
  kart: { name: 'Kart', info: 'Vif et facile, sans boîte de vitesses.', top: 36, accel: 26, brake: 40, grip: 30, agil: 1, off: 0.5, wb: 1.8, gears: 1 },
  taxi: { name: 'Taxi de Tana', info: 'Lent et souple, à conduire proprement.', top: 31, accel: 15, brake: 30, grip: 21, agil: 0.95, off: 0.65, wb: 2.2, gears: 4 },
  gt: { name: 'GT sport', info: 'Rapide et stable, gros freinage.', top: 47, accel: 22, brake: 44, grip: 29, agil: 0.95, off: 0.45, wb: 2.4, gears: 6 },
  buggy: { name: '4x4 brousse', info: 'Garde sa vitesse hors de la piste.', top: 36, accel: 19, brake: 32, grip: 23, agil: 0.9, off: 0.88, wb: 2.3, gears: 5 },
  formula: { name: 'Monoplace', info: 'La plus rapide, la plus exigeante.', top: 54, accel: 30, brake: 56, grip: 39, agil: 1.1, off: 0.35, wb: 2.6, gears: 7 },
  // earned by levelling up: original designs, named after animals of Madagascar (and the taxi-be)
  tandraka: { level: 2, name: 'Tandraka', info: 'Micro-citadine : minuscule, tourne sur place.', top: 32, accel: 22, brake: 38, grip: 28, agil: 1.2, off: 0.55, wb: 1.5, gears: 3 },
  omby: { level: 3, name: 'Omby', info: 'Pick-up : solide partout, même dans l’herbe.', top: 38, accel: 18, brake: 32, grip: 23, agil: 0.88, off: 0.82, wb: 2.6, gears: 5 },
  taxibe: { level: 4, name: 'Taxi-be', info: 'Minibus : lourd, haut, et très amusant à lancer.', top: 35, accel: 16, brake: 28, grip: 20, agil: 0.85, off: 0.65, wb: 2.6, gears: 5 },
  sifaka: { level: 5, name: 'Sifaka', info: 'Citadine sportive : nerveuse et agile.', top: 41, accel: 24, brake: 42, grip: 30, agil: 1.08, off: 0.55, wb: 2.1, gears: 5 },
  fosa: { level: 6, name: 'Fosa', info: 'Rallye : rapide sur route comme sur terre.', top: 43, accel: 25, brake: 42, grip: 29, agil: 1.05, off: 0.8, wb: 2.2, gears: 6 },
  voromahery: { level: 8, name: 'Voromahery', info: 'Coupé : longues accélérations, belle tenue de route.', top: 49, accel: 24, brake: 46, grip: 31, agil: 0.98, off: 0.45, wb: 2.5, gears: 6 },
  antsantsa: { level: 10, name: 'Antsantsa', info: 'Prototype : presque aussi rapide que la monoplace.', top: 53, accel: 28, brake: 52, grip: 37, agil: 1.05, off: 0.38, wb: 2.6, gears: 7 },
};
export const vehicleId = (v) => (Object.prototype.hasOwnProperty.call(VEHICLES, v) ? v : 'kart');

/* ---------- the GT model (see assets/cars/LICENCE.md) ---------- */
let gtScene = null, gtLoading = null;
export const vehicleReady = (ids) => !ids.includes('gt') || !!gtScene;
export function loadVehicles(ids) {
  if (vehicleReady(ids)) return Promise.resolve();
  gtLoading = gtLoading || new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('assets/cars/gt.glb')
    .then((g) => { gtScene = g.scene; }).catch((e) => { gtLoading = null; throw e; });
  return gtLoading;
}

/* ---------- shared parts ---------- */
const std = (o) => new THREE.MeshStandardMaterial(o);
const glass = () => std({ color: 0x16222c, metalness: 0.6, roughness: 0.08, transparent: true, opacity: 0.55, depthWrite: false });
const put = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
// a side profile [[x,y],…] extruded across the width, with rounded edges
function slab(points, width, bevel = 0.1) {
  const s = new THREE.Shape(); s.moveTo(...points[0]);
  for (const p of points.slice(1)) p.length === 4 ? s.quadraticCurveTo(...p) : s.lineTo(...p);
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 4, curveSegments: 16 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  return g;
}
// wheel pivot (steers) holding a spinning group
function wheel(body, x, z, r, w, rimMat) {
  const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.set(x, r, z); pivot.add(spin); body.add(pivot);
  const tyre = std({ color: 0x161616, roughness: 0.92 });
  put(spin, new THREE.CylinderGeometry(r, r, w, 32, 1, true).rotateX(Math.PI / 2), tyre);
  for (const sd of [-1, 1]) {
    put(spin, new THREE.TorusGeometry(r - 0.07, 0.07, 10, 32), tyre, 0, 0, sd * (w / 2 - 0.05));
    put(spin, new THREE.CircleGeometry(r - 0.08, 32).rotateY(sd > 0 ? 0 : Math.PI), std({ color: 0x23262a, roughness: 0.6 }), 0, 0, sd * (w / 2 - 0.03));
    put(spin, new THREE.TorusGeometry(r * 0.62, 0.025, 8, 32), rimMat, 0, 0, sd * (w / 2));
    for (let k = 0; k < 5; k++) put(spin, new THREE.BoxGeometry(r * 1.22, 0.065, 0.035), rimMat, 0, 0, sd * (w / 2 - 0.005)).rotation.z = (k / 5) * Math.PI;
    put(spin, new THREE.CylinderGeometry(r * 0.16, r * 0.16, 0.06, 16).rotateX(Math.PI / 2), rimMat, 0, 0, sd * (w / 2 + 0.01));
  }
  return { pivot, spin };
}
function driver(body, x, y, z, color, opts) {
  if (humansReady()) { const g = helmeted(color, opts, x, y, z, 0.82); body.add(g); return g; }
  const g = new THREE.Group(); body.add(g);
  const helmet = std({ color: 0xf4f4f4, metalness: 0.3, roughness: 0.25 });
  put(g, new THREE.SphereGeometry(0.22, 32, 24), helmet, x, y, z);
  const visor = put(g, new THREE.SphereGeometry(0.225, 32, 16, -0.9, 1.8, 1.1, 0.8), std({ color: 0x10161a, metalness: 0.9, roughness: 0.08 }), x, y, z);
  put(g, new THREE.CapsuleGeometry(0.2, 0.3, 8, 16), std({ color, roughness: 0.7 }), x - 0.06, y - 0.42, z);
  if (opts.face) faceMaterial(helmet, opts.face, opts.tone).then(() => { visor.visible = false; helmet.metalness = 0; helmet.roughness = 0.6; }).catch(() => {});
  return g;
}
function steeringWheel(body, x, y, z, r = 0.17) {
  const hold = new THREE.Group(); hold.position.set(x, y, z); hold.rotation.set(0, -Math.PI / 2, 0); body.add(hold);
  const tilt = new THREE.Group(); tilt.rotation.x = -0.35; hold.add(tilt);
  const w = new THREE.Group(); tilt.add(w);
  const m = std({ color: 0x141518, roughness: 0.5 });
  put(w, new THREE.TorusGeometry(r, 0.028, 10, 32), m); put(w, new THREE.BoxGeometry(r * 2, 0.04, 0.02), m); put(w, new THREE.BoxGeometry(0.04, r, 0.02), m, 0, -r / 2, 0);
  return w;
}
function boostFlame(body, x, y, z) {
  const f = put(body, new THREE.ConeGeometry(0.12, 0.9, 16).rotateZ(Math.PI / 2), glow(0xffa53d, 3), x - 0.45, y, z);
  f.visible = false; return f;
}
const lamps = (body, front, rear, half) => {
  for (const sd of [-1, 1]) {
    put(body, new RoundedBoxGeometry(0.06, 0.14, 0.34, 2, 0.02), glow(0xfff2c4, 1.3), front[0], front[1], sd * half);
    put(body, new RoundedBoxGeometry(0.06, 0.12, 0.34, 2, 0.02), glow(0xd9261c, 1.1), rear[0], rear[1], sd * half);
  }
};
function finish(G, body, wheels, extra) {
  G.userData = {
    body, flame: extra.flame, eye: extra.eye, steering: extra.steering || null, hide: extra.hide || [],
    spin(angle) { for (const w of wheels) w.spin.rotation.z = -angle / w.r; },
    steer(a) { for (const w of wheels) if (w.front) w.pivot.rotation.y = -a; if (extra.steering) extra.steering.rotation.z = -a * 4; },
  };
  return G;
}
const wheelSet = (body, rim, list) => list.map(([x, z, r, w]) => ({ ...wheel(body, x, z, r, w, rim), r, front: x > 0 }));

/* ---------- road cars built in code ---------- */
function makeCar(color, opts, kind) {
  const G = new THREE.Group(), body = new THREE.Group(); G.add(body);
  const paint = paintMat(kind === 'taxi' && !opts.car ? 0xd9c9a3 : color);
  const trim = std({ color, metalness: 0.3, roughness: 0.3 });
  const dark = std({ color: 0x1c1f22, roughness: 0.6 }), chrome = std({ color: 0xd9dcd6, metalness: 1, roughness: 0.2 });
  const taxi = kind === 'taxi';
  const low = taxi
    ? [[-1.55, 0.36], [1.5, 0.36], [1.72, 0.42, 1.68, 0.66], [1.6, 0.92, 0.9, 0.98], [-1.45, 1.0], [-1.7, 0.9, -1.66, 0.6], [-1.55, 0.36]]
    : [[-1.55, 0.55], [1.65, 0.55], [1.8, 0.6, 1.76, 0.86], [1.7, 1.08, 0.85, 1.12], [-1.6, 1.16], [-1.7, 1.0, -1.7, 0.6], [-1.55, 0.55]];
  put(body, slab(low, 1.66, 0.12), paint);
  const base = taxi ? 0.96 : 1.12;
  const cab = taxi
    ? [[-1.3, base], [0.85, base], [0.45, base + 0.5, 0.2, base + 0.62], [-0.6, base + 0.68, -1.05, base + 0.5], [-1.3, base]]
    : [[-0.8, base], [0.85, base], [0.5, base + 0.55, 0.35, base + 0.6], [-0.55, base + 0.62], [-0.8, base + 0.45, -0.8, base]];
  put(body, slab(cab, 1.5, 0.08), glass());
  // roof, pillars and sills
  const [rx0, rx1, ry] = taxi ? [-0.9, 0.22, base + 0.66] : [-0.74, 0.34, base + 0.63];
  put(body, new RoundedBoxGeometry(rx1 - rx0, 0.08, 1.46, 3, 0.04), paint, (rx0 + rx1) / 2, ry, 0);
  for (const sd of [-1, 1]) for (const x of [rx0 + 0.05, -0.15]) put(body, new RoundedBoxGeometry(0.09, ry - base, 0.06, 2, 0.02), paint, x, (ry + base) / 2, sd * 0.73);
  for (const sd of [-1, 1]) {
    put(body, new RoundedBoxGeometry(2.4, 0.09, 0.05, 2, 0.02), trim, 0, taxi ? 0.62 : 0.74, sd * 0.835);
    put(body, new RoundedBoxGeometry(0.16, 0.11, 0.2, 2, 0.04), dark, 0.72, base + 0.1, sd * 0.9);
  }
  for (const [x, y] of taxi ? [[1.7, 0.44], [-1.68, 0.44]] : [[1.78, 0.62], [-1.7, 0.66]]) put(body, new RoundedBoxGeometry(0.14, 0.16, 1.72, 3, 0.06), taxi ? chrome : dark, x, y, 0);
  lamps(body, taxi ? [1.65, 0.7] : [1.76, 0.86], taxi ? [-1.68, 0.72] : [-1.72, 0.94], 0.55);
  if (taxi) {
    put(body, new RoundedBoxGeometry(0.34, 0.18, 0.62, 3, 0.05), glow(0xffd34a, 0.9), -0.3, ry + 0.14, 0);
  } else { // roof rack and spare wheel for the 4x4
    for (const sd of [-0.62, 0.62]) put(body, new THREE.CylinderGeometry(0.035, 0.035, 1.1, 8).rotateZ(Math.PI / 2), dark, -0.2, ry + 0.16, sd);
    for (const x of [-0.65, -0.2, 0.25]) put(body, new THREE.CylinderGeometry(0.025, 0.025, 1.3, 8).rotateX(Math.PI / 2), dark, x, ry + 0.16, 0);
    put(body, new THREE.TorusGeometry(0.28, 0.14, 12, 28).rotateY(Math.PI / 2), std({ color: 0x161616, roughness: 0.9 }), -1.86, 0.98, 0);
    for (let i = -1; i <= 1; i++) put(body, new THREE.SphereGeometry(0.09, 14, 10), glow(0xfff2c4, 1.2), 0.3, ry + 0.16, i * 0.4);
  }
  const hide = [driver(body, -0.12, base + 0.3, 0.34, color, opts)];
  const steering = steeringWheel(body, 0.4, base + 0.08, 0.34);
  const r = taxi ? 0.36 : 0.5, x = taxi ? 1.12 : 1.18, z = taxi ? 0.8 : 0.9;
  const wheels = wheelSet(body, chrome, [[x, z, r, 0.28], [x, -z, r, 0.28], [-x, z, r, 0.28], [-x, -z, r, 0.28]]);
  for (const [wx, wz] of [[x, 1], [x, -1], [-x, 1], [-x, -1]]) put(body, new THREE.TorusGeometry(r + 0.07, 0.07, 8, 24, Math.PI), dark, wx, r, wz * 0.82);
  return finish(G, body, wheels, { flame: boostFlame(body, -1.7, 0.5, 0.5), eye: [-0.02, base + 0.36, 0.34], steering, hide });
}

/* ---------- unlockable cars: one builder, seven original shapes ---------- */
// low: side profile of the body; cab: profile of the glasshouse; roof: [x0, x1, y]
const SHAPES = {
  tandraka: { w: 1.36, r: 0.34, x: 0.86, belt: 0.92, low: [[-1.15, 0.4], [1.1, 0.4], [1.3, 0.5, 1.26, 0.74], [1.16, 0.94, 0.9, 0.96], [-1.05, 0.98], [-1.28, 0.9, -1.24, 0.56], [-1.15, 0.4]],
    cab: [[-1.08, 0.92], [1.0, 0.92], [0.72, 1.62], [-0.86, 1.66], [-1.08, 0.92]], roof: [-0.84, 0.7, 1.68], two: 0x1c1f22, eye: [0.16, 1.32, 0.26] },
  omby: { w: 1.74, r: 0.46, x: 1.32, belt: 1.12, low: [[-1.95, 0.56], [1.75, 0.56], [1.95, 0.6, 1.93, 0.84], [1.9, 1.1, 1.0, 1.12], [-1.95, 1.12], [-1.95, 0.56]],
    cab: [[-0.42, 1.12], [1.0, 1.12], [0.52, 1.68], [-0.3, 1.72], [-0.42, 1.12]], roof: [-0.3, 0.5, 1.75], bed: true, two: 0xe8e2d2, eye: [0.2, 1.42, 0.36] },
  taxibe: { w: 1.7, r: 0.4, x: 1.24, belt: 1.18, low: [[-1.85, 0.42], [1.7, 0.42], [1.92, 0.5, 1.9, 0.86], [1.86, 1.16, 1.72, 1.2], [-1.85, 1.2], [-1.85, 0.42]],
    cab: [[-1.8, 1.18], [1.72, 1.18], [1.36, 1.98], [-1.74, 2.02], [-1.8, 1.18]], roof: [-1.74, 1.34, 2.05], posts: 5, rack: true, two: 0xf4f1ea, eye: [0.86, 1.62, 0.36] },
  sifaka: { w: 1.64, r: 0.37, x: 1.08, belt: 0.94, low: [[-1.5, 0.34], [1.45, 0.34], [1.72, 0.38, 1.7, 0.6], [1.62, 0.86, 0.95, 0.94], [-1.4, 1.02], [-1.6, 0.96, -1.58, 0.6], [-1.5, 0.34]],
    cab: [[-1.4, 0.94], [0.92, 0.94], [0.16, 1.42], [-1.1, 1.46], [-1.4, 0.94]], roof: [-1.12, 0.14, 1.46], lip: [-1.3, 1.44, 0], stripe: 0xf4f1ea, eye: [0.02, 1.2, 0.34] },
  fosa: { w: 1.76, r: 0.41, x: 1.14, belt: 1.0, low: [[-1.5, 0.42], [1.5, 0.42], [1.8, 0.44, 1.78, 0.68], [1.7, 0.94, 0.95, 1.0], [-1.4, 1.08], [-1.66, 1.02, -1.62, 0.66], [-1.5, 0.42]],
    cab: [[-1.3, 1.0], [0.9, 1.0], [0.26, 1.48], [-0.86, 1.52], [-1.3, 1.0]], roof: [-0.88, 0.24, 1.53], wing: [-1.5, 1.52], pods: true, two: 0xffc93c, stripe: 0xffc93c, eye: [0.02, 1.27, 0.34] },
  voromahery: { w: 1.72, r: 0.39, x: 1.26, belt: 0.86, low: [[-1.75, 0.3], [1.75, 0.3], [2.04, 0.34, 2.0, 0.5], [1.8, 0.76, 0.8, 0.86], [-1.5, 0.94], [-1.86, 0.9, -1.84, 0.54], [-1.75, 0.3]],
    cab: [[-1.62, 0.9], [0.5, 0.86], [-0.2, 1.24], [-0.72, 1.27], [-1.62, 0.9]], roof: [-0.76, -0.2, 1.27], lip: [-1.72, 1.0, 0], stripe: 0x1c1f22, eye: [-0.2, 1.06, 0.32] },
  antsantsa: { w: 1.8, r: 0.38, x: 1.3, belt: 0.7, low: [[-1.8, 0.2], [1.95, 0.2], [2.2, 0.22, 2.1, 0.34], [1.5, 0.66, 0.6, 0.68], [-1.4, 0.74], [-1.9, 0.72, -1.9, 0.44], [-1.8, 0.2]],
    cab: [[-0.95, 0.68], [0.62, 0.66], [0.1, 1.04], [-0.5, 1.06], [-0.95, 0.68]], cabW: 0.86, roof: [-0.52, 0.06, 1.05], wing: [-1.78, 1.12], fin: true, two: 0x1c1f22, eye: [-0.06, 0.9, 0] },
};
function makeShape(id, color, opts) {
  const S = SHAPES[id], G = new THREE.Group(), body = new THREE.Group(); G.add(body);
  const paint = paintMat(color), second = S.two ? std({ color: S.two, metalness: 0.3, roughness: 0.35 }) : paint;
  const dark = std({ color: 0x1c1f22, roughness: 0.6 }), rim = std({ color: 0xc9ced4, metalness: 1, roughness: 0.25 });
  const half = S.w / 2, cw = S.cabW || S.w - 0.16, [rx0, rx1, ry] = S.roof;
  put(body, slab(S.low, S.w, 0.11), paint);
  put(body, slab(S.cab, cw, 0.07), glass());
  put(body, new RoundedBoxGeometry(rx1 - rx0, 0.08, cw - 0.04, 3, 0.04), second, (rx0 + rx1) / 2, ry, 0);
  const posts = S.posts || 2;
  for (const sd of [-1, 1]) for (let i = 0; i < posts; i++) {
    const x = rx0 + 0.06 + ((rx1 - rx0 - 0.12) * i) / posts;
    put(body, new RoundedBoxGeometry(0.08, ry - S.belt, 0.06, 2, 0.02), second, x, (ry + S.belt) / 2, sd * (cw / 2 - 0.02));
  }
  const nose = Math.max(...S.low.flatMap((p) => (p.length === 4 ? [p[2]] : [p[0]]))), tail = Math.min(...S.low.flatMap((p) => (p.length === 4 ? [p[2]] : [p[0]])));
  const sill = S.low[0][1];
  for (const sd of [-1, 1]) {
    put(body, new RoundedBoxGeometry(S.x * 1.35, 0.1, 0.08, 2, 0.03), dark, 0, sill + 0.03, sd * (half - 0.01));
    if (!S.fin) put(body, new RoundedBoxGeometry(0.14, 0.1, 0.18, 2, 0.04), dark, S.cab[1][0] - 0.12, S.belt + 0.1, sd * (half + 0.06));
  }
  put(body, new RoundedBoxGeometry(0.12, 0.16, S.w * 0.86, 3, 0.05), dark, nose - 0.02, sill + 0.08, 0);
  put(body, new RoundedBoxGeometry(0.12, 0.16, S.w * 0.86, 3, 0.05), dark, tail + 0.02, sill + 0.1, 0);
  lamps(body, [nose + 0.02, (sill + S.belt) / 2 + 0.02], [tail - 0.03, (sill + S.belt) / 2 + 0.08], half - 0.3);
  if (S.stripe) put(body, new RoundedBoxGeometry(rx1 - rx0 - 0.02, 0.02, 0.34, 2, 0.008), std({ color: S.stripe, roughness: 0.35 }), (rx0 + rx1) / 2, ry + 0.045, 0);
  if (S.lip) put(body, new RoundedBoxGeometry(0.3, 0.05, S.w * 0.8, 2, 0.02), dark, S.lip[0], S.lip[1], 0).rotation.z = 0.15;
  if (S.wing) {
    const [x, y] = S.wing; put(body, new RoundedBoxGeometry(0.36, 0.05, S.w * 0.94, 2, 0.02), second, x, y, 0).rotation.z = 0.12;
    for (const sd of [-1, 1]) put(body, new RoundedBoxGeometry(0.1, y - S.belt + 0.06, 0.05, 2, 0.02), dark, x + 0.04, (y + S.belt) / 2, sd * S.w * 0.32);
  }
  if (S.fin) put(body, slab([[-1.7, 0.7], [-0.5, 0.7], [-0.62, 1.04], [-1.66, 1.1], [-1.7, 0.7]], 0.07, 0.02), paint);
  if (S.pods) for (let i = 0; i < 4; i++) put(body, new THREE.CylinderGeometry(0.12, 0.12, 0.1, 20).rotateZ(Math.PI / 2), glow(0xfff2c4, 1.2), nose + 0.02, 0.86, (i - 1.5) * 0.3);
  if (S.bed) { // open loading bed with two crates
    put(body, new RoundedBoxGeometry(1.42, 0.04, S.w - 0.26, 2, 0.015), dark, -1.16, S.belt + 0.03, 0);
    for (const sd of [-1, 1]) put(body, new RoundedBoxGeometry(1.5, 0.16, 0.07, 2, 0.03), paint, -1.18, S.belt + 0.1, sd * (half - 0.06));
    put(body, new RoundedBoxGeometry(0.07, 0.16, S.w - 0.1, 2, 0.03), paint, -1.9, S.belt + 0.1, 0);
    const wood = std({ color: 0x9a6b3c, roughness: 0.85 });
    put(body, new RoundedBoxGeometry(0.5, 0.36, 0.5, 2, 0.03), wood, -0.85, S.belt + 0.22, 0.3); put(body, new RoundedBoxGeometry(0.44, 0.3, 0.44, 2, 0.03), wood, -1.4, S.belt + 0.19, -0.28);
  }
  if (S.rack) { // luggage on the roof, and a coloured band along the sides
    for (const sd of [-1, 1]) { put(body, new THREE.CylinderGeometry(0.03, 0.03, 2.4, 8).rotateZ(Math.PI / 2), dark, -0.3, ry + 0.16, sd * 0.62); put(body, new RoundedBoxGeometry(3.3, 0.16, 0.03, 2, 0.01), second, -0.05, 0.94, sd * (half + 0.005)); }
    [[-1.1, 0.5, 0xb5422c], [-0.35, 0.7, 0x2e6f8e], [0.4, 0.45, 0xd9b44a]].forEach(([x, l, c]) => put(body, new RoundedBoxGeometry(l, 0.28, 0.8, 3, 0.08), std({ color: c, roughness: 0.85 }), x, ry + 0.24, 0));
  }
  const [ex, ey, ez] = S.eye, hide = [driver(body, ex - 0.14, ey - 0.04, ez, color, opts)];
  const steering = steeringWheel(body, ex + 0.42, ey - 0.3, ez, 0.15);
  const z = half - 0.06, list = [[S.x, z], [S.x, -z], [-S.x, z], [-S.x, -z]];
  const wheels = wheelSet(body, rim, list.map(([x, zz]) => [x, zz, S.r, 0.26]));
  for (const [x, zz] of list) put(body, new THREE.TorusGeometry(S.r + 0.06, 0.06, 8, 24, Math.PI), dark, x, S.r, zz + Math.sign(zz) * 0.03);
  return finish(G, body, wheels, { flame: boostFlame(body, tail, sill + 0.12, 0.4), eye: [ex, ey, ez], steering, hide });
}

/* ---------- town cars: closed bodies with real panels ---------- */
// Original designs. Side profile with wheel arches, a tapered cabin with inset windows, brightwork.
const TOWNCARS = {
  taxi: { low: [[-1.86, 0.34], ['a', -1.12], ['a', 1.16], [1.78, 0.34], [1.9, 0.4], [1.9, 0.72], [1.86, 0.86, 1.7, 0.88], [0.98, 0.95], [-1.22, 0.96], [-1.8, 0.92], [-1.93, 0.88, -1.93, 0.72], [-1.93, 0.4], [-1.86, 0.34]], w: 1.6,
    cab: { x: [-1.3, 1.02], t: [-0.92, 0.42], y: [0.93, 1.45], h: [0.75, 0.6] }, wins: [[0.05, 0.47], [0.53, 0.95]], ax: [1.16, -1.12], r: 0.33, door: [0.98, -0.02, -0.98], paint: 0xe3cfa2, sign: 'TAXI', rack: false, eye: [0.0, 1.16, -0.32], front: [1.95, 0.66], rear: [-1.985, 0.68] },
  taxibe: { low: [[-2.2, 0.36], ['a', -1.36], ['a', 1.34], [1.95, 0.36], [2.07, 0.42], [2.08, 0.82], [2.04, 0.98, 1.9, 1.04], [1.62, 1.12], [-2.2, 1.12], [-2.26, 1.05, -2.26, 0.9], [-2.26, 0.42], [-2.2, 0.36]], w: 1.78,
    cab: { x: [-2.2, 1.66], t: [-2.12, 1.16], y: [1.09, 1.92], h: [0.85, 0.74] }, wins: [[0.03, 0.27], [0.3, 0.54], [0.57, 0.75], [0.78, 0.96]], ax: [1.34, -1.36], r: 0.36, door: [1.5, 0.62, -0.5, -2.0], paint: 0xe9dbb8, stripe: true, sign: 'TAXI-BE', rack: true, eye: [0.75, 1.5, -0.38], front: [2.13, 0.72], rear: [-2.315, 0.84] },
};
let signMat = {};
function makeTownCar(id, color, opts) {
  const S = TOWNCARS[id], G = new THREE.Group(), body = new THREE.Group(), R = S.r; G.add(body);
  const paint = paintMat(opts.car ? color : S.paint, 0.42), band = paintMat(color, 0.42), dark = std({ color: 0x17181a, roughness: 0.7 }), chrome = std({ color: 0xcfd1cc, metalness: 1, roughness: 0.24 }), pane = std({ color: 0x1b2429, metalness: 0.7, roughness: 0.1 });
  paint.metalness = band.metalness = 0.12;
  // lower body: arches cut out of the profile
  const sh = new THREE.Shape(); sh.moveTo(...S.low[0]); for (const p of S.low.slice(1)) p[0] === 'a' ? sh.absarc(p[1], R, R + 0.07, Math.PI, 0, true) : p.length === 4 ? sh.quadraticCurveTo(...p) : sh.lineTo(...p);
  const ge = new THREE.ExtrudeGeometry(sh, { depth: S.w - 0.16, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.05, bevelSegments: 4, curveSegments: 14 }); ge.translate(0, 0, -(S.w - 0.16) / 2); put(body, ge, paint);
  put(body, new THREE.BoxGeometry(S.ax[0] - S.ax[1] + 0.7, 0.3, S.w * 0.72), dark, (S.ax[0] + S.ax[1]) / 2, 0.42, 0);
  // cabin: a tapered block; windows are panes laid on its faces
  const C = S.cab, cabin = new THREE.Group(), V = (x, y, z) => new THREE.Vector3(x, y, z); body.add(cabin);
  const c = [V(C.x[0], C.y[0], -C.h[0]), V(C.x[1], C.y[0], -C.h[0]), V(C.x[1], C.y[0], C.h[0]), V(C.x[0], C.y[0], C.h[0]), V(C.t[0], C.y[1], -C.h[1]), V(C.t[1], C.y[1], -C.h[1]), V(C.t[1], C.y[1], C.h[1]), V(C.t[0], C.y[1], C.h[1])];
  const face = (a, b, d, e, mat, u0 = 0, v0 = 0, u1 = 1, v1 = 1, off = 0) => { const P = (u, v) => a.clone().lerp(b, u).lerp(e.clone().lerp(d, u), v), q = [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], n = q[1].clone().sub(q[0]).cross(q[3].clone().sub(q[0])).normalize(); q.forEach((p) => p.addScaledVector(n, off)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.flatMap((p) => p.toArray()), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.flatMap(() => n.toArray()), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); const m = new THREE.Mesh(g, mat); cabin.add(m); return m; };
  const F = [[c[3], c[2], c[6], c[7]], [c[1], c[0], c[4], c[5]], [c[2], c[1], c[5], c[6]], [c[0], c[3], c[7], c[4]]]; F.forEach((f) => face(...f, paint));
  const seal = (f, u0, v0, u1, v1) => { face(...f, dark, u0 - 0.012, v0 - 0.035, u1 + 0.012, v1 + 0.035, 0.006); face(...f, pane, u0, v0, u1, v1, 0.012); };
  for (const [a, b] of S.wins) { seal(F[0], a, 0.14, b, 0.86); seal(F[1], 1 - b, 0.14, 1 - a, 0.86); } seal(F[2], 0.07, 0.1, 0.93, 0.9); seal(F[3], 0.1, 0.18, 0.9, 0.86);
  put(cabin, new RoundedBoxGeometry(C.t[1] - C.t[0] + 0.12, 0.09, C.h[1] * 2 + 0.1, 4, 0.045), paint, (C.t[0] + C.t[1]) / 2, C.y[1] + 0.02, 0);
  // doors, handles, side trim, mirrors
  const half = S.w / 2 + 0.002, top = C.y[0]; for (const sd of [-1, 1]) {
    for (const x of S.door) put(body, new THREE.BoxGeometry(0.014, top - 0.5, 0.012), dark, x, (top + 0.42) / 2, sd * half);
    for (const x of S.door.slice(1)) put(body, new RoundedBoxGeometry(0.16, 0.035, 0.04, 2, 0.012), chrome, x + 0.18, top - 0.14, sd * (half + 0.01));
    put(body, new THREE.BoxGeometry(S.ax[0] - S.ax[1] - R * 2 - 0.2, 0.05, 0.03), S.stripe ? band : chrome, (S.ax[0] + S.ax[1]) / 2, 0.62, sd * half);
    if (S.stripe) put(body, new THREE.BoxGeometry(S.ax[0] - S.ax[1] - R * 2 - 0.16, 0.2, 0.014), band, (S.ax[0] + S.ax[1]) / 2, 0.76, sd * half); else put(body, new THREE.BoxGeometry(S.ax[0] - S.ax[1] - R * 2 - 0.16, 0.09, 0.014), band, (S.ax[0] + S.ax[1]) / 2, 0.71, sd * half);
    put(cabin, new RoundedBoxGeometry(0.08, 0.14, 0.17, 2, 0.03), dark, C.x[1] - 0.12, top + 0.1, sd * (half + 0.1));
    for (const x of S.ax) put(body, new THREE.TorusGeometry(R + 0.085, 0.03, 8, 22, Math.PI), S.stripe ? paint : chrome, x, R, sd * (half - 0.02));
  }
  // both ends: bumpers, grille, round lamps in front, upright ones behind, number plates
  const [fx, fy] = S.front, [bx, by] = S.rear, lamp = glow(0xffe7b0, 1.5), tail = glow(0xe0281a, 1.3), amber = glow(0xff9a2e, 0.7), plate = std({ color: 0x101112, roughness: 0.6 });
  for (const [x, s] of [[fx + 0.06, 1], [bx - 0.06, -1]]) { put(body, new RoundedBoxGeometry(0.12, 0.13, S.w + 0.04, 3, 0.05), S.stripe ? dark : chrome, x, 0.44, 0); put(body, new THREE.BoxGeometry(0.02, 0.12, 0.46), plate, x + s * 0.06, 0.45, 0); }
  put(body, new RoundedBoxGeometry(0.05, 0.2, S.w * 0.52, 2, 0.02), dark, fx, fy, 0); for (let k = 0; k < 4; k++) put(body, new THREE.BoxGeometry(0.03, 0.014, S.w * 0.5), chrome, fx + 0.03, fy - 0.07 + k * 0.047, 0);
  const T = S.stripe ? 0.3 : 0.2; for (const sd of [-1, 1]) { const z = sd * (S.w / 2 - 0.2); put(body, new THREE.CylinderGeometry(0.125, 0.125, 0.06, 24).rotateZ(Math.PI / 2), chrome, fx, fy, z); put(body, new THREE.CylinderGeometry(0.1, 0.1, 0.06, 24).rotateZ(Math.PI / 2), lamp, fx + 0.02, fy, z); put(body, new RoundedBoxGeometry(0.05, T, 0.16, 2, 0.02), tail, bx, by, sd * (S.w / 2 - 0.13)); put(body, new RoundedBoxGeometry(0.052, 0.08, 0.16, 2, 0.02), amber, bx, by + T / 2 + 0.05, sd * (S.w / 2 - 0.13)); }
  // tailgate: seam, handle and a painted band
  put(body, new THREE.BoxGeometry(0.01, 0.012, S.w * 0.74), dark, bx + 0.004, by - 0.17, 0); put(body, new RoundedBoxGeometry(0.03, 0.04, 0.34, 2, 0.01), chrome, bx - 0.005, by + 0.03, 0); put(body, new THREE.BoxGeometry(0.012, 0.05, S.w * 0.6), band, bx, by - 0.09, 0);
  // roof: the lit sign, a rack with luggage for the minibus
  const mx = (C.t[0] + C.t[1]) / 2; if (S.rack) { for (const sd of [-1, 1]) put(cabin, new THREE.CylinderGeometry(0.018, 0.018, 1.9, 6).rotateZ(Math.PI / 2), dark, mx - 0.4, C.y[1] + 0.18, sd * 0.6); for (let k = 0; k < 6; k++) { put(cabin, new THREE.CylinderGeometry(0.014, 0.014, 1.2, 6).rotateX(Math.PI / 2), dark, mx - 1.3 + k * 0.36, C.y[1] + 0.18, 0); } }
  signMat[id] ||= std({ color: 0x1a120c, emissive: 0xffffff, emissiveIntensity: 1.0, emissiveMap: canvasTex(256, 64, (g) => { g.fillStyle = '#f6dfa6'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#2a1710'; g.font = '800 46px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(S.sign, 128, 35, 236); }) });
  const sx = S.rack ? C.t[1] - 0.25 : mx, sg = put(cabin, new RoundedBoxGeometry(0.16, 0.2, 0.72, 3, 0.04), std({ color: 0xf0e0b8, roughness: 0.5 }), sx, C.y[1] + 0.17, 0); for (const s of [-1, 1]) put(sg, new THREE.PlaneGeometry(0.66, 0.165).rotateY((s * Math.PI) / 2), signMat[id], s * 0.082, 0, 0);
  if (opts.car) photoTexture(opts.car).then((t) => { for (const s of [-1, 1]) put(body, new THREE.PlaneGeometry(0.9, 0.5).rotateY(s > 0 ? 0 : Math.PI), std({ map: t, roughness: 0.5 }), S.door[1] + 0.45, 0.72, s * (half + 0.02)); }).catch(() => {});
  const [ex, ey, ez] = S.eye, steering = steeringWheel(body, ex + 0.5, ey - 0.3, ez, 0.17), rim = std({ color: 0xd9d6cc, metalness: 0.7, roughness: 0.35 }), z = S.w / 2 - 0.1, wheels = wheelSet(body, rim, [[S.ax[0], z, R, 0.2], [S.ax[0], -z, R, 0.2], [S.ax[1], z, R, 0.2], [S.ax[1], -z, R, 0.2]]);
  // plain pressed-steel wheels with a hub cap instead of racing spokes
  for (const w of wheels) for (const s of [-1, 1]) { put(w.spin, new THREE.CylinderGeometry(R * 0.6, R * 0.62, 0.02, 24).rotateX(Math.PI / 2), rim, 0, 0, s * 0.108); put(w.spin, new THREE.SphereGeometry(R * 0.3, 16, 8).scale(1, 1, 0.35), chrome, 0, 0, s * 0.118); }
  return finish(G, body, wheels, { flame: boostFlame(body, bx - 0.05, 0.36, 0.45), eye: [ex, ey, ez], steering, hide: [cabin] });
}

function makeFormula(color, opts) {
  const G = new THREE.Group(), body = new THREE.Group(); G.add(body);
  const paint = paintMat(color), carbon = std({ color: 0x1d2024, metalness: 0.5, roughness: 0.35 });
  put(body, new RoundedBoxGeometry(3.0, 0.08, 1.3, 2, 0.03), carbon, -0.15, 0.2, 0);
  put(body, slab([[-1.5, 0.25], [0.5, 0.25], [2.05, 0.3], [2.1, 0.4, 1.9, 0.44], [0.6, 0.68], [-0.15, 0.62], [-0.5, 1.02, -0.8, 1.0], [-1.5, 0.55], [-1.5, 0.25]], 0.66, 0.1), paint);
  for (const sd of [-1, 1]) {
    put(body, slab([[-1.1, 0.24], [0.35, 0.24], [0.45, 0.4, 0.3, 0.58], [-0.3, 0.6], [-1.1, 0.4], [-1.1, 0.24]], 0.4, 0.08), paint, 0, 0, sd * 0.5);
    put(body, new RoundedBoxGeometry(0.5, 0.3, 0.04, 2, 0.015), carbon, 2.05, 0.3, sd * 0.93);
    put(body, new RoundedBoxGeometry(0.55, 0.46, 0.04, 2, 0.015), carbon, -1.68, 0.9, sd * 0.7);
    for (const x of [1.3, -1.05]) put(body, new THREE.CylinderGeometry(0.022, 0.022, 0.7, 8).rotateX(Math.PI / 2), carbon, x, 0.42, sd * 0.55);
  }
  put(body, new RoundedBoxGeometry(0.42, 0.05, 1.86, 2, 0.02), paint, 2.05, 0.22, 0);
  put(body, new RoundedBoxGeometry(0.4, 0.05, 1.36, 2, 0.02), paint, -1.7, 1.06, 0).rotation.z = 0.12;
  put(body, new RoundedBoxGeometry(0.3, 0.04, 1.36, 2, 0.02), carbon, -1.6, 0.88, 0);
  const halo = put(body, new THREE.TorusGeometry(0.3, 0.045, 8, 24, Math.PI).rotateY(Math.PI / 2), carbon, -0.05, 0.72, 0);
  const hide = [driver(body, -0.32, 0.86, 0, color, opts), halo];
  const steering = steeringWheel(body, 0.08, 0.72, 0, 0.14);
  const rim = std({ color: 0x9aa0a8, metalness: 1, roughness: 0.25 });
  const wheels = wheelSet(body, rim, [[1.35, 0.86, 0.36, 0.34], [1.35, -0.86, 0.36, 0.34], [-1.1, 0.88, 0.42, 0.46], [-1.1, -0.88, 0.42, 0.46]]);
  lamps(body, [2.08, 0.34], [-1.55, 0.45], 0.12);
  return finish(G, body, wheels, { flame: boostFlame(body, -1.6, 0.45, 0), eye: [-0.28, 1.02, 0], steering, hide });
}

function makeGT(color, opts) {
  const G = new THREE.Group(), body = new THREE.Group(); G.add(body);
  const model = gtScene.clone(true); model.rotation.y = Math.PI / 2; model.scale.setScalar(0.86); body.add(model);
  const mats = new Map();
  const own = (m) => {
    if (!mats.has(m)) {
      let c = /^Paint 1/.test(m.name) ? paintMat(color, 0.3) : m.clone();
      if (m.name === 'Glass') c = glass();
      else if (/^Paint 1/.test(m.name)) { c.map = null; c.color.set(color); c.metalness = 0.6; c.roughness = 0.22; }
      else if (/^Paint 2/.test(m.name)) { c.map = null; c.color.set(0x15171a); c.metalness = 0.6; c.roughness = 0.3; }
      else if (/Carmine/.test(m.name)) c.color.set(color).multiplyScalar(0.55);
      mats.set(m, c);
    }
    return mats.get(m);
  };
  model.traverse((o) => { if (o.isMesh) o.material = own(o.material); });
  // front wheels get a steering pivot; rim, tyre and disc spin, the caliper does not
  const wheels = [];
  for (const name of ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']) {
    const n = model.getObjectByName(name); if (!n) continue;
    const spin = new THREE.Group(); for (const c of [...n.children]) if (!/BrakePad/.test(c.name)) spin.add(c); n.add(spin);
    wheels.push({ spin, node: n, base: n.quaternion.clone(), front: /Front/.test(name) });
  }
  const hide = [driver(body, -0.15, 0.82, 0, color, opts)];
  // glass just in front of the driver would only darken the view
  model.traverse((o) => { if (/^BodyWindshield|^BodyRoofPanel/.test(o.name)) hide.push(o); });
  let steering = null;
  const sw = model.getObjectByName('InteriorSteeringCylinder');
  const swBase = sw && sw.quaternion.clone();
  const q = new THREE.Quaternion(), vertical = new THREE.Vector3(0, 0, 1), column = new THREE.Vector3(0, 1, 0);
  G.userData = {
    body, flame: boostFlame(body, -1.95, 0.42, 0), eye: [0.22, 1.08, 0], steering, hide,
    spin(angle) { for (const w of wheels) w.spin.rotation.x = angle / 0.33; },
    steer(a) {
      // the model's wheel nodes are Z-up; its steering column turns around its own Y axis
      for (const w of wheels) if (w.front) w.node.quaternion.copy(w.base).premultiply(q.setFromAxisAngle(vertical, -a));
      if (sw) sw.quaternion.copy(swBase).multiply(q.setFromAxisAngle(column, a * 3));
    },
  };
  return G;
}

export function makeVehicle(id, color, opts = {}) {
  if (opts.car && opts.carTone != null) color = opts.carTone;
  if (id === 'gt' && gtScene) return makeGT(color, opts);
  if (TOWNCARS[id]) return makeTownCar(id, color, opts);
  if (id === 'buggy' || id === 'gt') return makeCar(color, opts, 'buggy'); // 4x4 also stands in if the GT file is missing
  if (id === 'formula') return makeFormula(color, opts);
  if (SHAPES[id]) return makeShape(id, color, opts);
  const G = makeKart(color, opts), u = G.userData;
  Object.assign(u, {
    eye: [0.0, 1.5, 0], steering: null, hide: u.hide || [],
    spin(angle) { for (const w of u.wheels) w.rotation.z = -angle / 0.33; },
    steer() {},
  });
  return G;
}
