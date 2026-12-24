// Quartier d'Analakely, version compacte : vraies emprises des bâtiments (OpenStreetMap, ODbL), le
// reste est modélisé ici. x suit l'avenue de l'Indépendance (0 = gare), z la traverse.
import * as THREE from 'three';
import { Mesher, rand, type V3 } from '../../render/lowpoly';

export interface CityData { box: [number, number, number, number]; buildings: number[][] }
export const BOUNDS = { x0: -14, x1: 262, z0: -37, z1: 74 };
export const STAIRS = { x0: 218, z0: 15, x1: 236.4, z1: 57, w: 5.6 };
const ss = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

/** Hauteur du sol : plat dans la ville basse, collines d'Antaninarenina (sud) et de Faravohitra (nord). */
export function ground(x: number, z: number): number {
  const south = 13 * ss((z - 15) / 37) * ss((x - 138) / 52) + 26 * ss((z - 66) / 70) * ss((x - 90) / 120), north = 20 * ss((-58 - z) / 45) * ss((x + 20) / 60);
  return south + north;
}
// surtout la brique rouge des hautes terres, avec quelques enduits clairs
const WALLS = [0xb24a31, 0xa8422c, 0xc05a3c, 0xe0c596, 0xb24a31, 0x9e3d2a, 0xd39a5e, 0xc4654a, 0xead8b4, 0xb5533a, 0xcf7a52];
// en réaliste, la brique et l'enduit alternent
const REAL_WALLS = [0xb24a31, 0xead9b6, 0xa8422c, 0xe2bd86, 0xc05a3c, 0xf0e6d0, 0xb24a31, 0xd9a676, 0x9e3d2a, 0xe6cfa6, 0xcfd3c4];
const WOOD = [0x7f9c4c, 0x5f86a8, 0xe0b45c, 0x3f8a80, 0xcf6a44, 0xd9cfae];
const ROOFS = [0x9c4a34, 0x8a3f2e, 0xad5a3e, 0x7c4636, 0xa4523a];
const DOORS = [0x3f6b62, 0x6b3f2c, 0x2f5573, 0x7c5a2e], AWN = [0xd8483a, 0x2f7f86, 0xe6a62e, 0x3f8a55, 0x8a4f9e];
// enseignes fictives
const SIGNS = ['MOFO GASY SOA', 'ÉPICERIE VOLA', 'FIVAROTANA BOKY', 'KAFE MAFANA', 'FANAFODY · PHARMACIE', 'SALON VOLO TSARA', 'LAMBA SY AKANJO', 'PATISSERIE RAVINALA', 'FANDRAKETANA SARY', 'HOTELY GASY NENY', 'CYBER AMBOARA', 'CORDONNERIE KIRARO'];

type P2 = [number, number];
const area = (p: P2[]) => p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]!; return a + q[0] * r[1] - r[0] * q[1]; }, 0) / 2;

export interface Fruit { x: number; y: number; z: number; c: number }
export interface City { fruit: Fruit[]; trees: [number, number, number, number, boolean, boolean][]; lamps: V3[]; group: THREE.Group; solidPos: Float32Array; signs: THREE.Mesh; boxes: { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number }[] }

/** soil : le sol peint (styles simples) ou déjà une matière mélangée (styles réalistes). */
export function buildAnalakely(data: CityData, soil: THREE.Texture | THREE.Material, lite: boolean, real = false): City {
  const group = new THREE.Group(), M = new Mesher(real), far = new Mesher(real), solid: number[] = [], boxes: City['boxes'] = [], r = rand(12);
  const [X0, Z0, X1, Z1] = data.box, fruit: Fruit[] = [], trees: City['trees'] = [], lamps: V3[] = [];
  const zone = (x: number) => { M.tile(Math.max(0, Math.min(6, Math.floor((x + 14) / 42)))); };
  const lit = rand(5);
  const near = (x: number, z: number, m = 12) => x > BOUNDS.x0 - m && x < BOUNDS.x1 + m && z > BOUNDS.z0 - m && z < BOUNDS.z1 + m;
  const hard = (...v: V3[]) => { for (const p of v) solid.push(...p); };

  /* ---------- sol ---------- */
  const nx = 130, nz = 84, tg = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, nx, nz).rotateX(-Math.PI / 2).translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2), tp = tg.attributes.position!;
  for (let i = 0; i < tp.count; i++) tp.setY(i, ground(tp.getX(i), tp.getZ(i)));
  tg.computeVertexNormals();
  const floor = new THREE.Mesh(tg, soil instanceof THREE.Material ? soil : new THREE.MeshStandardMaterial({ map: soil, roughness: 0.96 })); floor.receiveShadow = true; floor.userData.noCast = true; group.add(floor);
  const ix = tg.index!; for (let i = 0; i < ix.count; i++) { const k = ix.getX(i); solid.push(tp.getX(k), tp.getY(k), tp.getZ(k)); }

  /* ---------- enseignes : un seul atlas ---------- */
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 768; const g = cv.getContext('2d')!;
  SIGNS.forEach((t, i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 128, [bg, fg] = [['#1d3a4d', '#ffe9b8'], ['#f3e6c4', '#8c2f22'], ['#8c2f22', '#fff3d6'], ['#2d5a45', '#fdf2cf'], ['#ffc93c', '#1b2a49']][i % 5]!;
    g.fillStyle = bg!; g.fillRect(x, y, 512, 128); g.strokeStyle = fg!; g.lineWidth = 5; g.strokeRect(x + 9, y + 9, 494, 110); g.fillStyle = fg!; g.textAlign = 'center'; g.textBaseline = 'middle';
    let s = 58; do { g.font = `800 ${s}px "Rubik Variable", system-ui, sans-serif`; s -= 2; } while (g.measureText(t).width > 450); g.fillText(t, x + 256, y + 68);
  });
  const st = new THREE.CanvasTexture(cv); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 4;
  const sp: number[] = [], su: number[] = []; let ns = 0;
  const sign = (a: V3, b: V3, h: number) => { const i = ns++ % SIGNS.length, u = (i % 2) / 2, v = 1 - Math.floor(i / 2) / 6, U = u + 0.5, V = v - 1 / 6; const c: V3 = [b[0], b[1] + h, b[2]], d: V3 = [a[0], a[1] + h, a[2]]; for (const p of [a, b, c, a, c, d]) sp.push(...p); su.push(u, V, U, V, U, v, u, V, U, v, u, v); };

  /* ---------- bâtiments ---------- */
  const wall = (m: Mesher, a: P2, b: P2, y0: number, y1: number, floors: number, color: number, style: 'plain' | 'windows' | 'arcade', door: number) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, ox = -uz, oz = ux; // (ox, oz) sort du bâtiment
    const p = (s: number, y: number, o = 0): V3 => [a[0] + ux * s + ox * o, y, a[1] + uz * s + oz * o];
    m.quad(p(0, y0), p(L, y0), p(L, y1), p(0, y1), color);
    if (style === 'plain' || L < 1.6) return;
    const base = Math.max(ground(a[0], a[1]), ground(b[0], b[1])), fh = (y1 - base) / floors, bay = style === 'arcade' ? 2.7 : 2.1, n = Math.max(1, Math.floor((L - 0.5) / bay)), gap = L / n;
    const rect = (s: number, y: number, w: number, h: number, o: number, c: number, k = 1) => m.quad(p(s - w / 2, y, o), p(s + w / 2, y, o), p(s + w / 2, y + h, o), p(s - w / 2, y + h, o), c, k);
    if (!lite) for (let i = 0, k = Math.min(9, Math.floor(L * floors * 0.45)); i < k; i++) { const w = 0.34 + lit() * 0.3, s = w + lit() * (L - 2 * w), y = base + 0.4 + lit() * (y1 - base - 0.8); rect(s, y, w, 0.15, 0.015, color, lit() < 0.5 ? 0.78 : 1.18); } // briques apparentes
    // balcon de bois peint, sur toute la façade
    if (style === 'windows' && floors > 1 && L > 4.2 && door % 3 !== 0) {
      const c = WOOD[door % WOOD.length]!, D = 1.05, up = base + fh, levels = floors > 2 && door % 2 ? 2 : 1, a = 0.35, z = L - 0.35;
      for (let q = 0; q < levels; q++) {
        const y = up + fh * q, slab = (o0: number, o1: number, h0: number, h1: number, k: number) => { m.quad(p(a, h0, o1), p(z, h0, o1), p(z, h1, o1), p(a, h1, o1), k); m.quad(p(a, h1, o1), p(z, h1, o1), p(z, h1, o0), p(a, h1, o0), k, 1.08); m.quad(p(a, h0, o0), p(z, h0, o0), p(z, h0, o1), p(a, h0, o1), k, 0.6); m.quad(p(a, h0, o0), p(a, h0, o1), p(a, h1, o1), p(a, h1, o0), k, 0.85); m.quad(p(z, h0, o1), p(z, h0, o0), p(z, h1, o0), p(z, h1, o1), k, 0.85); };
        slab(0, D, y - 0.14, y, c); slab(D - 0.07, D, y + 0.86, y + 0.95, c);
        const post = (s: number, w: number, h0: number, h1: number, k = 1) => { m.quad(p(s - w, h0, D), p(s + w, h0, D), p(s + w, h1, D), p(s - w, h1, D), c, k); m.quad(p(s + w, h0, D), p(s + w, h0, D - w * 2), p(s + w, h1, D - w * 2), p(s + w, h1, D), c, k * 0.8); m.quad(p(s - w, h0, D - w * 2), p(s - w, h0, D), p(s - w, h1, D), p(s - w, h1, D - w * 2), c, k * 0.8); m.quad(p(s + w, h0, D - w * 2), p(s - w, h0, D - w * 2), p(s - w, h1, D - w * 2), p(s + w, h1, D - w * 2), c, k * 0.7); };
        const np = Math.max(2, Math.round((z - a) / 2.3)); for (let i = 0; i <= np; i++) post(a + 0.07 + ((z - a - 0.14) * i) / np, 0.06, y, y + (q === levels - 1 ? fh * 0.86 : fh - 0.14));
        const nb = Math.floor((z - a) / (lite ? 0.8 : 0.36)); for (let i = 1; i < nb; i++) post(a + ((z - a) * i) / nb, 0.025, y, y + 0.86, 0.95);
        if (q === levels - 1) { const h = y + fh * 0.86; m.quad(p(a - 0.15, h, D + 0.2), p(z + 0.15, h, D + 0.2), p(z + 0.15, h + 0.45, 0), p(a - 0.15, h + 0.45, 0), 0x9c4a34); m.quad(p(z + 0.15, h, D + 0.2), p(a - 0.15, h, D + 0.2), p(a - 0.15, h + 0.43, 0), p(z + 0.15, h + 0.43, 0), 0x6b3226); }
      }
    }
    // auvent de toile au-dessus de la porte
    if (style === 'windows' && door % 4 === 1 && n > 1) { const s = gap * ((door % n) + 0.5), y = base + 2.5, c = AWN[door % 5]!, w = Math.min(1.5, gap * 0.75), k = 4; for (let i = 0; i < k; i++) { const u = s - w + (2 * w * i) / k, v = s - w + (2 * w * (i + 1)) / k, cc = i % 2 ? 0xf4ead2 : c; m.quad(p(u, y - 0.45, 1.15), p(v, y - 0.45, 1.15), p(v, y + 0.15, 0.02), p(u, y + 0.15, 0.02), cc); m.quad(p(v, y - 0.45, 1.15), p(u, y - 0.45, 1.15), p(u, y + 0.13, 0.02), p(v, y + 0.13, 0.02), cc, 0.75); m.quad(p(u, y - 0.65, 1.15), p(v, y - 0.65, 1.15), p(v, y - 0.45, 1.15), p(u, y - 0.45, 1.15), cc, 0.92); } }
    if (style === 'arcade') { m.quad(p(0, base + fh - 0.12, 0.12), p(L, base + fh - 0.12, 0.12), p(L, base + fh + 0.12, 0.12), p(0, base + fh + 0.12, 0.12), 0xf1e6cc); }
    for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) {
      const s = gap * (i + 0.5), y = base + fh * f;
      if (f === 0 && style === 'arcade') { // arcade : fond sombre en plein cintre, encadrement clair
        const w = Math.min(1.9, gap - 0.7), h = fh * 0.56, R = w / 2, K = 6;
        for (const [grow, o, c] of [[0.16, 0.03, 0xf1e6cc], [0, 0.05, 0x3a2f2c]] as const) {
          rect(s, y, w + grow * 2, h, o, c);
          for (let k = 0; k < K; k++) { const t0 = Math.PI - (k / K) * Math.PI, t1 = Math.PI - ((k + 1) / K) * Math.PI, q = R + grow; m.tri(p(s, y + h, o), p(s + Math.cos(t1) * q, y + h + Math.sin(t1) * q * 0.8, o), p(s + Math.cos(t0) * q, y + h + Math.sin(t0) * q * 0.8, o), c); }
        }
        rect(s, y + 0.1, w * 0.72, h * 0.5, 0.07, DOORS[(i + door) % 4]!); if (i % 3 === 1) sign(p(s - 1.25, y + fh * 0.98, 0.2), p(s + 1.25, y + fh * 0.98, 0.2), 0.62);
        continue;
      }
      if (f === 0 && i === door % n) { rect(s, y, 1.08, 2.05, 0.03, 0xf1e6cc); rect(s, y, 0.86, 1.92, 0.05, DOORS[door % 4]!); continue; }
      const w = 0.72, h = Math.min(1.25, fh * 0.46), yb = y + fh * 0.34; rect(s, yb - 0.1, w + 0.24, h + 0.2, 0.03, 0xf3ead4); if (lit() < 0.3) rect(s, yb, w, h, 0.05, 0xffc25e, 1.7); else rect(s, yb, w, h, 0.05, 0x3b4450, 0.9 + ((i * 7 + f * 3) % 5) * 0.12);
      if (!lite) for (const sd of [-1, 1]) rect(s + sd * (w / 2 + 0.25), yb, 0.3, h, 0.06, DOORS[door % 4]!);
    }
  };
  // version réaliste : encadrements en saillie, volets, vitrines creusées sous les arcades
  const wallReal = (m: Mesher, a: P2, b: P2, y0: number, y1: number, floors: number, color: number, style: 'plain' | 'windows' | 'arcade', door: number) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, ox = -uz, oz = ux, base = Math.max(ground(a[0], a[1]), ground(b[0], b[1])), fh = (y1 - base) / floors;
    const p = (s: number, y: number, o = 0): V3 => [a[0] + ux * s + ox * o, y, a[1] + uz * s + oz * o], c = new THREE.Color(color), red = c.r > c.g * 2.1, W = () => m.use(red ? 'brique' : 'enduit'), T = red ? 0xefe2c8 : 0xfdf6e6;
    const face = (s0: number, s1: number, h0: number, h1: number, o: number, k = color, sh = 1) => m.quad(p(s0, h0, o), p(s1, h0, o), p(s1, h1, o), p(s0, h1, o), k, sh);
    // bloc en relief : devant, dessus, dessous et côtés
    const block = (s0: number, s1: number, h0: number, h1: number, o0: number, o1: number, k: number, front = true) => { if (front) face(s0, s1, h0, h1, o1, k); m.quad(p(s0, h1, o1), p(s1, h1, o1), p(s1, h1, o0), p(s0, h1, o0), k); m.quad(p(s0, h0, o0), p(s1, h0, o0), p(s1, h0, o1), p(s0, h0, o1), k, 0.6); m.quad(p(s0, h0, o0), p(s0, h0, o1), p(s0, h1, o1), p(s0, h1, o0), k, 0.85); m.quad(p(s1, h0, o1), p(s1, h0, o0), p(s1, h1, o0), p(s1, h1, o1), k, 0.85); };
    const open = (s: number, w: number, h0: number, h1: number, o: number, cx: number, cy: number, k = 0xffffff) => { m.use('ouvertures'); m.panel(p(s - w / 2, h0, o), p(s + w / 2, h0, o), p(s + w / 2, h1, o), p(s - w / 2, h1, o), cx, cy, k); };
    const bay = style === 'arcade' ? 3.1 : 2.35, n = Math.max(1, Math.floor((L - 0.4) / bay)), gap = L / n;
    if (style === 'arcade' && L > 3) {
      W(); face(0, L, base + fh, y1, 0); const D = 1.15, w = Math.min(2.2, gap - 0.62), R = w / 2, sp = base + fh * 0.5, K = 9, top = base + fh;
      for (let i = 0; i < n; i++) {
        const s = gap * (i + 0.5), l = s - R, r2 = s + R; W(); face(gap * i, l, y0, top, 0); face(r2, gap * (i + 1), y0, top, 0);
        for (let k = 0; k < K; k++) { const t0 = Math.PI * (1 - k / K), t1 = Math.PI * (1 - (k + 1) / K), A = [s + Math.cos(t0) * R, sp + Math.sin(t0) * R * 0.86] as const, B = [s + Math.cos(t1) * R, sp + Math.sin(t1) * R * 0.86] as const, e = 1.14, A2 = [s + Math.cos(t0) * R * e, sp + Math.sin(t0) * R * 0.86 * e] as const, B2 = [s + Math.cos(t1) * R * e, sp + Math.sin(t1) * R * 0.86 * e] as const;
          W(); m.quad(p(A[0], A[1]), p(B[0], B[1]), p(B[0], top), p(A[0], top), color); m.use('enduit'); m.quad(p(B[0], B[1], 0), p(A[0], A[1], 0), p(A[0], A[1], -D), p(B[0], B[1], -D), T, 0.62); m.quad(p(A[0], A[1], 0.07), p(B[0], B[1], 0.07), p(B2[0], B2[1], 0.07), p(A2[0], A2[1], 0.07), T); m.quad(p(A2[0], A2[1], 0.07), p(B2[0], B2[1], 0.07), p(B2[0], B2[1], 0), p(A2[0], A2[1], 0), T, 0.9); }
        m.use('enduit'); for (const [q, sd] of [[l, 1], [r2, -1]] as const) { if (sd > 0) m.quad(p(q, y0, 0), p(q, y0, -D), p(q, sp, -D), p(q, sp, 0), T, 0.66); else m.quad(p(q, y0, -D), p(q, y0, 0), p(q, sp, 0), p(q, sp, -D), T, 0.66); block(q - 0.17, q + 0.17, sp - 0.14, sp + 0.06, 0, 0.1, T); }
        m.use('pave'); m.quad(p(l, base + 0.06, 0.3), p(r2, base + 0.06, 0.3), p(r2, base + 0.06, -D), p(l, base + 0.06, -D), 0xffffff); face(l, r2, base - 0.2, base + 0.06, 0.3, 0xffffff);
        m.use('ouvertures'); m.panel(p(l, base + 0.06, -D), p(r2, base + 0.06, -D), p(r2, sp + R * 0.86, -D), p(l, sp + R * 0.86, -D), (i + door) % 4, 1);
        if (i % 3 === 1) sign(p(s - 1.25, top - 0.02, 0.24), p(s + 1.25, top - 0.02, 0.24), 0.62);
      }
      m.use('enduit'); block(0, L, top - 0.16, top + 0.16, 0, 0.16, T);
    } else { W(); face(0, L, y0, y1, 0); if (style !== 'plain') { m.use('enduit'); block(0, L, y0, base + 0.38, 0, 0.07, red ? 0xa89a86 : 0xb8a890); } }
    m.use('enduit'); block(-0.12, L + 0.12, y1 - 0.34, y1 - 0.02, 0, 0.24, T); if (style !== 'plain') block(-0.06, L + 0.06, y1 - 0.52, y1 - 0.34, 0, 0.12, T);
    if (L < 1.6) return; m.detail(true);
    if (style === 'plain') { m.detail(false); for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) open(gap * (i + 0.5), 0.95, base + fh * f + fh * 0.32, base + fh * f + fh * 0.76, 0.02, lit() < 0.25 ? 1 : 0, 0); return; }
    if (floors > 1) { m.use('enduit'); for (let f = 1; f < floors; f++) if (style !== 'arcade' || f > 1) block(0, L, base + fh * f - 0.07, base + fh * f + 0.07, 0, 0.07, T); }
    const wood = WOOD[door % WOOD.length]!, balc = style === 'windows' && floors > 1 && L > 4.2 && door % 3 !== 0;
    for (let f = style === 'arcade' ? 1 : 0; f < floors; f++) for (let i = 0; i < n; i++) {
      const s = gap * (i + 0.5), y = base + fh * f;
      if ((f === 0 && i === door % n) || (balc && f === 1 && i === (door + 1) % n)) { m.use('enduit'); const h = 2.25, w = 1.25, q = f ? 0 : 0.05; block(s - w / 2 - 0.13, s - w / 2, y, y + h + 0.13, 0, 0.1, T); block(s + w / 2, s + w / 2 + 0.13, y, y + h + 0.13, 0, 0.1, T); block(s - w / 2, s + w / 2, y + h, y + h + 0.13, 0, 0.1, T); m.detail(false); open(s, w, y + q, y + h, 0.03, 3, 0, wood); m.detail(true); if (!f) { m.use('pave'); block(s - 0.85, s + 0.85, y - 0.3, y + 0.12, 0, 0.5, 0xffffff); } continue; }
      const w = 0.98, h = Math.min(1.42, fh * 0.48), yb = y + fh * 0.3, on = lit() < 0.27;
      m.use('enduit'); block(s - w / 2 - 0.09, s - w / 2, yb, yb + h, 0, 0.09, T); block(s + w / 2, s + w / 2 + 0.09, yb, yb + h, 0, 0.09, T); block(s - w / 2 - 0.16, s + w / 2 + 0.16, yb + h, yb + h + 0.15, 0, 0.15, T); block(s - w / 2 - 0.2, s + w / 2 + 0.2, yb - 0.12, yb, 0, 0.22, T);
      m.detail(false); open(s, w, yb, yb + h, 0.025, on ? 1 : 0, 0); m.detail(true);
      if (gap > 1.95) for (const sd of [-1, 1]) { const q = s + sd * (w / 2 + 0.36), hw = 0.255; m.use('bois'); block(q - hw, q + hw, yb - 0.03, yb + h + 0.02, 0.01, 0.06, wood, false); open(q, hw * 2, yb - 0.03, yb + h + 0.02, 0.06, 2, 0, wood); }
    }
    if (balc) { // balcon de bois peint, garde-corps à balustres et petit toit de tuiles
      const D = 1.15, a0 = 0.3, z0 = L - 0.3, levels = floors > 2 && door % 2 ? 2 : 1;
      for (let q = 0; q < levels; q++) {
        const y = base + fh * (1 + q); m.detail(false).use('bois'); block(a0, z0, y - 0.17, y, 0, D, wood); block(a0, z0, y + 0.9, y + 0.99, D - 0.1, D, wood); block(a0, z0, y + 0.1, y + 0.16, D - 0.08, D - 0.02, wood);
        const last = q === levels - 1, np = Math.max(2, Math.round((z0 - a0) / 2.4)); for (let i = 0; i <= np; i++) { const s = a0 + 0.08 + ((z0 - a0 - 0.16) * i) / np; m.use('bois'); block(s - 0.065, s + 0.065, y, y + (last ? fh * 0.84 : fh - 0.17), D - 0.13, D, wood); m.quad(p(s + 0.065, y, D - 0.13), p(s - 0.065, y, D - 0.13), p(s - 0.065, y + fh * 0.84, D - 0.13), p(s + 0.065, y + fh * 0.84, D - 0.13), wood, 0.7); if (q === 0) { m.quad(p(s - 0.05, y - 0.95, 0), p(s - 0.05, y - 0.17, 0), p(s - 0.05, y - 0.17, 0.85), p(s - 0.05, y - 0.3, 0.85), wood, 0.7); m.quad(p(s + 0.05, y - 0.17, 0), p(s + 0.05, y - 0.95, 0), p(s + 0.05, y - 0.3, 0.85), p(s + 0.05, y - 0.17, 0.85), wood, 0.7); } }
        m.detail(true).use('bois'); const nb = Math.floor((z0 - a0) / 0.27); for (let i = 1; i < nb; i++) { const s = a0 + ((z0 - a0) * i) / nb; block(s - 0.022, s + 0.022, y + 0.14, y + 0.9, D - 0.07, D - 0.03, wood); }
        for (const [s, sd] of [[a0, -1], [z0, 1]] as const) for (let k = 1; k < 5; k++) { const o = (D * k) / 5; face(s - 0.02, s + 0.02, y, y + 0.92, o, wood, 0.9); if (k === 1) { if (sd < 0) m.quad(p(s, y + 0.86, 0), p(s, y + 0.86, D), p(s, y + 0.97, D), p(s, y + 0.97, 0), wood); else m.quad(p(s, y + 0.86, D), p(s, y + 0.86, 0), p(s, y + 0.97, 0), p(s, y + 0.97, D), wood); } }
        m.detail(false); if (last) { const h = y + fh * 0.84; m.use('tuile'); m.quad(p(a0 - 0.2, h, D + 0.28), p(z0 + 0.2, h, D + 0.28), p(z0 + 0.2, h + 0.5, 0), p(a0 - 0.2, h + 0.5, 0), 0xad5a3e); m.use('bois'); m.quad(p(z0 + 0.2, h - 0.04, D + 0.28), p(a0 - 0.2, h - 0.04, D + 0.28), p(a0 - 0.2, h + 0.46, 0), p(z0 + 0.2, h + 0.46, 0), 0x8a6248, 0.7); block(a0 - 0.2, z0 + 0.2, h - 0.1, h + 0.02, D + 0.2, D + 0.29, wood); }
      }
    }
    m.detail(false).use('divers');
  };
  const inMarket = (x: number, z: number) => x > 199 && x < 266 && z < -9 && z > -36;
  for (const b of data.buildings) {
    const isRect = b[0] === 1, tall = b[1]!; let p: P2[] = []; for (let i = 2; i < b.length; i += 2) p.push([b[i]!, b[i + 1]!]);
    if (area(p) > 0) p = p.reverse(); // sens constant : les murs regardent dehors
    const cx = p.reduce((a, q) => a + q[0], 0) / p.length, cz = p.reduce((a, q) => a + q[1], 0) / p.length, A = Math.abs(area(p));
    // dégager l'avenue, le parvis, le pied et le haut des escaliers
    if ((cx > 2 && cx < 172 && cz > -5.5 && cz < 13) || (cx > -14 && cx < 3 && cz > -15 && cz < 21)) continue;
    const t = ((cx - STAIRS.x0) * (STAIRS.x1 - STAIRS.x0) + (cz - STAIRS.z0) * (STAIRS.z1 - STAIRS.z0)) / ((STAIRS.x1 - STAIRS.x0) ** 2 + (STAIRS.z1 - STAIRS.z0) ** 2);
    if (t > -0.3 && t < 1.1 && Math.hypot(cx - STAIRS.x0 - t * (STAIRS.x1 - STAIRS.x0), cz - STAIRS.z0 - t * (STAIRS.z1 - STAIRS.z0)) < 6) continue;
    if (Math.hypot(cx - 214, cz - 53) < 7) continue;
    zone(cx); const m = near(cx, cz) ? M : far, detail = near(cx, cz, 4), k = r();
    const ys = p.map((q) => ground(q[0], q[1])), lo = Math.min(...ys) - 0.4, hi = Math.max(...ys);
    if (inMarket(cx, cz) && isRect && A < 120) { pavilion(p, cx, cz, hi, k); continue; }
    const floors = Math.max(1, Math.min(5, Math.round((tall - 5.15) * 2.4 + (A > 90 ? 1.2 : 0.7) + k * 0.9))), top = hi + floors * 3.05, color = (real ? REAL_WALLS : WALLS)[Math.floor(k * 97) % 11]!, roof = ROOFS[Math.floor(k * 61) % ROOFS.length]!;
    p.forEach((a, i) => {
      const c = p[(i + 1) % p.length]!, mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, oz = c[0] - a[0], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const onAvenue = mx > 2 && mx < 200 && ((mz < -4 && mz > -14 && oz / L > 0.8) || (mz > 12 && mz < 21 && oz / L < -0.8)) && L > 4 && floors > 1;
      (real ? wallReal : wall)(m, a, c, lo, top, floors, color, onAvenue ? 'arcade' : detail ? 'windows' : 'plain', Math.floor(k * 41) + i);
      const y = [lo, top] as const; if (detail) hard([a[0], y[0], a[1]], [c[0], y[0], c[1]], [c[0], y[1], c[1]], [a[0], y[0], a[1]], [c[0], y[1], c[1]], [a[0], y[1], a[1]]);
    });
    m.use('tuile'); if (isRect && p.length === 4) { // toit de tuiles à quatre pans, avec un débord
      const R4 = [...p].reverse(), e = (i: number, j: number) => Math.hypot(R4[j]![0] - R4[i]![0], R4[j]![1] - R4[i]![1]), long = e(0, 1) >= e(1, 2) ? 0 : 1, q = [0, 1, 2, 3].map((i) => R4[(i + long) % 4]!), W = Math.min(e(0, 1), e(1, 2)), Ln = Math.max(e(0, 1), e(1, 2));
      const ov = 0.42, out = q.map(([x, z]): V3 => { const l = Math.hypot(x - cx, z - cz) || 1; return [x + ((x - cx) / l) * ov * 1.4, top - 0.12, z + ((z - cz) / l) * ov * 1.4]; }), rh = Math.min(3.4, W * 0.42) + 0.3, f = Math.min(0.5, (W * 0.42) / Ln);
      const mid = (i: number, j: number): P2 => [(q[i]![0] + q[j]![0]) / 2, (q[i]![1] + q[j]![1]) / 2], a = mid(3, 0), b2 = mid(1, 2), R0: V3 = [a[0] + (b2[0] - a[0]) * f, top + rh, a[1] + (b2[1] - a[1]) * f], R1: V3 = [b2[0] + (a[0] - b2[0]) * f, top + rh, b2[1] + (a[1] - b2[1]) * f];
      const face = (...v: V3[]) => { if (v.length === 4) m.quad(v[0]!, v[1]!, v[2]!, v[3]!, roof); else m.tri(v[0]!, v[1]!, v[2]!, roof); if (detail) hard(...(v.length === 4 ? [v[0]!, v[1]!, v[2]!, v[0]!, v[2]!, v[3]!] : v)); };
      face(out[0]!, out[1]!, R1, R0); face(out[1]!, out[2]!, R1); face(out[2]!, out[3]!, R0, R1); face(out[3]!, out[0]!, R0);
      if (detail) { m.use('bois'); if (!lite) m.quad(out[3]!, out[2]!, out[1]!, out[0]!, 0x4a3226); if (k > 0.45 && A > 12) { m.use('brique'); const h: V3 = [cx + (R0[0] - cx) * 0.6, top + rh * 0.6, cz + (R0[2] - cz) * 0.6]; m.box(h[0], h[1], h[2], 0.6, 1.5, 0.6, 0x9c5a44); } }
    } else { // plan compliqué : toit plat et acrotère
      m.use('enduit'); const f = THREE.ShapeUtils.triangulateShape(p.map(([x, z]) => new THREE.Vector2(x, z)), []);
      for (const [a, b2, c] of f) { const v = [a!, b2!, c!].map((i): V3 => [p[i]![0], top, p[i]![1]]); const up = (v[1]![2] - v[0]![2]) * (v[2]![0] - v[0]![0]) - (v[1]![0] - v[0]![0]) * (v[2]![2] - v[0]![2]) > 0; const w = up ? v : [v[0]!, v[2]!, v[1]!]; m.tri(w[0]!, w[1]!, w[2]!, real ? 0x9a8a78 : roof, 0.92); if (detail) hard(...w); }
      if (detail) p.forEach((a, i) => { const c = p[(i + 1) % p.length]!; m.quad([a[0], top, a[1]], [c[0], top, c[1]], [c[0], top + 0.5, c[1]], [a[0], top + 0.5, a[1]], 0xf1e6cc); m.quad([c[0], top, c[1]], [a[0], top, a[1]], [a[0], top + 0.5, a[1]], [c[0], top + 0.5, c[1]], 0xd9ccb0); });
    }
    m.use('divers');
  }
  // tas de fruits en pyramide (instances)
  function heap(x: number, y: number, z: number, c: number) { const d = 0.115; for (const [n, l] of [[3, 0], [2, 1], [1, 2]] as const) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) fruit.push({ x: x + (i - (n - 1) / 2) * d, y: y + 0.04 + l * 0.085, z: z + (j - (n - 1) / 2) * d, c }); }
  // halle de marché : toit sur poteaux, étals de fruits dessous
  function pavilion(p: P2[], cx: number, cz: number, y: number, k: number) {
    const e = Math.hypot(p[1]![0] - p[0]![0], p[1]![1] - p[0]![1]), f = Math.hypot(p[2]![0] - p[1]![0], p[2]![1] - p[1]![1]), L = Math.max(e, f), W = Math.max(1.5, Math.min(e, f) * 0.92), d = e >= f ? [p[1]![0] - p[0]![0], p[1]![1] - p[0]![1]] : [p[2]![0] - p[1]![0], p[2]![1] - p[1]![1]], yaw = Math.atan2(-d[1]!, d[0]!);
    const h = 2.7, rh = 0.85, a = L / 2 + 0.25, b = W / 2 + 0.25, roof = k > 0.5 ? 0xb4573c : 0x9c4a34; M.at(cx, y, cz, yaw); M.use('tuile');
    M.quad([-a, h, b], [a, h, b], [a, h + rh, 0], [-a, h + rh, 0], roof); M.quad([a, h, -b], [-a, h, -b], [-a, h + rh, 0], [a, h + rh, 0], roof, 0.94); M.use('bois'); if (real) { M.quad([a, h - 0.03, b], [-a, h - 0.03, b], [-a, h + rh - 0.03, 0], [a, h + rh - 0.03, 0], 0x8a6248, 0.6); M.quad([-a, h - 0.03, -b], [a, h - 0.03, -b], [a, h + rh - 0.03, 0], [-a, h + rh - 0.03, 0], 0x8a6248, 0.6); } M.tri([a, h, b], [a, h, -b], [a, h + rh, 0], 0xf1e6cc); M.tri([-a, h, -b], [-a, h, b], [-a, h + rh, 0], 0xf1e6cc);
    for (let s = -a + 0.4; s <= a; s += Math.max(2.4, (2 * a - 0.8) / Math.max(1, Math.round((2 * a - 0.8) / 3)))) for (const sd of [-1, 1]) M.box(s, 0, sd * (b - 0.32), 0.14, h, 0.14, 0x6b4a34);
    const cols = [0xe8a02a, 0xd8483a, 0x6f9e3c, 0xf0cf52, 0x8c4a7a, 0xe37b36];
    for (let s = -a + 1; s < a - 0.6; s += 1.7) { const w = Math.min(0.9, W - 0.5); M.box(s, 0, 0, 1.35, 0.78, w, 0x8a6038); for (let q = 0; q < (lite ? 1 : 3); q++) { const c = cols[Math.floor(k * 31 + q + s * 3.1 + 60) % 6]!, X = s - 0.42 + q * 0.42; if (real) heap(cx + Math.cos(yaw) * X, y + 0.8, cz - Math.sin(yaw) * X, c); else M.cone(X, 0.78, 0, 0.21, 0.05, 0.24, 6, c); } }
    M.at(0, 0, 0); M.use('divers'); boxes.push({ x: cx, y: y + 0.4, z: cz, w: L - 0.8, h: 0.8, d: Math.min(0.9, W - 0.5), yaw });
  }

  /* ---------- gare de Soarano ---------- */
  zone(-10); M.at(-19, 0, 3.6, 0); M.use('enduit');
  M.box(0, 0, 0, 8, 7, 34, 0xe9d3a6); M.box(0.6, 0, 0, 8.4, 10.5, 9, 0xf0dfba);
  for (const z of [-15, 15]) M.box(0.4, 0, z, 8.6, 8.6, 5.4, 0xf0dfba);
  M.use('tuile'); const hip = (z: number, w: number, d: number, y: number, h: number) => { const a = w / 2 + 0.4, b = d / 2 + 0.4; const t: V3[] = [[-a, y, z + b], [a, y, z + b], [a, y, z - b], [-a, y, z - b]], top: V3 = [0, y + h, z]; for (let i = 0; i < 4; i++) M.tri(t[i]!, t[(i + 1) % 4]!, top, 0x8f4431, 1 - (i % 2) * 0.05); };
  M.quad([-4.4, 7, 17.4], [4.4, 7, 17.4], [0, 10, 15], [0, 10, 15], 0x9c4a34); M.quad([4.4, 7, 17], [4.4, 7, -17], [0, 9.6, -17], [0, 9.6, 17], 0x9c4a34); M.quad([-4.4, 7, -17], [-4.4, 7, 17], [0, 9.6, 17], [0, 9.6, -17], 0x9c4a34);
  hip(0, 8.4, 9, 10.5, 4.4); hip(-15, 8.6, 5.4, 8.6, 3); hip(15, 8.6, 5.4, 8.6, 3);
  M.use('divers'); for (let i = -5; i <= 5; i++) { const z = i * 2.75, x = Math.abs(i) < 2 ? 4.84 : Math.abs(i) === 5 || Math.abs(i) === 6 ? 4.74 : 4.04, w = 0.85, h = 2.6; M.quad([x, 0, z + w], [x, 0, z - w], [x, h, z - w], [x, h, z + w], 0x3a2f2c); for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI, b = ((k + 1) / 6) * Math.PI; M.tri([x, h, z], [x, h + Math.sin(a) * w, z + Math.cos(a) * w], [x, h + Math.sin(b) * w, z + Math.cos(b) * w], 0x3a2f2c); } if (real) { M.use('ouvertures'); M.panel([x + 0.03, 0, z + w], [x + 0.03, 0, z - w], [x + 0.03, h, z - w], [x + 0.03, h, z + w], 3, 0, 0x7c5a3e); M.panel([x + 0.02, 4.4, z + 0.6], [x + 0.02, 4.4, z - 0.6], [x + 0.02, 6.1, z - 0.6], [x + 0.02, 6.1, z + 0.6], i % 2 ? 1 : 0, 0); M.use('enduit'); M.box(x + 0.06, 4.24, z, 0.2, 0.16, 1.6, 0xfdf6e6); M.use('divers'); } else M.quad([x, 4.4, z + 0.5], [x, 4.4, z - 0.5], [x, 5.9, z - 0.5], [x, 5.9, z + 0.5], 0x46606e); }
  // horloge
  for (const [r0, c, o] of [[1.25, 0x6b3f2c, 4.86], [1.08, 0xfdf6e4, 4.9]] as const) for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2, b = ((k + 1) / 14) * Math.PI * 2; M.tri([o, 8.4, 0], [o, 8.4 + Math.sin(a) * r0, Math.cos(a) * r0], [o, 8.4 + Math.sin(b) * r0, Math.cos(b) * r0], c); }
  M.box(4.95, 8.35, 0, 0.05, 0.8, 0.1, 0x26303a); M.box(4.95, 8.35, -0.26, 0.05, 0.1, 0.55, 0x26303a);
  M.at(0, 0, 0); boxes.push({ x: -19, y: 5, z: 3.6, w: 9.2, h: 10, d: 36, yaw: 0 });

  /* ---------- escaliers d'Antaninarenina ---------- */
  const S = STAIRS, sl = Math.hypot(S.x1 - S.x0, S.z1 - S.z0), dx = (S.x1 - S.x0) / sl, dz = (S.z1 - S.z0) / sl, yaw = Math.atan2(-dz, dx), hAt = (s: number) => ground(S.x0 + dx * s, S.z0 + dz * s);
  const steps = Math.round(sl / 0.52); let prev = 0.06;
  for (let i = 0; i < steps; i++) { // chaque marche est au-dessus du terrain ; on marche sur une rampe lisse
    const s = ((i + 0.5) / steps) * sl, y = Math.max(prev, hAt(s + 0.3) + 0.1), l = sl / steps; prev = y;
    zone(226); M.at(S.x0 + dx * s, 0, S.z0 + dz * s, yaw); M.use('pave'); const lo = hAt(s) - 1.1; M.box(0, lo, 0, l + 0.02, y - lo, S.w, i % 9 === 8 ? 0xe2d8c4 : 0xcfc3ad);
    M.use('brique'); for (const sd of [-1, 1]) M.box(0, lo, sd * (S.w / 2 + 0.22), l + 0.02, y - lo + 0.75, 0.44, real ? 0xb24a31 : 0xb79a78); if (real) { M.use('enduit'); for (const sd of [-1, 1]) M.box(0, y + 0.75, sd * (S.w / 2 + 0.22), l + 0.02, 0.1, 0.56, 0xe6dac4); } M.use('divers');
    if (i % 5 === 0) M.box(0, y, 0, 0.09, 0.95, 0.09, 0x2f4a55); M.box(0, y + 0.93, 0, l + 0.06, 0.07, 0.07, 0x2f4a55);
    const n = (o: number, q: number): V3 => [S.x0 + dx * (s + q) - dz * o, 0, S.z0 + dz * (s + q) + dx * o], up = (v: V3, e: number): V3 => [v[0], e, v[2]], y1 = Math.max(y, hAt(s + l + 0.3) + 0.1);
    const A = up(n(-S.w / 2, -l / 2), y), B = up(n(S.w / 2, -l / 2), y), C = up(n(S.w / 2, l / 2), y1), D = up(n(-S.w / 2, l / 2), y1); hard(A, B, C, A, C, D);
    for (const sd of [-1, 1]) { const o = sd * (S.w / 2 + 0.05), a = n(o, -l / 2), b = n(o, l / 2); hard(up(a, lo), up(b, lo), up(b, y + 0.8), up(a, lo), up(b, y + 0.8), up(a, y + 0.8)); }
  }
  M.at(0, 0, 0);

  /* ---------- jardin en haut, arbres, réverbères, bancs, parasols ---------- */
  const tree = (m: Mesher, x: number, z: number, s: number, violet: boolean, seed: number) => {
    if (real) { trees.push([x, ground(x, z) - 0.05, z, s * 0.95, violet, !violet && seed % 5 === 0]); return; }
    const y = ground(x, z), c = violet ? [0x9a7bd6, 0x8767c4, 0xb094e4] : [0x5f8f45, 0x4f7d3e, 0x77a552];
    m.cone(x, y - 0.2, z, 0.24 * s, 0.13 * s, 2.5 * s, 5, 0x6b4d38); const n = lite ? 2 : 4;
    for (let i = 0; i < n; i++) { const a = seed + (i / n) * 6.28, q = i ? 1.05 * s : 0; m.blob(x + Math.cos(a) * q, y + (i ? 3.1 : 3.9) * s, z + Math.sin(a) * q, 1.35 * s, 1.05 * s, 1.35 * s, c[i % 3]!, seed + i); }
    if (violet && !lite) for (let i = 0; i < 7; i++) { const a = seed * 3 + i * 1.7, q = 0.6 + ((seed * 7 + i * 3) % 5) * 0.35; m.at(x + Math.cos(a) * q, y + 0.03 + (z > 1 && z < 7.5 ? 0.02 : 0), z + Math.sin(a) * q, a); m.quad([-0.14, 0, 0.1], [0.14, 0, 0.1], [0.14, 0, -0.1], [-0.14, 0, -0.1], 0xb094e4); m.at(0, 0, 0); }
  };
  for (let x = 34.5, i = 0; x < 166; x += 10.5, i++) if (Math.abs(x - 47) > 4 && Math.abs(x - 104) > 4 && Math.abs(x - 131) > 4 && Math.abs(x - 76) > 3) { tree(M, x, 4.4, 0.92 + r() * 0.2, i % 3 !== 1, i * 1.3); boxes.push({ x, y: 1.5, z: 4.4, w: 0.45, h: 3, d: 0.45, yaw: 0 }); }
  for (const [x, z] of [[206, 57], [222, 63], [209, 46], [226, 47], [203, 50], [180, 34], [252, 30], [246, 46], [-10, -12], [-10, 18]] as const) { tree(M, x, z, 1.05 + r() * 0.3, r() < 0.6, x); if (near(x, z, 0)) boxes.push({ x, y: ground(x, z) + 1.5, z, w: 0.45, h: 3, d: 0.45, yaw: 0 }); }
  for (let i = 0; i < (lite ? 60 : 170); i++) { const x = -60 + r() * 350, z = r() < 0.55 ? -62 - r() * 44 : 78 + r() * 58; tree(far, x, z, 0.9 + r() * 0.7, r() < 0.12, i); }
  const lamp = (x: number, z: number) => { zone(x); const y = ground(x, z); if (real) { M.cone(x, y, z, 0.2, 0.13, 0.5, 10, 0x26332f); lamps.push([x - 0.7, y + 3.5, z], [x + 0.7, y + 3.5, z]); } M.cone(x, y, z, 0.13, 0.07, 4, 6, 0x2f4a55); M.box(x, y + 3.85, z, 1.5, 0.07, 0.07, 0x2f4a55); M.use('lampe'); for (const s of [-0.7, 0.7]) M.cone(x + s, y + 3.45, z, 0.1, 0.22, 0.4, 6, 0xffe9b0); M.use('divers'); };
  for (let x = 18; x < 166; x += 21) lamp(x, 1.9); for (let x = 28.5; x < 166; x += 21) lamp(x, 6.9);
  for (let x = 24; x < 160; x += 21) { zone(x); M.use('bois'); M.box(x, 0.42, 6.2, 1.7, 0.09, 0.5, 0x8a5a38); M.box(x, 0.5, 6.48, 1.7, 0.5, 0.07, 0x8a5a38); M.use('divers'); for (const s of [-0.7, 0.7]) M.box(x + s, 0, 6.2, 0.1, 0.45, 0.45, 0x2f4a55); }
  // poteaux de bois et fils qui pendent, le long du trottoir sud
  const POLES: [number, number][] = [[6, 14.2], [38, 14.2], [97, 13.9], [130, 13.9], [176, 12.6], [208, 13.2], [240, 13.6]];
  POLES.forEach(([x, z], i) => {
    zone(x); M.use('bois'); M.cone(x, 0, z, 0.14, 0.1, 7.4, 6, 0x4a3428); M.box(x, 6.7, z, 0.12, 0.12, 1.7, 0x4a3428); M.use('divers'); if (i % 2) M.box(x + 0.2, 5.4, z, 0.34, 0.8, 0.34, 0x6d7378); boxes.push({ x, y: 3, z, w: 0.3, h: 6, d: 0.3, yaw: 0 });
    const q = POLES[i + 1]; if (!q) return;
    for (const o of [-0.7, 0, 0.7]) for (let k = 0; k < 6; k++) { const t0 = k / 6, t1 = (k + 1) / 6, h = (t: number) => 6.85 - Math.sin(t * Math.PI) * 0.9, X = (t: number) => x + (q[0] - x) * t, Z = (t: number) => z + o + (q[1] - z) * t; M.quad([X(t0), h(t0), Z(t0)], [X(t1), h(t1), Z(t1)], [X(t1), h(t1) + 0.035, Z(t1)], [X(t0), h(t0) + 0.035, Z(t0)], 0x2a211d); M.quad([X(t1), h(t1), Z(t1)], [X(t0), h(t0), Z(t0)], [X(t0), h(t0) + 0.035, Z(t0)], [X(t1), h(t1) + 0.035, Z(t1)], 0x2a211d); }
  });
  const parasol = (x: number, z: number, i: number) => { zone(x); const y = ground(x, z), c = AWN[i % 5]!; M.cone(x, y, z, 0.05, 0.05, 2.3, 5, 0xdad2c0); M.cone(x, y + 2.05, z, 1.45, 0, 0.62, real ? 16 : 8, c, [c, 0xf6efdd]); if (real) for (let q = 0; q < 16; q++) { const a = (q / 16) * 6.2832, b = ((q + 1) / 16) * 6.2832, k = q % 2 ? 0xf6efdd : c, A: V3 = [x + Math.cos(a) * 1.45, y + 2.05, z + Math.sin(a) * 1.45], B: V3 = [x + Math.cos(b) * 1.45, y + 2.05, z + Math.sin(b) * 1.45]; M.quad([A[0], y + 1.9, A[2]], [B[0], y + 1.9, B[2]], B, A, k, 0.9); M.quad([B[0], y + 1.9, B[2]], [A[0], y + 1.9, A[2]], A, B, k, 0.9); M.tri(A, B, [x, y + 2.64, z], k, 0.6); } M.use('bois'); M.box(x, y, z + 0.5, 1.5, 0.7, 0.7, 0x8a6038); M.use('divers'); for (let q = 0; q < 3; q++) { const f = [0xe8a02a, 0x6f9e3c, 0xd8483a][(q + i) % 3]!; if (real) heap(x - 0.45 + q * 0.45, y + 0.72, z + 0.5, f); else M.cone(x - 0.45 + q * 0.45, y + 0.7, z + 0.5, 0.19, 0.04, 0.22, 6, f); } boxes.push({ x, y: y + 0.4, z: z + 0.5, w: 1.5, h: 0.8, d: 0.7, yaw: 0 }); };
  [[196, -13], [199, -9.5], [204, -7.4], [209, -6.2], [193, -9.5], [214, 10.8], [209.5, 11.4], [224, 11.4], [66, 16.6], [58, 13.5]].forEach(([x, z], i) => parasol(x!, z!, i));

  /* ---------- horizon : ville haute et palais, collines ---------- */
  far.at(318, ground(300, 138), 176, -0.5); // Rova, silhouette stylisée
  far.cone(0, -34, 0, 95, 40, 46, real ? 32 : 9, real ? 0x5d6b3c : 0x8aa06a); far.use('enduit'); far.box(0, 11, 0, 26, 17, 20, 0xcdbfa6); for (const [x, z] of [[-13, -10], [13, -10], [-13, 10], [13, 10]] as const) { far.use('enduit'); far.box(x, 11, z, 6, 22, 6, 0xd8cbb2); far.use('divers'); far.cone(x, 33, z, 4.4, 0, 5, 4, 0x6b5a55); } far.cone(0, 28, 0, 17, 2, 9, 4, 0x6b5a55); for (let i = -4; i <= 4; i++) for (const y of [15, 21]) { far.box(-13.05, y, i * 2.1, 0.2, 2.6, 1, 0xffc25e); far.box(i * 2.7, y, -10.05, 1.1, 2.6, 0.2, 0xffc25e); }
  far.use('divers'); for (let i = 0; i < 26; i++) { const a = r() * 6.28, q = 30 + r() * 55; far.use(i % 3 ? 'brique' : 'enduit'); far.box(Math.cos(a) * q, 12 - (q - 30) * 0.85, Math.sin(a) * q, 5 + r() * 4, 5 + r() * 4, 5 + r() * 4, WALLS[i % 9]!); }
  far.at(0, 0, 0); far.use('divers');
  if (!real) for (let i = 0; i < 22; i++) { const a = (i / 22) * 6.28 + 0.2, q = 380 + r() * 130, R = 70 + r() * 70; far.cone(105 + Math.cos(a) * q, -14, 10 + Math.sin(a) * q, R, R * 0.3, 26 + r() * 34, 7, [0x9fb07a, 0x8fa36f, 0xb09a72][i % 3]!); }
  const plain = new THREE.Mesh(new THREE.CircleGeometry(620, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: real ? 0x6d6a42 : 0xa3a773, roughness: 1 })); plain.position.set(105, -0.35, 15); plain.userData.noCast = true; group.add(plain);

  const near3 = M.mesh(), far3 = far.mesh(); far3.traverse((o) => { o.userData.noCast = true; o.castShadow = false; }); group.add(near3, far3);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2)); sg.computeVertexNormals();
  const signs = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ map: st, roughness: 0.8, side: THREE.DoubleSide })); signs.userData.noCast = true; group.add(signs);
  if (real) group.add(hills());
  return { group, solidPos: Float32Array.from(solid), signs, boxes, fruit, trees, lamps };
}

/** Collines des hautes terres à l'horizon, pour les styles réalistes. */
function hills(): THREE.Mesh {
  const n = 160, rings = 9, pos: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color(), h = (a: number, k: number) => (Math.sin(a * 3 + k) * 0.4 + Math.sin(a * 7.3 + k * 2.1) * 0.28 + Math.sin(a * 17.1 + k * 4.3) * 0.12 + Math.sin(a * 41 + k) * 0.05 + 0.62);
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, t = j / rings, q = 330 + t * 330, y = -4 + 62 * Math.pow(t, 0.8) * h(a, 1.7) * (1 - 0.2 * t) + 16 * t * h(a * 2, t * 5); pos.push(105 + Math.cos(a) * q, y, 15 + Math.sin(a) * q); const g = h(a * 5, j * 1.7); c.setHex(g > 0.75 ? 0x8a6a45 : g > 0.5 ? 0x77733f : 0x566637); col.push(c.r, c.g, c.b); }
  for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })); m.userData.noCast = true; return m;
}
