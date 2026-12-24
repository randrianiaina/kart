// The vehicles: how they drive and how they look.
import { THREE, RoundedBoxGeometry, makeKart, faceMaterial, glow } from './gfx.js';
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
  const paint = std({ color: kind === 'taxi' && !opts.car ? 0xd9c9a3 : color, metalness: 0.45, roughness: 0.24 });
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

function makeFormula(color, opts) {
  const G = new THREE.Group(), body = new THREE.Group(); G.add(body);
  const paint = std({ color, metalness: 0.45, roughness: 0.2 }), carbon = std({ color: 0x1d2024, metalness: 0.5, roughness: 0.35 });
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
      let c = m.clone();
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
    body, flame: boostFlame(body, -1.95, 0.42, 0), eye: [0.14, 0.93, 0], steering, hide,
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
  if (id === 'taxi') return makeCar(color, opts, 'taxi');
  if (id === 'buggy' || id === 'gt') return makeCar(color, opts, 'buggy'); // 4x4 also stands in if the GT file is missing
  if (id === 'formula') return makeFormula(color, opts);
  const G = makeKart(color, opts), u = G.userData;
  Object.assign(u, {
    eye: [0.0, 1.5, 0], steering: null, hide: u.hide || [],
    spin(angle) { for (const w of u.wheels) w.rotation.z = -angle / 0.33; },
    steer() {},
  });
  return G;
}
