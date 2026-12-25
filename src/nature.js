// Photographic ground, road and trees. Everything has a fallback: if the files are missing the
// procedural surfaces of gfx.js are used instead.
import { LEAF } from './light.js';
import * as THREE from 'three';
import { distant } from './batch.js';

let T = null, loading = null;
export const natureReady = () => !!T;
export const photo = () => T;
export function loadNature() {
  if (T) return Promise.resolve();
  const L = new THREE.TextureLoader(), get = async (n, srgb) => { const t = await L.loadAsync(`assets/nature/${n}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const names = { asphalt: 1, asphalt_n: 0, cracks: 0, grass: 1, grass_n: 0, paving: 1, laterite: 1, laterite_n: 0, branch: 1, jacaranda: 1, bark: 1 };
  loading = loading || Promise.all(Object.entries(names).map(async ([n, c]) => [n, await get(n, c)])).then((l) => { T = Object.fromEntries(l); }).catch((e) => { loading = null; throw e; });
  return loading;
}
// same contract as the procedural surfaces: a colour map carrying its relief in userData
export function photoSurface(key) {
  if (key === 'stone') key = 'paving';
  if (!T || !T[key]) return null;
  const t = T[key].clone(); t.needsUpdate = true; t.userData = { photo: true, normal: T[key + '_n'] || null }; return t;
}

/* ---------- road ---------- */
// one material: clean asphalt, a rubbered racing line, cracks and patches at another scale, edge lines
export function roadMaterial() {
  const map = T.asphalt.clone(); map.repeat.set(2, 2); map.needsUpdate = true; const n = T.asphalt_n.clone(); n.repeat.set(2, 2); n.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ map, normalMap: n, roughness: 0.9 }), u = { uCrack: { value: T.cracks } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vR;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvR = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vR; uniform sampler2D uCrack; float wear=0.;
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ float t=vR.x-1., at=abs(t); vec3 c=diffuseColor.rgb*.9;
  float big=vn(vR*vec2(2.,.55)); c*=.8+.4*big;
  float crack=texture2D(uCrack,vec2(vR.x*.52,vR.y*.46)).r; c*=mix(1.,crack*1.2,.75*smoothstep(.42,.62,vn(vR*vec2(.8,.21)+7.)));
  float patchy=step(.77,vn(floor(vR*vec2(1.5,.5))*3.1))*step(at,.9); c*=1.-.24*patchy;
  float line=sin(vR.y*.085)*.22; wear=exp(-pow((abs(t-line)-.13)/.075,2.))*(.55+.45*vn(vec2(vR.x*8.,vR.y*.7))); c*=1.-.42*wear;
  float dirt=smoothstep(.8,1.02,at+.09*vn(vR*vec2(5.,3.))); c=mix(c,vec3(.23,.17,.12),dirt*.55);
  float ln=smoothstep(.945,.95,at)*(1.-smoothstep(.972,.977,at))*smoothstep(.22,.5,vn(vR*vec2(30.,9.))+.18); c=mix(c,vec3(.7),ln*.8);
  diffuseColor.rgb=c; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor*=1.-.32*wear;');
  };
  m.customProgramCacheKey = () => 'road'; return m;
}

// island: sand on the shore, lawn inland, red earth on the heights and the slopes
export function islandGround() {
  const g = T.grass, m = new THREE.MeshStandardMaterial({ map: g, normalMap: T.grass_n, roughness: 0.95 }), k = 300 / 4.5; m.map = g.clone(); m.map.repeat.set(k, k); m.map.needsUpdate = true; m.normalMap = T.grass_n.clone(); m.normalMap.repeat.set(k, k); m.normalMap.needsUpdate = true;
  m.onBeforeCompile = (s) => {
    s.uniforms.uEarth = { value: T.laterite }; s.uniforms.uSand = { value: T.paving };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vI; varying float vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvI=position; vS=normal.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vI; varying float vS; uniform sampler2D uEarth,uSand;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 far=texture2D(map,vMapUv*.061).rgb; float l=dot(far,vec3(.3,.59,.11)); vec3 lawn=diffuseColor.rgb*(.7+l*2.4);
  vec3 earth=texture2D(uEarth,vMapUv*.8).rgb*(.8+l*1.6), sand=texture2D(uSand,vMapUv*1.3).rgb*vec3(1.12,1.02,.82);
  float e=max(smoothstep(8.5,11.5,vI.y+l*4.),smoothstep(.86,.74,vS)), d=1.-smoothstep(1.1,1.9,vI.y+l*1.5); diffuseColor.rgb=mix(mix(lawn,earth,e),sand,d); }`);
  };
  m.customProgramCacheKey = () => 'island'; return m;
}

/* ---------- trees ---------- */
const KINDS = {
  round: { h: 2.1, len: 2.5, r: 0.24, split: 4, spread: 0.85, depth: 3, cards: 6, size: 2.1, up: 0.22 },
  umbrella: { h: 2.4, len: 2.7, r: 0.22, split: 4, spread: 1.05, depth: 3, cards: 6, size: 2.2, up: 0.05 },
  tall: { h: 5.4, len: 2.1, r: 0.21, split: 4, spread: 0.6, depth: 3, cards: 5, size: 1.9, up: 0.5 },
};
const cache = {};
function rand(s) { return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function treeGeo(kind, seed) {
  const id = kind + seed; if (cache[id]) return cache[id];
  const K = KINDS[kind], r = rand(seed * 77 + 5), W = { p: [], n: [], u: [], i: [] }, L = { p: [], n: [], u: [], i: [], w: [] };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), tips = [];
  const limb = (from, dir, len, rad, depth) => {
    const seg = depth ? 3 : 4, rn = depth > 1 ? 5 : 8, base = W.p.length / 3; let p = from.clone(), d = dir.clone();
    for (let s = 0; s <= seg; s++) {
      const a = Math.abs(d.y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0), x = a.clone().cross(d).normalize(), y = d.clone().cross(x), q = rad * (1 - 0.45 * (s / seg)) * (depth || s ? 1 : 1.55);
      for (let k = 0; k <= rn; k++) { const t = (k / rn) * Math.PI * 2, o = x.clone().multiplyScalar(Math.cos(t)).add(y.clone().multiplyScalar(Math.sin(t))); W.p.push(p.x + o.x * q, p.y + o.y * q, p.z + o.z * q); W.n.push(o.x, o.y, o.z); W.u.push(k / rn * (depth ? 1 : 2), (s / seg) * len * 0.5); }
      if (s < seg) { const b = base + s * (rn + 1); for (let k = 0; k < rn; k++) W.i.push(b + k, b + k + 1, b + k + rn + 1, b + k + 1, b + k + rn + 2, b + k + rn + 1); p = p.clone().addScaledVector(d, len / seg); d.x += (r() - 0.5) * 0.22; d.z += (r() - 0.5) * 0.22; d.y += K.up * 0.12; d.normalize(); if (depth >= 2) tips.push([p.clone(), d.clone()]); }
    }
    if (depth < K.depth) { const n = depth ? 3 : K.split + 1, a0 = r() * 6.3; for (let k = 0; k < n; k++) { const a = a0 + (k / n) * Math.PI * 2 + (r() - 0.5) * 0.7, sp = K.spread * (0.7 + r() * 0.5), nd = V(Math.cos(a) * sp, 0.62 + K.up * r(), Math.sin(a) * sp).addScaledVector(d, 0.55).normalize(); limb(p.clone().addScaledVector(d, -r() * len * (depth ? 0.35 : 0.12)), nd, K.len * (depth ? 0.6 : 0.85) * (0.75 + r() * 0.4) * (depth === 2 ? 0.7 : 1), rad * 0.5, depth + 1); } }
  };
  limb(V(0, -0.1, 0), V((r() - 0.5) * 0.12, 1, (r() - 0.5) * 0.12).normalize(), K.h, K.r, 0);
  const box = new THREE.Box3().setFromPoints(tips.map((t) => t[0])), c = box.getCenter(V(0, 0, 0)); c.y = box.min.y + (box.max.y - box.min.y) * 0.3;
  const want = Math.min(tips.length, 125);
  for (let k = 0; k < want; k++) {
    const [p, d] = tips[Math.floor((k / want) * tips.length)], s = K.size * (0.75 + r() * 0.5), out = p.clone().sub(c).normalize();
    const up = d.clone().multiplyScalar(0.6).add(out).add(V((r() - 0.5) * 0.9, (r() - 0.3) * 0.6, (r() - 0.5) * 0.9)).normalize(), side = up.clone().cross(V(r() - 0.5, r() - 0.5, r() - 0.5)).normalize(), b = L.p.length / 3, u0 = r() < 0.5 ? 0 : 0.5, o = p.clone().addScaledVector(up, -0.25 * s);
    for (const [sx, sy] of [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]]) { const q = o.clone().addScaledVector(side, sx * s).addScaledVector(up, sy * s), n = q.clone().sub(c).normalize(); n.y += 0.35; n.normalize(); L.p.push(q.x, q.y, q.z); L.n.push(n.x, n.y, n.z); L.u.push(u0 + (sx + 0.5) * 0.5, sy); const dd = q.distanceTo(c) / 3.2; L.w.push(Math.min(1, Math.max(0.42, dd * 0.75 + (q.y - c.y) * 0.08))); }
    L.i.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const mk = (G) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(G.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(G.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(G.u, 2)); if (G.w) g.setAttribute('aShade', new THREE.Float32BufferAttribute(G.w, 1)); g.setIndex(G.i); return g; };
  return (cache[id] = { wood: mk(W), leaves: mk(L) });
}
export const wind = { value: 0 };
function leafMaterial(violet) {
  const m = new THREE.MeshStandardMaterial({ map: violet ? T.jacaranda : T.branch, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72, color: violet ? 0xffffff : 0xe9f2c8 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uWind = wind;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aShade; varying float vShade; uniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vShade=aShade;
#ifdef USE_INSTANCING
 float ph=instanceMatrix[3].x*.7+instanceMatrix[3].z*.4;
#else
 float ph=0.;
#endif
 transformed.x+=sin(uWind*1.3+ph+position.y*.6)*.05*uv.y; transformed.z+=cos(uWind*1.7+ph+position.x)*.05*uv.y;`);
    // leaves let light through: less black on the shaded side, darker inside the crown
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShade;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=vShade;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vShade*.14;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifndef FLAT_SHADED\nnormal = normalize(vNormal);\n#endif').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + LEAF);
  };
  m.customProgramCacheKey = () => 'leaf'; return m;
}
// list: [x, y, z, scale, violet, tall]; three shapes of each kind, drawn as instances
export function plantTrees(list, rnd, light) {
  const G = new THREE.Group(), sets = new Map(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), wide = list.length > 40; G.userData.keep = true;
  // over a large area, one shape of each kind per square of land, so that what is out of sight costs nothing
  for (const t of list) { const X = Math.floor(t[0] / 130), Z = Math.floor(t[2] / 130), k = `${t[5] ? 'tall' : t[4] ? 'umbrella' : rnd() < 0.75 || wide && (X + Z) % 3 ? 'round' : 'umbrella'}|${wide ? 1 + (((X * 7 + Z * 3) % 3) + 3) % 3 : 1 + Math.floor(rnd() * 3)}|${t[4] ? 1 : 0}${wide ? `|${X},${Z}` : ''}`; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(t); }
  const bark = new THREE.MeshStandardMaterial({ map: T.bark, roughness: 0.95 }), mats = [leafMaterial(false), leafMaterial(true)];
  for (const [k, l] of sets) {
    const [kind, seed, vio] = k.split('|'), g = treeGeo(kind, +seed), w = new THREE.InstancedMesh(g.wood, bark, l.length), f = new THREE.InstancedMesh(g.leaves, mats[+vio], l.length);
    l.forEach(([x, y, z, s], i) => { m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, rnd() * 6.28), new THREE.Vector3(s, s * (0.9 + rnd() * 0.25), s)); w.setMatrixAt(i, m); f.setMatrixAt(i, m); f.setColorAt(i, c.setHSL(0.2 + rnd() * 0.06, 0.12, 0.72 + rnd() * 0.28)); });
    f.userData.noCast = !!light; f.userData.noAO = true; f.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mats[+vio].map, alphaTest: 0.42 }); G.add(w, f); if (wide) { distant(w); distant(f); }
  }
  return G;
}

/* ---------- guard rail ---------- */
// a steel W-beam swept along both sides of the road, with posts; red and white in the bends
export function guardRail(P, N, Y, off, bend) {
  const G = new THREE.Group(), prof = [[0, 0.42], [0.09, 0.47], [0.09, 0.53], [0, 0.6], [0.09, 0.67], [0.09, 0.73], [0, 0.78], [-0.04, 0.6]], n = P.length, step = 2, pts = [], posts = [];
  for (const sd of [-1, 1]) {
    const pos = [], nor = [], col = [], idx = [], R = Math.ceil(n / step), S = prof.length, c = new THREE.Color();
    for (let r = 0; r <= R; r++) {
      const i = (r * step) % n, p = P[i], q = N[i], b = bend(i); c.setHex(b ? (Math.floor(r / 4) % 2 ? 0xc8322c : 0xeeeae2) : 0xb6bcc1);
      for (let k = 0; k <= S; k++) { const [d, h] = prof[k % S], o = off - d; pos.push(p.x + q.x * o * sd, Y[i] + h, p.z + q.z * o * sd); const a = prof[(k + S - 1) % S], e = prof[(k + 1) % S]; let nx = -(e[1] - a[1]), ny = e[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= -l; ny /= -l; nor.push(-q.x * nx * sd * -1, -ny, -q.z * nx * sd * -1); col.push(c.r, c.g, c.b); }
      if (r < R) for (let k = 0; k < S; k++) { const a = r * (S + 1) + k, e = a + S + 1; idx.push(a, a + 1, e, a + 1, e + 1, e); }
      if (r < R && r % 2 === 0) posts.push([p.x + q.x * (off + 0.09) * sd, Y[i], p.z + q.z * (off + 0.09) * sd]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.42, side: THREE.DoubleSide })); G.add(m);
  }
  const post = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.85, 0.12), new THREE.MeshStandardMaterial({ color: 0x8b9196, metalness: 0.6, roughness: 0.5 }), posts.length), M = new THREE.Matrix4();
  posts.forEach(([x, y, z], i) => post.setMatrixAt(i, M.makeTranslation(x, y + 0.36, z))); G.add(post); return G;
}

/* ---------- tyre marks and smoke ---------- */
export class Fx {
  constructor(scene) {
    this.max = 1600; this.i = 0; const g = new THREE.BufferGeometry(); this.pos = new Float32Array(this.max * 12); this.al = new Float32Array(this.max * 4); const idx = []; for (let k = 0; k < this.max; k++) { const b = k * 4; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aA', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    const mk = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide, vertexShader: 'attribute float aA; varying float a; void main(){a=aA; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float a; void main(){gl_FragColor=vec4(.02,.02,.022,a);}' });
    this.marks = new THREE.Mesh(g, mk); this.marks.frustumCulled = false; this.marks.userData.noCast = true; scene.add(this.marks); this.last = new Map();
    // smoke and dust: soft cards that grow and fade
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); for (let k = 0; k < 26; k++) { const a = Math.random() * 6.28, r = Math.random() * 34, px = 64 + Math.cos(a) * r, py = 64 + Math.sin(a) * r, q = 14 + Math.random() * 20, gr = x.createRadialGradient(px, py, 0, px, py, q); gr.addColorStop(0, 'rgba(255,255,255,.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); }
    this.n = 140; this.j = 0; this.ps = Array.from({ length: this.n }, () => ({ t: 9, l: 1, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, s: 1, c: 0 }));
    const pg = new THREE.PlaneGeometry(1, 1); this.pa = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4); this.pc = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4); pg.setAttribute('aP', this.pa); pg.setAttribute('aC', this.pc);
    this.smoke = new THREE.InstancedMesh(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: new THREE.CanvasTexture(c) } }, vertexShader: 'attribute vec4 aP,aC; varying vec2 u; varying vec4 c; void main(){u=uv;c=aC; vec4 m=viewMatrix*vec4(aP.xyz,1.); float r=aP.x*3.+aP.w; mat2 R=mat2(cos(r),-sin(r),sin(r),cos(r)); m.xy+=R*position.xy*aP.w; gl_Position=projectionMatrix*m;}', fragmentShader: 'uniform sampler2D map; varying vec2 u; varying vec4 c; void main(){gl_FragColor=vec4(c.rgb,c.a*texture2D(map,u).a);\n#include <colorspace_fragment>\n}' }), this.n);
    this.smoke.frustumCulled = false; this.smoke.userData.noCast = true; scene.add(this.smoke);
  }
  // a tyre at (x, y, z) leaving a mark of the given strength; id keeps each wheel's trail separate
  mark(id, x, y, z, dx, dz, w, a) {
    const l = this.last.get(id), nx = -dz * w, nz = dx * w, p = [x - nx, y, z - nz, x + nx, y, z + nz];
    if (a < 0.03) { this.last.delete(id); return; }
    if (l) { const d = Math.hypot(x - l.x, z - l.z); if (d < 0.35) return; if (d < 4) { const k = this.i; this.i = (k + 1) % this.max; this.pos.set([...l.p, ...p], k * 12); this.al.set([l.a, l.a, a, a], k * 4); const P = this.marks.geometry.attributes; P.position.needsUpdate = P.aA.needsUpdate = true; } }
    this.last.set(id, { x, z, p, a });
  }
  puff(x, y, z, vx, vz, size, color, life = 0.9, alpha = 0.5, pure = false) { if (this.tint && !pure) { color = this.tint; alpha *= 0.55; } const p = this.ps[this.j]; this.j = (this.j + 1) % this.n; Object.assign(p, { t: 0, l: life * (0.7 + Math.random() * 0.6), x, y, z, vx: vx + (Math.random() - 0.5) * 1.5, vy: 0.7 + Math.random(), vz: vz + (Math.random() - 0.5) * 1.5, s: size, c: color, a: alpha }); }
  update(dt) {
    const a = this.pa.array, c = this.pc.array;
    this.ps.forEach((p, i) => { p.t += dt; const k = p.t / p.l; if (k < 1) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= 1 - dt * 1.5; p.vz *= 1 - dt * 1.5; a.set([p.x, p.y, p.z, p.s * (0.5 + k * 2.2)], i * 4); c.set([(p.c >> 16 & 255) / 255, (p.c >> 8 & 255) / 255, (p.c & 255) / 255, p.a * (1 - k) * Math.min(1, k * 8)], i * 4); } else { a[i * 4 + 3] = 0; c[i * 4 + 3] = 0; } });
    this.pa.needsUpdate = this.pc.needsUpdate = true;
  }
}
