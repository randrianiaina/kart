// La vie du quartier : passants (6 appels de dessin pour tout le monde), taxis et taxi-be.
import * as THREE from 'three';
import { merge, Mesher, rand } from '../../render/lowpoly';
import { makeHuman } from '../../render/human.js';
import { makeVehicle } from '../../render/vehicles.js';
import { ground } from './analakely';

const SKIN = [0x8a5a3c, 0x6f452c, 0xa87148, 0x7b4e34, 0x99663f, 0xb98358], TOPS = [0xd8483a, 0x2f7f86, 0xe6a62e, 0xf0e8d8, 0x4f7d3e, 0x3c5a8c, 0x9a5fa0, 0xe07b4a], LOW = [0x2e3a4c, 0x5a4636, 0x3f4a3a, 0x7a3f3a, 0x20262e];
const W = 0xffffff;
// un corps low-poly tourné vers +x, haut d'environ 1,75 m ; chaque morceau tourne autour de son pivot
function parts(skirt: boolean) {
  const g = (f: (m: Mesher) => void) => { const m = new Mesher(); f(m); return m.geometry(); };
  return {
    torso: g((m) => { m.cone(0, 0.78, 0, 0.2, 0.25, 0.42, 6, W); m.cone(0, 1.2, 0, 0.25, 0.1, 0.16, 6, W); if (skirt) m.cone(0, 0.34, 0, 0.32, 0.2, 0.46, 7, W); }),
    head: g((m) => { m.blob(0, 1.53, 0, 0.155, 0.185, 0.15, W, 2, 1); m.cone(0, 1.33, 0, 0.07, 0.07, 0.1, 5, W); m.box(0.155, 1.49, 0, 0.05, 0.05, 0.05, W); }),
    hair: g((m) => { m.blob(-0.03, 1.6, 0, 0.17, 0.15, 0.17, W, 5, 1); if (skirt) m.blob(-0.17, 1.5, 0, 0.09, 0.11, 0.09, W, 3, 0); }),
    hat: g((m) => { m.cone(0, 1.62, 0, 0.32, 0.3, 0.035, 10, W); m.cone(0, 1.655, 0, 0.165, 0.13, 0.14, 8, W); }),
    leg: g((m) => { m.box(0, -0.78, 0, 0.13, 0.8, 0.13, W); m.box(0.05, -0.82, 0, 0.27, 0.09, 0.14, 0x3a2c24); }),
    arm: g((m) => { m.box(0, -0.42, 0, 0.1, 0.44, 0.1, W); m.box(0, -0.54, 0, 0.09, 0.12, 0.09, 0xb58a68); }),
  };
}
const mat = () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });

/** Ce que la ville attend d'un personnage de joueur. */
export interface Body { group: THREE.Object3D; land(v: number): void; update(dt: number, speed: number, on: boolean): void }
interface Anim { move(speed: number, dt: number, size?: number): void; pose(n: string, t: number, dt: number, k?: number): void; update(dt: number): void; mesh: THREE.Mesh }

/** Personnage réaliste animé (modèles CC0). */
export class RealHero implements Body {
  readonly group: THREE.Object3D; private h: Anim; private air = 0; private hit = 0;
  constructor(color: number, skin: number, woman: boolean, face?: string | null, tone?: number | null) { this.group = makeHuman(color, { sex: woman ? 'woman' : 'man', skin, tone: tone ?? undefined, face, trousers: true, shorts: 0x2a3444, trim: 0xf2ece0, shoes: 0x2a211c }); this.h = this.group.userData.human as Anim; }
  land(v: number) { this.hit = v > 7 ? 0.22 : 0; }
  update(dt: number, speed: number, on: boolean) {
    this.air = on ? 0 : this.air + dt; this.hit = Math.max(0, this.hit - dt);
    if (this.air > 0.09) this.h.pose('Jump_Loop', 0.4, dt, 14); else if (this.hit > 0 && speed < 2) this.h.pose('Crouch_Idle_Loop', 0.4, dt, 16); else this.h.move(speed, dt, 1.75 / 1.88);
    this.h.update(dt);
  }
}

/** Le héros en low-poly : mêmes formes, avec un sac à dos. */
export class Hero implements Body {
  readonly group = new THREE.Group();
  private legs: THREE.Object3D[] = []; private arms: THREE.Object3D[] = []; private phase = 0; private air = 0; private squash = 0;
  constructor(color: number, skin: number, woman: boolean) {
    const p = parts(false), mk = (g: THREE.BufferGeometry, c: number) => { const m = mat(); m.color.setHex(c); const o = new THREE.Mesh(g, m); o.castShadow = true; return o; };
    this.group.add(mk(p.torso, color), mk(p.head, skin), mk(woman ? parts(true).hair : p.hair, 0x1d1613));
    const bag = new Mesher(); bag.box(-0.27, 0.86, 0, 0.2, 0.42, 0.34, 0x7c5a2e); bag.box(-0.39, 0.92, 0, 0.06, 0.18, 0.24, 0x5a3f22); this.group.add(mk(bag.geometry(), W));
    for (const s of [-1, 1]) { const l = new THREE.Group(); l.position.set(0, 0.84, s * 0.1); l.add(mk(p.leg, 0x2e3a4c)); this.legs.push(l); const a = new THREE.Group(); a.position.set(0, 1.28, s * 0.3); a.add(mk(p.arm, color)); a.rotation.x = s * -0.06; this.arms.push(a); this.group.add(l, a); }
  }
  land(v: number) { this.squash = Math.min(0.2, v * 0.014); }
  update(dt: number, speed: number, on: boolean) {
    this.phase += dt * (3.2 + speed * 1.05); this.air += ((on ? 0 : 1) - this.air) * Math.min(1, dt * 12); this.squash *= Math.exp(-dt * 10);
    const k = Math.min(1, speed / 4) * (1 - this.air), w = Math.sin(this.phase), run = Math.min(1, Math.max(0, speed - 4.5) / 4);
    this.legs.forEach((l, i) => { l.rotation.z = (i ? -w : w) * (0.6 + run * 0.4) * k + this.air * (i ? 0.7 : -0.35); });
    this.arms.forEach((a, i) => { a.rotation.z = (i ? w : -w) * (0.5 + run * 0.6) * k + this.air * (i ? 1.9 : 1.6) + Math.sin(performance.now() / 700) * 0.03; });
    this.group.children[0]!.position.y = this.group.children[1]!.position.y = Math.abs(Math.cos(this.phase)) * 0.045 * k; this.group.rotation.z = -run * 0.12 * (1 - this.air); this.group.scale.set(1 + this.squash * 0.5, 1 - this.squash, 1 + this.squash * 0.5);
  }
}

interface Walker { path: [number, number][]; i: number; dir: 1 | -1; x: number; z: number; yaw: number; v: number; phase: number; skirt: boolean; wait: number; s: number }
// trottoirs, terre-plein, marché, escaliers
const PATHS: [number, number][][] = [
  [[4, -5.2], [100, -5.2], [168, -5.2]], [[168, 13.4], [140, 13.4], [92, 13], [56, 12.8], [5, 12.8]], [[8, 2.5], [90, 2.5], [164, 2.5]], [[164, 6.4], [60, 6.4], [9, 6.4]],
  [[-9, -10], [-9, 16]], [[176, -3], [190, -5], [197, -7.6], [207, -4.4]], [[198, -11], [195, -16], [192, -20]], [[219, 17], [235.6, 56]], [[234.4, 56], [217.4, 17]], [[210, 50], [218, 57], [226, 52], [216, 47], [210, 50]], [[172, 11], [200, 12.4], [215, 12.4]],
];
const onStairs = (w: Walker) => w.path === PATHS[7] || w.path === PATHS[8];
const walkers = (n: number, r: () => number): Walker[] => Array.from({ length: n }, (_, i) => { const path = PATHS[i % PATHS.length]!, k = Math.floor(r() * (path.length - 1)), t = r(), p = path[k]!, q = path[k + 1]!; return { path, i: k, dir: r() < 0.5 ? 1 : -1, x: p[0] + (q[0] - p[0]) * t, z: p[1] + (q[1] - p[1]) * t + (r() - 0.5), yaw: 0, v: 1 + r() * 0.7, phase: r() * 6, skirt: r() < 0.5, wait: 0, s: 0.94 + r() * 0.12 }; });
/** px, pz : le joueur, que les passants regardent et contournent */
function stroll(w: Walker, i: number, dt: number, px: number, pz: number) {
      const near = Math.hypot(px - w.x, pz - w.z), goal = w.path[w.dir > 0 ? w.i + 1 : w.i]!, dx = goal[0] - w.x, dz = goal[1] - w.z, d = Math.hypot(dx, dz); let v = w.v;
      if (near < 1.5) { v = 0; } else if (w.wait > 0) { w.wait -= dt; v = 0; }
      if (d < 0.8 && v) { w.i += w.dir; if (w.i < 0 || w.i > w.path.length - 2) { w.dir = -w.dir as 1 | -1; w.i = Math.max(0, Math.min(w.path.length - 2, w.i)); w.wait = 1 + (i % 4); } }
      const want = v ? Math.atan2(-dz, dx) : near < 2.5 ? Math.atan2(-(pz - w.z), px - w.x) : w.yaw, t = Math.atan2(Math.sin(want - w.yaw), Math.cos(want - w.yaw)); w.yaw += t * Math.min(1, dt * 6);
      w.x += Math.cos(w.yaw) * v * dt; w.z -= Math.sin(w.yaw) * v * dt; w.phase += dt * v * 5; return { v, sw: Math.sin(w.phase) * (v ? 0.5 : 0) };
}
export interface Crowd { group: THREE.Object3D; update(dt: number, px: number, pz: number, cam: THREE.Vector3): void }
export class People implements Crowd {
  readonly group = new THREE.Group();
  private w: Walker[] = []; private im: Record<string, THREE.InstancedMesh> = {};
  constructor(n: number) {
    const r = rand(77), a = parts(false), b = parts(true), c = new THREE.Color();
    this.w = walkers(n, r);
    const add = (k: string, g: THREE.BufferGeometry, count: number) => { const m = new THREE.InstancedMesh(g, mat(), Math.max(1, count)); m.castShadow = true; m.frustumCulled = false; this.im[k] = m; this.group.add(m); };
    add('ta', a.torso, n); add('tb', b.torso, n); add('head', a.head, n); add('ha', a.hair, n); add('hat', a.hat, n); add('leg', a.leg, n * 2); add('arm', a.arm, n * 2);
    this.w.forEach((w, i) => {
      const top = TOPS[Math.floor(r() * TOPS.length)]!, skin = SKIN[Math.floor(r() * 6)]!, low = LOW[Math.floor(r() * 5)]!;
      for (const [k, h] of [['ta', top], ['tb', top], ['head', skin], ['ha', 0x1d1613], ['hat', r() < 0.5 ? 0xe2c98e : 0x9c5a38]] as const) this.im[k]!.setColorAt(i, c.setHex(h));
      for (const j of [0, 1]) { this.im.leg!.setColorAt(i * 2 + j, c.setHex(w.skirt ? skin : low)); this.im.arm!.setColorAt(i * 2 + j, c.setHex(top)); }
    });
  }
  update(dt: number, px: number, pz: number) {
    const M = new THREE.Matrix4(), O = new THREE.Matrix4(), P = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.w.forEach((w, i) => {
      const { v, sw } = stroll(w, i, dt, px, pz), inStairs = onStairs(w);
      M.makeRotationY(w.yaw).setPosition(w.x, ground(w.x, w.z) + (inStairs ? 0.22 : 0.02) + Math.abs(Math.cos(w.phase)) * (v ? 0.03 : 0), w.z).scale(new THREE.Vector3(w.s, w.s, w.s));
      this.im.ta!.setMatrixAt(i, w.skirt ? zero : M); this.im.tb!.setMatrixAt(i, w.skirt ? M : zero); this.im.head!.setMatrixAt(i, M); this.im.ha!.setMatrixAt(i, M); this.im.hat!.setMatrixAt(i, i % 3 ? zero : M);
      for (const j of [0, 1]) { const s = j ? 1 : -1; O.makeRotationZ(s * sw).setPosition(0, 0.84, s * 0.1); this.im.leg!.setMatrixAt(i * 2 + j, P.multiplyMatrices(M, O)); O.makeRotationZ(-s * sw * 0.9).setPosition(0, 1.28, s * 0.29); this.im.arm!.setMatrixAt(i * 2 + j, P.multiplyMatrices(M, O)); }
    });
    for (const m of Object.values(this.im)) m.instanceMatrix.needsUpdate = true;
  }
  near(x: number, z: number, d: number) { return this.w.some((w) => Math.hypot(w.x - x, w.z - z) < d); }
}

/** Passants réalistes : modèles légers animés, mis en pause loin de la caméra. */
export class RealPeople implements Crowd {
  readonly group = new THREE.Group(); private w: Walker[]; private p: { o: THREE.Object3D; h: Anim }[] = []; private n = 0;
  constructor(n: number) {
    const r = rand(77); this.w = walkers(n, r);
    for (const w of this.w) { const top = TOPS[Math.floor(r() * TOPS.length)]!, o = makeHuman(top, { sex: w.skirt ? 'woman' : 'man', lod: 1, skin: SKIN[Math.floor(r() * 6)]!, trousers: r() < 0.7, shorts: LOW[Math.floor(r() * 5)]!, longSleeves: r() < 0.35, trim: top, shoes: 0x3a2c24, lowSocks: true }) as THREE.Object3D; o.scale.setScalar(1.25 * w.s); this.group.add(o); this.p.push({ o, h: o.userData.human as Anim }); }
  }
  update(dt: number, px: number, pz: number, cam: THREE.Vector3) {
    this.n++;
    this.w.forEach((w, i) => {
      const { v } = stroll(w, i, dt, px, pz), { o, h } = this.p[i]!, d = Math.hypot(cam.x - w.x, cam.z - w.z); o.visible = d < 95; if (!o.visible) return;
      o.position.set(w.x, ground(w.x, w.z) + (onStairs(w) ? 0.2 : 0.03), w.z); o.rotation.y = w.yaw;
      const skip = d > 45 ? 4 : d > 22 ? 2 : 1; if ((this.n + i) % skip) return; h.move(v, dt * skip, w.s * 0.93); h.update(dt * skip); // de loin, l'animation est moins fréquente
    });
  }
}

/* ---------- véhicules ---------- */
/** Véhicule détaillé, rassemblé en quelques maillages. */
export function realCar(kind: 'taxi' | 'taxibe' | 'pickup', color: number): THREE.Object3D {
  const v = makeVehicle(kind === 'pickup' ? 'omby' : kind, color, {}) as THREE.Object3D; v.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) o.visible = false; }); (v.userData.flame as THREE.Object3D | undefined)?.removeFromParent();
  for (const o of (v.userData.hide ?? []) as THREE.Object3D[]) o.removeFromParent();
  // peinture usée par le soleil plutôt que métallisée
  v.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined; if (m?.clearcoat) { m.metalness = 0.05; m.roughness = 0.5; m.clearcoat = 0.5; m.clearcoatRoughness = 0.25; m.color.multiplyScalar(0.8); } else if (m?.transparent) { m.opacity = 0.88; m.metalness = 0; m.roughness = 0.08; m.color?.setHex(0x0f1518); } });
  return merge(v);
}
export function carMesh(kind: 'taxi' | 'taxibe' | 'pickup', color: number): THREE.Object3D {
  const m = new Mesher(), glass = 0x3b4c5c, dark = 0x23262b;
  const prism = (pts: [number, number][], w: number, c: number, roof = c) => { for (let i = 0; i < pts.length; i++) { const a = pts[i]!, b = pts[(i + 1) % pts.length]!, flat = Math.abs(b[1] - a[1]) < 0.12 && a[1] > 1; m.quad([a[0], a[1], w], [a[0], a[1], -w], [b[0], b[1], -w], [b[0], b[1], w], flat ? roof : c); } const f = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(...p)), []); for (const [a, b, c2] of f) { const v = (i: number, z: number): [number, number, number] => [pts[i]![0], pts[i]![1], z]; const A = pts[a!]!, B = pts[b!]!, C = pts[c2!]!, ccw = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0, q = ccw ? b! : c2!, r = ccw ? c2! : b!; m.tri(v(a!, w), v(q, w), v(r, w), c); m.tri(v(a!, -w), v(r, -w), v(q, -w), c); } };
  const wheel = (x: number, z: number, r: number) => { for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, b = ((i + 1) / 8) * 6.283, s = Math.sign(z), o = z + s * 0.1; m.quad([x + Math.cos(a) * r, r + Math.sin(a) * r, z - 0.1], [x + Math.cos(b) * r, r + Math.sin(b) * r, z - 0.1], [x + Math.cos(b) * r, r + Math.sin(b) * r, z + 0.1], [x + Math.cos(a) * r, r + Math.sin(a) * r, z + 0.1], dark); const p: [number, number, number] = [x + Math.cos(a) * r, r + Math.sin(a) * r, o], q: [number, number, number] = [x + Math.cos(b) * r, r + Math.sin(b) * r, o]; if (s > 0) m.tri([x, r, o], p, q, i % 2 ? 0x9aa0a6 : dark); else m.tri([x, r, o], q, p, i % 2 ? 0x9aa0a6 : dark); } };
  const win = (x0: number, x1: number, y0: number, y1: number, z: number, sl = 0) => { for (const s of [-1, 1]) { const a: [number, number, number] = [x0, y0, s * z], b: [number, number, number] = [x1, y0, s * z], c: [number, number, number] = [x1 - sl, y1, s * z], d: [number, number, number] = [x0, y1, s * z]; if (s > 0) m.quad(a, b, c, d, glass); else m.quad(b, a, d, c, glass); } };
  if (kind === 'taxibe') {
    prism([[-2.5, 0.42], [2.3, 0.42], [2.5, 0.95], [2.15, 2.0], [-2.45, 2.05]] as [number, number][], 0.95, color, 0xf6efdd); for (const s of [-1, 1]) m.box(-0.1, 0.92, s * 0.955, 4.7, 0.2, 0.02, 0x2f7f86);
    for (let i = 0; i < 4; i++) win(-2.2 + i * 1.05, -1.35 + i * 1.05, 1.22, 1.84, 0.965); m.quad([2.44, 1.18, 0.8], [2.44, 1.18, -0.8], [2.2, 1.9, -0.75], [2.2, 1.9, 0.75], glass);
    m.box(-0.4, 2.06, 0, 3, 0.05, 1.5, 0x4a4038); m.box(-1.1, 2.1, 0.2, 1, 0.4, 0.8, 0xb5422c); m.box(0.1, 2.1, -0.2, 0.9, 0.32, 0.8, 0x3c5a8c); m.cone(0.9, 2.1, 0.3, 0.3, 0.24, 0.45, 7, 0xc9a24a);
    for (const x of [-1.5, 1.55]) for (const z of [-0.88, 0.88]) wheel(x, z, 0.4); for (const s of [-0.65, 0.65]) m.box(2.46, 0.72, s, 0.08, 0.18, 0.22, 0xfff2c4);
  } else {
    const p = kind === 'pickup'; prism([[-1.75, 0.38], [1.7, 0.38], [1.8, 0.85], [0.95, 1.02], [p ? -0.2 : -1.7, 1.04], [-1.78, p ? 0.95 : 0.9]] as [number, number][], 0.78, color);
    prism((p ? [[-0.35, 1.0], [0.85, 1.0], [0.45, 1.58], [-0.3, 1.6]] : [[-1.62, 1.0], [0.85, 1.0], [0.4, 1.6], [-1.35, 1.62]]) as [number, number][], 0.7, color); win(p ? -0.22 : -1.42, p ? 0.1 : -0.55, 1.08, 1.5, 0.71); win(p ? 0.18 : -0.42, 0.66, 1.08, 1.5, 0.71, 0.3);
    m.quad([0.84, 1.07, 0.6], [0.84, 1.07, -0.6], [0.47, 1.54, -0.58], [0.47, 1.54, 0.58], glass); if (kind === 'taxi') { m.box(-0.4, 1.62, 0, 0.5, 0.17, 0.26, 0xfff2c4); }
    if (p) { m.box(-1.0, 1.0, 0, 1.3, 0.5, 1.2, 0x9a6b3c); }
    for (const x of [-1.1, 1.12]) for (const z of [-0.74, 0.74]) wheel(x, z, 0.32); for (const s of [-0.55, 0.55]) m.box(1.79, 0.66, s, 0.06, 0.17, 0.2, 0xfff2c4); for (const x of [1.76, -1.78]) m.box(x, 0.42, 0, 0.12, 0.12, 1.56, 0xc9ced4);
  }
  return m.mesh(0.55);
}
// boucle de circulation : aller au sud du terre-plein, retour au nord
const LOOP: [number, number][] = [[8, 10.3], [165, 10.3], [170, 7], [170, 1.5], [165, -1.7], [8, -1.7], [3.4, 1.5], [3.4, 7]];
export interface Car { mesh: THREE.Object3D; s: number; v: number; x: number; z: number; yaw: number; len: number }
export class Traffic {
  readonly group = new THREE.Group(); readonly cars: Car[] = [];
  private cum = [0]; private total: number;
  constructor(n: number, real = false) {
    LOOP.forEach((p, i) => { const q = LOOP[(i + 1) % LOOP.length]!; this.cum.push(this.cum[i]! + Math.hypot(q[0] - p[0], q[1] - p[1])); }); this.total = this.cum.at(-1)!;
    const K: ['taxi' | 'taxibe' | 'pickup', number, number][] = [['taxi', 0xe3cfa0, 3.7], ['taxibe', 0xf2e6c8, 5.2], ['taxi', 0xdcc48f, 3.7], ['pickup', 0x4f7f8c, 3.7], ['taxi', 0xe8d8b0, 3.7], ['taxibe', 0xe9b949, 5.2], ['taxi', 0xb5533c, 3.7]];
    for (let i = 0; i < n; i++) { const [k, c, len] = K[i % K.length]!, mesh = (real ? realCar : carMesh)(k, c); this.group.add(mesh); this.cars.push({ mesh, s: (i / n) * this.total, v: 0, x: 0, z: 0, yaw: 0, len }); }
  }
  private at(s: number): [number, number, number] { s = ((s % this.total) + this.total) % this.total; let i = 0; while (i < LOOP.length - 1 && s > this.cum[i + 1]!) i++; const a = LOOP[i]!, b = LOOP[(i + 1) % LOOP.length]!, t = (s - this.cum[i]!) / (this.cum[i + 1]! - this.cum[i]!); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0]; }
  update(dt: number, px: number, pz: number) {
    const cars = this.cars;
    cars.forEach((c, i) => {
      const next = cars[(i + 1) % cars.length]!, gap = (next.s - c.s + this.total) % this.total, [ax, az] = this.at(c.s + 4.5); let want = 7;
      if (cars.length > 1 && gap < 9) want = 0;
      // on laisse passer le joueur
      const fx = Math.cos(c.yaw), fz = -Math.sin(c.yaw), rx = px - c.x, rz = pz - c.z, lon = rx * fx + rz * fz, lat = Math.abs(-rx * fz + rz * fx); if (lon > 0 && lon < 8 && lat < 1.7) want = 0; if (Math.hypot(ax - px, az - pz) < 2.4) want = 0;
      c.v += Math.max(-14 * dt, Math.min(4 * dt, want - c.v)); c.s = (c.s + Math.max(0, c.v) * dt) % this.total;
      const [x, z] = this.at(c.s), [hx, hz] = this.at(c.s + 1.6), [bx, bz] = this.at(c.s - 1.6); c.x = x; c.z = z; c.yaw = Math.atan2(-(hz - bz), hx - bx); c.mesh.position.set(x, 0, z); c.mesh.rotation.y = c.yaw;
    });
  }
}
