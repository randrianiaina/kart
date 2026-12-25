// Racing extras shared by the kart mode: items, jumps, start boost, slipstream and style points.
import { blend } from './variants.js';
import { THREE, canvasTex, enableShadows } from './gfx.js';

export const ITEMS = {
  turbo: { label: 'Turbo', hint: 'Turbo', icon: 'i-bolt' },
  trio: { label: 'Triple turbo', hint: 'Triple turbo', icon: 'i-bolt', uses: 3 },
  akondro: { label: 'Akondro', hint: 'Akondro, à laisser derrière vous', icon: 'i-banana' },
  voanio: { label: 'Voanio', hint: 'Voanio, à lancer devant vous', icon: 'i-coco' },
  omby: { label: 'Omby', hint: 'Omby, un zébu qui charge le pilote devant vous', icon: 'i-zebu' },
  lamba: { label: 'Lamba', hint: 'Lamba, il pare le prochain coup', icon: 'i-shield' },
};
// chances by place: the leader defends, the last one catches up
const FRONT = { akondro: 4, lamba: 4, voanio: 1, turbo: 1 }, MIDDLE = { akondro: 2, voanio: 3, lamba: 2, turbo: 2, omby: 1 }, BACK = { turbo: 3, trio: 2, omby: 3, voanio: 1 };
export function pickItem(rank, count, rnd = Math.random) {
  const t = count > 1 ? (rank - 1) / (count - 1) : 0.5, W = t < 0.2 ? FRONT : t < 0.7 ? MIDDLE : BACK;
  let r = rnd() * Object.values(W).reduce((a, b) => a + b, 0); for (const k in W) { r -= W[k]; if (r <= 0) return k; } return 'turbo';
}

/* ---------- start: press the accelerator just before the green light ---------- */
export const START = { good: 0.75, early: 1.7 };
export function startResult(hold) { return hold > 0.02 && hold <= START.good ? 'good' : hold > START.early ? 'early' : ''; }

/* ---------- drift: three levels, each with its own sparks ---------- */
export const DRIFT = [{ t: 0.9, boost: 0.7, color: 0x6fc7ff }, { t: 1.8, boost: 1.2, color: 0xffa53d }, { t: 2.9, boost: 1.8, color: 0xff5ad0 }];
export const driftLevel = (t) => (t > DRIFT[2].t ? 3 : t > DRIFT[1].t ? 2 : t > DRIFT[0].t ? 1 : 0);

/* ---------- opponents stay within reach ---------- */
// share of top speed added or removed when a computer driver is behind or ahead of the best player
const BAND = { easy: [0.03, 0.12], normal: [0.07, 0.07], hard: [0.08, 0.02] };
export function band(diff, gap) { const [up, down] = typeof diff === 'number' ? blend(BAND, diff) : BAND[diff] || BAND.normal, g = Math.max(-1, Math.min(1, gap / 90)); return 1 + (g > 0 ? up : down) * g; }

/* ---------- jumps ---------- */
export const RAMP = { len: 5.2, high: 1.05, half: 2.6, g: 19 };
// two straight places, clear of the boost pads and the item boxes; the same ones on every device
export function rampSpots(T, len, busy) {
  const N = T.length, ds = len / N, out = [], near = (a, b, m) => { const d = Math.abs(a - b); return Math.min(d, N - d) * ds < m; };
  const cand = []; for (let s = 30; s < N - 40; s += 4) { if (busy.some((q) => near(s, q, 26))) continue; let bend = 0; for (let j = -6; j <= Math.round(44 / ds); j += 3) { const a = T[(s + j + N) % N], b = T[(s + j + 3 + N) % N]; bend += Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)); } cand.push([bend, s]); }
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [bend, s] of cand) { if (bend > 0.5 || out.length >= 2) break; if (out.every((q) => !near(q.s, s, len * 0.25))) out.push({ s, off: out.length ? -4 : 4 }); }
  return out;
}
let rampT = null;
export function makeRamp() {
  rampT ||= canvasTex(128, 128, (g) => { g.fillStyle = '#c4562f'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#f6e3bd'; for (const x of [0, 64]) { g.beginPath(); g.moveTo(x + 6, 118); g.lineTo(x + 34, 64); g.lineTo(x + 6, 10); g.lineTo(x + 26, 10); g.lineTo(x + 54, 64); g.lineTo(x + 26, 118); g.fill(); } }, true); rampT.userData = { keep: true };
  const { len: L, high: H, half: W } = RAMP, p = [], uv = [], q = (a, b, c, d, t) => { p.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(...(t ? [0, 0, 0, 2, 1.6, 2, 0, 0, 1.6, 2, 1.6, 0] : new Array(12).fill(0.02))); };
  q([0, 0.03, -W], [0, 0.03, W], [L, H, W], [L, H, -W], true); q([L, 0, W], [L, 0, -W], [L, H, -W], [L, H, W]); q([0, 0, W], [L, 0, W], [L, H, W], [0, 0.03, W]); q([L, 0, -W], [0, 0, -W], [0, 0.03, -W], [L, H, -W]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: rampT, roughness: 0.75, side: THREE.DoubleSide }));
}

/* ---------- a charging zebu ---------- */
// a smooth skin stretched over cross-sections: [x, y, half height, half width]
function loft(rows, col, shape) {
  const M = 22, L = [], pos = [], rgb = [], idx = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < 5; k++) L.push([0, 1, 2, 3].map((n) => cr((rows[i - 1] || rows[i])[n], rows[i][n], rows[i + 1][n], (rows[i + 2] || rows[i + 1])[n], k / 5)));
  L.push(rows[rows.length - 1]);
  L.forEach(([x, y, h, w], i) => { for (let j = 0; j < M; j++) { const a = (j / M) * Math.PI * 2, up = Math.cos(a), sd = Math.sin(a), d = shape ? shape(x, up, sd) : 0, C = col(x, up, sd); pos.push(x, y + up * Math.max(0.004, h) + d, sd * Math.max(0.004, w)); rgb.push(C.r, C.g, C.b); if (i) { const p = i * M, q = p - M, n = (j + 1) % M; idx.push(q + j, q + n, p + j, q + n, p + n, p + j); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export function makeZebu() {
  const G = new THREE.Group(), coat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }), horn = new THREE.MeshStandardMaterial({ color: 0xd9cbb0, roughness: 0.45 }), eye = new THREE.MeshStandardMaterial({ color: 0x120c09, roughness: 0.15 });
  const tan = new THREE.Color(0x9a6a45), deep = new THREE.Color(0x5b3a26), cream = new THREE.Color(0xdcc7a6), nose = new THREE.Color(0x2c1e18), bell = (x, m, w) => Math.exp(-(((x - m) / w) ** 2)), T = new THREE.Color();
  const tint = (x, up, sd) => { T.copy(tan).lerp(cream, Math.max(0, -up) * 0.75).lerp(deep, Math.max(bell(x, 0.5, 0.22) * Math.max(0, up) * 0.8, bell(x, 0.95, 0.16) * 0.45)); const p = Math.sin(x * 7.3 + 1.2) * Math.sin(sd * 3.1 + x * 4) + Math.sin(x * 3.1) * 0.4; if (x < 0.55 && p > 0.62) T.lerp(cream, Math.min(1, (p - 0.62) * 7)); if (x > 1.5) T.lerp(nose, Math.min(1, (x - 1.5) * 9)); return T.clone(); };
  const add = (g, m, x = 0, y = 0, z = 0, to = G) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); to.add(o); return o; };
  add(loft([[-0.98, 1.12, 0, 0], [-0.95, 1.12, 0.2, 0.16], [-0.8, 1.11, 0.34, 0.29], [-0.5, 1.07, 0.38, 0.34], [-0.1, 1.04, 0.41, 0.38], [0.3, 1.06, 0.42, 0.35], [0.62, 1.14, 0.38, 0.26], [0.86, 1.25, 0.28, 0.18], [1.08, 1.34, 0.21, 0.16], [1.28, 1.29, 0.19, 0.15], [1.48, 1.17, 0.13, 0.1], [1.6, 1.1, 0.11, 0.1], [1.69, 1.06, 0.07, 0.07], [1.71, 1.05, 0, 0]], tint,
    (x, up, sd) => (up > 0 ? bell(x, 0.42, 0.17) * 0.34 * up ** 1.5 : -bell(x, 0.78, 0.24) * 0.24 * (-up) ** 5)), coat); // the hump on top, the dewlap below
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([[1.1, 1.5, 0.09], [1.08, 1.6, 0.26], [1.12, 1.82, 0.36], [1.2, 2.06, 0.3]].map(([x, y, z]) => new THREE.Vector3(x, y, z * s))), g = new THREE.TubeGeometry(c, 16, 0.05, 10), P = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { const t = Math.floor(i / 11) / 16, o = c.getPointAt(t); v.fromBufferAttribute(P, i).sub(o).multiplyScalar(1 - t * 0.9).add(o); P.setXYZ(i, v.x, v.y, v.z); } add(g, horn);
    const ear = add(loft([[0, 0, 0, 0], [0.08, 0, 0.03, 0.06], [0.2, -0.03, 0.03, 0.07], [0.32, -0.08, 0, 0]], () => deep), coat, 1.06, 1.42, 0.13 * s); ear.rotation.y = -s * 1.8;
    add(new THREE.SphereGeometry(0.032, 12, 10), eye, 1.32, 1.36, 0.128 * s);
  }
  // thigh and shin, bent at the knee
  const limb = (r) => new THREE.LatheGeometry(r.map(([a, y]) => new THREE.Vector2(a, y)), 12), paint = (g, a, b) => { const P = g.attributes.position, C = []; for (let i = 0; i < P.count; i++) { T.copy(a).lerp(b, Math.min(1, -P.getY(i) / 0.42)); C.push(T.r, T.g, T.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g; };
  const up = paint(limb([[0, -0.46], [0.062, -0.44], [0.075, -0.3], [0.125, -0.12], [0.15, 0.02], [0.1, 0.16], [0, 0.2]]), tan, tan), low = paint(limb([[0.075, -0.46], [0.07, -0.38], [0.045, -0.34], [0.042, -0.1], [0.06, 0], [0, 0.05]]), tan, nose), legs = [];
  for (const x of [0.5, -0.68]) for (const s of [-1, 1]) { const L = new THREE.Group(); L.position.set(x, 0.88, s * 0.2); add(up, coat, 0, 0, 0, L); const K = new THREE.Group(); K.position.y = -0.42; add(low, coat, 0, 0, 0, K); L.add(K); G.add(L); L.userData.k = K; legs.push(L); }
  const tail = new THREE.Group(); tail.position.set(-0.96, 1.26, 0); add(paint(limb([[0, -0.86], [0.05, -0.76], [0.045, -0.64], [0.018, -0.56], [0.03, 0]]), tan, deep), coat, 0, 0, 0, tail); G.add(tail);
  // a gallop: front pair and back pair answer each other
  G.userData.run = (t) => { legs.forEach((l, i) => { const a = t * 17 + (i < 2 ? 0 : 2.6) + (i % 2) * 0.55; l.rotation.z = Math.sin(a) * 0.75; l.userData.k.rotation.z = -Math.max(0, Math.cos(a)) * 1.15; }); G.children[0].rotation.z = Math.sin(t * 17) * 0.05; tail.rotation.z = -0.9 + Math.sin(t * 13) * 0.3; };
  G.scale.setScalar(1.12); enableShadows(G); return G;
}
export function makeShield() { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb347, emissiveIntensity: 0.35, transparent: true, opacity: 0.15, roughness: 0.2, depthWrite: false })); m.scale.set(2.1, 1.25, 1.35); m.position.y = 0.75; m.visible = false; m.userData.noCast = true; m.renderOrder = 3; return m; }
