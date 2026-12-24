// Shared rendering helpers: renderer, lights, procedural textures, smooth models.
import { makeHuman, humansReady, seatDriver, SKINS } from './human.js';
import { photoSurface } from './nature.js';
import { facade, matieresReady, packed, surface as matiere } from './matieres';
import { quality } from '../core/quality';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// golden hour over Tana: signal yellow, sky blue, brick red, navy ink
export const COLORS = { gold: 0xffc93c, sky: 0x3fb6e8, brick: 0xe0483a, leaf: 0x2e9e6a, ink: 0x14213d, paper: 0xffffff };
export const PLAYER_COLORS = [0x2f7df6, 0xffc93c, 0xe0483a, 0x2e9e6a, 0xf28c28, 0x18b5c4];
export const MOBILE = matchMedia('(pointer:coarse)').matches; // écran tactile : ne sert qu'aux commandes
export const isLite = () => quality().lite; // densité des décors, selon le niveau de qualité

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function makeRenderer(canvas) {
  let r;
  try { r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { return null; }
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = quality().shadows;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.setScissorTest(true);
  return r;
}

let envTex = null;
export function sceneWithSky(renderer, sky = 0xbfd6e6, fogDensity = 0.006) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.FogExp2(sky, fogDensity);
  if (!envTex) {
    const pm = new THREE.PMREMGenerator(renderer);
    envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
  }
  scene.environment = envTex;
  scene.environmentIntensity = 0.7;
  scene.add(new THREE.HemisphereLight(0xd6ecff, 0x6b5b3f, 1.35));
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.8);
  sun.position.set(-40, 80, 30);
  sun.castShadow = quality().shadows;
  sun.shadow.mapSize.set(quality().shadowMap, quality().shadowMap);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  scene.userData.sun = sun;
  // sky dressing: a low golden sun and soft clouds drifting far away
  const disc = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshBasicMaterial({ color: 0xfff2cf, fog: false, toneMapped: false }));
  disc.position.set(-520, 150, 380); disc.lookAt(0, 0, 0); disc.userData.sky = true; scene.add(disc);
  const r = rng(99), cloud = new THREE.InstancedMesh(blobGeo(3, 0.3, 21), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.35, fog: false }), 90);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (let i = 0; i < 30; i++) {
    const a = r() * Math.PI * 2, d = 420 + r() * 260, y = 110 + r() * 80, x = Math.cos(a) * d, z = Math.sin(a) * d;
    for (let k = 0; k < 3; k++) { const s = 18 + r() * 22; m.compose(new THREE.Vector3(x + (k - 1) * s * 1.1, y + r() * 6, z + (r() - 0.5) * s), q, new THREE.Vector3(s * 1.6, s * 0.55, s)); cloud.setMatrixAt(i * 3 + k, m); }
  }
  cloud.userData.noCast = true; cloud.userData.cloud = true; scene.add(cloud);
  return scene;
}

// Keep the shadow camera centred on the action.
export function followSun(scene, x, y, z) {
  const sun = scene.userData.sun;
  if (!sun) return;
  const d = scene.userData.sunDir || [-40, 80, 30]; sun.position.set(x + d[0], y + d[1], z + d[2]);
  sun.target.position.set(x, y, z);
  sun.target.updateMatrixWorld();
}

export function enableShadows(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    const basic = !m || Array.isArray(m) || m.isMeshBasicMaterial || m.transparent;
    o.castShadow = !basic && !o.userData.noCast;
    o.receiveShadow = !basic;
  });
}

/* ---------- textures ---------- */
export function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
export function speckle(size, base, dots, n, seed) {
  const r = rng(seed);
  return canvasTex(size, size, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      g.fillStyle = dots[Math.floor(r() * dots.length)];
      g.globalAlpha = 0.25 + r() * 0.5;
      const s = 1 + r() * 2.5;
      g.fillRect(r() * w, r() * h, s, s);
    }
    g.globalAlpha = 1;
  }, true);
}
/* ---------- procedural PBR surfaces ---------- */
// Tileable fractal noise -> colour, normal and roughness maps. The colour texture carries the
// other two in userData, and applyStyle() plugs them into every material that uses it.
function tileNoise(size, seed, octaves, base) {
  const H = new Float32Array(size * size), r = rng(seed);
  let amp = 1, tot = 0;
  for (let o = 0, per = base; o < octaves; o++, per *= 2, amp *= 0.5) {
    const g = new Float32Array(per * per); for (let k = 0; k < g.length; k++) g[k] = r();
    const cell = size / per;
    for (let y = 0; y < size; y++) {
      const fy = y / cell, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), ya = (y0 % per) * per, yb = ((y0 + 1) % per) * per;
      for (let x = 0; x < size; x++) {
        const fx = x / cell, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), xa = x0 % per, xb = (x0 + 1) % per;
        const v = (g[ya + xa] * (1 - sx) + g[ya + xb] * sx) * (1 - sy) + (g[yb + xa] * (1 - sx) + g[yb + xb] * sx) * sy;
        H[y * size + x] += v * amp;
      }
    }
    tot += amp;
  }
  for (let k = 0; k < H.length; k++) H[k] /= tot;
  return H;
}
const surfCache = {};
function surface(key, size, build) {
  const ph = photoSurface(key); if (ph) return ph;
  if (surfCache[key]) { const t = surfCache[key].clone(); t.userData = surfCache[key].userData; t.needsUpdate = true; return t; }
  const { color, height, rough, bump = 2 } = build(size);
  const mk = (fill, srgb) => {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), im = g.createImageData(size, size); fill(im.data); g.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
  };
  const map = mk((d) => { for (let k = 0; k < size * size; k++) { d[k * 4] = color[k * 3]; d[k * 4 + 1] = color[k * 3 + 1]; d[k * 4 + 2] = color[k * 3 + 2]; d[k * 4 + 3] = 255; } }, true);
  const normal = mk((d) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const h = (xx, yy) => height[((yy + size) % size) * size + ((xx + size) % size)];
      let nx = (h(x - 1, y) - h(x + 1, y)) * bump * size / 64, ny = (h(x, y - 1) - h(x, y + 1)) * bump * size / 64, nz = 1;
      const l = Math.hypot(nx, ny, nz), k = (y * size + x) * 4;
      d[k] = (nx / l * 0.5 + 0.5) * 255; d[k + 1] = (ny / l * 0.5 + 0.5) * 255; d[k + 2] = (nz / l * 0.5 + 0.5) * 255; d[k + 3] = 255;
    }
  });
  const rmap = rough && mk((d) => { for (let k = 0; k < size * size; k++) { const v = rough[k] * 255; d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = v; d[k * 4 + 3] = 255; } });
  map.userData = { normal, rough: rmap };
  surfCache[key] = map;
  return surface(key, size, build);
}
const mix = (a, b, t) => a + (b - a) * t;
function paint(size, n, pal) { // pal: [[t, r, g, b], ...] sorted by t
  const C = new Uint8ClampedArray(size * size * 3);
  for (let k = 0; k < size * size; k++) {
    const v = n(k); let i = 0; while (i < pal.length - 2 && v > pal[i + 1][0]) i++;
    const [t0, ...c0] = pal[i], [t1, ...c1] = pal[i + 1], t = Math.max(0, Math.min(1, (v - t0) / (t1 - t0 || 1)));
    C[k * 3] = mix(c0[0], c1[0], t); C[k * 3 + 1] = mix(c0[1], c1[1], t); C[k * 3 + 2] = mix(c0[2], c1[2], t);
  }
  return C;
}
const SURF = {
  grass: (S) => {
    const a = tileNoise(S, 31, 6, 4), b = tileNoise(S, 32, 3, 32), r = rng(33);
    const blades = new Float32Array(S * S); for (let k = 0; k < S * S; k++) blades[k] = r();
    const height = a.map((v, k) => v * 0.6 + b[k] * 0.25 + blades[k] * 0.15);
    const color = paint(S, (k) => a[k] * 0.55 + b[k] * 0.3 + blades[k] * 0.15, [[0.2, 58, 84, 36], [0.45, 82, 116, 52], [0.6, 104, 138, 64], [0.78, 132, 150, 78], [0.95, 150, 146, 92]]);
    return { color, height, bump: 3, rough: height.map((v) => 0.8 + v * 0.18) };
  },
  asphalt: (S) => {
    const a = tileNoise(S, 41, 5, 8), r = rng(42), grit = new Float32Array(S * S);
    for (let k = 0; k < S * S; k++) grit[k] = r() < 0.08 ? r() : 0;
    const height = a.map((v, k) => v * 0.4 + grit[k] * 0.9);
    const color = paint(S, (k) => a[k] * 0.7 + grit[k] * 0.5, [[0.2, 44, 46, 46], [0.5, 60, 62, 62], [0.75, 78, 80, 80], [1, 120, 120, 116]]);
    return { color, height, bump: 2.5, rough: a.map((v, k) => 0.72 + v * 0.2 - grit[k] * 0.2) };
  },
  laterite: (S) => {
    const a = tileNoise(S, 51, 6, 4), b = tileNoise(S, 52, 4, 16);
    const height = a.map((v, k) => v * 0.6 + Math.abs(b[k] - 0.5) * 0.8);
    const color = paint(S, (k) => a[k] * 0.7 + b[k] * 0.3, [[0.2, 118, 58, 34], [0.45, 152, 82, 50], [0.65, 172, 102, 66], [0.9, 190, 132, 92]]);
    return { color, height, bump: 3, rough: height.map(() => 0.95) };
  },
  stone: (S) => {
    const a = tileNoise(S, 61, 6, 4), b = tileNoise(S, 62, 3, 8);
    const height = a.map((v, k) => v * 0.7 + (b[k] > 0.62 ? 0.3 : 0));
    const color = paint(S, (k) => a[k] * 0.8 + b[k] * 0.2, [[0.2, 150, 144, 132], [0.5, 182, 176, 164], [0.8, 206, 200, 188]]);
    return { color, height, bump: 2.5, rough: height.map((v) => 0.75 + v * 0.2) };
  },
  plaster: (S) => {
    const a = tileNoise(S, 71, 6, 8);
    return { color: paint(S, (k) => a[k], [[0, 255, 255, 255], [1, 255, 255, 255]]), height: a, bump: 1.4 };
  },
  tiles: (S) => { // clay roof tiles: rows of overlapping half-cylinders
    const a = tileNoise(S, 81, 4, 8), height = new Float32Array(S * S), rows = 16, cols = 8;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const ry = (y / S) * rows, fy = ry - Math.floor(ry), off = Math.floor(ry) % 2 ? 0.5 : 0, cx = ((x / S) * cols + off) % 1;
      height[y * S + x] = Math.sin(cx * Math.PI) * 0.7 + fy * 0.3 + a[y * S + x] * 0.15;
    }
    const color = paint(S, (k) => height[k] * 0.6 + a[k] * 0.4, [[0, 96, 44, 30], [0.5, 150, 70, 46], [1, 186, 98, 66]]);
    return { color, height, bump: 4, rough: height.map(() => 0.8) };
  },
};
const surfSize = () => (isLite() ? 256 : 512);

// Leaf clusters and grass tufts drawn as alpha-tested cards.
export function leafTex(hue) {
  const r = rng(91 + Math.round(hue * 100));
  return canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 110, x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d;
      const l = 30 + r() * 30; g.fillStyle = `hsl(${hue * 360 + (r() - 0.5) * 16},${45 + r() * 20}%,${l}%)`;
      g.save(); g.translate(x, y); g.rotate(r() * Math.PI); g.beginPath(); g.ellipse(0, 0, 9 + r() * 6, 4 + r() * 2, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
  });
}
export function grassTex() {
  if (grassTex.t) return grassTex.t;
  const r = rng(9);
  // blades drawn over a green base, so that the soft edges never turn black at a distance
  grassTex.t = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = 'rgba(104,132,58,.012)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) { const x = 14 + r() * (w - 28), H = h * (0.4 + r() * 0.55), b = (r() - 0.5) * 34, W = 2.2 + r() * 2.6, l = 34 + r() * 24; const gr = g.createLinearGradient(0, h, 0, h - H); gr.addColorStop(0, `hsl(82,38%,${l * 0.62}%)`); gr.addColorStop(1, `hsl(${70 + r() * 18},46%,${l + 12}%)`); g.fillStyle = gr; g.beginPath(); g.moveTo(x - W, h); g.quadraticCurveTo(x - W * 0.4 + b * 0.3, h - H * 0.6, x + b, h - H); g.quadraticCurveTo(x + W * 0.6 + b * 0.3, h - H * 0.55, x + W, h); g.fill(); }
  });
  grassTex.t.userData.keep = true; return grassTex.t;
}

export const tex = {
  grass: () => surface('grass', surfSize(), SURF.grass),
  asphalt: () => surface('asphalt', surfSize(), SURF.asphalt),
  laterite: () => surface('laterite', surfSize(), SURF.laterite),
  stone: () => surface('stone', 256, SURF.stone),
  plaster: () => surface('plaster', 256, SURF.plaster),
  tiles: () => surface('tiles', 256, SURF.tiles),
  // a town facade: worn plaster, framed windows with louvred shutters, a door
  wall: (seed = 3) => {
    const r = rng(seed);
    return canvasTex(512, 1024, (g, w, h) => {
      g.fillStyle = '#ebe5da'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) { const x = r() * w, y = r() * h, q = 20 + r() * 90, gr = g.createRadialGradient(x, y, 0, x, y, q), c = r() < 0.55 ? '150,130,105' : '255,252,244'; gr.addColorStop(0, `rgba(${c},.13)`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x - q, y - q, q * 2, q * 2); }
      for (let i = 0; i < 9000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(110,95,75,.12)' : 'rgba(255,255,255,.14)'; g.fillRect(r() * w, r() * h, 2, 2); }
      const damp = g.createLinearGradient(0, h - 190, 0, h); damp.addColorStop(0, 'rgba(110,60,35,0)'); damp.addColorStop(1, 'rgba(110,60,35,.42)'); g.fillStyle = damp; g.fillRect(0, h - 190, w, 190);
      for (const y of [330, 645]) { g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, y, w, 12); g.fillStyle = 'rgba(60,45,30,.4)'; g.fillRect(0, y + 12, w, 7); }
      const wood = ['#5d3d28', '#6e4a30', '#4f5f58'][Math.floor(r() * 3)];
      for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) {
        const door = j === 2 && i === 0, x = 84 + i * 240, y = door ? 742 : 92 + j * 315, W = 104, H = door ? 282 : 172;
        g.fillStyle = 'rgba(45,32,20,.32)'; g.fillRect(x - 14, y - 6, W + 34, H + 26);
        g.fillStyle = '#f6f2e9'; g.fillRect(x - 13, y - 14, W + 26, H + (door ? 14 : 30));
        if (door) { g.fillStyle = wood; g.fillRect(x, y, W, H); g.fillStyle = 'rgba(0,0,0,.32)'; for (const [dx, dy] of [[10, 16], [57, 16], [10, 150], [57, 150]]) g.fillRect(x + dx, y + dy, 37, 112); g.fillStyle = '#c9a24a'; g.fillRect(x + W - 16, y + 142, 6, 14); continue; }
        const gl = g.createLinearGradient(x, y, x + W, y + H); gl.addColorStop(0, '#5f7c8c'); gl.addColorStop(0.45, '#27343c'); gl.addColorStop(0.55, '#3d525e'); gl.addColorStop(1, '#1b252b'); g.fillStyle = gl; g.fillRect(x, y, W, H);
        g.fillStyle = '#efe9dd'; g.fillRect(x + W / 2 - 4, y, 8, H); g.fillRect(x, y + H * 0.42, W, 7);
        for (const sx of [x - 54, x + W + 14]) { g.fillStyle = wood; g.fillRect(sx, y - 6, 40, H + 12); g.fillStyle = 'rgba(0,0,0,.34)'; for (let q = y + 4; q < y + H - 4; q += 10) g.fillRect(sx + 5, q, 30, 4); }
        const st = g.createLinearGradient(0, y + H + 16, 0, y + H + 90); st.addColorStop(0, 'rgba(80,65,45,.3)'); st.addColorStop(1, 'rgba(80,65,45,0)'); g.fillStyle = st; g.fillRect(x - 8, y + H + 16, 14, 74); g.fillRect(x + W - 8, y + H + 16, 12, 60);
      }
    });
  },
  stripe: (a, b) => canvasTex(64, 16, (g, w, h) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; g.fillRect(0, 0, w / 2, h); }, true),
  // rows of rice plants for the paddies (used as an alpha map)
  rice: () => canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; for (let y = 4; y < h; y += 8) for (let x = 2; x < w; x += 5) g.fillRect(x + ((y / 8) % 2) * 2, y, 2, 3); }),
  checker: () => canvasTex(64, 64, (g, w, h) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'; g.fillRect(x * 8, y * 8, 8, 8); } }, true),
  label: (text, col = '#ffc93c', bg = '#14213d') => canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 40); g.fill();
    g.fillStyle = col; g.fillRect(4, 24, 14, h - 48);
    g.font = '800 70px "Rubik Variable", "Rubik", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffffff'; g.fillText(text, w / 2 + 6, h / 2 + 4, w - 70);
  }),
};

/* ---------- organic geometry ---------- */
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
const blobCache = {};
// Breaks up visible tiling on big surfaces (fields, hills): the colour map is sampled again at
// two much larger scales and used to brighten and darken wide patches.
export function addMacro(mat) {
  mat.userData.macro = true;
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 a = texture2D(map, vMapUv * 0.043 + 0.21).rgb, b = texture2D(map, vMapUv * 0.0071 + 0.63).rgb;
        float la = dot(a, vec3(0.3, 0.59, 0.11)), lb = dot(b, vec3(0.3, 0.59, 0.11));
        diffuseColor.rgb *= mix(0.78, 1.18, smoothstep(0.2, 0.55, la)) * mix(0.85, 1.12, smoothstep(0.2, 0.55, lb)); }`);
  };
  mat.customProgramCacheKey = () => 'macro';
  return mat;
}
export function blobGeo(detail = 3, amp = 0.4, seed = 1) {
  const k = `${detail}|${amp}|${seed}`;
  if (blobCache[k]) return blobCache[k];
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + (hash3(Math.round(x * 3) + seed, Math.round(y * 3), Math.round(z * 3)) - 0.5) * amp;
    p.setXYZ(i, x * n, y * n, z * n);
  }
  g.computeVertexNormals();
  g.userData.blob = true;
  return (blobCache[k] = g);
}

/* ---------- photos on models ---------- */
const hexCss = (n) => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
function loadImg(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; }); }
// Wraps a face photo around the front of a sphere (u = 0.5 faces +X).
export async function faceMaterial(mat, face, tone) {
  const im = await loadImg(face);
  mat.map = canvasTex(512, 256, (g, w, h) => { g.fillStyle = hexCss(tone ?? 0x8a5a3c); g.fillRect(0, 0, w, h); g.save(); g.beginPath(); g.ellipse(w / 2, h * 0.54, 71, 85, 0, 0, Math.PI * 2); g.clip(); g.drawImage(im, w / 2 - 71, h * 0.54 - 85, 142, 171); g.restore(); });
  mat.color.set(0xffffff); mat.needsUpdate = true;
}
export async function photoTexture(src) { const im = await loadImg(src); const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; }

/* ---------- reusable models ---------- */
const std = (o) => new THREE.MeshStandardMaterial(o);
export const glow = (color, intensity = 1.6) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 1 });

// Smooth character: forward is +X. Pivots: legL/legR/armL/armR rotate around Z.
export function makeCharacter(color = PLAYER_COLORS[0], opts = {}) {
  if (humansReady() && !opts.simple) return makeHuman(color, { trousers: true, shorts: 0x26344d, trim: 0xffffff, ...opts });
  const P = new THREE.Group();
  const hood = std({ color, roughness: 0.55 });
  const pants = std({ color: 0x26303a, roughness: 0.8 });
  const skin = std({ color: 0x8a5a3c, roughness: 0.6 });
  const shoe = std({ color: 0xeef1ea, roughness: 0.45 });
  const hair = std({ color: 0x151210, roughness: 0.7 });
  const add = (geo, mat, x, y, z, parent = P) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  const legL = new THREE.Group(), legR = new THREE.Group();
  legL.position.set(0, 0.5, -0.1); legR.position.set(0, 0.5, 0.1); P.add(legL, legR);
  for (const L of [legL, legR]) {
    add(new THREE.CapsuleGeometry(0.075, 0.3, 6, 16), pants, 0, -0.2, 0, L);
    add(new RoundedBoxGeometry(0.24, 0.09, 0.13, 3, 0.04), shoe, 0.04, -0.45, 0, L);
  }
  const torso = add(new THREE.CapsuleGeometry(0.17, 0.26, 8, 24), hood, 0, 0.74, 0); torso.scale.set(0.85, 1, 1.15);
  // racing jacket: two white stripes and a zip
  const white = std({ color: 0xffffff, roughness: 0.5 });
  for (const y of [0.62, 0.86]) { const st = add(new THREE.TorusGeometry(0.172, 0.014, 8, 40).rotateX(Math.PI / 2), white, 0, y, 0); st.scale.set(0.85, 1, 1.15); }
  const armL = new THREE.Group(), armR = new THREE.Group();
  armL.position.set(0, 0.92, -0.25); armR.position.set(0, 0.92, 0.25); P.add(armL, armR);
  for (const A of [armL, armR]) {
    add(new THREE.CapsuleGeometry(0.058, 0.28, 6, 16), hood, 0, -0.19, 0, A);
    add(new THREE.SphereGeometry(0.06, 16, 12), skin, 0, -0.4, 0, A);
  }
  const head = new THREE.Group(); head.position.y = 1.2; P.add(head);
  const headMat = std({ color: 0x8a5a3c, roughness: 0.6 });
  add(new THREE.SphereGeometry(0.16, 40, 28), headMat, 0, 0, 0, head);
  const h = add(new THREE.SphereGeometry(0.168, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.42), hair, -0.012, 0.012, 0, head); h.rotation.z = 0.35;
  const eyes = [];
  for (const sd of [-1, 1]) {
    eyes.push(add(new THREE.SphereGeometry(0.03, 12, 10), std({ color: 0x111111 }), 0.145, 0.02, sd * 0.06, head));
  }
  P.userData = { legL, legR, armL, armR, head };
  P.scale.setScalar(1.25);
  if (opts.face) faceMaterial(headMat, opts.face, opts.tone).then(() => { h.visible = false; eyes.forEach((e) => (e.visible = false)); if (opts.tone != null) skin.color.set(opts.tone); }).catch(() => {});
  return P;
}

// The same character with each limb merged into a single mesh (colours kept per vertex): six draw
// calls instead of about thirty, for crowds such as a football match. Returns a factory.
export function bakeCharacter(color) {
  const P = makeCharacter(color, { simple: true }); P.scale.setScalar(1); P.updateMatrixWorld(true);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, userData: { bright: true } });
  const merge = (group) => {
    const pos = [], nor = [], col = [], v = new THREE.Vector3();
    for (const o of group.children) {
      if (!o.isMesh) continue; o.updateMatrix(); const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, n3 = new THREE.Matrix3().getNormalMatrix(o.matrix), c = o.material.color;
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrix); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize(); nor.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
  };
  const parts = { root: merge(P) }; for (const k in P.userData) parts[k] = merge(P.userData[k]);
  return () => {
    const G = new THREE.Group(); G.add(new THREE.Mesh(parts.root, mat)); G.userData = {};
    for (const k in P.userData) { const q = new THREE.Group(); q.position.copy(P.userData[k].position); q.add(new THREE.Mesh(parts[k], mat)); G.add(q); G.userData[k] = q; }
    return G;
  };
}
export function animateCharacter(P, speed, onGround, t) {
  const u = P.userData;
  if (u.human) {
    const now = performance.now(), dt = Math.min(0.05, (now - (u.last || now)) / 1000); u.last = now;
    if (onGround) u.human.move(speed, dt, P.scale.x * 1.4 / 1.88); else u.human.pose('Jump_Loop', 0.4, dt, 14);
    u.human.update(dt); return;
  }
  if (!onGround) { u.legL.rotation.z = 0.5; u.legR.rotation.z = -0.3; u.armL.rotation.z = -2.4; u.armR.rotation.z = -2.2; return; }
  const sw = Math.sin(t * Math.min(16, 4 + speed * 1.4)) * Math.min(1, speed / 5) * 0.9;
  u.legL.rotation.z = sw; u.legR.rotation.z = -sw; u.armL.rotation.z = -sw * 0.8; u.armR.rotation.z = sw * 0.8;
}

// Kart: forward is +X. Wheels in userData.wheels; driver inside.
// Racing kart: sculpted fibreglass body (extruded side profile with bevels), side pods, nose
// fairing, tubular bumpers, engine with exhaust, driver with arms on the wheel, treaded tyres.
let tyreTex = null;
function treadTex() {
  if (tyreTex) return tyreTex;
  tyreTex = canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a3a3a'; for (let y = 0; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w / 2, y + 8); g.lineTo(w, y); g.lineTo(w, y + 5); g.lineTo(w / 2, y + 13); g.lineTo(0, y + 5); g.fill(); } }, true);
  tyreTex.colorSpace = THREE.NoColorSpace;
  return tyreTex;
}
// car paint: a tinted metallic layer under a glossy clear coat
export const paintMat = (color, rough = 0.38) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: rough, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.25 });
// a seated driver: racing suit, gloves, and a helmet unless a face photo is used
export function helmeted(color, opts, x, y, z, s = 1) {
  const G = new THREE.Group(), P = makeHuman(color, { sex: opts.sex, skin: opts.skin, tone: opts.tone, face: opts.face, longSleeves: true, trousers: true, shorts: color, trim: 0x17191d, gloves: true });
  P.scale.setScalar(1.18 * s); G.add(P); seatDriver(P, x, y, z);
  if (!opts.face) {
    const hel = new THREE.Mesh(new THREE.SphereGeometry(0.185 * s, 40, 28), paintMat(0xf2f2ee, 0.3)); hel.scale.set(1.12, 1.08, 1); hel.position.set(x + 0.02, y + 0.03, z); G.add(hel);
    const vis = new THREE.Mesh(new THREE.SphereGeometry(0.19 * s, 40, 18, -0.95, 1.9, 1.15, 0.72), new THREE.MeshPhysicalMaterial({ color: 0x0b1014, metalness: 0.9, roughness: 0.06 })); vis.scale.copy(hel.scale); vis.position.copy(hel.position); G.add(vis);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.186 * s, 0.014, 8, 40).rotateX(Math.PI / 2), paintMat(color)); band.scale.set(1.12, 1, 1); band.position.set(x + 0.02, y + 0.1, z); band.scale.multiplyScalar(0.94); G.add(band);
  }
  return G;
}
export function makeKart(color = PLAYER_COLORS[0], opts = {}) {
  if (opts.car && opts.carTone != null) color = opts.carTone;
  const G = new THREE.Group(), body = new THREE.Group(); G.add(body);
  const paint = paintMat(color);
  const dark = std({ color: 0x1c1f22, roughness: 0.55 });
  const carbon = std({ color: 0x24272b, metalness: 0.4, roughness: 0.35 });
  const chrome = std({ color: 0xd9dcd6, metalness: 1, roughness: 0.18 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); body.add(m); return m; };
  // floor pan
  add(new RoundedBoxGeometry(2.5, 0.12, 1.3, 3, 0.05), carbon, 0, 0.32, 0);
  // main body: side profile extruded across the width, bevelled so every edge is rounded
  const prof = new THREE.Shape();
  prof.moveTo(-1.05, 0.38); prof.lineTo(0.55, 0.38); prof.bezierCurveTo(0.95, 0.38, 1.25, 0.45, 1.3, 0.58);
  prof.bezierCurveTo(1.2, 0.72, 0.8, 0.8, 0.45, 0.82); prof.lineTo(0.15, 0.7); prof.lineTo(-0.55, 0.62);
  prof.bezierCurveTo(-0.85, 0.62, -1.05, 0.55, -1.05, 0.38);
  const bodyGeo = new THREE.ExtrudeGeometry(prof, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 5, curveSegments: 24 });
  bodyGeo.translate(0, 0, -0.45);
  add(bodyGeo, paint, 0, 0, 0);
  // side pods, low and wide, with a darker intake
  for (const sd of [-1, 1]) {
    const pod = add(new THREE.CapsuleGeometry(0.2, 1.0, 8, 24).rotateZ(Math.PI / 2), paint, -0.1, 0.5, sd * 0.68); pod.scale.set(1, 0.85, 1.05);
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 20).rotateZ(Math.PI / 2), dark, 0.52, 0.5, sd * 0.68);
  }
  // front fairing and number plate
  const fair = add(new THREE.CapsuleGeometry(0.16, 1.1, 8, 24).rotateX(Math.PI / 2), paint, 1.38, 0.42, 0); fair.scale.set(1.25, 0.8, 1);
  const plate = add(new RoundedBoxGeometry(0.04, 0.34, 0.5, 2, 0.04), std({ color: 0xf4f1ea, roughness: 0.5 }), 0.88, 0.95, 0); plate.rotation.z = -0.5;
  // tubular bumpers
  const tube = (pts, r = 0.035) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), 32, r, 10), chrome, 0, 0, 0);
  tube([[-1.22, 0.42, -0.62], [-1.32, 0.45, -0.3], [-1.33, 0.46, 0.3], [-1.22, 0.42, 0.62]]);
  for (const sd of [-1, 1]) tube([[0.8, 0.36, sd * 0.55], [0.2, 0.3, sd * 0.98], [-0.6, 0.3, sd * 0.98], [-1.0, 0.36, sd * 0.6]], 0.03);
  // seat, steering column, engine and exhaust
  add(new RoundedBoxGeometry(0.5, 0.65, 0.62, 4, 0.18), dark, -0.48, 0.86, 0).rotation.z = -0.25;
  const col = add(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 8), chrome, 0.38, 0.95, 0); col.rotation.z = 0.9;
  const steer = add(new THREE.TorusGeometry(0.18, 0.03, 10, 28), dark, 0.2, 1.12, 0); steer.rotation.y = Math.PI / 2; steer.rotation.x = 0.5;
  add(new RoundedBoxGeometry(0.42, 0.36, 0.34, 3, 0.06), std({ color: 0x8c9096, metalness: 0.8, roughness: 0.35 }), -0.85, 0.62, 0.48);
  const ex = add(new THREE.CylinderGeometry(0.06, 0.07, 0.6, 16).rotateZ(Math.PI / 2), chrome, -1.15, 0.62, 0.48);
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 16).rotateZ(Math.PI / 2), dark, -1.46, 0.62, 0.48);
  // rear spoiler on two struts
  add(new RoundedBoxGeometry(0.28, 0.06, 1.6, 3, 0.03), paint, -1.2, 1.12, 0).rotation.z = 0.15;
  for (const sd of [-0.55, 0.55]) add(new RoundedBoxGeometry(0.08, 0.42, 0.04, 2, 0.02), carbon, -1.15, 0.9, sd);
  // driver: helmet, visor, torso, arms reaching the wheel
  const firstDriverPart = body.children.length;
  if (humansReady()) body.add(helmeted(color, opts, -0.28, 1.48, 0));
  else {
  const helmet = std({ color: 0xf4f4f4, metalness: 0.3, roughness: 0.25 });
  const head = add(new THREE.SphereGeometry(0.3, 40, 28), helmet, -0.28, 1.5, 0);
  const visor = add(new THREE.SphereGeometry(0.305, 40, 18, -0.9, 1.8, 1.1, 0.8), std({ color: 0x10161a, metalness: 0.9, roughness: 0.08 }), -0.28, 1.5, 0);
  add(new THREE.TorusGeometry(0.3, 0.04, 8, 32).rotateX(Math.PI / 2), paint, -0.28, 1.36, 0);
  if (opts.face) faceMaterial(helmet, opts.face, opts.tone).then(() => { visor.visible = false; helmet.metalness = 0; helmet.roughness = 0.6; }).catch(() => {});
  const suit = std({ color, roughness: 0.7 });
  add(new THREE.CapsuleGeometry(0.26, 0.32, 8, 20), suit, -0.38, 1.05, 0).rotation.z = -0.25;
  for (const sd of [-1, 1]) {
    const arm = add(new THREE.CapsuleGeometry(0.07, 0.5, 6, 12), suit, -0.03, 1.12, sd * 0.2); arm.rotation.z = Math.PI / 2 + 0.35; arm.rotation.x = -sd * 0.25;
    add(new THREE.SphereGeometry(0.075, 14, 10), dark, 0.22, 1.08, sd * 0.15);
  }
  }
  const driverParts = body.children.slice(firstDriverPart);
  if (opts.car) photoTexture(opts.car).then((t) => {
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.1 });
    for (const sd of [-1, 1]) { const st = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.4), m); st.position.set(-0.1, 0.52, sd * 0.91); if (sd < 0) st.rotation.y = Math.PI; body.add(st); }
    const nose = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), m); nose.rotation.set(-Math.PI / 2, 0, -Math.PI / 2); nose.position.set(0.75, 0.93, 0); body.add(nose);
  }).catch(() => {});
  // wheels: rounded tyres with tread, five-spoke rims
  const tyre = std({ color: 0x1a1a1a, roughness: 0.9, bumpMap: treadTex(), bumpScale: 2 });
  const wheels = [];
  for (const [x, z, r, wdt] of [[0.95, 0.84, 0.3, 0.28], [0.95, -0.84, 0.3, 0.28], [-0.82, 0.9, 0.36, 0.42], [-0.82, -0.9, 0.36, 0.42]]) {
    const w = new THREE.Group();
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, wdt, 36, 1).rotateX(Math.PI / 2), tyre); w.add(t);
    for (const sd of [-1, 1]) { const lip = new THREE.Mesh(new THREE.TorusGeometry(r - 0.02, 0.04, 10, 36), tyre); lip.position.z = sd * wdt / 2; w.add(lip); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, wdt + 0.02, 24).rotateX(Math.PI / 2), chrome); w.add(hub);
    for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(r * 1.05, 0.05, 0.03), dark); sp.rotation.z = (k / 5) * Math.PI; sp.position.z = (z > 0 ? 1 : -1) * (wdt / 2 + 0.012); w.add(sp); }
    w.position.set(x, r, z); body.add(w); wheels.push(w);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.9, 16).rotateZ(Math.PI / 2), glow(0xffa53d, 3));
  flame.position.set(-1.85, 0.62, 0.48); flame.visible = false; body.add(flame);
  G.userData = { body, wheels, flame, hide: driverParts };
  return G;
}

export function makeTree(scale = 1, kind = 'jacaranda') {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.3 * scale, 2.2 * scale, 12), std({ color: 0x4a3b30, roughness: 0.95 }));
  trunk.position.y = 1.1 * scale; g.add(trunk);
  const leafColor = kind === 'jacaranda' ? 0x8f7ad8 : 0x3d6b3a;
  const mat = std({ color: leafColor, roughness: 0.75 });
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(blobGeo(3, 0.4, 3 + i), mat);
    b.scale.setScalar((1.1 + i * 0.15) * scale);
    b.position.set((i - 1) * 0.6 * scale, (2.5 + (i % 2) * 0.5) * scale, (i % 2 ? 0.4 : -0.3) * scale);
    g.add(b);
  }
  return g;
}

// Gable roof (a prism with overhangs), UVs scaled so the tile texture keeps its size.
function roofGeo(w, d, rh) {
  const x = w / 2, z = d / 2;
  const P = [
    // front slope, back slope (quads), then the two gable triangles
    -x, 0, z, x, 0, z, x, rh, 0, -x, rh, 0,
    x, 0, -z, -x, 0, -z, -x, rh, 0, x, rh, 0,
    x, 0, z, x, 0, -z, x, rh, 0,
    -x, 0, -z, -x, 0, z, -x, rh, 0,
  ];
  const sl = Math.hypot(z, rh) / 2.5, ul = w / 2.5;
  const UV = [0, 0, ul, 0, ul, sl, 0, sl, 0, 0, ul, 0, ul, sl, 0, sl, 0, 0, 1, 0, 0.5, 0.5, 0, 0, 1, 0, 0.5, 0.5];
  const I = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 11, 12, 13];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
// maison des hautes terres réaliste : façade de brique ou d'enduit avec volets, toit de tuiles, balcon de bois
const houseGeo = new Map();
const tileUV = (geo, k) => { const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv || new THREE.BufferAttribute(new Float32Array(p.count * 2), 2); for (let i = 0; i < p.count; i++) { const side = Math.abs(n.getX(i)) > Math.abs(n.getZ(i)); u.setXY(i, (side ? p.getZ(i) : p.getX(i)) / k, (p.getY(i) + (side ? Math.abs(p.getX(i)) : Math.abs(p.getZ(i))) * 0.6) / k); } geo.setAttribute('uv', u); return geo; };
function realHouse(g, w, h, d, wallColor, roofColor) {
  const c = new THREE.Color(wallColor), brick = c.r > c.g * 2.1, key = (a) => a.toFixed(1), mat = (k, make) => { if (!houseMats.has('R' + k)) houseMats.set('R' + k, make()); return houseMats.get('R' + k); };
  const F = facade(brick), wm = mat('w' + (brick ? 'b' : wallColor), () => packed(std({ map: F.map, color: brick ? 0xffffff : c.clone().lerp(new THREE.Color(0xffffff), 0.45) }), F.n));
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wm); walls.position.y = h / 2; g.add(walls);
  const E = matiere('enduit'), pm = mat('p', () => packed(std({ map: E.map, color: 0xb5a690 }), E.n)), cm = mat('c', () => packed(std({ map: E.map, color: 0xf6ecd8 }), E.n)), box = (W, H, D, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), m); o.position.set(x, y, z); g.add(o); };
  box(w + 0.2, 0.5, d + 0.2, 0, 0.25, 0, pm); box(w + 0.36, 0.26, d + 0.36, 0, h - 0.13, 0, cm);
  const rh = Math.min(w, d) * 0.55 + 0.8, T = matiere('tuile'), id = [w, d, rh].map(key).join(); if (!houseGeo.has(id)) houseGeo.set(id, tileUV(roofGeo(w + 0.9, d + 0.9, rh).clone(), 2.4));
  const roof = new THREE.Mesh(houseGeo.get(id), mat('r' + roofColor, () => packed(std({ map: T.map, color: new THREE.Color(roofColor).lerp(new THREE.Color(0xffffff), 0.72), side: THREE.DoubleSide }), T.n))); roof.position.y = h; g.add(roof);
  if (h > 5.5 && (Math.round(w * 13 + d * 7) % 5) < 3) {
    const B = matiere('bois'), wood = mat('b' + (Math.round(w * 7) % 3), () => packed(std({ map: B.map, color: [0x7f9c4c, 0x5f86a8, 0xc98a4a][Math.round(w * 7) % 3] }), B.n)), by = Math.min(h - 1.6, h / 3 + 0.05), L = w * 0.92;
    box(L, 0.18, 1.2, 0, by, d / 2 + 0.6, wood); box(L, 0.08, 0.08, 0, by + 1, d / 2 + 1.14, wood); for (let k = 0; k < 4; k++) box(0.11, 1.0 + by, 0.11, (k / 3 - 0.5) * (L - 0.12), (1 + by) / 2, d / 2 + 1.14, wood);
    const n = Math.floor(L / 0.32), bal = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 0.95, 0.045), wood, n), M = new THREE.Matrix4(); for (let k = 0; k < n; k++) bal.setMatrixAt(k, M.makeTranslation((k / (n - 1) - 0.5) * (L - 0.2), by + 0.5, d / 2 + 1.14)); g.add(bal);
  }
  return g;
}
const houseMats = new Map();
const hmat = (key, make) => { if (!houseMats.has(key)) houseMats.set(key, make()); return houseMats.get(key); };
// Tana-style house: plastered or brick walls with windows, steep tiled gable roof, often a wooden balcony.
export function makeHouse(w, h, d, wallColor, roofColor, wallMap) {
  const g = new THREE.Group();
  if (matieresReady()) return realHouse(g, w, h, d, wallColor, roofColor);
  if (wallMap && !wallMap.userData.normal) wallMap.userData = { normal: tex.plaster().userData.normal };
  const wm = hmat('w' + wallColor + (wallMap ? wallMap.uuid : ''), () => std({ color: wallColor, map: wallMap, roughness: 0.9 }));
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wm);
  walls.position.y = h / 2; g.add(walls);
  // plinth
  const pl = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.5, d + 0.2), hmat('plinth', () => std({ color: 0x6d6258, roughness: 0.95 }))); pl.position.y = 0.25; g.add(pl);
  const rh = Math.min(w, d) * 0.55 + 0.8, roofMap = hmat('tilesmap', () => tex.tiles());
  const rm = hmat('r' + roofColor, () => std({ color: new THREE.Color(roofColor).lerp(new THREE.Color(0xffffff), 0.35), map: roofMap, roughness: 0.85, side: THREE.DoubleSide }));
  const roof = new THREE.Mesh(roofGeo(w + 0.9, d + 0.9, rh), rm); roof.position.y = h; g.add(roof);
  // eave board under the roof edge
  const eave = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.25, d + 0.9), hmat('eave', () => std({ color: 0x3b2a1f, roughness: 0.8 }))); eave.position.y = h + 0.05; g.add(eave);
  if (h > 5.5 && (Math.round(w * 13 + d * 7) % 5) < 3) {
    const wood = hmat('wood', () => std({ color: 0x5a3b26, roughness: 0.75 }));
    const by = Math.min(h - 1.6, 3.4), slab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.22, 1.3), wood); slab.position.set(0, by, d / 2 + 0.65); g.add(slab);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.08, 0.08), wood); rail.position.set(0, by + 1, d / 2 + 1.25); g.add(rail);
    for (const k of [-1, -0.33, 0.33, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, by, 8), wood); post.position.set(k * w * 0.4, by / 2, d / 2 + 1.2); g.add(post);
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1, 0.06), wood); bal.position.set(k * w * 0.4, by + 0.5, d / 2 + 1.25); g.add(bal);
    }
  }
  return g;
}

export function makeLabel(text, w = 8, col) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: tex.label(text, col), toneMapped: false, side: THREE.DoubleSide }));
  return m;
}

// Name tag that always faces the camera.
export function makeTag(text, color) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.label(text, '#' + color.toString(16).padStart(6, '0')), toneMapped: false, depthWrite: false, sizeAttenuation: false }));
  sp.scale.set(0.11, 0.0275, 1);
  return sp;
}

export function makeCrystal(color = COLORS.sky) {
  const g = new THREE.Group();
  const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.8, metalness: 0.3, roughness: 0.15 }));
  c.scale.set(0.8, 1.3, 0.8); g.add(c);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.04, 8, 40).rotateX(Math.PI / 2), glow(color, 2));
  g.add(halo);
  return g;
}

export function makeBug() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 20), std({ color: 0xff8a96, emissive: 0xff5a6e, emissiveIntensity: 0.25, roughness: 0.45 }));
  body.scale.set(1.1, 0.7, 1); body.position.y = 0.38; g.add(body);
  for (const sd of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), std({ color: 0xffffff }));
    e.position.set(0.34, 0.5, sd * 0.17); g.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), std({ color: 0x111111 }));
    p.position.set(0.42, 0.5, sd * 0.17); g.add(p);
  }
  g.scale.setScalar(1.3);
  return g;
}

export { THREE, RoundedBoxGeometry };
