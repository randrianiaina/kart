// "Ultra réaliste": the golden-hour look of the highland towns. Sky, cobbles, town houses with
// balconies and shop fronts, lanterns, market stalls and inhabited hills. All the scenery is built
// from small templates that are merged by area, so a whole town costs a few dozen draw calls.
import { distant } from './batch.js';
import { THREE, rng, tex, canvasTex, skin, MOBILE } from './gfx.js';
import { natureReady, photo, plantTrees, wind } from './nature.js';
import { humansReady, makeCrowd } from './human.js';

let on = false;
export const setUltra = (v, rich) => { on = !!v; skin.bg = on ? '#2b1c19' : '#14213d'; skin.house = rich ? oneHouse : null; };
export const isUltra = () => on;

/* ---------- light and sky ---------- */
export const MOODS = {
  gold: { az: 0.62, el: 15, sun: 0xffc184, power: 5.0, hor: 0xf3b56c, mid: 0xc99a7c, top: 0x54687c, cloud: 0xffcf96, shade: 0x8c6f70, cover: 0.53, hemi: [0xf2d0b0, 0x8a6048, 1.0], env: 0.75, fog: 0xdba06c, lamp: 1.6, warm: 1 },
  clear: { az: 0.9, el: 31, sun: 0xffd49a, power: 5.0, hor: 0xf3dcae, mid: 0x86b3bd, top: 0x2f7f9c, cloud: 0xfff3dc, shade: 0xa8b4bb, cover: 0.57, hemi: [0xdbe6ea, 0x94694c, 0.95], env: 0.8, fog: 0xe0c79c, lamp: 0.5, warm: 0.75 },
  coast: { az: 2.2, el: 24, sun: 0xffc98a, power: 5.0, hor: 0xf0d3a0, mid: 0x9db9b0, top: 0x5a929c, cloud: 0xfbe3bd, shade: 0xa89a86, cover: 0.54, hemi: [0xead9b8, 0x8a6a44, 0.75], env: 0.66, fog: 0xe3c795, lamp: 0.6, warm: 0.9 },
  dusk: { az: 0.5, el: 7, sun: 0xffb070, power: 2.6, hor: 0xdf9450, mid: 0x86604a, top: 0x3a3a44, cloud: 0xe08a4a, shade: 0x4a3430, cover: 0.52, hemi: [0xe0b898, 0x7a5844, 1.35], env: 0.8, fog: 0xa87650, lamp: 3.2, warm: 1 },
};
// what surrounds each circuit
const TOWN = { road: 'pave', walk: 1, houses: 1, tree: 'jacaranda', lamps: 1 };
const SHORE = -34; // the coast road of Toamasina runs along this line
const PLACES = {
  antsirabe: { ...TOWN, mood: 'gold', market: 0.12, hill: 1 },
  fianarantsoa: { ...TOWN, mood: 'clear', tree: 'palm', market: 0.1, washing: 1, red: 1 },
  toamasina: { ...TOWN, mood: 'coast', road: 'asphalt', tree: 'palm', houses: 0.8, sea: 1 },
  analakely: { ...TOWN, mood: 'dusk', market: 0.35, poles: 1, hill: 1, red: 1 },
  anosy: { ...TOWN, mood: 'gold', road: 'asphalt', houses: 0.6, hill: 1 },
  masay: { ...TOWN, mood: 'clear', road: 'asphalt', houses: 0.65 },
  iavoloha: { ...TOWN, mood: 'clear', road: 'asphalt', houses: 0.4 },
  rocade: { mood: 'gold', road: 'asphalt', houses: 0.25, lamps: 1, tree: 'round' },
  ambohimanga: { mood: 'gold', road: 'asphalt', houses: 0.25, tree: 'round', earth: 1 },
};
export const placeOf = (id) => PLACES[id] || { mood: ['gold', 'clear'][id.length % 2], road: 'asphalt', houses: 0.3, tree: 'round', earth: 1 };

const sunDir = (M) => { const e = (M.el * Math.PI) / 180; return new THREE.Vector3(Math.cos(M.az) * Math.cos(e), Math.sin(e), Math.sin(M.az) * Math.cos(e)); };
let noiseT = null;
function noiseTex() {
  if (noiseT) return noiseT;
  const S = 256, H = fbm(S, 41, 6, 4), d = new Uint8Array(S * S * 4); for (let i = 0; i < S * S; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.max(0, Math.min(255, (H[i] - 0.5) * 330 + 128)), d[i * 4 + 3] = 255;
  noiseT = new THREE.DataTexture(d, S, S); noiseT.wrapS = noiseT.wrapT = THREE.RepeatWrapping; noiseT.magFilter = THREE.LinearFilter; noiseT.minFilter = THREE.LinearMipmapLinearFilter; noiseT.generateMipmaps = true; noiseT.needsUpdate = true; return noiseT;
}
// tileable fractal noise, 0..1
function fbm(size, seed, oct, base) {
  const H = new Float32Array(size * size), r = rng(seed); let amp = 1, tot = 0;
  for (let o = 0, per = base; o < oct && per <= size; o++, per *= 2, amp *= 0.5) {
    const g = new Float32Array(per * per).map(() => r()), c = size / per; tot += amp;
    for (let y = 0; y < size; y++) { const fy = y / c, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), a = (y0 % per) * per, b = ((y0 + 1) % per) * per; for (let x = 0; x < size; x++) { const fx = x / c, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), p = x0 % per, q = (x0 + 1) % per; H[y * size + x] += amp * ((g[a + p] * (1 - sx) + g[a + q] * sx) * (1 - sy) + (g[b + p] * (1 - sx) + g[b + q] * sx) * sy); } }
  }
  for (let i = 0; i < H.length; i++) H[i] /= tot; return H;
}
function skyDome(M, forEnv) {
  const C = (h) => new THREE.Color(h), u = { uSun: { value: sunDir(M) }, uSunC: { value: C(M.sun) }, uHor: { value: C(M.hor) }, uMid: { value: C(M.mid) }, uTop: { value: C(M.top) }, uCl: { value: C(M.cloud) }, uSh: { value: C(M.shade) }, uCover: { value: M.cover }, uN: { value: noiseTex() }, uDisc: { value: forEnv ? 0 : 1 } };
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u,
    vertexShader: forEnv ? 'varying vec3 d; void main(){d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}' : 'varying vec3 d; void main(){d=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 d; uniform vec3 uSun,uSunC,uHor,uMid,uTop,uCl,uSh; uniform float uCover,uDisc; uniform sampler2D uN;
float cl(vec2 p){ return texture2D(uN,p).r*.55+texture2D(uN,p*2.3+.37).r*.28+texture2D(uN,p*5.1+.71).r*.17; }
void main(){ vec3 v=normalize(d); float h=max(v.y,0.), s=max(dot(v,uSun),0.);
 vec3 c=mix(uHor,uMid,smoothstep(0.,.24,h)); c=mix(c,uTop,smoothstep(.12,.72,h));
 float low=1.-smoothstep(0.,.5,h); c+=uSunC*(pow(s,5.)*.34*low+pow(s,48.)*.55); c+=uSunC*smoothstep(.9994,.9998,s)*9.*uDisc;
 vec2 p=v.xz/(h+.13)*.085; float n=cl(p), n2=cl(p+uSun.xz*.012), k=smoothstep(uCover,uCover+.2,n)*smoothstep(.015,.13,h);
 float lit=clamp((n-n2)*5.+.52,0.,1.); vec3 cc=mix(uSh,uCl,lit); cc+=uSunC*pow(s,6.)*.55*(1.-k*.5); c=mix(c,cc,k*.88);
 if(v.y<0.) c=mix(uHor,uHor*vec3(.55,.45,.38),smoothstep(0.,-.25,v.y));
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` });
  const g = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 32), m); g.frustumCulled = false; g.renderOrder = -10; g.userData.noCast = true; return g;
}
// replaces the plain sky of a scene; the low sun of the light matches the one that is drawn
export function goldenHour(scene, renderer, moodId) {
  const M = MOODS[moodId] || MOODS.gold, col = new THREE.Color(M.fog);
  scene.userData.mood = M; scene.background = col; scene.fog.color.copy(col); scene.fog.density = 0.0021;
  scene.userData.sunDir = sunDir(M);
  scene.traverse((o) => { if (o.userData.sky || o.userData.cloud) o.visible = false; if (o.isHemisphereLight) { o.color.set(M.hemi[0]); o.groundColor.set(M.hemi[1]); o.intensity = M.hemi[2]; } if (o.isDirectionalLight) { o.color.set(M.sun); o.intensity = M.power; } });
  const es = new THREE.Scene(); es.add(skyDome(M, true)); const pm = new THREE.PMREMGenerator(renderer); const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; scene.environment = pm.fromScene(es, 0.02, 1, 900).texture; renderer.toneMapping = tm; pm.dispose();
  scene.environmentIntensity = M.env; scene.add(skyDome(M, false));
}

/* ---------- textures ---------- */
// colour(x, y) and height(x, y) sampled on a tile -> colour map with its normal map
function relief(S, height, colour, strength) {
  const H = new Float32Array(S * S), c = new Uint8ClampedArray(S * S * 4), n = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) H[y * S + x] = height(x, y);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, q = colour(x, y, H[i]), dx = (H[y * S + ((x + S - 1) % S)] - H[y * S + ((x + 1) % S)]) * strength, dy = (H[((y + 1) % S) * S + x] - H[((y + S - 1) % S) * S + x]) * strength, l = 1 / Math.hypot(dx, dy, 1);
    c[i * 4] = q[0]; c[i * 4 + 1] = q[1]; c[i * 4 + 2] = q[2]; c[i * 4 + 3] = 255; n[i * 4] = (dx * l * 0.5 + 0.5) * 255; n[i * 4 + 1] = (dy * l * 0.5 + 0.5) * 255; n[i * 4 + 2] = (l * 0.5 + 0.5) * 255; n[i * 4 + 3] = 255;
  }
  const mk = (d, srgb) => { const cv = document.createElement('canvas'); cv.width = cv.height = S; cv.getContext('2d').putImageData(new ImageData(d, S, S), 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 12; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: mk(c, true), normal: mk(n, false) };
}
const cache = {}; const once = (k, f) => (cache[k] ||= f());
// granite setts laid in rows across the road
export const cobble = () => once('cobble', () => {
  const S = 1024, rows = 20, cols = 13, r = rng(8), N = fbm(S, 5, 5, 16), tone = [], jx = [], cut = [];
  for (let j = 0; j < rows; j++) { const o = (j % 2) * 0.5 + r() * 0.2; cut[j] = o; tone[j] = []; jx[j] = []; for (let i = 0; i < cols; i++) { tone[j][i] = r(); jx[j][i] = (r() - 0.5) * 0.16; } }
  const cell = (x, y) => { const wy = y + (N[(y * S + x) | 0] - 0.5) * 16, fy = (((wy / S) * rows) % rows + rows) % rows, j = fy | 0, fx = ((((x + (N[((y + 99) % S) * S + x] - 0.5) * 14) / S) * cols - cut[j]) % cols + cols) % cols, i = fx | 0; const u = fx - i, v = fy - j, a = Math.min(u - Math.max(0, jx[j][i]), 1 - u) * (S / cols), b = Math.min(v, 1 - v) * (S / rows); return [j, i, a, b]; };
  const inside = (a, b) => { const q = 13, d = a < q && b < q ? q - Math.hypot(q - a, q - b) : Math.min(a, b); return Math.max(0, Math.min(1, (d - 1.5) / 11)); };
  return relief(S, (x, y) => { const [, , a, b] = cell(x, y), t = inside(a, b); return Math.sqrt(t) * 7 + N[y * S + x] * 3.5 * t; }, (x, y) => {
    const [j, i, a, b] = cell(x, y), t = inside(a, b), k = tone[j][i], n = N[y * S + x], g = (92 + k * 62 + (n - 0.5) * 60) * (0.32 + 0.68 * Math.min(1, t * 1.5)); return [g * 1.05, g * (0.95 + (k > 0.8 ? 0.02 : 0)), g * (0.83 + k * 0.08)]; }, 1.15);
});
// lime plaster worn down to the brick here and there; drawn light so that each house can tint it
const plaster = () => once('plaster', () => {
  const S = 512, N = fbm(S, 12, 6, 4), F = fbm(S, 77, 4, 32), brick = (x, y) => { const j = (y / 16) | 0, u = (x + (j % 2) * 16) % 32, v = y % 16; return Math.min(u, 32 - u, v, 16 - v) > 1.4 ? 1 : 0; }, bare = (x, y) => N[y * S + x] > 0.585 ? 1 : 0;
  return relief(S, (x, y) => (bare(x, y) ? brick(x, y) * 2.2 : 4.2) + F[y * S + x] * 3, (x, y) => { const n = N[y * S + x], f = F[y * S + x]; if (bare(x, y)) { const b = brick(x, y), g = 150 + f * 70; return b ? [g, g * 0.74, g * 0.62] : [150, 135, 120]; } const g = 196 + (n - 0.5) * 120 + (f - 0.5) * 34; return [g, g * 0.985, g * 0.95]; }, 0.9);
});
// red brick laid in rows, for the highland houses
const bricks = () => once('bricks', () => {
  const S = 512, F = fbm(S, 31, 5, 8), r = rng(4), tone = Array.from({ length: 32 * 17 }, () => r()), at = (x, y) => { const j = (y / 16) | 0, X = (x + (j % 2) * 16) % S, i = (X / 32) | 0, u = X % 32, v = y % 16; return [Math.min(u, 32 - u, v, 16 - v), tone[j * 16 + i]]; };
  return relief(S, (x, y) => Math.min(1, at(x, y)[0] / 2.6) * 3 + F[y * S + x] * 2, (x, y) => { const [d, t] = at(x, y), f = F[y * S + x], g = d > 1.3 ? 176 + t * 62 + (f - 0.5) * 60 : 168; return d > 1.3 ? [g, g * 0.93, g * 0.88] : [g, g * 0.95, g * 0.88]; }, 0.8);
});
const SIGNS = ['HOTEL', 'ÉPICERIE', 'HOTELY GASY', 'PHARMACIE', 'COIFFURE', 'BOULANGERIE', 'MOFO GASY', 'LIBRAIRIE', 'CAFÉ', 'TISSUS', 'PHOTO', 'RESTAURANT'];
const signTex = () => once('signs', () => canvasTex(512, 1024, (g, w, h) => { const B = ['#f1e4c8', '#2f5d57', '#a9382a', '#e8d9b4', '#27455c', '#f0c265'], K = ['#5a2a1c', '#f6ecd6', '#ffe9c4', '#1f5c3a', '#f3e6cc', '#5a2a1c']; SIGNS.forEach((s, i) => { const y = (i * h) / 12, H = h / 12; g.fillStyle = B[i % 6]; g.fillRect(0, y, w, H); g.strokeStyle = K[i % 6]; g.lineWidth = 5; g.strokeRect(9, y + 8, w - 18, H - 16); g.fillStyle = K[i % 6]; g.font = '700 50px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, w / 2, y + H / 2 + 3, w - 50); }); }));

/* ---------- templates ---------- */
const col = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
// a growing list of triangles with colours; one per kind of surface
class Bag {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; }
  // corners in order around the face; uv is a scale in metres or a rectangle [u0, v0, u1, v1]
  quad(a, b, c, d, k, uv = 0.25) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1, o = this.p.length / 3, w = Math.hypot(...e), h = Math.hypot(...f);
    for (const q of [a, b, c, d]) { this.p.push(...q); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(...k); }
    const [u0, v0, u1, v1] = Array.isArray(uv) ? uv : [a[0] * uv + a[2] * uv, a[1] * uv, a[0] * uv + a[2] * uv + w * uv, a[1] * uv + h * uv]; this.u.push(u0, v0, u1, v0, u1, v1, u0, v1); this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); return this;
  }
  tri(a, b, c, k, s = 0.25) { return this.quad(a, b, c, c, k, [a[0] * s, a[1] * s, b[0] * s, c[1] * s]); }
  // box centred on x and z, standing on y; faces that nobody sees can be left out
  box(w, h, d, x, y, z, k, skip = '') {
    const X = w / 2, Z = d / 2, a = x - X, b = x + X, c = z - Z, e = z + Z, t = y + h, q = (s, ...v) => skip.includes(s) || this.quad(...v, k);
    q('f', [a, y, e], [b, y, e], [b, t, e], [a, t, e]); q('b', [b, y, c], [a, y, c], [a, t, c], [b, t, c]); q('r', [b, y, e], [b, y, c], [b, t, c], [b, t, e]); q('l', [a, y, c], [a, y, e], [a, t, e], [a, t, c]); q('t', [a, t, e], [b, t, e], [b, t, c], [a, t, c]); q('u', [a, y, c], [b, y, c], [b, y, e], [a, y, e]); return this;
  }
  // a turned post: rings of [radius, height]
  turn(rings, x, z, k, n = 8) { for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < n; i++) { const A = (i / n) * 6.2832, B = ((i + 1) / n) * 6.2832, [r0, y0] = rings[j], [r1, y1] = rings[j + 1]; this.quad([x + Math.sin(A) * r0, y0, z + Math.cos(A) * r0], [x + Math.sin(B) * r0, y0, z + Math.cos(B) * r0], [x + Math.sin(B) * r1, y1, z + Math.cos(B) * r1], [x + Math.sin(A) * r1, y1, z + Math.cos(A) * r1], k); } return this; }
  geo(g) { g.traverse ? 0 : 0; const o = this.p.length / 3, a = g.attributes; for (let i = 0; i < a.position.count; i++) { this.p.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i)); this.n.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)); this.u.push(0, 0); this.c.push(...g.userData.col); } if (g.index) for (const i of g.index.array) this.i.push(o + i); else for (let i = 0; i < a.position.count; i++) this.i.push(o + i); return this; }
}
const LAYERS = ['wall', 'brick', 'wood', 'roof', 'glass', 'lit', 'sign', 'lamp'];
const parts = () => Object.fromEntries(LAYERS.map((l) => [l, new Bag()]));

const WOOD = { green: 0x4f6b52, blue: 0x3f6f8a, teal: 0x2f7f7a, brown: 0x6b4128, cream: 0xe9dcc0, dark: 0x2b1c14 };
// town house: front on z = 0 looking towards +z, depth towards -z, centred on x
function townHouse({ w = 7, floors = 2, d = 8, brick = false, shut = 'green', trim = WOOD.cream, balcony = 1, shop = false, sign = 0, hang = false, roof = 'gable', awning = null, seed = 1 }) {
  const P = parts(), r = rng(seed * 131 + 7), W = brick ? P.brick : P.wall, D = P.wood, one = [1, 1, 1], T = col(trim), S = col(WOOD[shut]), B = col(balcony > 1 ? WOOD[shut] : WOOD.brown), dk = col(WOOD.dark);
  const g0 = 3.4, fh = 3.05, H = g0 + (floors - 1) * fh, X = w / 2;
  W.quad([-X, 0, 0], [X, 0, 0], [X, H, 0], [-X, H, 0], one); W.quad([X, 0, 0], [X, 0, -d], [X, H, -d], [X, H, 0], one); W.quad([X, 0, -d], [-X, 0, -d], [-X, H, -d], [X, H, -d], one); W.quad([-X, 0, -d], [-X, 0, 0], [-X, H, 0], [-X, H, -d], one);
  D.box(w + 0.16, 0.55, d + 0.16, 0, 0, -d / 2, col(0x6f6258), 'u');
  for (let f = 1; f < floors; f++) D.box(w + 0.14, 0.2, 0.12, 0, g0 + (f - 1) * fh - 0.1, 0.03, T, 'b');
  for (const s of [-1, 1]) D.box(0.34, H - 0.55, 0.1, s * (X - 0.17), 0.55, 0.03, T, 'bu'); // corner stones
  const n = Math.max(2, Math.round(w / 2.35)), bw = w / n;
  const window_ = (x, y, z, ww, hh, open, back) => { const q = back ? -1 : 1, g = r() < 0.3 ? P.lit : P.glass, zz = z + 0.02 * q; back ? g.quad([x + ww / 2, y, zz], [x - ww / 2, y, zz], [x - ww / 2, y + hh, zz], [x + ww / 2, y + hh, zz], one, [0, 0, 1, 1]) : g.quad([x - ww / 2, y, zz], [x + ww / 2, y, zz], [x + ww / 2, y + hh, zz], [x - ww / 2, y + hh, zz], one, [0, 0, 1, 1]);
    const f = 0.11; D.box(f, hh, 0.12, x - ww / 2 - f / 2, y, z + 0.05 * q, T, 'bu'); D.box(f, hh, 0.12, x + ww / 2 + f / 2, y, z + 0.05 * q, T, 'bu'); D.box(ww + 0.34, 0.16, 0.16, x, y + hh, z + 0.06 * q, T, 'b'); D.box(ww + 0.4, 0.1, 0.26, x, y - 0.1, z + 0.1 * q, T, 'b'); D.box(0.05, hh, 0.05, x, y, z + 0.045 * q, T, 'btu'); D.box(ww, 0.05, 0.05, x, y + hh * 0.62, z + 0.045 * q, T, 'blr');
    if (open && !back) for (const s of [-1, 1]) { const sx = x + s * (ww / 2 + 0.34), sw = ww * 0.46; D.box(sw, hh + 0.04, 0.06, sx, y - 0.02, z + 0.06, S, 'b'); for (let k = 0; k < 6; k++) D.box(sw - 0.12, 0.06, 0.03, sx, y + 0.14 + k * ((hh - 0.2) / 6), z + 0.1, S.map((v) => v * 0.62), 'blr'); } };
  for (let f = 0; f < floors; f++) {
    const y = f ? g0 + (f - 1) * fh : 0;
    for (let i = 0; i < n; i++) {
      const x = -X + bw * (i + 0.5);
      if (!f && shop) continue;
      if (!f && i === (n >> 1)) { D.box(1.25, 2.5, 0.1, x, 0, 0.02, T, 'bu'); D.box(0.98, 2.3, 0.08, x, 0, 0.07, S, 'bu'); for (const yy of [0.25, 1.25]) D.box(0.7, 0.85, 0.04, x, yy, 0.12, S.map((v) => v * 0.6), 'b'); D.box(1.5, 0.16, 0.7, x, 0, 0.35, col(0x8c8175), 'u'); continue; }
      const door = f > 0 && balcony > 0 && f <= balcony && i === (n >> 1); window_(x, y + (door ? 0.12 : 0.95), 0, 0.98, door ? 2.2 : 1.5, true);
    }
    if (f) for (let i = 0; i < n; i += 2) window_(-X + bw * (i + 0.5), y + 0.95, -d, 0.95, 1.4, false, true);
  }
  // the sides show a window per floor
  for (let f = 1; f < floors; f++) for (const s of [-1, 1]) { const y = g0 + (f - 1) * fh + 0.95, z = -d / 2, x = s * (X + 0.02), a = s > 0 ? z + 0.5 : z - 0.5, b = s > 0 ? z - 0.5 : z + 0.5; P.glass.quad([x, y, a], [x, y, b], [x, y + 1.4, b], [x, y + 1.4, a], one, [0, 0, 1, 1]); D.box(0.12, 0.14, 1.3, s * (X + 0.05), y + 1.4, z, T); D.box(0.2, 0.1, 1.3, s * (X + 0.08), y - 0.1, z, T); for (const k of [-1, 1]) D.box(0.1, 1.4, 0.1, s * (X + 0.05), y, z + k * 0.55, T, 'tu'); }
  if (shop) { // open shop: warm inside, folding shutters, a painted board
    const sw = w * 0.62; P.lit.quad([-sw / 2, 0.2, 0.02], [sw / 2, 0.2, 0.02], [sw / 2, 2.55, 0.02], [-sw / 2, 2.55, 0.02], one, [0, 0, 1, 1]); D.box(sw + 0.3, 0.2, 0.24, 0, 2.55, 0.08, T, 'b'); D.box(sw + 0.2, 0.35, 0.3, 0, 0, 0.1, col(0x7c6f64), 'bu');
    for (let k = 0; k < 5; k++) { D.box(0.08, 2.35, 0.1, -sw / 2 + (k * sw) / 4, 0.2, 0.05, S, 'btu'); } for (let k = 0; k < 14; k++) { const c = [0xc23a2a, 0xe0a53a, 0x4c7a3a, 0xd8c7a4, 0x355f7a][Math.floor(r() * 5)]; D.box(0.24, 0.16 + r() * 0.3, 0.12, (r() - 0.5) * (sw - 0.5), 0.36 + Math.floor(r() * 3) * 0.72, 0.08, col(c), 'bu'); }
    for (const s of [-1, 1]) { const x = s * (sw / 2 + w * 0.09); D.box(w * 0.11, 2.35, 0.1, x, 0.2, 0.04, S, 'bu'); }
    const v = 1 - sign / 12, q = [0, v - 1 / 12, 1, v]; P.sign.quad([-sw * 0.36, 2.78, 0.12], [sw * 0.36, 2.78, 0.12], [sw * 0.36, 3.24, 0.12], [-sw * 0.36, 3.24, 0.12], one, q); D.box(sw * 0.74, 0.5, 0.08, 0, 2.76, 0.06, dk, 'bf');
  }
  if (hang && floors > 1) { // a board hung at right angles to the facade
    const v = 1 - sign / 12, q = [0, v - 1 / 12, 1, v], y = g0 + 0.9, x = X - 0.55; D.box(0.06, 0.06, 1.7, x, y + 0.62, 0.85, dk); for (const s of [-1, 1]) { const a = s > 0 ? 1.55 : 0.25, b = s > 0 ? 0.25 : 1.55; P.sign.quad([x + s * 0.04, y, a], [x + s * 0.04, y, b], [x + s * 0.04, y + 0.5, b], [x + s * 0.04, y + 0.5, a], one, q); } }
  if (awning != null) { const a = col(awning), b = col(0xf0e4cc), k = 9, aw = w * 0.74, y1 = 2.72, y0 = 2.16, z = 1.5; for (let i = 0; i < k; i++) { const x0 = -aw / 2 + (i * aw) / k, x1 = x0 + aw / k, c = i % 2 ? b : a; D.quad([x0, y0, z], [x1, y0, z], [x1, y1, 0.1], [x0, y1, 0.1], c); D.quad([x1, y0 - 0.02, z], [x0, y0 - 0.02, z], [x0, y1 - 0.02, 0.1], [x1, y1 - 0.02, 0.1], c.map((v) => v * 0.55)); D.quad([x0, y0 - 0.22, z], [x1, y0 - 0.22, z], [x1, y0, z], [x0, y0, z], c); } for (const s of [-1, 1]) D.box(0.05, y0, 0.05, s * aw * 0.48, 0, z - 0.05, dk, 'tu'); }
  for (let f = 1; f <= Math.min(balcony, floors - 1); f++) {
    const y = g0 + (f - 1) * fh, bwid = balcony > 1 || w < 7 ? w - 0.2 : w * 0.72, z = 1.25, k = Math.round(bwid / 0.27), post = B.map((v) => v * 0.9); D.box(bwid, 0.14, z, 0, y - 0.06, z / 2, post); D.box(bwid, 0.08, 0.1, 0, y + 0.98, z - 0.06, B); D.box(bwid, 0.06, 0.06, 0, y + 0.16, z - 0.06, B, 'b');
    for (let i = 0; i <= k; i++) D.box(0.045, 0.8, 0.045, -bwid / 2 + 0.03 + (i * (bwid - 0.06)) / k, y + 0.19, z - 0.06, B, 'tu');
    for (const s of [-1, 1]) { D.box(0.06, 0.08, z, s * (bwid / 2 - 0.03), y + 0.98, z / 2, B); for (let i = 1; i < 5; i++) D.box(0.045, 0.8, 0.045, s * (bwid / 2 - 0.03), y + 0.19, (i * z) / 5, B, 'tu'); D.box(0.1, 0.5, 0.7, s * (bwid / 2 - 0.4), y - 0.55, 0.35, post, 'b'); }
    if (balcony > 1) for (let i = 0; i <= n; i++) { const x = -bwid / 2 + 0.06 + (i * (bwid - 0.12)) / n; D.box(0.11, fh - 0.1, 0.11, x, y, z - 0.06, B, 'tu'); if (f === 1) D.box(0.13, g0 - 0.1, 0.13, x, 0, z - 0.06, B, 'tu'); }
  }
  const ov = balcony > 1 ? 1.5 : 0.65, R = P.roof, rh = Math.max(1.7, d * 0.36), oz = -d / 2;
  if (roof === 'gable') { // steep, ridge along the street
    const s = rh / (d / 2), yf = H - ov * s * 0.55, xo = X + 0.45; const top = H + rh, e = 0.55 * s * 0.55; R.quad([-xo, yf, ov], [xo, yf, ov], [xo, top, oz], [-xo, top, oz], one, 0.4); R.quad([xo, H - e, -d - 0.55], [-xo, H - e, -d - 0.55], [-xo, top, oz], [xo, top, oz], one, 0.4);
    for (const q of [-1, 1]) { const x = q * X; q > 0 ? W.tri([x, H, 0], [x, H, -d], [x, top - 0.05, oz], one) : W.tri([x, H, -d], [x, H, 0], [x, top - 0.05, oz], one); D.quad([q * xo, yf - 0.16, ov], [q * xo, top - 0.16, oz], [q * xo, top + 0.05, oz], [q * xo, yf + 0.05, ov], col(WOOD.brown)); D.quad([q * xo, top - 0.16, oz], [q * xo, H - e - 0.16, -d - 0.55], [q * xo, H - e + 0.05, -d - 0.55], [q * xo, top + 0.05, oz], col(WOOD.brown)); }
    D.box(xo * 2, 0.18, 0.08, 0, yf - 0.14, ov, col(WOOD.brown)); D.quad([xo, yf - 0.05, ov], [-xo, yf - 0.05, ov], [-xo, H - 0.05, 0], [xo, H - 0.05, 0], col(0x4a2f20)); D.box(xo * 2, 0.16, 0.3, 0, top - 0.06, oz, col(0x7d3826));
  } else if (roof === 'flat') { D.box(w + 0.3, 0.12, d + 0.3, 0, H - 0.06, oz, col(0xb9a58c)); return P;
  } else { // hipped
    const xo = X + 0.5, a = H - 0.2, top = H + rh * 0.9, k = Math.max(0.4, X - d / 2 + 0.3), zf = ov, zb = -d - 0.5; R.quad([-xo, a, zf], [xo, a, zf], [k, top, oz], [-k, top, oz], one, 0.4); R.quad([xo, a, zb], [-xo, a, zb], [-k, top, oz], [k, top, oz], one, 0.4); R.quad([xo, a, zf], [xo, a, zb], [k, top, oz], [k, top, oz], one, 0.4); R.quad([-xo, a, zb], [-xo, a, zf], [-k, top, oz], [-k, top, oz], one, 0.4); D.box(xo * 2, 0.16, zf - zb, 0, a - 0.15, (zf + zb) / 2, col(WOOD.brown), 't');
  }
  P.brick.box(0.7, 1.7, 0.7, X * 0.5, H + rh * 0.55, oz - d * 0.12, [0.72, 0.4, 0.3]); D.box(0.86, 0.14, 0.86, X * 0.5, H + rh * 0.55 + 1.7, oz - d * 0.12, col(0x9a8c7c)); for (const s of [-1, 1]) D.turn([[0.12, H + rh * 0.55 + 1.8], [0.1, H + rh * 0.55 + 2.15]], X * 0.5 + s * 0.17, oz - d * 0.12, col(0x9a4a34), 6);
  return P;
}
// far houses on the hills: the same silhouette with a tenth of the triangles
function farHouse(w, floors, d, brick) {
  const P = parts(), W = brick ? P.brick : P.wall, one = [1, 1, 1], H = floors * 3, X = w / 2, rh = d * 0.42, top = H + rh; for (const [a, b] of [[[-X, 0], [X, 0]], [[X, 0], [X, -d]], [[X, -d], [-X, -d]], [[-X, -d], [-X, 0]]]) W.quad([a[0], -4, a[1]], [b[0], -4, b[1]], [b[0], H, b[1]], [a[0], H, a[1]], one);
  W.tri([X, H, 0], [X, H, -d], [X, top, -d / 2], one); W.tri([-X, H, -d], [-X, H, 0], [-X, top, -d / 2], one); P.roof.quad([-X - 0.4, H - 0.3, 0.5], [X + 0.4, H - 0.3, 0.5], [X + 0.4, top, -d / 2], [-X - 0.4, top, -d / 2], one, 0.4); P.roof.quad([X + 0.4, H - 0.3, -d - 0.5], [-X - 0.4, H - 0.3, -d - 0.5], [-X - 0.4, top, -d / 2], [X + 0.4, top, -d / 2], one, 0.4);
  const n = Math.round(w / 2.4), r = rng(w * 91 + floors); for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) { const x = -X + (w / n) * (i + 0.5), y = f * 3 + 1; for (const z of [0.04, -d - 0.04]) { const g = r() < 0.35 ? P.lit : P.glass, s = z > 0 ? 1 : -1; g.quad([x - 0.45 * s, y, z], [x + 0.45 * s, y, z], [x + 0.45 * s, y + 1.35, z], [x - 0.45 * s, y + 1.35, z], one, [0, 0, 1, 1]); } } return P;
}
// iron lantern on a fluted post; the light side looks towards +z
function lantern() {
  const P = parts(), k = col(0x1d1b1a), D = P.wood; D.turn([[0.26, 0], [0.26, 0.18], [0.17, 0.3], [0.14, 0.9], [0.17, 0.98], [0.075, 1.15], [0.06, 3.7], [0.11, 3.78], [0.05, 3.9], [0.05, 4.15]], 0, 0, k, 10);
  for (const s of [-1, 1]) { D.box(0.6, 0.05, 0.05, s * 0.3, 3.95, 0, k); D.turn([[0.05, 3.98], [0.13, 4.05]], s * 0.6, 0, k, 6); P.lamp.turn([[0.12, 4.05], [0.2, 4.5], [0.05, 4.52]], s * 0.6, 0, [1, 1, 1], 6); D.turn([[0.25, 4.5], [0.09, 4.68], [0.03, 4.84]], s * 0.6, 0, k, 6); for (let q = 0; q < 6; q++) { const a = (q / 6) * 6.283; D.quad([s * 0.6 + Math.sin(a) * 0.125, 4.05, Math.cos(a) * 0.125], [s * 0.6 + Math.sin(a + 0.12) * 0.125, 4.05, Math.cos(a + 0.12) * 0.125], [s * 0.6 + Math.sin(a + 0.12) * 0.21, 4.5, Math.cos(a + 0.12) * 0.21], [s * 0.6 + Math.sin(a) * 0.21, 4.5, Math.cos(a) * 0.21], k); } } return P;
}
// iron street barrier, a cross in each frame
function barrier(L = 2.3) {
  const P = parts(), k = col(0x201d1c), D = P.wood, X = L / 2; for (const s of [-1, 1]) { D.turn([[0.055, 0], [0.055, 1.02], [0.085, 1.05], [0.07, 1.14], [0.01, 1.18]], s * X, 0, k, 7); } D.box(L, 0.055, 0.05, 0, 0.94, 0, k); D.box(L, 0.05, 0.05, 0, 0.2, 0, k); const bar = (x0, x1) => { const t = 0.03; D.quad([x0 - t, 0.22, 0.025], [x0 + t, 0.22, 0.025], [x1 + t, 0.94, 0.025], [x1 - t, 0.94, 0.025], k); D.quad([x0 + t, 0.22, -0.025], [x0 - t, 0.22, -0.025], [x1 - t, 0.94, -0.025], [x1 + t, 0.94, -0.025], k); }; bar(-X, 0); bar(0, -X); bar(0, X); bar(X, 0); D.box(0.05, 0.75, 0.05, 0, 0.2, 0, k); return P;
}
// market stall with crates of fruit under a striped awning
function stall(a, seed) {
  const P = parts(), D = P.wood, r = rng(seed), A = col(a), b = col(0xefe2c8), w = 3.2, wd = col(0x7a5233); for (const x of [-1, 1]) for (const z of [0.1, -1.7]) D.box(0.07, z > 0 ? 2.1 : 2.5, 0.07, x * w * 0.47, 0, z, wd, 'tu');
  for (let i = 0; i < 8; i++) { const x0 = -w * 0.55 + (i * w * 1.1) / 8, x1 = x0 + (w * 1.1) / 8, c = i % 2 ? b : A; D.quad([x0, 2.02, 0.75], [x1, 2.02, 0.75], [x1, 2.62, -1.8], [x0, 2.62, -1.8], c); D.quad([x1, 2.0, 0.75], [x0, 2.0, 0.75], [x0, 2.6, -1.8], [x1, 2.6, -1.8], c.map((v) => v * 0.5)); D.quad([x0, 1.82, 0.76], [x1, 1.82, 0.76], [x1, 2.02, 0.75], [x0, 2.02, 0.75], c); }
  const F = [0xc8321f, 0xe8a020, 0x5b8f2e, 0xd9582a, 0x8fa83a, 0xb5532e]; for (let k = 0; k < 3; k++) for (let i = 0; i < 4; i++) { const x = -w * 0.38 + i * w * 0.25, y = 0.35 + k * 0.34, z = 0.35 - k * 0.55; D.box(0.72, 0.2, 0.5, x, y, z, wd.map((v) => v * (0.8 + r() * 0.5))); const c = col(F[Math.floor(r() * 6)]); for (let q = 0; q < 9; q++) D.turn([[0.07, 0], [0.105, 0.09], [0.03, 0.17]].map(([a2, b2]) => [a2, y + 0.16 + b2]), x - 0.26 + (q % 3) * 0.26, z - 0.16 + Math.floor(q / 3) * 0.16, c.map((v) => v * (0.75 + r() * 0.4)), 5); }
  D.box(w * 0.96, 0.35, 1.6, 0, 0, -0.35, wd.map((v) => v * 0.6), 'u'); return P;
}
// washing on a line
function washing(seed) { const P = parts(), D = P.wood, r = rng(seed), C = [0xe9e2d2, 0xc9402f, 0x3f7fa6, 0xe0a93e, 0xd8d0c0, 0x4f8a6a]; D.box(5, 0.02, 0.02, 0, 0, 0, col(0x222222)); for (let x = -2.2; x < 2.2; ) { const w = 0.4 + r() * 0.45, h = 0.5 + r() * 0.5, c = col(C[Math.floor(r() * 6)]); D.quad([x, -h, 0.05], [x + w, -h, -0.03], [x + w, 0, 0], [x, 0, 0], c); D.quad([x + w, -h, -0.04], [x, -h, 0.04], [x, 0, -0.01], [x + w, 0, -0.01], c.map((v) => v * 0.7)); x += w + 0.08 + r() * 0.2; } return P; }
// red earth wall with a coping, as around the old highland villages
function earthWall() { const P = parts(); P.wall.box(6.1, 1.15, 0.5, 0, 0, 0, [0.86, 0.45, 0.3], 'u'); P.wood.box(6.1, 0.14, 0.74, 0, 1.15, 0, col(0x8a4a33), 'u'); return P; }
function pole() { const P = parts(), k = col(0x4a3a2e); P.wood.turn([[0.16, 0], [0.11, 8.6]], 0, 0, k, 8); P.wood.box(2.2, 0.14, 0.12, 0, 8, 0, k); P.wood.box(1.6, 0.12, 0.1, 0, 7.3, 0, k); for (const x of [-1, -0.45, 0.45, 1]) P.wood.turn([[0.05, 8.14], [0.06, 8.3]], x, 0, col(0xb9c4c0), 6); return P; }
function palm(seed) {
  const P = parts(), r = rng(seed * 17), h = 6.5 + r() * 3, lean = 0.5 + r(), k = col(0x9a8168), D = P.wood, at = (t) => [lean * t * t, h * t, 0], n = 9;
  for (let j = 0; j < n; j++) for (let i = 0; i < 7; i++) { const A = (i / 7) * 6.2832, B = ((i + 1) / 7) * 6.2832, a = at(j / n), b = at((j + 1) / n), r0 = 0.24 - 0.012 * j, r1 = r0 * 0.86, c = k.map((v) => v * (j % 2 ? 0.9 : 1)); D.quad([a[0] + Math.sin(A) * r0, a[1], Math.cos(A) * r0], [a[0] + Math.sin(B) * r0, a[1], Math.cos(B) * r0], [b[0] + Math.sin(B) * r1, b[1], Math.cos(B) * r1], [b[0] + Math.sin(A) * r1, b[1], Math.cos(A) * r1], c); }
  const T = at(1), fr = 15; for (let f = 0; f < fr; f++) { const a = (f / fr) * 6.283 + r() * 0.3, up = 0.25 + r() * 0.75, L = 2.6 + r() * 0.7, seg = 7, cx = Math.cos(a), cz = Math.sin(a), g = col([0x6f8a35, 0x5c7a2e, 0x86963d][f % 3]), pt = (t) => { const x = L * t * (1 - 0.12 * t), y = up * 1.6 * t - 2.3 * t * t; return [T[0] + cx * x, T[1] + y, cz * x]; };
    // leaflets on both sides of a drooping rib
    for (let s = 0; s < seg; s++) { const p = pt(s / seg), q = pt((s + 1) / seg), wd = 0.52 * Math.sin(Math.PI * Math.min(1, (s + 0.9) / seg)) + 0.05, wn = 0.52 * Math.sin(Math.PI * Math.min(1, (s + 1.9) / seg)) + 0.02; for (const e of [-1, 1]) { const o = [-cz * e, 0, cx * e], c = g.map((v) => v * (e > 0 ? 1 : 0.82)); const a1 = [p[0] + o[0] * wd, p[1] - wd * 0.45, p[2] + o[2] * wd], b1 = [q[0] + o[0] * wn, q[1] - wn * 0.45, q[2] + o[2] * wn]; e > 0 ? D.quad(p, a1, b1, q, c) : D.quad(a1, p, q, b1, c); e > 0 ? D.quad(a1, p, q, b1, c.map((v) => v * 0.7)) : D.quad(p, a1, b1, q, c.map((v) => v * 0.7)); } } }
  for (let i = 0; i < 5; i++) D.turn([[0.06, T[1] - 0.45], [0.13, T[1] - 0.3], [0.04, T[1] - 0.14]], T[0] + Math.cos(i * 1.3) * 0.2, Math.sin(i * 1.3) * 0.2, col(0x7a5a2c), 6); return P;
}
// palace on the hilltop: a central pavilion, two towers and long wings, windows lit
function palace() {
  const P = parts(), W = P.wall, D = P.wood, one = [1, 1, 1], st = [0.93, 0.8, 0.66]; const block = (x, z, w, h, d, floors, hip) => { W.box(w, h + 6, d, x, -6, z, st, 'tu'); D.box(w + 0.7, 0.5, d + 0.7, x, h, z, col(0xcdb491)); const n = Math.round(w / 3); for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const xx = x - w / 2 + (w / n) * (i + 0.5), y = 1 + f * (h / floors), hh = (h / floors) * 0.62, zz = z + s * (d / 2 + 0.06); P.lit.quad([xx - 0.6 * s, y, zz], [xx + 0.6 * s, y, zz], [xx + 0.6 * s, y + hh, zz], [xx - 0.6 * s, y + hh, zz], one, [0, 0, 1, 1]); D.box(1.6, 0.25, 0.3, xx, y + hh, zz, col(0xcdb491)); }
    const X = w / 2 + 0.6, Z = d / 2 + 0.6, y = h + 0.5, t = y + hip, k = Math.max(0.2, X - Z), R = P.roof; R.quad([x - X, y, z + Z], [x + X, y, z + Z], [x + k, t, z], [x - k, t, z], one, 0.3); R.quad([x + X, y, z - Z], [x - X, y, z - Z], [x - k, t, z], [x + k, t, z], one, 0.3); R.quad([x + X, y, z + Z], [x + X, y, z - Z], [x + k, t, z], [x + k, t, z], one, 0.3); R.quad([x - X, y, z - Z], [x - X, y, z + Z], [x - k, t, z], [x - k, t, z], one, 0.3); };
  block(0, 0, 16, 14, 14, 3, 7); block(-22, 0, 28, 9, 11, 2, 4); block(22, 0, 28, 9, 11, 2, 4); block(-38, 0, 9, 16, 12, 4, 7); block(38, 0, 9, 16, 12, 4, 7); W.turn([[4, 21], [4, 25]], 0, 0, st, 12); P.roof.turn([[4.5, 25], [3.6, 28], [1.6, 30], [0.2, 31.5]], 0, 0, one, 12); return P;
}

/* ---------- a town, merged by area ---------- */
let mats = null;
function materials(M) {
  const P = plaster(), B = bricks(), S = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o }); const roof = tex.tiles();
  mats = { wall: S({ map: P.map, normalMap: P.normal, roughness: 0.92 }), brick: S({ map: B.map, normalMap: B.normal, roughness: 0.9 }), wood: S({ roughness: 0.72 }), roof: S({ map: roof, roughness: 0.85 }),
    glass: S({ color: 0x2a3338, metalness: 0.75, roughness: 0.12 }), lit: S({ color: 0x3a2a1c, emissive: 0xffa748, emissiveIntensity: M.lamp * 0.55, map: litTex(), emissiveMap: litTex(), roughness: 0.4 }), sign: S({ map: signTex(), roughness: 0.6 }), lamp: S({ color: 0xffe9c8, emissive: 0xffc06a, emissiveIntensity: 1.2 + M.lamp * 1.6 }) };
  mats.wood.side = THREE.DoubleSide; return mats;
}
// a lit room seen through a window: lamp glow, curtains
const litTex = () => once('lit', () => canvasTex(64, 96, (g, w, h) => { g.fillStyle = '#c98a48'; g.fillRect(0, 0, w, h); const q = g.createRadialGradient(w / 2, h * 0.3, 2, w / 2, h * 0.35, 58); q.addColorStop(0, '#fff0c8'); q.addColorStop(0.5, '#e09a4c'); q.addColorStop(1, '#6e3a1c'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(120,60,30,.45)'; g.fillRect(0, 0, 13, h); g.fillRect(w - 13, 0, 13, h); g.fillStyle = 'rgba(40,20,10,.5)'; g.fillRect(0, h - 16, w, 16); }));
export class Town {
  constructor(mood, cell = 95) { this.cells = new Map(); this.cell = cell; this.M = MOODS[mood] || MOODS.gold; }
  add(P, x, y, z, ry = 0, o = {}) { const k = `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`; if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push({ P, x, y, z, c: Math.cos(ry), s: Math.sin(ry), k: o.scale || 1, wall: o.wall || null, roof: o.roof || null }); }
  flush(scene) {
    const M = materials(this.M), G = new THREE.Group();
    for (const list of this.cells.values()) for (const l of LAYERS) {
      let nv = 0, ni = 0; for (const e of list) { nv += e.P[l].p.length / 3; ni += e.P[l].i.length; } if (!ni) continue;
      const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), c = new Float32Array(nv * 3), u = new Float32Array(nv * 2), idx = new Uint32Array(ni); let v = 0, q = 0;
      for (const e of list) { const b = e.P[l], t = l === 'wall' || l === 'brick' ? e.wall : l === 'roof' ? e.roof : null, m = b.p.length / 3; for (let i = 0; i < m; i++) { const a = i * 3, d = (v + i) * 3, X = b.p[a] * e.k, Y = b.p[a + 1] * e.k, Z = b.p[a + 2] * e.k; p[d] = e.x + X * e.c + Z * e.s; p[d + 1] = e.y + Y; p[d + 2] = e.z - X * e.s + Z * e.c; n[d] = b.n[a] * e.c + b.n[a + 2] * e.s; n[d + 1] = b.n[a + 1]; n[d + 2] = -b.n[a] * e.s + b.n[a + 2] * e.c; c[d] = b.c[a] * (t ? t[0] : 1); c[d + 1] = b.c[a + 1] * (t ? t[1] : 1); c[d + 2] = b.c[a + 2] * (t ? t[2] : 1); } u.set(b.u, v * 2); for (let i = 0; i < b.i.length; i++) idx[q++] = b.i[i] + v; v += m; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); const mesh = new THREE.Mesh(g, M[l]); if (l === 'glass' || l === 'lit' || l === 'sign') mesh.userData.noCast = true; G.add(mesh);
    }
    this.cells.clear(); G.userData.keep = true; for (const m of G.children) distant(m); scene.add(G); return G;
  }
}
const kit = {}; const K = (k, f) => (kit[k] ||= f());
const HOUSES = [
  { w: 7, floors: 2, shut: 'green', balcony: 1, shop: true, sign: 1, awning: 0xb5432f }, { w: 8.5, floors: 3, shut: 'blue', balcony: 1, shop: true, sign: 0, hang: true, roof: 'hip' }, { w: 6.4, floors: 2, brick: true, shut: 'green', balcony: 2 }, { w: 7.4, floors: 3, brick: true, shut: 'teal', balcony: 2, shop: true, sign: 5 },
  { w: 9.5, floors: 2, shut: 'brown', balcony: 1, shop: true, sign: 3, awning: 0x3f6f6a, roof: 'hip' }, { w: 6, floors: 3, shut: 'teal', balcony: 0, shop: true, sign: 8, hang: true }, { w: 7, floors: 3, brick: true, shut: 'brown', balcony: 1, shop: true, sign: 6, awning: 0xd09a34 }, { w: 8, floors: 2, brick: true, shut: 'blue', balcony: 2 },
  { w: 6.6, floors: 2, shut: 'blue', balcony: 0, shop: true, sign: 9, awning: 0x345e7c }, { w: 7.8, floors: 4, shut: 'green', balcony: 1, shop: true, sign: 11, hang: true, roof: 'hip' },
];
const house = (i) => K('h' + i, () => townHouse({ ...HOUSES[i], seed: i + 3 }));
const far = (i) => K('f' + i, () => farHouse(5 + (i % 3) * 1.4, 1 + (i % 3), 5 + (i % 2) * 1.5, i % 2 === 0));
const LIME = [0xe3b27c, 0xf0dcb2, 0xd99670, 0xe9c79c, 0xb3bba4, 0xe2a578, 0xf5e6c6, 0xcf8468].map(col), CLAY = [0xcb6d50, 0xc06248, 0xd67d5a, 0xb75f4c, 0xd48a68].map(col), TILES = [0xdb8a6a, 0xc87a5e, 0xe39c7a, 0xb8705a].map(col);
const pick = (r, l) => l[Math.floor(r() * l.length)];
export const hues = (r, i, red) => ({ wall: HOUSES[i].brick ? pick(r, CLAY) : red ? pick(r, [...CLAY, LIME[0], LIME[2], LIME[5]]) : pick(r, LIME), roof: pick(r, TILES) });
export const stallT = (i) => K('s' + (i % 4), () => stall([0xb5432f, 0x2f7f7a, 0xd09a34, 0x4c7a3a][i % 4], i + 5));
export const palmT = (i) => K('p' + (i % 4), () => palm(i % 4 + 1)); export const lanternT = () => K('l', lantern); export const barrierT = () => K('b', () => barrier()); export { house as houseT, far as farT };
export const HOUSE_COUNT = HOUSES.length; export const houseWidth = (i) => HOUSES[i].w;

// a single town house for the other games, sized to the box the caller asked for
const geoms = {}, tints = {}; let count = 0;
function oneHouse(w, h, d, flat) {
  const M = mats || materials(MOODS.gold), n = Math.max(2, Math.min(4, Math.round(h / 3.1))), fit = HOUSES.map((H, i) => i).filter((i) => Math.abs(HOUSES[i].floors - n) <= (n === 4 ? 1 : 0)), i = fit[count++ % fit.length], H = HOUSES[i], P = flat ? K('flat' + i, () => townHouse({ ...H, roof: 'flat', seed: i + 3 })) : house(i), r = rng(count * 7), c = hues(r, i, false), G = new THREE.Group(), fl = 3.4 + (H.floors - 1) * 3.05;
  for (const l of LAYERS) { if (!P[l].i.length) continue; const k = l + i + (flat ? 'f' : ''); if (!geoms[k]) { const g = (geoms[k] = new THREE.BufferGeometry()), b = P[l]; g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setIndex(b.i); }
    const t = l === 'wall' || l === 'brick' ? c.wall : l === 'roof' ? c.roof : null; let m = M[l]; if (t) { const q = l + t.join(); if (!tints[q]) { tints[q] = M[l].clone(); tints[q].color.setRGB(...t); } m = tints[q]; } const o = new THREE.Mesh(geoms[k], m); if (l === 'glass' || l === 'lit' || l === 'sign') o.userData.noCast = true; o.position.z = d / 2; o.scale.set(w / H.w, h / fl, d / 8); G.add(o); }
  return G;
}

/* ---------- ground surfaces ---------- */
export function paveMaterial() {
  const T = cobble(), map = T.map.clone(), nm = T.normal.clone(); map.repeat.set(2, 2); nm.repeat.set(2, 2); map.needsUpdate = nm.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ map, normalMap: nm, roughness: 0.72, color: 0xffffff }); m.normalScale.setScalar(1.25);
  m.onBeforeCompile = (s) => { s.uniforms.uN = { value: noiseTex() }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vR;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvR=uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vR; uniform sampler2D uN; float wet=0.;')
    .replace('#include <map_fragment>', `#include <map_fragment>
{ float a=texture2D(uN,vR*vec2(.21,.09)).r,b=texture2D(uN,vR*vec2(.9,.4)+.3).r,t=abs(vR.x-1.); diffuseColor.rgb*=.66+.62*a; diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.16,.92,.74),smoothstep(.45,.75,b)*.7);
 float lane=exp(-pow((t-.36)/.13,2.))*(.4+.6*a); diffuseColor.rgb*=1.-.26*lane; wet=lane; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.3,.17,.1),smoothstep(.86,1.04,t+(b-.5)*.2)*.45); }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor-.2*wet,.3,1.);'); };
  m.customProgramCacheKey = () => 'pave'; return m;
}
// a strip that follows the road between two offsets; h lifts it above the ground
export function ribbon(P, N, Y, from, to, lift, uvLen, mat, close = true) {
  const n = P.length, pos = [], uv = [], idx = []; let l = 0; for (let i = 0; i <= n; i++) { const k = i % n, p = P[k], q = N[k], w = to - from; if (i) l += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z); for (const [d, u] of [[from, 0], [to, w]]) { pos.push(p.x + q.x * d, Y[k] + lift, p.z + q.z * d); uv.push(u / uvLen, l / uvLen); } if (i) { const a = (i - 1) * 2; to > from ? idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) : idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.userData.noCast = true; return m;
}
// soft pools of light under the lamps, drawn over the ground
export function lightPools(list, power, size = 9) {
  const t = once('pool', () => canvasTex(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 2, 64, 64, 64); q.addColorStop(0, 'rgba(255,190,110,1)'); q.addColorStop(0.35, 'rgba(255,160,80,.42)'); q.addColorStop(1, 'rgba(255,140,60,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }));
  const G = new THREE.Group(), f = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.17 * power, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3 }), list.length * 1), m = new THREE.Matrix4(); list.forEach(([x, y, z], i) => f.setMatrixAt(i, m.makeScale(size, 1, size).setPosition(x, y + 0.2, z))); f.frustumCulled = false; f.userData.noCast = true; G.add(f);
  // halo around each lantern
  const pg = new THREE.BufferGeometry(), a = []; list.forEach(([x, y, z]) => a.push(x, y + 4.3, z)); pg.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); const h = new THREE.Points(pg, new THREE.PointsMaterial({ map: t, size: 2.6 + power * 0.7, transparent: true, opacity: Math.min(0.95, 0.35 + power * 0.18), blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); h.frustumCulled = false; h.userData.noCast = true; G.add(h); return G;
}
export function petals(list, color) { const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), f = new THREE.InstancedMesh(new THREE.CircleGeometry(0.075, 5).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide }), list.length), v = new THREE.Vector3(), s = new THREE.Vector3(); list.forEach(([x, y, z, a], i) => { q.setFromEuler(e.set(a * 0.02, a, a * 0.03)); f.setMatrixAt(i, m.compose(v.set(x, y, z), q, s.set(1, 1, 0.7))); }); f.userData.noCast = true; return f; }
// the ring of hills on the horizon, with their houses, trees and, for some, a lit palace on top
export function hills(scene, town, cx, cz, R, seed, o = {}) {
  const r = rng(seed), A = 180, Q = 16, w = 230, hN = fbm(256, seed + 3, 4, 4), nz = (a, t) => hN[(Math.floor((((a / 6.2832) % 1 + 1) % 1) * 255.99)) + 256 * Math.floor(t * 180)], face = o.face ?? Math.PI * 1.25;
  const hAt = (a, t) => { const near = Math.exp(-Math.pow(Math.atan2(Math.sin(a - face), Math.cos(a - face)) / 0.5, 2)), top = (o.open ? 12 : 20) + 46 * Math.max(0, nzs(a) - 0.35) + near * (o.palace ? 34 : 14); let s = Math.sin(Math.min(1, t * 1.25) * 1.5708); return (s * s * top + (nz(a, t) - 0.5) * 9 * t) * (o.sea && Math.cos(a - o.sea) > -0.25 ? Math.max(0, 1 - (Math.cos(a - o.sea) + 0.25) * 4) : 1) - 1.2; };
  const nzs = (a) => { const x = (((a / 6.2832) % 1 + 1) % 1) * 256, i = Math.floor(x), f = x - i; return hN[i % 256 + 256 * 7] * (1 - f) + hN[(i + 1) % 256 + 256 * 7] * f; };
  const pos = [], uv = [], idx = [], cl = [], c0 = new THREE.Color(0xd9dc9a), c1 = new THREE.Color(0xf0b184), c = new THREE.Color(); for (let i = 0; i <= A; i++) for (let j = 0; j <= Q; j++) { const a = (i % A) / A * 6.2832, t = j / Q, q = R + t * w, x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q; pos.push(x, hAt(a, t), z); uv.push(x / 14, z / 14); c.copy(c0).lerp(c1, Math.max(0, Math.min(1, (nz(a, t) - 0.38) * 4))); cl.push(c.r, c.g, c.b); if (i < A && j < Q) { const k = i * (Q + 1) + j; idx.push(k, k + Q + 1, k + 1, k + 1, k + Q + 1, k + Q + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(idx); g.computeVertexNormals(); const nr = g.attributes.normal; for (let k = 0; k < nr.count; k++) if (nr.getY(k) < 0) nr.setXYZ(k, -nr.getX(k), -nr.getY(k), -nr.getZ(k)); const map = tex.grass(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, vertexColors: true, color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide })); m.userData.noCast = true; scene.add(m);
  const n = (o.count || 420) * (MOBILE ? 0.5 : 1), trees = []; for (let i = 0; i < n; i++) { const a = r() < 0.55 ? face + (r() + r() - 1) * 0.75 : r() * 6.2832, t = 0.04 + r() * 0.72, q = R + t * w, h = hAt(a, t), x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q; if (h < 1.5) continue; town.add(far(i % 6), x, h, z, Math.atan2(-Math.cos(a), -Math.sin(a)) + (r() - 0.5) * 0.7, { scale: 1 + r() * 0.5, wall: pick(r, [...CLAY, ...CLAY, ...LIME]), roof: pick(r, TILES) }); if (i % 3 === 0) trees.push([x + 6, h - 0.5, z + 4, 1.1 + r() * 0.9, r() < (o.violet || 0), false]); }
  if (o.palace) { const q = R + w * 0.76; town.add(K('palace', palace), cx + Math.cos(face) * q, hAt(face, 0.76) - 1, cz + Math.sin(face) * q, Math.atan2(-Math.cos(face), -Math.sin(face)), { roof: col(0x5a4038), scale: 1.15 }); }
  return trees;
}

// open sea: turquoise near the shore (z = shore), deeper further out, foam at the edge
export function seaMaterial(shore = 0) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0.05 });
  m.onBeforeCompile = (s) => { s.uniforms.uN = { value: noiseTex() }; s.uniforms.uT = wind; s.uniforms.uShore = { value: shore }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D uN; uniform float uT,uShore;\nfloat wv(vec2 p){ return texture2D(uN,p*vec2(.05,.11)+vec2(uT*.011,uT*.02)).r+texture2D(uN,p*vec2(.13,.29)-vec2(uT*.02,uT*.013)).r*.55; }')
      .replace('#include <map_fragment>', `#include <map_fragment>
{ float d=uShore-vW.z, n=texture2D(uN,vW.xz*.02).r; vec3 c=mix(vec3(.17,.42,.36),vec3(.055,.24,.25),smoothstep(0.,55.,d)); c=mix(c,vec3(.05,.17,.2),smoothstep(60.,320.,d)); c*=.85+.4*n;
  float e=d+(texture2D(uN,vec2(vW.x*.03,uT*.02)).r-.5)*7.+sin(uT*.7)*1.1; float f=smoothstep(1.6,.2,abs(e-1.4))+.6*smoothstep(.7,.1,abs(e-6.5)); c=mix(c,vec3(.86,.82,.74),clamp(f*smoothstep(.36,.62,texture2D(uN,vW.xz*.21+uT*.01).r+.12),0.,1.)); diffuseColor.rgb=c; }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
{ float e=.35, h=wv(vW.xz), k=1.1/(1.+length(vViewPosition)*.012); vec3 N=normalize(vec3((h-wv(vW.xz+vec2(e,0.)))*k,1.,(h-wv(vW.xz+vec2(0.,e)))*k)); normal=normalize((viewMatrix*vec4(N,0.)).xyz); }`); };
  m.customProgramCacheKey = () => 'sea' + shore; return m;
}
// outrigger canoe with its mast
export function pirogue(i) {
  const G = new THREE.Group(), hull = new THREE.MeshStandardMaterial({ color: [0x5b3a28, 0x3f5f6b, 0x8a4a30, 0xd8c9a8][i % 4], roughness: 0.8 }), wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3e, roughness: 0.85 }), put = (g, m, x, y, z) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); G.add(q); return q; };
  const s = new THREE.Shape(); s.moveTo(-3.6, 0.95); s.quadraticCurveTo(-2.9, 0.1, -1.6, 0); s.lineTo(1.6, 0); s.quadraticCurveTo(2.9, 0.1, 3.7, 1.05); s.lineTo(3.3, 0.78); s.lineTo(-3.2, 0.72); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.1, bevelSegments: 3 }); g.translate(0, 0, -0.25); put(g, hull, 0, 0, 0);
  put(new THREE.CylinderGeometry(0.1, 0.1, 4.4, 8).rotateZ(Math.PI / 2), wood, 0, 0.2, 2.1); for (const x of [-1.2, 1.2]) put(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6).rotateX(Math.PI / 2), wood, x, 0.72, 1.1); put(new THREE.CylinderGeometry(0.05, 0.07, 4.2, 8), wood, 0.5, 2.6, 0); put(new THREE.CylinderGeometry(0.035, 0.035, 3.2, 6).rotateZ(1.2), wood, 0.2, 2.9, 0.08); return G;
}
export const sandTex = () => once('sand', () => { const S = 512, N = fbm(S, 23, 6, 4), F = fbm(S, 52, 3, 90); return relief(S, (x, y) => N[y * S + x] * 9 + F[y * S + x] * 3, (x, y) => { const g = 214 + (N[y * S + x] - 0.5) * 110 + (F[y * S + x] - 0.5) * 60; return [g, g * 0.8, g * 0.56]; }, 0.9); });
export const concrete = () => once('concrete', () => { const S = 512, N = fbm(S, 61, 6, 4), F = fbm(S, 19, 3, 64), holes = fbm(S, 90, 3, 24); return relief(S, (x, y) => N[y * S + x] * 7 + F[y * S + x] * 2 - (holes[y * S + x] > 0.7 ? 2.5 : 0), (x, y) => { const g = 168 + (N[y * S + x] - 0.5) * 170 + (F[y * S + x] - 0.5) * 30; return [g, g * 0.965, g * 0.91]; }, 0.8); });

/* ---------- the other games ---------- */
// platforms: painted masonry instead of plain colours
export const blockMaterials = () => { const P = plaster(), B = bricks(); return [[P, 0xe9a55e], [B, 0xd07a56], [P, 0x7fae9f], [P, 0xf0d6a4], [B, 0xc46a50]].map(([T, c]) => new THREE.MeshStandardMaterial({ map: T.map, normalMap: T.normal, color: c, roughness: 0.85 })); };
// the valley under the platform race: a red town between two ranges of hills
export function dressValley(scene, len, y0) {
  const r = rng(808), G = new THREE.Group(), town = new Town('clear', 130), trees = []; G.position.y = y0; scene.add(G);
  const map = tex.grass(); map.repeat.set(190, 110); const g = new THREE.Mesh(new THREE.PlaneGeometry(1300, 760).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, color: 0xf6e2b8, roughness: 0.95 })); g.position.x = len / 2; g.userData.noCast = true; G.add(g);
  const street = paveMaterial(), P = [], N = [], Y = []; for (let i = 0; i < 300; i++) { const x = -90 + i * ((len + 200) / 300); P.push(new THREE.Vector3(x, 0, 30 + Math.sin(x * 0.018) * 14)); } for (let i = 0; i < 300; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(299, i + 1)], t = b.clone().sub(a).normalize(); N.push(new THREE.Vector3(-t.z, 0, t.x)); Y.push(0); }
  const road = ribbon(P, N, Y, 5, -5, 0.05, 8, street); road.geometry.setDrawRange(0, 299 * 6); G.add(road);
  for (let i = 4; i < 294; i += 4) for (const s of [-1, 1]) { const h = Math.floor(r() * HOUSE_COUNT), p = P[i], n = N[i]; if (r() < 0.16) { trees.push([p.x + n.x * s * 9, -0.1, p.z + n.z * s * 9, 1.3, r() < 0.6, false]); continue; } town.add(house(h), p.x + n.x * s * 8, 0, p.z + n.z * s * 8, Math.atan2(n.x, n.z) + (s > 0 ? Math.PI : 0), hues(r, h, true)); if (i % 12 === 4) town.add(lanternT(), p.x + n.x * s * 6, 0, p.z + n.z * s * 6, 0); }
  for (let i = 0; i < (MOBILE ? 180 : 520); i++) { const x = -90 + r() * (len + 220), z = (r() < 0.5 ? -1 : 1) * (4 + r() * 190), k = 30 + Math.sin(x * 0.018) * 14; if (Math.abs(z - k) < 24) continue; if (r() < 0.3) { trees.push([x, -0.1, z, 1.1 + r() * 0.8, r() < 0.35, false]); continue; } town.add(far(Math.floor(r() * 6)), x, 0, z, r() * 6.28, { scale: 1 + r() * 0.5, wall: pick(r, [...CLAY, ...LIME]), roof: pick(r, TILES) }); }
  const more = hills(G, town, len / 2, 0, Math.max(270, len / 2 + 40), 31, { palace: true, face: 0, count: 520, violet: 0.2 });
  G.add(plantTreesSafe([...trees, ...more], r)); town.flush(G); return G;
}
// the ring of Baston: a small square of Fianarantsoa at the foot of a long flight of steps
export function dressStairs(scene, renderer, rnd) {
  const r = rng(515), town = new Town('clear', 60), trees = [], T = cobble(), map = T.map.clone(), nm = T.normal.clone(); map.repeat.set(26, 13); nm.repeat.set(26, 13); map.needsUpdate = nm.needsUpdate = true;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(110, 44).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, normalMap: nm, roughness: 0.78, color: 0xf2dfc8 })); floor.position.z = 8; floor.userData.noCast = true; scene.add(floor);
  // the steps wind up between brick walls
  const steps = 46, rise = 0.27, run = 0.86, W = 4.6, mid = (k) => Math.sin(k * 0.085) * 3.4, pv = natureReady() ? photo().paving.clone() : tex.stone(); pv.repeat.set(3.2, 0.5); pv.needsUpdate = true; const sm = new THREE.MeshStandardMaterial({ map: pv, color: 0xd9c6b0, roughness: 0.9 }), low = new THREE.MeshStandardMaterial({ map: pv, color: 0x9c8672, roughness: 0.95 });
  for (let k = 0; k < steps; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + r() * 0.2, 0.09, run + 0.14), sm); s.position.set(mid(k), rise * (k + 1) - 0.045, -6.6 - k * run); s.rotation.y = (r() - 0.5) * 0.02; scene.add(s); const b = new THREE.Mesh(new THREE.BoxGeometry(W * 2, rise * (k + 1), run), low); b.position.set(mid(k), (rise * (k + 1)) / 2 - 0.06, -6.6 - k * run); scene.add(b); }
  for (let k = 0; k < steps; k += 3) for (const s of [-1, 1]) { const q = K('sw', () => { const P = parts(); P.brick.box(0.55, 3.2, 2.9, 0, -2, 0, [0.95, 0.62, 0.45], 'u'); P.wood.box(0.75, 0.14, 2.9, 0, 1.2, 0, col(0xb08a6a)); return P; }), h = rise * (k + 1), x = mid(k) + s * (W + 0.3), z = -7.4 - k * run; town.add(q, x, h + 0.1, z, -Math.atan(Math.cos(k * 0.085) * 0.29 / run)); if (k % 9 === 0) town.add(lanternT(), x + s * 0.9, h, z, Math.PI / 2); if (k % 9 === 6) (k % 2 ? town.add(palmT(k), x + s * 1.8, h - 0.4, z, r() * 6, { scale: 0.75 }) : trees.push([x + s * 2, h - 0.4, z, 0.8, s > 0, false])); }
  for (let k = 2; k < steps + 14; k += 7) for (const s of [-1, 1]) { const h = Math.floor(r() * HOUSE_COUNT), y = rise * Math.min(steps, k) - 0.6; town.add(house(h), mid(Math.min(k, steps)) + s * (W + 4.2), y, -9 - k * run, -s * Math.PI / 2, hues(r, h, true)); town.add(house((h + 3) % HOUSE_COUNT), mid(Math.min(k, steps)) + s * (W + 16 + r() * 3), y + 1, -9 - k * run, -s * Math.PI / 2 + (r() - 0.5) * 0.4, hues(r, (h + 3) % HOUSE_COUNT, true)); }
  // the square itself: shop fronts, stalls, lanterns
  for (const s of [-1, 1]) { let x = 9.5; for (let i = 0; i < 5; i++) { const h = [0, 3, 6, 4, 1][(i + (s > 0 ? 2 : 0)) % 5], w = houseWidth(h); town.add(house(h), s * (x + w / 2), 0, -8.4, 0, hues(r, h, true)); x += w + 0.2; } town.add(stallT(s > 0 ? 0 : 2), s * 8.6, 0, -5.6, 0); town.add(stallT(s > 0 ? 3 : 1), s * 14.5, 0, -5.4, 0); for (const X of [11.6, 20]) town.add(lanternT(), s * X, 0, -4.6, 0); trees.push([s * 18, 0, -4.8, 0.85, true, false]); }
  const more = hills(scene, town, 0, -6, 62, 9, { palace: false, face: -Math.PI / 2, count: 300, violet: 0.15 }); trees.push(...more.slice(0, 60));
  scene.add(plantTreesSafe(trees, r)); town.flush(scene); scene.add(lightPools([[-11.6, 0, -4.6], [11.6, 0, -4.6], [-20, 0, -4.6], [20, 0, -4.6]], 0.5));
  if (!humansReady()) return null; const seats = []; for (let i = 0; i < 46; i++) { const k = Math.floor(r() * 15), s = r() < 0.5 ? -1 : 1; seats.push([mid(k) + s * (1.5 + r() * 2.8), rise * (k + 1), -6.6 - k * run]); } for (let i = 0; i < 26; i++) { const s = r() < 0.5 ? -1 : 1; seats.push([s * (5.6 + r() * 14), 0, -4 - r() * 1.1]); }
  const c = makeCrowd(renderer, seats, r); c.userData.u.uJoy.value = 0.06; scene.add(c); return c;
}

/* ---------- the streets around a circuit ---------- */
export function dressTrack(kart, place) {
  const { P, T, Nn: NN, Y, scene, wall: WL, centre } = kart, N = P.length, r = rng(4242), pl = place, mood = MOODS[pl.mood], town = new Town(pl.mood), step = kart.len / N, gy = (x, z) => kart.groundAt(x, z);
  const ok = (x, z, m) => kart.trackDist(x, z) > m && !(kart.T0.lake && Math.hypot((x - kart.T0.lake.x) / kart.T0.lake.sx, (z - kart.T0.lake.z) / kart.T0.lake.sz) < kart.T0.lake.r + 9), ang = (i, sd) => Math.atan2(-T[i].z, T[i].x) + (sd > 0 ? Math.PI : 0), at = (i, d) => [P[i].x + NN[i].x * d, P[i].z + NN[i].z * d];
  const lampsAt = [], trees = [], folk = [], fall = [], W0 = WL + 1, front = pl.walk ? WL + 4.6 : WL + 8;
  if (pl.walk) { // paved sidewalks behind the barriers and a stone kerb along the road
    const pave = natureReady() ? photo().paving.clone() : tex.stone(); pave.repeat.set(1, 1); pave.needsUpdate = true; const wm = new THREE.MeshStandardMaterial({ map: pave, color: 0xc9b9a4, roughness: 0.88 }), km = new THREE.MeshStandardMaterial({ map: pave, color: 0xb7aa98, roughness: 0.85 });
    for (const sd of [-1, 1]) { scene.add(ribbon(P, NN, Y, sd * 8.35, sd * (WL + 9), 0.045, 3, wm)); const c = new THREE.Group(); c.add(ribbon(P, NN, Y, sd * 8.0, sd * 8.4, 0.13, 1.4, km)); scene.add(c); }
  }
  const beach = (i, sd) => pl.sea && P[i].z < 46 && NN[i].z * sd < -0.45; if (pl.sea) { const w = new THREE.Mesh(new THREE.PlaneGeometry(1600, 700).rotateX(-Math.PI / 2), seaMaterial(SHORE)); w.position.set(centre.x, 0.06, SHORE - 350); w.userData.noCast = true; scene.add(w); const sm = sandTex().map.clone(); sm.repeat.set(220, 6); sm.needsUpdate = true; const b = new THREE.Mesh(new THREE.PlaneGeometry(900, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: sm, roughness: 1 })); b.position.set(centre.x, 0.035, SHORE + 7); b.userData.noCast = true; scene.add(b); for (let q = 0; q < 9; q++) { const c = pirogue(q); c.position.set(-60 + q * 42 + r() * 20, q % 3 ? 0.05 : 0.1, q % 3 ? SHORE - 22 - r() * 50 : SHORE + 4); c.rotation.y = r() * 3; scene.add(c); } }
  const taken = []; const free = (x, z, q) => taken.every(([a, b, e]) => (a - x) ** 2 + (b - z) ** 2 > (q + e) ** 2);
  for (const sd of [-1, 1]) {
    let i = 9; // houses side by side, with a gap now and then
    while (i < N - 6) {
      const h = Math.floor(r() * HOUSE_COUNT), w = houseWidth(h), k = Math.min(N - 1, i + Math.round(w / 2 / step)), d = front + (pl.walk ? 0 : r() * 7), [x, z] = at(k, sd * d), [bx, bz] = at(k, sd * (d + 8)), [mx, mz] = at(k, sd * (d + 4)); const gap = pl.walk ? 0.15 : 2 + r() * 4;
      if (r() < pl.houses && !beach(k, sd) && ok(x, z, d - 0.7) && ok(bx, bz, d - 0.7) && free(mx, mz, w * 0.46) && !(kart.keepOut && kart.keepOut(x, z))) { town.add(house(h), x, Math.min(Y[k], gy(x, z)) + 0.02, z, ang(k, sd), hues(r, h, pl.red)); taken.push([mx, mz, w * 0.46]);
        if (pl.washing && r() < 0.4) town.add(K('w' + (h % 3), () => washing(h % 3 + 1)), ...((q) => [q[0], Y[k] + 4.6, q[1]])(at(k, sd * (d - 1.2))), ang(k, sd));
        i += Math.ceil((w + gap) / step); }
      else i += Math.ceil((pl.houses > 0.9 ? 2 : 6 + r() * 10) / step);
      if (i > N - 6) break;
    }
    // barriers, trees, lanterns, stalls and people between the kerb and the houses
    for (let s = 0; s < kart.len - 2; s += 2.5) { const k = Math.floor(s / step) % N; if (pl.walk && pl.barriers !== 0) { const [x, z] = at(k, sd * (WL + 0.55)); town.add(barrierT(), x, Y[k], z, ang(k, sd)); } else if (pl.earth && Math.floor(s / 60) % 3 === (sd > 0 ? 0 : 1) && s % 5 < 2.5) { const [x, z] = at(k, sd * (WL + 3)); if (ok(x, z, WL + 2)) town.add(K('e', earthWall), x, gy(x, z), z, ang(k, sd), {}); } }
    let c = sd > 0 ? 0 : 7; for (let s = 6 + c; s < kart.len - 6; s += pl.walk ? 7.5 : 11) { c++; const k = Math.floor(s / step) % N, d = pl.walk ? WL + 2.1 : WL + 3.4 + r() * 2.5, [x, z] = at(k, sd * d); if (!ok(x, z, WL + 1)) continue; const y = pl.walk ? Y[k] : gy(x, z);
      if (pl.lamps && c % 3 === 0) { town.add(lanternT(), x, y, z, ang(k, sd) + Math.PI / 2); lampsAt.push([x, y, z]); }
      else if (pl.tree === 'palm') town.add(palmT(c), x, y, z, r() * 6.28);
      else { const jac = pl.tree === 'jacaranda' && r() < 0.85; trees.push([x, y - 0.1, z, (jac ? 1.25 : 1.1) + r() * 0.35, jac, false]); if (jac) for (let q = 0; q < (MOBILE ? 20 : 70); q++) { const a = r() * 6.28, e = Math.sqrt(r()) * 5.5, X = x + Math.cos(a) * e, Z = z + Math.sin(a) * e; if (Math.abs(gy(X, Z) - y) < 1 || pl.walk) fall.push([X, y + 0.075 + r() * 0.02, Z, r() * 6]); } }
      if (pl.market && r() < pl.market) { const [a, b] = at(k, sd * (WL + 3.6)); if (ok(a, b, WL + 2.4)) town.add(stallT(c), a, Y[k], b, ang(k, sd)); }
      if (pl.walk && r() < 0.75) for (let q = 0; q < 1 + r() * 3; q++) { const [a, b] = at((k + Math.floor((r() - 0.5) * 5 / step) + N) % N, sd * (WL + 1.3 + r() * 2.4)); folk.push([a, Y[k] + 0.05, b]); } }
    if (pl.poles) { let prev = null; const line = []; for (let s = 12; s < kart.len; s += 32) { const k = Math.floor(s / step) % N, [x, z] = at(k, sd * (WL + 1.6)); town.add(K('pole', pole), x, Y[k], z, ang(k, sd) + Math.PI / 2); const h = Math.atan2(-T[k].z, T[k].x) + Math.PI / 2, tips = [-1, -0.45, 0.45, 1].map((e) => [x + Math.cos(h) * e, Y[k] + 8.3, z - Math.sin(h) * e]); if (prev) tips.forEach((b, i) => { const a = prev[i]; for (let q = 0; q < 8; q++) for (const t of [q / 8, (q + 1) / 8]) line.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * t * (1 - t) * 0.9, a[2] + (b[2] - a[2]) * t); }); prev = tips; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(line, 3)); scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1c1512 }))); }
  }
  // the town goes on behind the first row, then climbs the hills
  let R = 0; for (const p of P) R = Math.max(R, Math.hypot(p.x - centre.x, p.z - centre.z)); R += 62;
  const back = MOBILE ? 60 : pl.walk ? 260 : 70; for (let i = 0, n = 0; i < back * 8 && n < back; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * R, x = centre.x + Math.cos(a) * q, z = centre.z + Math.sin(a) * q; if ((pl.sea && z < SHORE + 40) || kart.trackDist(x, z) < front + 13 || !ok(x, z, 1) || !free(x, z, 5) || Math.hypot(x - centre.x, z - centre.z) < (kart.clear || 26)) continue; if (r() > pl.houses + 0.25) { trees.push([x, gy(x, z) - 0.1, z, 1 + r() * 0.8, r() < (pl.tree === 'jacaranda' ? 0.4 : 0.06), false]); n++; continue; } taken.push([x, z, 5]); town.add(far(Math.floor(r() * 6)), x, gy(x, z), z, r() * 6.28, { scale: 1 + r() * 0.35, wall: pick(r, pl.red ? CLAY : [...LIME, ...CLAY]), roof: pick(r, TILES) }); n++; }
  if (!kart.T0.real) trees.push(...hills(scene, town, centre.x, centre.z, R, 17 + Math.round(kart.len), { palace: pl.hill, violet: pl.tree === 'jacaranda' ? 0.4 : 0.03, count: pl.walk ? 520 : 170, sea: pl.sea ? -Math.PI / 2 : 0, open: pl.sea }));
  if (trees.length) scene.add(plantTreesSafe(trees, r)); if (fall.length) scene.add(petals(fall, 0x8f74cf));
  if (lampsAt.length) scene.add(lightPools(lampsAt, mood.lamp));
  town.flush(scene); return { folk };
}
const plantTreesSafe = (l, r) => (natureReady() ? plantTrees(l, r, MOBILE) : new THREE.Group());
