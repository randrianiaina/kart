// Shared rendering helpers: renderer, lights, procedural textures, smooth models.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// golden hour over Tana: signal yellow, sky blue, brick red, navy ink
export const COLORS = { gold: 0xffc93c, sky: 0x3fb6e8, brick: 0xe0483a, leaf: 0x2e9e6a, ink: 0x14213d, paper: 0xffffff };
export const PLAYER_COLORS = [0x2f7df6, 0xffc93c, 0xe0483a, 0x2e9e6a, 0xf28c28, 0x18b5c4];
export const MOBILE = matchMedia('(pointer:coarse)').matches;

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function makeRenderer(canvas) {
  let r;
  try { r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { return null; }
  r.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2));
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = !MOBILE;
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
  sun.castShadow = !MOBILE;
  sun.shadow.mapSize.set(2048, 2048);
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
  sun.position.set(x - 40, y + 80, z + 30);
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
export const tex = {
  grass: () => speckle(256, '#5d8a45', ['#4f7a3a', '#6e9c52', '#3f6a30', '#7aa85c'], 9000, 11),
  asphalt: () => speckle(256, '#3b3d3c', ['#2c2e2d', '#4d4f4d', '#565855'], 7000, 12),
  laterite: () => speckle(256, '#9b5a3c', ['#874a30', '#ad6a48', '#7a4330'], 7000, 13),
  stone: () => speckle(128, '#b9b4aa', ['#a5a094', '#cbc6bc', '#8f8a80'], 2500, 14),
  wall: (seed = 3) => {
    const r = rng(seed);
    return canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = '#ece7dd'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 800; i++) { g.fillStyle = r() < 0.5 ? '#d8d2c6' : '#f6f2ea'; g.globalAlpha = 0.35; g.fillRect(r() * w, r() * h, 2, 2); }
      g.globalAlpha = 1;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) {
        if (j === 2 && i === 0) continue;
        const x = 18 + i * 60, y = 22 + j * 76;
        g.fillStyle = '#f7f4ed'; g.fillRect(x - 3, y - 3, 38, 50);
        g.fillStyle = '#2f3d47'; g.fillRect(x, y, 32, 44);
        g.fillStyle = '#4b5d69'; g.fillRect(x, y, 14, 18);
        g.fillStyle = '#6b4a33'; g.fillRect(x - 13, y, 11, 44); g.fillRect(x + 34, y, 11, 44);
      }
      g.fillStyle = '#5a3d2b'; g.fillRect(20, 190, 34, 66);
    });
  },
  stripe: (a, b) => canvasTex(64, 16, (g, w, h) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; g.fillRect(0, 0, w / 2, h); }, true),
  // rows of rice plants for the paddies (used as an alpha map)
  rice: () => canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; for (let y = 4; y < h; y += 8) for (let x = 2; x < w; x += 5) g.fillRect(x + ((y / 8) % 2) * 2, y, 2, 3); }),
  checker: () => canvasTex(64, 64, (g, w, h) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'; g.fillRect(x * 8, y * 8, 8, 8); } }, true),
  label: (text, col = '#ffc93c', bg = '#14213d') => canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 40); g.fill();
    g.fillStyle = col; g.fillRect(4, 24, 14, h - 48);
    g.font = '800 70px "Bricolage Grotesque Variable", "Bricolage Grotesque", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffffff'; g.fillText(text, w / 2 + 6, h / 2 + 4, w - 70);
  }),
};

/* ---------- organic geometry ---------- */
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
const blobCache = {};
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

export function animateCharacter(P, speed, onGround, t) {
  const u = P.userData;
  if (!onGround) { u.legL.rotation.z = 0.5; u.legR.rotation.z = -0.3; u.armL.rotation.z = -2.4; u.armR.rotation.z = -2.2; return; }
  const sw = Math.sin(t * Math.min(16, 4 + speed * 1.4)) * Math.min(1, speed / 5) * 0.9;
  u.legL.rotation.z = sw; u.legR.rotation.z = -sw; u.armL.rotation.z = -sw * 0.8; u.armR.rotation.z = sw * 0.8;
}

// Kart: forward is +X. Wheels in userData.wheels; driver inside.
export function makeKart(color = PLAYER_COLORS[0], opts = {}) {
  if (opts.car && opts.carTone != null) color = opts.carTone;
  const G = new THREE.Group(), body = new THREE.Group(); G.add(body);
  const paint = std({ color, metalness: 0.5, roughness: 0.3 });
  const dark = std({ color: 0x1c1f22, roughness: 0.6 });
  const rb = (w, h, d, r, mat, x, y, z) => { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), mat); m.position.set(x, y, z); body.add(m); return m; };
  rb(2.6, 0.32, 1.5, 0.12, dark, 0, 0.42, 0);
  rb(2.2, 0.36, 1.2, 0.16, paint, 0.05, 0.66, 0);
  rb(0.7, 0.5, 1.0, 0.2, paint, 1.1, 0.62, 0);
  rb(0.3, 0.6, 0.9, 0.1, dark, -0.7, 0.95, 0); // seat back
  rb(0.2, 0.12, 1.7, 0.05, paint, -1.25, 1.15, 0); // spoiler
  for (const sd of [-0.6, 0.6]) rb(0.12, 0.45, 0.08, 0.03, dark, -1.2, 0.9, sd);
  const steer = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 10, 28), dark); steer.position.set(0.45, 1.05, 0); steer.rotation.y = Math.PI / 2; steer.rotation.x = 0.4; body.add(steer);
  const helmet = std({ color: 0xf4f4f4, metalness: 0.3, roughness: 0.25 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 24), helmet);
  head.position.set(-0.2, 1.45, 0); body.add(head);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.325, 32, 16, -0.9, 1.8, 1.1, 0.8), std({ color: 0x10161a, metalness: 0.9, roughness: 0.1 }));
  visor.position.copy(head.position); body.add(visor);
  if (opts.face) faceMaterial(helmet, opts.face, opts.tone).then(() => { visor.visible = false; helmet.metalness = 0; helmet.roughness = 0.6; }).catch(() => {});
  if (opts.car) photoTexture(opts.car).then((t) => {
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.1 });
    for (const sd of [-1, 1]) { const st = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.125 * 0.6), m); st.position.set(-0.05, 0.78, sd * 0.765); if (sd < 0) st.rotation.y = Math.PI; st.scale.set(1, 1, 1); body.add(st); }
    const nose = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.5), m); nose.rotation.set(-Math.PI / 2, 0, -Math.PI / 2); nose.position.set(1.1, 0.875, 0); body.add(nose);
  }).catch(() => {});
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.3, 8, 20), std({ color, roughness: 0.6 })); torso.position.set(-0.3, 1.0, 0); body.add(torso);
  const tyre = std({ color: 0x141414, roughness: 0.85 }), rim = std({ color: 0xc9ccc4, metalness: 0.85, roughness: 0.25 });
  const wheels = [];
  for (const [x, z, r] of [[0.95, 0.85, 0.36], [0.95, -0.85, 0.36], [-0.85, 0.9, 0.42], [-0.85, -0.9, 0.42]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.34, 28).rotateX(Math.PI / 2), tyre);
    w.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.36, 18).rotateX(Math.PI / 2), rim));
    w.position.set(x, r, z); body.add(w); wheels.push(w);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 16).rotateZ(Math.PI / 2), glow(0xffa53d, 3));
  flame.position.set(-1.55, 0.55, 0); flame.visible = false; body.add(flame);
  G.userData = { body, wheels, flame };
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

export function makeHouse(w, h, d, wallColor, roofColor, wallMap) {
  const g = new THREE.Group();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std({ color: wallColor, map: wallMap, roughness: 0.9 }));
  walls.position.y = h / 2; g.add(walls);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.4 + 0.6, 4), std({ color: roofColor, roughness: 0.85, flatShading: true }));
  roof.rotation.y = Math.PI / 4; roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d)); roof.position.y = h + (h * 0.4 + 0.6) / 2; g.add(roof);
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
