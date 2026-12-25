// A goal net: points linked to one another, pushed by the ball and pulled back to rest.
import { THREE } from './gfx.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export class Net {
  // side: -1 or 1 along x; L: half length of the pitch; w, h: half width and height of the goal
  constructor(scene, side, L, w, h, deep = 1.5) {
    this.p = {}; this.w = w; const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.62 }), X = (d) => side * (L + d), z = (u) => -w + 2 * w * u, nw = Math.round(w * 9), nh = Math.round(h * 5.5), slope = (v) => deep - v * deep * 0.4;
    const add = (id, nu, nv, f, n) => {
      const base = [], idx = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) base.push(...f(i / nu, j / nv));
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = j * (nu + 1) + i; if (i < nu) idx.push(a, a + 1); if (j < nv) idx.push(a, a + nu + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(base, 3)); g.setIndex(idx); const m = new THREE.LineSegments(g, mat); m.frustumCulled = false; m.userData.noCast = true; scene.add(m);
      this.p[id] = { g, base, nu, nv, n, d: new Float32Array(base.length / 3), s: new Float32Array(base.length / 3), live: 0 };
    };
    add('back', nw, nh, (u, v) => [X(slope(v)), v * h, z(u)], [side, 0.35, 0]); add('top', nw, 4, (u, v) => [X(v * slope(1)), h, z(u)], [0, 1, 0]);
    for (const s of [-1, 1]) add(s < 0 ? 'left' : 'right', 6, nh, (u, v) => [X(u * slope(v)), v * h, s * w], [0, 0, s]);
  }
  push(x, y, z, power) { for (const id of ['back', z < 0 ? 'left' : 'right']) { const q = this.p[id], k = id === 'back' ? 1 : 0.35; q.live = 2.4; for (let i = 0; i < q.d.length; i++) { const a = q.base[i * 3] - x, b = q.base[i * 3 + 1] - y, c = q.base[i * 3 + 2] - z; q.s[i] += power * k * Math.exp(-(a * a + b * b + c * c) * 1.8); } } }
  step(dt) {
    dt = Math.min(dt, 1 / 40);
    for (const id in this.p) {
      const q = this.p[id]; if (q.live <= 0) continue; q.live -= dt; const { d, s, nu, nv } = q, P = q.g.attributes.position, w = nu + 1;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const k = j * w + i; if (i === 0 || i === nu || j === nv) { d[k] = 0; continue; } const m = (d[k - 1] + d[k + 1] + (j ? d[k - w] : d[k]) + d[k + w]) / 4; s[k] += ((m - d[k]) * 260 - d[k] * 38 - s[k] * 3.2) * dt; }
      for (let k = 0; k < d.length; k++) { d[k] = clamp(d[k] + s[k] * dt, -0.6, 0.8); P.setXYZ(k, q.base[k * 3] + q.n[0] * d[k], q.base[k * 3 + 1] + q.n[1] * d[k], q.base[k * 3 + 2] + q.n[2] * d[k]); } P.needsUpdate = true;
    }
  }
}
