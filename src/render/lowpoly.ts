// Atelier de formes : on accumule des triangles, rangés par matière, dans quelques maillages.
// En low-poly tout va dans un seul maillage coloré ; en réaliste, chaque matière reçoit sa texture.
import * as THREE from 'three';
import { material, SCALE, type Mat } from './matieres';

export type V3 = [number, number, number];
const col = new THREE.Color(), BRICK = new THREE.Color(0xb24a31);
interface Bag { pos: number[]; nor: number[]; col: number[]; uv: number[] }

export class Mesher {
  private bags = new Map<string, Bag>(); private bag!: Bag; private mat: Mat = 'divers'; private zone = 0; private fine = false;
  private ox = 0; private oy = 0; private oz = 0; private c = 1; private s = 0;
  constructor(readonly real = false) { this.use('divers'); }
  use(m: Mat) { this.mat = this.real ? m : 'divers'; this.pick(); return this; }
  /** Découpe la ville en tranches, pour ne dessiner que ce qui est devant la caméra. */
  tile(i: number) { this.zone = this.real ? i : 0; this.pick(); return this; }
  /** Petites pièces (encadrements, volets, balustres), cachées de loin. */
  detail(v: boolean) { this.fine = this.real && v; this.pick(); return this; }
  private pick() { const k = this.mat + '|' + this.zone + '|' + (this.fine ? 'd' : ''); let b = this.bags.get(k); if (!b) this.bags.set(k, (b = { pos: [], nor: [], col: [], uv: [] })); this.bag = b; }
  /** repère local : translation puis rotation autour de Y */
  at(x: number, y: number, z: number, yaw = 0) { this.ox = x; this.oy = y; this.oz = z; this.c = Math.cos(yaw); this.s = Math.sin(yaw); return this; }
  private world(p: V3): V3 { return [this.ox + p[0] * this.c + p[2] * this.s, this.oy + p[1], this.oz - p[0] * this.s + p[2] * this.c]; }
  private turn(p: V3): V3 { return [p[0] * this.c + p[2] * this.s, p[1], -p[0] * this.s + p[2] * this.c]; }
  tri(a: V3, b: V3, c: V3, color: number, shade = 1, n?: [V3, V3, V3], uv?: number[]) {
    const B = this.bag, P = [this.world(a), this.world(b), this.world(c)] as const, [p, q, r] = P;
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; /* triangle sans surface */ nx /= l; ny /= l; nz /= l;
    for (const w of P) B.pos.push(w[0], w[1], w[2]);
    if (n) for (const w of n) { const t = this.turn(w), k = Math.hypot(...t) || 1; B.nor.push(t[0] / k, t[1] / k, t[2] / k); } else B.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    col.setHex(color);
    if (this.mat === 'brique') { col.r = 0.5 + (0.5 * col.r) / BRICK.r; col.g = 0.5 + (0.5 * col.g) / BRICK.g; col.b = 0.5 + (0.5 * col.b) / BRICK.b; const m = Math.max(1, col.r / 1.25, col.g / 1.25, col.b / 1.25); col.multiplyScalar(1 / m); }
    if (this.mat === 'tuile') col.setScalar(0.72 + col.r * 0.9);
    col.multiplyScalar(shade); for (let i = 0; i < 3; i++) B.col.push(col.r, col.g, col.b);
    if (uv) { B.uv.push(...uv); return; }
    // motif posé à plat sur la face, à l'échelle réelle
    const k = SCALE[this.mat], flat = Math.abs(ny) > 0.96, h = Math.hypot(nx, nz) || 1, tx = flat ? 1 : nz / h, tz = flat ? 0 : -nx / h;
    const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx; // direction « vers le haut » dans la face
    for (const w of P) B.uv.push((w[0] * tx + w[2] * tz) / k, (flat ? w[2] : w[0] * bx + w[1] * by + w[2] * bz) / k);
  }
  quad(a: V3, b: V3, c: V3, d: V3, color: number, shade = 1) { this.tri(a, b, c, color, shade); this.tri(a, c, d, color, shade); }
  /** panneau d'ouverture : case (x, y) de la planche 4 × 2 ; repeat étire sur plusieurs cases côte à côte */
  panel(a: V3, b: V3, c: V3, d: V3, cx: number, cy: number, color = 0xffffff, shade = 1) { const e = 0.004, u = cx / 4 + e, U = (cx + 1) / 4 - e, V = 1 - cy / 2 - e, v = 1 - (cy + 1) / 2 + e; this.tri(a, b, c, color, shade, undefined, [u, v, U, v, U, V]); this.tri(a, c, d, color, shade, undefined, [u, v, U, V, u, V]); }
  /** boîte posée sur y0, centrée en x et z */
  box(x: number, y0: number, z: number, w: number, h: number, d: number, color: number, bottom = false) {
    const a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2, t = y0 + h;
    this.quad([a, t, f], [b, t, f], [b, t, e], [a, t, e], color, this.real ? 1 : 1.06);
    this.quad([a, y0, f], [b, y0, f], [b, t, f], [a, t, f], color); this.quad([b, y0, e], [a, y0, e], [a, t, e], [b, t, e], color);
    this.quad([b, y0, f], [b, y0, e], [b, t, e], [b, t, f], color); this.quad([a, y0, e], [a, y0, f], [a, t, f], [a, t, e], color);
    if (bottom) this.quad([a, y0, e], [b, y0, e], [b, y0, f], [a, y0, f], color, 0.7);
  }
  /** tronc de cône à n côtés ; r1 = 0 pour un cône. Lissé en réaliste. */
  cone(x: number, y0: number, z: number, r0: number, r1: number, h: number, n: number, color: number, shades?: number[]) {
    if (this.real && !shades) n = Math.max(n, 12); const sl = (r0 - r1) / h;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, k = shades ? shades[i % shades.length]! : color, na: V3 = [Math.cos(a), sl, Math.sin(a)], nb: V3 = [Math.cos(b), sl, Math.sin(b)], S = this.real && !shades;
      const p: V3 = [x + Math.cos(a) * r0, y0, z + Math.sin(a) * r0], q: V3 = [x + Math.cos(b) * r0, y0, z + Math.sin(b) * r0], ks = SCALE[this.mat], ua = (i / n) * Math.max(1, Math.round((r0 * 6.283) / ks)), ub = ((i + 1) / n) * Math.max(1, Math.round((r0 * 6.283) / ks)), va = y0 / ks, vb = (y0 + h) / ks;
      if (r1 > 0) { const u: V3 = [x + Math.cos(b) * r1, y0 + h, z + Math.sin(b) * r1], v: V3 = [x + Math.cos(a) * r1, y0 + h, z + Math.sin(a) * r1]; this.tri(q, p, v, k, 1, S ? [nb, na, na] : undefined, [ub, va, ua, va, ua, vb]); this.tri(q, v, u, k, 1, S ? [nb, na, nb] : undefined, [ub, va, ua, vb, ub, vb]); this.tri(u, v, [x, y0 + h, z], k, 1.06); }
      else this.tri(q, p, [x, y0 + h, z], k, 1, S ? [nb, na, [na[0] + nb[0], sl * 2, na[2] + nb[2]]] : undefined);
    }
  }
  /** boule irrégulière (feuillage, rocher) ; ronde et lisse en réaliste */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, color: number, seed: number, detail = 1) {
    const g = new THREE.IcosahedronGeometry(1, this.real ? 2 : detail), p = g.attributes.position!, R = this.real;
    const h = (i: number) => { const s = Math.sin(p.getX(i) * 91.7 + p.getY(i) * 47.3 + p.getZ(i) * 73.1 + seed * 12.9) * 4375.5; return R ? 1 : 0.84 + (s - Math.floor(s)) * 0.3; };
    const v = (i: number): V3 => { const k = h(i); return [x + p.getX(i) * rx * k, y + p.getY(i) * ry * k, z + p.getZ(i) * rz * k]; }, n = (i: number): V3 => [p.getX(i) / rx, p.getY(i) / ry, p.getZ(i) / rz];
    for (let i = 0; i < p.count; i += 3) this.tri(v(i), v(i + 1), v(i + 2), color, R ? 1 : 0.8 + 0.24 * (p.getY(i) + p.getY(i + 1) + p.getY(i + 2) + 3) / 6, R ? [n(i), n(i + 1), n(i + 2)] : undefined);
  }
  private geo(b: Bag, uv: boolean) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); return g;
  }
  geometry() { return this.geo([...this.bags.values()][0]!, false); }
  mesh(rough = 0.92): THREE.Object3D {
    const G = new THREE.Group(), mats = new Map<string, THREE.Material>();
    for (const [k, b] of this.bags) {
      if (!b.pos.length) continue; const [id, z, d] = k.split('|') as [Mat, string, string];
      if (!mats.has(id)) mats.set(id, this.real ? material(id) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, flatShading: true }));
      const m = new THREE.Mesh(this.geo(b, this.real), mats.get(id)!); m.castShadow = m.receiveShadow = true; m.userData.zone = +z; m.userData.detail = d === 'd'; if (d === 'd' && id !== 'bois') m.userData.noCast = true; G.add(m);
    }
    return G.children.length === 1 ? G.children[0]! : G;
  }
}
export function rand(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Rassemble un modèle fait de nombreuses pièces en un maillage par matière (véhicules garés ou en circulation). */
export function merge(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), by = new Map<THREE.Material, { p: number[]; n: number[] }>(), v = new THREE.Vector3(), M = new THREE.Matrix4(), N = new THREE.Matrix3();
  const key = new Map<string, THREE.Material>();
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || !m.visible || (m as THREE.SkinnedMesh).isSkinnedMesh) return; const mat = m.material as THREE.MeshStandardMaterial; if (!mat || !mat.color) return;
    const id = [mat.type, mat.color.getHex(), mat.metalness, mat.roughness, mat.transparent, mat.emissive?.getHex(), mat.emissiveIntensity].join(); const shared = key.get(id) ?? mat; key.set(id, shared);
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, a = g.attributes.position!, b = g.attributes.normal!; M.multiplyMatrices(inv, m.matrixWorld); N.getNormalMatrix(M); let q = by.get(shared); if (!q) by.set(shared, (q = { p: [], n: [] }));
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a as THREE.BufferAttribute, i).applyMatrix4(M); q.p.push(v.x, v.y, v.z); v.fromBufferAttribute(b as THREE.BufferAttribute, i).applyMatrix3(N).normalize(); q.n.push(v.x, v.y, v.z); }
  });
  const G = new THREE.Group(); for (const [mat, q] of by) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.n, 3)); const m = new THREE.Mesh(g, mat); m.castShadow = !mat.transparent; m.receiveShadow = true; G.add(m); }
  return G;
}
