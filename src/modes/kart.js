// Kart racing: 3 laps of one of the Tana circuits, item boxes, boost pads, drifts and mini-turbos.
import { TRACKS } from '../tracks.js';
import { realData, heightAt } from '../real.js';
import { leafTex, grassTex, MOBILE, addMacro } from '../gfx.js';
import { VEHICLES, vehicleId, makeVehicle } from '../vehicles.js';
import { natureReady, roadMaterial, plantTrees, guardRail, Fx, wind } from '../nature.js';
import { humansReady, makeCrowd } from '../human.js';
import { placeOf, dressTrack, paveMaterial } from '../ultra.js';
import { waterMaterial, mirrorSurface } from '../light.js';
import { compact, mergeUnder } from '../batch.js';
import { ITEMS, pickItem, startResult, DRIFT, driftLevel, band, RAMP, rampSpots, makeRamp, makeZebu, makeShield } from '../karting.js';
import { THREE, makeTag, sceneWithSky, followSun, enableShadows, tex, makeHouse, blobGeo, makeLabel, rng, glow, COLORS, RoundedBoxGeometry } from '../gfx.js';
const spinIcon = () => { const L = Object.values(ITEMS); return L[Math.floor(performance.now() / 70) % L.length].icon; };

const N = 900, HALF = 8, WALL = 15;
// weight against an average car: decides who is pushed aside
const MASS = { kart: 0.55, taxi: 1, gt: 1.1, buggy: 1.35, formula: 0.75, tandraka: 0.7, omby: 1.5, taxibe: 1.9, sifaka: 0.95, fosa: 1.1, voromahery: 1.15, antsantsa: 1, scrambler: 0.4, cross: 0.35, route: 0.5 };
// soft suspensions lean more
const SOFT = { kart: 0.3, formula: 0.3, antsantsa: 0.4, gt: 0.7, voromahery: 0.75, sifaka: 0.9, fosa: 1, buggy: 1.4, omby: 1.4, taxibe: 1.7, taxi: 1.45, tandraka: 1.2 };
const massOf = (k) => MASS[k.veh] || 1;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function flagTex() {
  const c = document.createElement('canvas'); c.width = 96; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 32, 64); g.fillStyle = '#fc3d32'; g.fillRect(32, 0, 64, 32); g.fillStyle = '#007e3a'; g.fillRect(32, 32, 64, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const fmt = (s) => (s == null ? '—' : `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`);

// a hill made in code for the circuits that climb: same shape on every device
function madeHill(T) {
  const { x: hx, z: hz, h, r: R } = T.relief, G = 161, gsize = 640, gx0 = hx - 320, gz0 = hz - 320, grid = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const x = gx0 + (i * gsize) / (G - 1), z = gz0 + (j * gsize) / (G - 1), d = Math.hypot(x - hx, (z - hz) * 1.15) / R; grid[j * G + i] = h * Math.exp(-d * d * 1.4) + 1.1 * Math.sin(x * 0.031) * Math.cos(z * 0.027); }
  return { G, gx0, gz0, gsize, grid };
}

export default class Kart {
  static title = 'Course de karts'; static icon = '🏎';
  static goal = 'Accélérez juste avant le feu vert pour un départ canon.';

  constructor(ctx) {
    this.ctx = ctx; this.r = rng(ctx.seed);
    this.T0 = TRACKS[ctx.track] || TRACKS.anosy;
    this.wall = this.T0.wall || WALL; this.ultra = !!ctx.rich; this.place = this.ultra ? placeOf(ctx.track in TRACKS ? ctx.track : 'anosy') : null;
    this.scene = sceneWithSky(ctx.renderer, this.T0.sky, this.T0.fog);
    if (this.ultra) { this.scene.userData.moodId = this.place.mood; if (this.T0.real) this.place = { ...this.place, houses: 0, walk: 0, earth: 0, lamps: 0 }; }
    this.diff = ctx.diff || null; this.trial = !!ctx.trial; this.variant = this.trial ? 'race' : ctx.variant || 'race'; this.nextOut = 30; this.ended = null;
    const rd = this.T0.real ? realData(this.T0.real) : null;
    // a copy of the terrain, carved flat under the circuit
    this.real = rd; this.terrain = rd && rd.grid ? { ...rd, grid: rd.grid.slice() } : this.T0.relief ? madeHill(this.T0) : null;
    this.hazards = new Map(); this.uid = 0; this.firstFinish = null;
    this.buildTrack();
    this.buildRamps();
    this.buildDecor();
    if (this.trial) { for (const b of this.boxes) this.scene.remove(b.mesh); this.boxes = []; this.laps = 3; }
    enableShadows(this.scene); for (const b of this.boxes) b.mesh.userData.keep = true; if (ctx.rich) mergeUnder(this.scene, { cell: 130 });
  }

  // flatten the terrain under the circuit and blend it into the hills around
  carve() {
    const d = this.terrain, G = d.G, cell = d.gsize / (G - 1), g = d.grid;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const x = d.gx0 + i * cell, z = d.gz0 + j * cell;
      let best = 1e18, bi = 0; for (let k = 0; k < N; k += 3) { const p = this.P[k], q = (x - p.x) ** 2 + (z - p.z) ** 2; if (q < best) { best = q; bi = k; } }
      const dist = Math.sqrt(best), road = this.Y[bi] - 0.08;
      // dug out under the asphalt, so that no hill pokes through the road between two grid points
      if (dist < HALF - 0.4) g[j * G + i] = road - 0.55;
      else if (dist < this.wall + 5) g[j * G + i] = road;
      else if (dist < this.wall + 26) { const t = (dist - this.wall - 5) / 21, s = t * t * (3 - 2 * t); g[j * G + i] = road + (g[j * G + i] - road) * s; }
    }
  }
  groundAt(x, z) { return this.terrain ? heightAt(this.terrain, x, z) : 0; }

  /* ---------- track ---------- */
  buildTrack() {
    const ctrl = this.T0.ctrl;
    const curve = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
    this.P = []; this.T = []; this.Nn = [];
    for (let i = 0; i < N; i++) {
      const p = curve.getPointAt(i / N), t = curve.getTangentAt(i / N);
      this.P.push(p); this.T.push(t); this.Nn.push(new THREE.Vector3(-t.z, 0, t.x));
    }
    this.len = curve.getLength();
    // short circuits get more laps so every race lasts about the same time
    this.laps = this.variant !== 'race' ? 999 : Math.max(3, Math.min(6, Math.round(2600 / this.len)));
    // minimap: the loop scaled into a 100 x 100 box
    { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of this.P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      const sc = 88 / Math.max(x1 - x0, z1 - z0), ox = 50 - ((x0 + x1) / 2) * sc, oz = 50 - ((z0 + z1) / 2) * sc;
      this.map = (x, z) => [(x * sc + ox).toFixed(1), (z * sc + oz).toFixed(1)];
      this.mapPath = 'M' + this.P.filter((_, i) => i % 6 === 0).map((p) => this.map(p.x, p.z).join(' ')).join('L') + 'Z'; }
    // height of the road along the loop: terrain under the centre line, smoothed twice
    this.Y = new Float32Array(N);
    if (this.terrain) {
      let y = this.P.map((p) => heightAt(this.terrain, p.x, p.z));
      for (let pass = 0; pass < 3; pass++) { const w = 18, o = new Float32Array(N); for (let i = 0; i < N; i++) { let t = 0; for (let k = -w; k <= w; k++) t += y[(i + k + N) % N]; o[i] = t / (2 * w + 1); } y = o; }
      this.Y = Float32Array.from(y);
      this.carve();
    }
    // road ribbon with UVs
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const k = i % N, p = this.P[k], n = this.Nn[k];
      for (const sd of [-1, 1]) { pos.push(p.x + n.x * HALF * sd, 0.02 + this.Y[k], p.z + n.z * HALF * sd); uv.push(sd < 0 ? 0 : 2, (i / N) * this.len / 8); }
      if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const asph = tex.asphalt(); asph.repeat.set(1, 1);
    const road = new THREE.Mesh(g, this.ultra && this.place.road === 'pave' ? paveMaterial() : natureReady() ? roadMaterial() : new THREE.MeshStandardMaterial({ map: asph, roughness: 0.85 })); road.userData.noCast = true; this.scene.add(road);
    // rain puddles and what they reflect, where the circuit is level
    this.level = !this.Y.some((y) => Math.abs(y) > 0.02); this.scene.userData.slope = !this.level; if (this.level) { road.material.userData.puddle = true; mirrorSurface(this.scene, road, 0.02); }
    // centre dashes and curbs (red / white)
    const dash = new THREE.InstancedMesh(new THREE.PlaneGeometry(3, 0.3).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.6 }), Math.floor(N / 6));
    const curb = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 0.22, 1.3, 2, 0.06), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), Math.floor(N / 2) * 2);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    let di = 0, ci = 0;
    for (let i = 0; i < N; i++) {
      const p = this.P[i], ang = Math.atan2(-this.T[i].z, this.T[i].x);
      q.setFromAxisAngle(up, ang);
      if (i % 6 === 0 && di < dash.count) { m.compose(new THREE.Vector3(p.x, 0.04 + this.Y[i], p.z), q, new THREE.Vector3(1, 1, 1)); dash.setMatrixAt(di++, m); }
      if (i % 2 === 0) for (const sd of [-1, 1]) {
        const n = this.Nn[i];
        m.compose(new THREE.Vector3(p.x + n.x * (HALF + 0.6) * sd, 0.1 + this.Y[i], p.z + n.z * (HALF + 0.6) * sd), q, new THREE.Vector3(this.len / N * 2.05, 1, 1));
        curb.setMatrixAt(ci, m); curb.setColorAt(ci, c.setHex((i / 2) % 2 ? 0xd8343b : 0xf4f1ea)); ci++;
      }
    }
    dash.userData.noCast = true; if (!(this.ultra && this.place.walk)) this.scene.add(dash, curb);
    if (this.ultra && this.place.walk) { /* iron barriers and sidewalks come with the town */ }
    else if (natureReady()) {
      // steel rails, painted red and white where the road bends, and tyre stacks outside the tight corners
      const bend = (i) => { const a = this.T[(i + N - 9) % N], b = this.T[(i + 9) % N]; return a.x * b.x + a.z * b.z < 0.93; };
      this.scene.add(guardRail(this.P, this.Nn, this.Y, this.wall + 0.75, bend));
      const spots = []; for (let i = 0; i < N; i += 2) { const a = this.T[(i + N - 9) % N], b = this.T[(i + 9) % N], turn = a.x * b.z - a.z * b.x; if (Math.abs(turn) > 0.55) spots.push([i, turn > 0 ? -1 : 1]); }
      const tg = new THREE.TorusGeometry(0.42, 0.2, 8, 16).rotateX(Math.PI / 2), ty = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), Math.max(1, spots.length * 3)); let ti = 0; ty.count = spots.length * 3;
      for (const [i, sd] of spots) for (let h = 0; h < 3; h++) { const p = this.P[i], n = this.Nn[i]; m.makeTranslation(p.x + n.x * (this.wall + 0.35) * sd, 0.2 + h * 0.38 + this.Y[i], p.z + n.z * (this.wall + 0.35) * sd); ty.setMatrixAt(ti, m); ty.setColorAt(ti++, c.setHex(h === 1 && i % 4 ? 0xd9d6cf : 0x17181a)); }
      this.scene.add(ty);
    } else {
    // tyre walls along the outside of the run-off area
    const wall = new THREE.InstancedMesh(new THREE.TorusGeometry(0.5, 0.25, 10, 20).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 }), Math.floor(N / 3) * 4);
    let wi = 0;
    for (let i = 0; i < N; i += 3) for (const sd of [-1, 1]) for (const hh of [0.25, 0.75]) {
      const p = this.P[i], n = this.Nn[i];
      m.compose(new THREE.Vector3(p.x + n.x * (this.wall + 0.8) * sd, hh + this.Y[i], p.z + n.z * (this.wall + 0.8) * sd), q.identity(), new THREE.Vector3(1, 1, 1));
      wall.setMatrixAt(wi++, m);
    }
    this.scene.add(wall);
    }
    // start line (checkered) + gantry
    const sl = new THREE.Mesh(new THREE.PlaneGeometry(2.2, HALF * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: (() => { const t = tex.checker(); t.repeat.set(1, 4); return t; })(), roughness: 0.6 }));
    sl.position.set(this.P[0].x, 0.05 + this.Y[0], this.P[0].z); sl.rotation.y = Math.atan2(-this.T[0].z, this.T[0].x); sl.userData.noCast = true; this.scene.add(sl);
    const gantry = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0xc9ccc4, metalness: 0.8, roughness: 0.3 });
    for (const sd of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 7, 16), steel); post.position.set(0, 3.5, sd * (HALF + 1.5)); gantry.add(post); }
    const beam = new THREE.Mesh(new RoundedBoxGeometry(1, 1.6, HALF * 2 + 4, 3, 0.2), new THREE.MeshStandardMaterial({ color: this.ultra ? 0x4a2418 : 0x1d5a63, roughness: 0.5 })); beam.position.y = 7.3; gantry.add(beam);
    const lab = makeLabel('TANA RUSH', HALF * 2 + 2); lab.position.set(0.52, 7.3, 0); lab.rotation.y = Math.PI / 2; gantry.add(lab);
    const lab2 = lab.clone(); lab2.position.x = -0.52; lab2.rotation.y = -Math.PI / 2; gantry.add(lab2);
    gantry.position.copy(this.P[0]); gantry.position.y = this.Y[0]; gantry.rotation.y = Math.atan2(-this.T[0].z, this.T[0].x); this.scene.add(gantry);
    // boost pads
    this.pads = [Math.floor(N * 0.18), Math.floor(N * 0.47), Math.floor(N * 0.8)].map((s, k) => {
      const off = (k % 2 ? -1 : 1) * 3.5, p = this.P[s], n = this.Nn[s];
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffa53d, emissiveMap: chevrons(), emissiveIntensity: 1.6, roughness: 0.4 }));
      pad.position.set(p.x + n.x * off, 0.05 + this.Y[s], p.z + n.z * off); pad.rotation.y = Math.atan2(-this.T[s].z, this.T[s].x); pad.userData.noCast = true; this.scene.add(pad);
      return { s, off };
    });
    // item boxes: 3 rows of 4
    this.boxes = [];
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: qTex(), emissive: COLORS.sky, emissiveIntensity: 0.25, transparent: true, opacity: 0.9, metalness: 0.2, roughness: 0.2 });
    for (const f of [0.3, 0.62, 0.9]) {
      const s = Math.floor(N * f);
      for (const off of [-5.2, -1.8, 1.8, 5.2]) {
        const p = this.P[s], n = this.Nn[s];
        const b = new THREE.Mesh(new RoundedBoxGeometry(1.5, 1.5, 1.5, 3, 0.2), boxMat);
        b.position.set(p.x + n.x * off, 1.2 + this.Y[s], p.z + n.z * off); this.scene.add(b);
        this.boxes.push({ mesh: b, back: 0 });
      }
    }
  }

  // jumps, on straight stretches; none in the time trial, where records must stay comparable
  buildRamps() {
    this.ramps = this.trial ? [] : rampSpots(this.T, this.len, [0, ...this.pads.map((p) => p.s), ...[0.3, 0.62, 0.9].map((f) => Math.floor(N * f))]);
    for (const r of this.ramps) { const p = this.P[r.s], n = this.Nn[r.s], m = makeRamp(); m.position.set(p.x + n.x * r.off, this.Y[r.s], p.z + n.z * r.off); m.rotation.order = 'YZX'; m.rotation.y = Math.atan2(-this.T[r.s].z, this.T[r.s].x); if (this.terrain) m.rotation.z = Math.atan2(this.Y[(r.s + 5) % N] - this.Y[r.s], (5 * this.len) / N); this.scene.add(m); }
  }

  buildDecor() {
    const r = this.r, sc = this.scene, T0 = this.T0;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    // centre of the loop, where the landmark stands
    const cx = T0.lake ? T0.lake.x : T0.ctrl.reduce((a, p) => a + p[0], 0) / T0.ctrl.length;
    const cz = T0.lake ? T0.lake.z : T0.ctrl.reduce((a, p) => a + p[1], 0) / T0.ctrl.length;
    this.centre = { x: cx, z: cz };
    const keep = (x, z, rad) => Math.hypot(x - cx, z - cz) < rad;
    const street = this.ultra && this.place.walk, gtex = tex[street ? 'laterite' : T0.ground](); gtex.repeat.set(natureReady() ? 200 : 70, natureReady() ? 200 : 70);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2), addMacro(new THREE.MeshStandardMaterial({ map: gtex, roughness: 0.95, color: street ? 0xd8c4ae : T0.ground === 'asphalt' ? 0x9a9590 : 0xffffff })));
    ground.position.set(cx, this.terrain ? -0.6 : 0, cz); ground.userData.noCast = true; sc.add(ground);
    if (this.terrain) {
      const d = this.terrain, geo = new THREE.PlaneGeometry(d.gsize, d.gsize, d.G - 1, d.G - 1).rotateX(-Math.PI / 2), pa = geo.attributes.position;
      for (let k = 0; k < pa.count; k++) pa.setY(k, d.grid[k]);
      geo.computeVertexNormals(); geo.attributes.uv.array.forEach((u, k, arr) => (arr[k] = u * d.gsize / (natureReady() ? 4.5 : 9)));
      const gt = street ? tex.laterite() : tex.grass(); gt.repeat.set(1, 1);
      const hills = new THREE.Mesh(geo, addMacro(new THREE.MeshStandardMaterial({ map: gt, roughness: 0.95 })));
      hills.position.set(d.gx0 + d.gsize / 2, 0, d.gz0 + d.gsize / 2); hills.receiveShadow = true; hills.userData.noCast = true; sc.add(hills);
    }
    let clear = 34;
    if (T0.lake) {
      const L = T0.lake;
      const lake = new THREE.Mesh(new THREE.CircleGeometry(L.r, 64).rotateX(-Math.PI / 2), waterMaterial({ key: 'lake', foam: 0, bed: 0x8d6c48, deep: 0x1c4a48, ripple: 0.6, uniforms: { uL: { value: new THREE.Vector4(L.x, L.z, L.r * L.sx, L.r * L.sz) } }, pars: 'uniform vec4 uL;', depth: 'clamp((1.-length((w.xz-uL.xy)/uL.zw))*uL.z*.17,0.,3.5)' })); mirrorSurface(sc, lake, 0.03);
      lake.position.set(L.x, 0.03, L.z); lake.scale.set(L.sx, 1, L.sz); lake.userData.noCast = true; sc.add(lake);
    }
    if (T0.landmark === 'anosy') {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 12, 24), new THREE.MeshStandardMaterial({ color: 0xe4e0d4, roughness: 0.6 })); col.position.set(cx, 6, cz); sc.add(col);
      const angel = new THREE.Mesh(new THREE.SphereGeometry(1.1, 32, 24), new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: 0.9, roughness: 0.25 })); angel.position.set(cx, 12.8, cz); sc.add(angel);
    } else if (T0.landmark === 'market') { if (!this.ultra) this.market(cx, cz); }
    else if (T0.landmark === 'tower') this.tower(cx, cz);
    else if (T0.landmark === 'rova') { this.rova(cx, cz); clear = 26; }
    else if (T0.landmark === 'roundabout') this.roundabout(cx, cz);
    else if (T0.landmark === 'towers' && !this.ultra) this.towers(cx, cz, keep);
    else if (T0.landmark === 'palace') { this.palace(cx, cz); clear = 50; }
    else if (T0.landmark === 'church') this.church(cx, cz);
    else if (T0.landmark === 'tombs') this.tombs(cx, cz);
    if (T0.kilns) this.kilns(cx, cz);
    if (T0.real) this.realCity(T0.real);
    if (T0.lamps) this.lamps();
    if (T0.reeds && T0.lake) this.reeds(T0.lake);
    // rice paddies: flooded plots with earth dykes
    if (T0.paddies) {
      const plots = [];
      for (let gx = -260; gx < 320; gx += 14) for (let gz = -170; gz < 280; gz += 11) {
        const x = gx + (r() - 0.5) * 2, z = gz + (r() - 0.5) * 2;
        if (this.trackDist(x, z) < this.wall + (this.ultra ? 27 : 10) || keep(x, z, 22)) continue;
        plots.push([x, z]);
      }
      const water = new THREE.InstancedMesh(new THREE.PlaneGeometry(12.4, 9.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.15 }), plots.length);
      const rice = new THREE.InstancedMesh(new THREE.PlaneGeometry(12.4, 9.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0.95, alphaMap: tex.rice() }), plots.length);
      plots.forEach(([x, z], i) => {
        m.compose(new THREE.Vector3(x, 0.05, z), q, new THREE.Vector3(1, 1, 1)); water.setMatrixAt(i, m);
        water.setColorAt(i, c.setHex(r() < 0.4 ? 0x6a8a80 : 0x7d9466));
        m.compose(new THREE.Vector3(x, 0.12, z), q, new THREE.Vector3(1, 1, 1)); rice.setMatrixAt(i, m);
        rice.setColorAt(i, c.setHSL(0.24 + r() * 0.06, 0.55, 0.32 + r() * 0.12));
      });
      water.userData.noCast = rice.userData.noCast = true; sc.add(water, rice);
    }
    if (this.ultra) this.dress(cx, cz, clear);
    // instanced trees (smooth crowns) away from the track
    const trees = [];
    const wanted = street ? 0 : this.ultra ? T0.trees * 0.6 : T0.trees;
    for (let i = 0; i < T0.trees * 4 && trees.length < wanted; i++) {
      const x = cx + (r() - 0.5) * 560, z = cz + (r() - 0.5) * 500;
      if (this.trackDist(x, z) < this.wall + (this.ultra ? 20 : 4) || keep(x, z, clear) || (T0.lake && Math.hypot((x - T0.lake.x) / T0.lake.sx, (z - T0.lake.z) / T0.lake.sz) < T0.lake.r + 4)) continue;
      if (T0.paddies && this.trackDist(x, z) > this.wall + 14 && r() < 0.8) continue; // trees mostly along the road
      trees.push([x, z, 0.8 + r() * 0.7, r() < T0.jacaranda, r() < (T0.euca || 0)]);
    }
    if (!trees.length) { /* the street has its own */ } else if (natureReady()) sc.add(plantTrees(trees.map(([x, z, s, jac, euca]) => [x, this.groundAt(x, z), z, s * 0.95, jac, euca && !jac]), r, MOBILE));
    else {
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.3, 1, 12), new THREE.MeshStandardMaterial({ color: 0x4a3b30, roughness: 0.95 }), Math.max(1, trees.length));
    const crown = new THREE.InstancedMesh(blobGeo(3, 0.4, 4), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }), Math.max(1, trees.length * 2));
    trunk.count = trees.length; crown.count = trees.length * 2;
    trees.forEach(([x, z, s, jac, euca], i) => {
      const tall = euca ? 2.4 : 1; // eucalyptus: tall trunk, narrow crown
      m.compose(new THREE.Vector3(x, 1.2 * s * tall, z), q, new THREE.Vector3(s * (euca ? 0.7 : 1), 2.4 * s * tall, s * (euca ? 0.7 : 1))); trunk.setMatrixAt(i, m);
      for (let k = 0; k < 2; k++) { m.compose(new THREE.Vector3(x + (k - 0.5) * s * (euca ? 0.4 : 1), (2.8 + k * (euca ? 1.6 : 0.5)) * s * (euca ? 1.9 : 1), z + (k ? 0.4 : -0.3) * s), q, euca ? new THREE.Vector3(0.9 * s, 2 * s, 0.9 * s) : new THREE.Vector3(1.4 * s, 1.2 * s, 1.4 * s)); crown.setMatrixAt(i * 2 + k, m); crown.setColorAt(i * 2 + k, c.setHex(jac ? T0.treeColors[0] : T0.treeColors[1]).offsetHSL(0, 0, (r() - 0.5) * 0.06)); }
    });
    sc.add(trunk, crown);
    // foliage: alpha-tested leaf cards around each crown, so trees read as leaves and not as balls
    const cardGeo = new THREE.PlaneGeometry(2.4, 2.4);
    const leafMat = (hue) => new THREE.MeshStandardMaterial({ map: leafTex(hue), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 });
    const greenC = [], purpleC = [], e = new THREE.Euler();
    trees.forEach(([x, z, s, jac, euca]) => {
      const n = euca ? 12 : 18, list = jac ? purpleC : greenC;
      for (let k = 0; k < n; k++) {
        const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * (euca ? 0.8 : 1.6) * s;
        const y = euca ? (4 + r() * 6) * s : (2.4 + r() * 1.8) * s;
        e.set(r() * Math.PI, r() * Math.PI * 2, r() * Math.PI);
        m.compose(new THREE.Vector3(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr), q.clone().setFromEuler(e), new THREE.Vector3(s * (euca ? 0.8 : 1), s * (euca ? 1.4 : 1), s));
        list.push(m.clone());
      }
    });
    for (const [list, hue] of [[greenC, T0.euca ? 0.24 : 0.28], [purpleC, 0.72]]) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(cardGeo, leafMat(hue), list.length);
      list.forEach((mm, k) => { im.setMatrixAt(k, mm); im.setColorAt(k, c.setScalar(0.8 + r() * 0.35)); });
      im.userData.noCast = MOBILE; sc.add(im);
    }
    }
    // grass tufts along the run-off and the infield
    if (T0.ground !== 'asphalt' && !T0.real && !street) {
      const tuftGeo = (() => { const a = new THREE.PlaneGeometry(1.5, 0.9).translate(0, 0.45, 0), b = a.clone().rotateY(Math.PI / 2); const g = new THREE.BufferGeometry(); const pa = [...a.attributes.position.array, ...b.attributes.position.array], ua = [...a.attributes.uv.array, ...b.attributes.uv.array]; g.setAttribute('position', new THREE.Float32BufferAttribute(pa, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(ua, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pa.length).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3)); g.setIndex([0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5]); return g; })();
      const want = MOBILE ? 4000 : 14000, far = T0.paddies ? this.wall + 9 : this.wall + 32, tufts = [];
      for (let i = 0; i < want * 3 && tufts.length < want; i++) {
        const k = Math.floor(r() * N), p = this.P[k], n = this.Nn[k], d = (HALF + 1.3 + r() * (far - HALF)) * (r() < 0.5 ? -1 : 1);
        const x = p.x + n.x * d + (r() - 0.5) * 4, z = p.z + n.z * d + (r() - 0.5) * 4;
        if (this.trackDist(x, z) < HALF + 1.2) continue;
        if (T0.lake && Math.hypot((x - T0.lake.x) / T0.lake.sx, (z - T0.lake.z) / T0.lake.sz) < T0.lake.r + 1) continue;
        tufts.push([x, z]);
      }
      const grass = new THREE.InstancedMesh(tuftGeo, new THREE.MeshStandardMaterial({ map: grassTex(), alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.9 }), tufts.length);
      // both faces of a tuft are lit from above, like the lawn under it
      grass.material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifndef FLAT_SHADED\nnormal = normalize(vNormal);\n#endif'); }; grass.material.customProgramCacheKey = () => 'tuft';
      tufts.forEach(([x, z], k) => { const sc2 = 0.6 + r() * 0.9; m.compose(new THREE.Vector3(x, this.groundAt(x, z), z), q.clone().setFromAxisAngle(up, r() * 3), new THREE.Vector3(sc2, sc2 * (0.7 + r() * 0.6), sc2)); grass.setMatrixAt(k, m); grass.setColorAt(k, c.setHSL(0.21 + r() * 0.06, 0.38, 0.46 + r() * 0.22)); });
      grass.userData.noCast = true; sc.add(grass);
    }
    // houses: far hills, a dense city along the road, or scattered villages
    const wall = tex.wall(5);
    const WALLC = [0xa05c3d, 0xc9b48f, 0xd8cdb5, 0x8e4f37, 0xb9875c, 0xe6dccb], ROOF = [0x6b2f25, 0x7a3a2c, 0x5d6366];
    if (this.ultra) { /* built with the town */ }
    else if (T0.houses === 'hills') {
      for (let i = 0, n = 0; i < 600 && n < 90; i++) {
        const a = r() * Math.PI * 2, rad = 210 + r() * 90, x = cx - 5 + Math.cos(a) * rad * 1.2, z = cz + Math.sin(a) * rad;
        const hs = makeHouse(3 + r() * 3, 4 + r() * 5, 3 + r() * 3, WALLC[n % 5], ROOF[n % 3], wall); hs.position.set(x, this.groundAt(x, z), z); hs.rotation.y = r() * 6; sc.add(hs); n++;
      }
    } else if (T0.houses === 'city') {
      // facades lined up along both sides, a few streets back
      for (let i = 0; i < N; i += 7) for (const sd of [-1, 1]) for (const row of [0, 1]) {
        const p = this.P[i], n = this.Nn[i], d = this.wall + 6 + row * 13 + r() * 3;
        const x = p.x + n.x * d * sd, z = p.z + n.z * d * sd;
        if (this.trackDist(x, z) < this.wall + 4 || keep(x, z, 30) || r() < 0.25) continue;
        const h = row ? 10 + r() * 14 : 6 + r() * 8;
        const hs = makeHouse(6 + r() * 3, h, 6 + r() * 3, WALLC[(i + row) % 6], ROOF[i % 3], wall);
        hs.position.set(x, this.groundAt(x, z), z); hs.rotation.y = Math.atan2(-this.T[i].z, this.T[i].x); sc.add(hs);
      }
    } else if (T0.houses === 'village') {
      for (let i = 0, n = 0; i < 400 && n < 40; i++) {
        const x = cx + (r() - 0.5) * 480, z = cz + (r() - 0.5) * 420;
        if (this.trackDist(x, z) < this.wall + 12 || keep(x, z, clear + 8)) continue;
        for (let k = 0; k < 3; k++) { const hs = makeHouse(3 + r() * 2, 3.5 + r() * 2.5, 3 + r() * 2, WALLC[(n + k) % 5], ROOF[k % 3], wall); hs.position.set(x + k * 6 - 6, 0, z + (r() - 0.5) * 6); hs.rotation.y = r() * 0.5; sc.add(hs); }
        n++;
      }
    }
    if (street) return;
    // grandstand by the start line
    const s0 = 6, p = this.P[s0], nn = this.Nn[s0], ang = Math.atan2(-this.T[s0].z, this.T[s0].x);
    const stand = new THREE.Group();
    for (let k = 0; k < 4; k++) { const st = new THREE.Mesh(new RoundedBoxGeometry(26, 0.8, 2.4, 2, 0.1), new THREE.MeshStandardMaterial({ color: 0x8f8a80, roughness: 0.9 })); st.position.set(0, 0.4 + k * 0.9, k * 2.2); stand.add(st); }
    if (humansReady()) { const seats = []; for (let i = 0; i < 140; i++) if (r() < 0.9) seats.push([-12.4 + (i % 35) * 0.73 + (r() - 0.5) * 0.25, 0.8 + Math.floor(i / 35) * 0.9, Math.floor(i / 35) * 2.2]); this.crowd = makeCrowd(this.ctx.renderer, seats, r); stand.add(this.crowd); }
    else {
    // spectators: a shirt (capsule) and a head each
    const crowd = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.22, 0.45, 4, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), 120);
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 14, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), 120);
    for (let k = 0; k < 120; k++) {
      const x = -12 + (k % 30) * 0.83 + (r() - 0.5) * 0.3, y = 1.25 + Math.floor(k / 30) * 0.9, z = Math.floor(k / 30) * 2.2;
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)); crowd.setMatrixAt(k, m); crowd.setColorAt(k, c.setHSL(r(), 0.55, 0.5));
      m.compose(new THREE.Vector3(x, y + 0.62, z), q, new THREE.Vector3(1, 1.1, 1)); heads.setMatrixAt(k, m); heads.setColorAt(k, c.setHSL(0.07, 0.45, 0.22 + r() * 0.2));
    }
    stand.add(crowd, heads);
    }
    // the stand faces the track from the outside of the loop
    const out = Math.sign((p.x - cx) * nn.x + (p.z - cz) * nn.z) || 1;
    stand.position.set(p.x + nn.x * (this.wall + 4) * out, this.Y[s0], p.z + nn.z * (this.wall + 4) * out); stand.rotation.y = ang + (out < 0 ? Math.PI : 0); sc.add(stand);
  }

  // the ultra look: town, trees, lamps and passers-by along the road
  dress(cx, cz, clear) {
    this.clear = clear; const s = this.P[6]; this.keepOut = this.place.walk ? null : (x, z) => Math.hypot(x - s.x, z - s.z) < 34;
    const { folk } = dressTrack(this, this.place);
    if (humansReady() && folk.length) { const c = makeCrowd(this.ctx.renderer, folk, this.r, true); c.userData.u.uJoy.value = 0; this.scene.add(c); }
  }

  // Real district from a 3D-printable city map (terraprinter.com, OpenStreetMap data):
  // buildings, streets and water as meshes, trees as points. Loaded after the race is set up.
  realCity(name) {
    const sc = this.scene, Q = 1, D = this.real;
    if (!D) { this.ctx.toast('Carte réelle indisponible', 'Les bâtiments du quartier n’ont pas pu être chargés.', 3000); return; }
    {
      const { nb, nr, nw, nt, B, R, W, T, C } = D;
      const near = (x, z) => this.trackDist(x, z);
      // buildings: drop the ones the circuit runs through, give walls windows and roofs their own material
      const walls = [], wuv = [], wcol = [], roofs = [], rcol = [];
      const PAL = [0xd8cdb5, 0xc9b48f, 0xe6dccb, 0xb9875c, 0xa05c3d, 0xeae6de, 0x9fa6ab].map((h) => new THREE.Color(h));
      const ROOFC = [0x8c3b2e, 0x6b6f72, 0x9c4a32, 0x7a7d80, 0xa0522d, 0x5f6366, 0x86503a].map((h) => new THREE.Color(h));
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nrm = new THREE.Vector3();
      const skip = new Map();
      for (let t = 0; t < nb; t++) {
        const k = t * 9;
        a.set(B[k] * Q, B[k + 1] * Q, B[k + 2] * Q); b.set(B[k + 3] * Q, B[k + 4] * Q, B[k + 5] * Q); c.set(B[k + 6] * Q, B[k + 7] * Q, B[k + 8] * Q);
        const cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3, cell = ((cx / 6) | 0) * 1000 + ((cz / 6) | 0);
        let blocked = skip.get(cell); if (blocked === undefined) { blocked = near(cx, cz) < this.wall + 1.5; skip.set(cell, blocked); }
        if (blocked) continue;
        nrm.subVectors(c, b).cross(b.clone().sub(a)).normalize();
        const col = PAL[C[t] % PAL.length];
        if (Math.abs(nrm.y) > 0.6) { roofs.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); const rc = ROOFC[C[t] % 7]; for (let i = 0; i < 3; i++) rcol.push(rc.r, rc.g, rc.b); continue; }
        // facade UVs: along the wall horizontally, up the wall vertically (one window bay every 6 m by 9 m)
        const tx = -nrm.z, tz = nrm.x;
        for (const p of [a, b, c]) { walls.push(p.x, p.y, p.z); wuv.push((p.x * tx + p.z * tz) / 6, p.y / 9); wcol.push(col.r, col.g, col.b); }
      }
      const mesh = (pos, uv, col, mat) => {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); return m;
      };
      const wallMap = tex.wall(5); wallMap.wrapS = wallMap.wrapT = THREE.RepeatWrapping; wallMap.userData = { normal: tex.plaster().userData.normal };
      const city = new THREE.Group();
      city.add(mesh(walls, wuv, wcol, new THREE.MeshStandardMaterial({ map: wallMap, vertexColors: true, roughness: 0.9 })));
      city.add(mesh(roofs, null, rcol, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })));
      // streets and water, flat on the ground, with UVs from world position
      // flat districts store y = 0; hilly ones store the height of each street and water vertex
      // on hills, streets are draped on the carved terrain and left out where the circuit runs
      const flat = (A, n, y, street) => {
        const pos = [], uv = [];
        for (let t = 0; t < n; t++) {
          const o = t * 9, mx = (A[o] + A[o + 3] + A[o + 6]) / 3, mz = (A[o + 2] + A[o + 5] + A[o + 8]) / 3;
          if (street && this.terrain && near(mx, mz) < this.wall + 8) continue;
          for (let v = 0; v < 3; v++) { const x = A[o + v * 3], z = A[o + v * 3 + 2]; pos.push(x, (street && this.terrain ? this.groundAt(x, z) + 0.05 : A[o + v * 3 + 1]) + y, z); uv.push(x / 8, z / 8); }
        }
        return [pos, uv];
      };
      const [rp, ru] = flat(R, nr, 0.01, true); const streets = mesh(rp, ru, null, new THREE.MeshStandardMaterial({ map: (() => { const t = tex.asphalt(); return t; })(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }));
      streets.userData.noCast = true; city.add(streets);
      const [wp] = flat(W, nw, 0.015); const water = mesh(wp, null, null, waterMaterial({ key: 'city', foam: 0, bed: 0xa9845a, deep: 0x1c4a48, ripple: 0.6, depth: '3.' })); if (this.level) mirrorSurface(this.scene, water, 0.03);
      water.userData.noCast = true; city.add(water);
      // trees: leaf cards around a trunk, skipped where they would stand on the circuit
      const pts = []; for (let i = 0; i < nt; i++) { const x = T[i * 3] * Q, z = T[i * 3 + 1] * Q; if (near(x, z) > this.wall + 7) pts.push([x, z, Math.min(1.6, Math.max(0.8, T[i * 3 + 2] * Q / 6))]); }
      if (natureReady()) city.add(plantTrees(pts.map(([x, z, s]) => [x, this.groundAt(x, z), z, s * 0.85, this.r() < this.T0.jacaranda, false]), this.r, MOBILE));
      else {
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), r = this.r, cards = [], purple = [];
      const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.3, 1, 10), new THREE.MeshStandardMaterial({ color: 0x4a3b30, roughness: 0.95 }), Math.max(1, pts.length));
      pts.forEach(([x, z, s], i) => {
        const gy = this.groundAt(x, z);
        m.compose(new THREE.Vector3(x, gy + 1.4 * s, z), q.identity(), new THREE.Vector3(s, 2.8 * s, s)); trunk.setMatrixAt(i, m);
        const list = r() < this.T0.jacaranda ? purple : cards;
        for (let k = 0; k < 18; k++) { const an = r() * 6.28, rr = Math.sqrt(r()) * 1.7 * s; e.set(r() * 3.1, r() * 6.28, r() * 3.1); m.compose(new THREE.Vector3(x + Math.cos(an) * rr, gy + (2.6 + r() * 2) * s, z + Math.sin(an) * rr), q.clone().setFromEuler(e), new THREE.Vector3(s, s, s)); list.push(m.clone()); }
      });
      trunk.count = pts.length; city.add(trunk);
      for (const [list, hue] of [[cards, 0.28], [purple, 0.72]]) {
        if (!list.length) continue;
        const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshStandardMaterial({ map: leafTex(hue), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }), list.length);
        list.forEach((mm, k) => im.setMatrixAt(k, mm)); city.add(im);
      }
      }
      enableShadows(city);
      sc.add(city);
    }
  }

  // Rocade: a large roundabout with a fountain in the middle of the loop
  roundabout(cx, cz) {
    const sc = this.scene;
    const ring = new THREE.Mesh(new THREE.RingGeometry(14, 22, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex.asphalt(), roughness: 0.85 })); ring.position.set(cx, 0.03, cz); ring.userData.noCast = true; sc.add(ring);
    const lawn = new THREE.Mesh(new THREE.CylinderGeometry(14, 14.5, 0.5, 64), new THREE.MeshStandardMaterial({ map: (() => { const t = tex.grass(); t.repeat.set(4, 4); return t; })(), roughness: 0.95 })); lawn.position.set(cx, 0.25, cz); sc.add(lawn);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.4, 1, 48), new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.7 })); basin.position.set(cx, 0.8, cz); sc.add(basin);
    const water = new THREE.Mesh(new THREE.CircleGeometry(4.6, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3f7f9a, metalness: 0.8, roughness: 0.1 })); water.position.set(cx, 1.32, cz); sc.add(water);
    const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.6, 5, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, roughness: 0.1 })); jet.position.set(cx, 3.8, cz); jet.userData.noCast = true; sc.add(jet);
  }

  // Marais Masay: glass office towers on the shore of the marsh
  towers(cx, cz, keep) {
    const r = this.r, sc = this.scene;
    const glass = [0x5b7f95, 0x3f6074, 0x7c97a8, 0x4d6b6e].map((c) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.85, roughness: 0.12 }));
    const frame = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.6 });
    for (let i = 0, n = 0; i < 200 && n < 12; i++) {
      const a = r() * Math.PI * 2, d = 50 + r() * 14, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d * 0.85;
      if (this.trackDist(x, z) < this.wall + 9) continue;
      const w = 7 + r() * 5, h = 22 + r() * 34, dd = 7 + r() * 5;
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), glass[n % 4]); t.position.set(x, h / 2, z); t.rotation.y = r() * 1.5; sc.add(t);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 1, dd + 0.6), frame); cap.position.set(x, h + 0.5, z); cap.rotation.y = t.rotation.y; sc.add(cap);
      n++;
    }
  }

  // reeds around the marsh
  reeds(L) {
    const r = this.r, n = 900, m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    const reed = new THREE.InstancedMesh(new THREE.ConeGeometry(0.12, 1.8, 5), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), n);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = L.r * (0.9 + r() * 0.2);
      m.compose(new THREE.Vector3(L.x + Math.cos(a) * d * L.sx, 0.8, L.z + Math.sin(a) * d * L.sz), q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), (r() - 0.5) * 0.3), new THREE.Vector3(1, 0.7 + r() * 0.8, 1));
      reed.setMatrixAt(i, m); reed.setColorAt(i, c.setHSL(0.2 + r() * 0.06, 0.45, 0.3 + r() * 0.15));
    }
    this.scene.add(reed);
  }

  // Iavoloha: a long white palace behind a lawn and a flagpole
  palace(cx, cz) {
    const sc = this.scene;
    const white = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.6 }), roof = new THREE.MeshStandardMaterial({ color: 0x8c3b2e, roughness: 0.7 });
    const lawn = new THREE.Mesh(new THREE.CircleGeometry(46, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5f9a4a, roughness: 0.9 })); lawn.scale.set(1.5, 1, 0.9); lawn.position.set(cx, 0.04, cz); lawn.userData.noCast = true; sc.add(lawn);
    const body = new THREE.Mesh(new THREE.BoxGeometry(46, 9, 12), white); body.position.set(cx, 4.5, cz + 8); sc.add(body);
    for (const sd of [-1, 1]) { const wing = new THREE.Mesh(new THREE.BoxGeometry(10, 11, 16), white); wing.position.set(cx + sd * 25, 5.5, cz + 8); sc.add(wing); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(48, 1.2, 13), roof); top.position.set(cx, 9.6, cz + 8); sc.add(top);
    for (let k = 0; k < 8; k++) { const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 8, 16), white); col.position.set(cx - 10.5 + k * 3, 4, cz + 1.4); sc.add(col); }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 16, 12), new THREE.MeshStandardMaterial({ color: 0xcfcfcf, metalness: 0.8, roughness: 0.3 })); pole.position.set(cx, 8, cz - 22); sc.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 3), new THREE.MeshStandardMaterial({ map: flagTex(), side: THREE.DoubleSide, roughness: 0.8 })); flag.position.set(cx + 2.3, 14.3, cz - 22); sc.add(flag);
  }

  // a brick village church with a bell tower
  church(cx, cz) {
    const sc = this.scene, brick = new THREE.MeshStandardMaterial({ color: 0xa3553a, map: tex.wall(8), roughness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x4e5357, roughness: 0.8 });
    const nave = new THREE.Mesh(new THREE.BoxGeometry(8, 7, 18), brick); nave.position.set(cx, 3.5, cz); sc.add(nave);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 6, 4, 4, 1).scale(1, 1, 2.2), dark); roof.rotation.y = Math.PI / 4; roof.position.set(cx, 9, cz); sc.add(roof);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(5, 15, 5), brick); tower.position.set(cx, 7.5, cz - 11); sc.add(tower);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.6, 7, 4), dark); spire.rotation.y = Math.PI / 4; spire.position.set(cx, 18.5, cz - 11); sc.add(spire);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2, 0.25), dark); cross.position.set(cx, 23, cz - 11); sc.add(cross);
  }

  // family tombs (fasana): white stone blocks with steps
  tombs(cx, cz) {
    const r = this.r, sc = this.scene, stone = new THREE.MeshStandardMaterial({ color: 0xe9e5dc, roughness: 0.75 });
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + r() * 0.3, d = 10 + r() * 10, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const base = new THREE.Mesh(new THREE.BoxGeometry(6, 1.6, 5), stone); base.position.set(x, 0.8, z); base.rotation.y = a; sc.add(base);
      const topb = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.2, 3.4), stone); topb.position.set(x, 2.2, z); topb.rotation.y = a; sc.add(topb);
      const stele = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3, 1.4), stone); stele.position.set(x, 4.2, z); stele.rotation.y = a; sc.add(stele);
    }
  }

  // brick kilns: stacked piles of red bricks with blackened tops, in the fields
  kilns(cx, cz) {
    const r = this.r, sc = this.scene;
    const brick = new THREE.MeshStandardMaterial({ color: 0xa24a2c, map: tex.wall(11), roughness: 0.95 }), soot = new THREE.MeshStandardMaterial({ color: 0x2b2522, roughness: 1 });
    for (let i = 0, n = 0; i < 300 && n < 18; i++) {
      const x = cx + (r() - 0.5) * 420, z = cz + (r() - 0.5) * 360;
      if (this.trackDist(x, z) < this.wall + 10 || Math.hypot(x - cx, z - cz) < 30) continue;
      const w = 5 + r() * 4, h = 3 + r() * 3, d = 4 + r() * 3, rot = r() * 3;
      const pile = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), brick); pile.position.set(x, h / 2, z); pile.rotation.y = rot; sc.add(pile);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.6, d * 0.9), soot); top.position.set(x, h + 0.3, z); top.rotation.y = rot; sc.add(top);
      n++;
    }
  }

  // street lamps along both sides, their heads glow (and light up at night styles)
  lamps() {
    const n = Math.floor(N / 24) * 2, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 8, 8), new THREE.MeshStandardMaterial({ color: 0x9aa1a6, metalness: 0.7, roughness: 0.4 }), n);
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.25, 0.5), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff1cf, emissiveIntensity: 1.4 }), n);
    let k = 0;
    for (let i = 0; i < N && k < n; i += 24) for (const sd of [-1, 1]) {
      const p = this.P[i], nn = this.Nn[i], d = (this.wall + 2.5) * sd;
      q.setFromAxisAngle(up, Math.atan2(-nn.z, nn.x) + (sd < 0 ? Math.PI : 0));
      m.compose(new THREE.Vector3(p.x + nn.x * d, 4, p.z + nn.z * d), q, new THREE.Vector3(1, 1, 1)); pole.setMatrixAt(k, m);
      m.compose(new THREE.Vector3(p.x + nn.x * (d - sd * 1.4), 8, p.z + nn.z * (d - sd * 1.4)), q, new THREE.Vector3(1, 1, 1)); head.setMatrixAt(k, m); k++;
    }
    head.userData.noCast = true; this.scene.add(pole, head);
  }

  // Analakely: rows of white market pavilions with red-tiled roofs, and parasols
  market(cx, cz) {
    const r = this.r, sc = this.scene;
    const white = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.8 }), tile = new THREE.MeshStandardMaterial({ color: 0xa8432f, roughness: 0.7 });
    for (let k = 0; k < 5; k++) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 14), white); base.position.y = 1.5; g.add(base);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 4.2, 2.6, 4, 1).scale(1, 1, 3.4), tile); roof.rotation.y = Math.PI / 4; roof.position.y = 4.3; g.add(roof);
      g.position.set(cx - 20 + k * 10, 0, cz + (k % 2) * 4 - 2); sc.add(g);
    }
    const cols = [0xe0483a, 0xffc93c, 0x2f7df6, 0x2e9e6a, 0xf28c28, 0xffffff];
    for (let k = 0; k < 40; k++) {
      const a = r() * Math.PI * 2, d = 14 + r() * 12;
      const um = new THREE.Mesh(new THREE.ConeGeometry(1.8, 0.8, 8, 1, true), new THREE.MeshStandardMaterial({ color: cols[k % 6], roughness: 0.8, side: THREE.DoubleSide }));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), white);
      um.position.set(cx + Math.cos(a) * d, 2.6, cz + Math.sin(a) * d); pole.position.set(um.position.x, 1.2, um.position.z); sc.add(um, pole);
    }
  }

  // Ivato: airport control tower with a glass cab and a small terminal
  tower(cx, cz) {
    const sc = this.scene;
    const concrete = new THREE.MeshStandardMaterial({ color: 0xe2ddd3, roughness: 0.8 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2, 22, 24), concrete); shaft.position.set(cx, 11, cz); sc.add(shaft);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(4, 3, 3.4, 12), new THREE.MeshStandardMaterial({ color: 0x2c4a5c, metalness: 0.8, roughness: 0.1 })); cab.position.set(cx, 23.7, cz); sc.add(cab);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 0.6, 12), concrete); cap.position.set(cx, 25.7, cz); sc.add(cap);
    // the terminal sits on the side of the tower away from the nearest road
    let near = this.P[0]; for (const q of this.P) if (Math.hypot(q.x - cx, q.z - cz) < Math.hypot(near.x - cx, near.z - cz)) near = q;
    const ax = cx - near.x, az = cz - near.z, al = Math.hypot(ax, az) || 1, tx = cx + (ax / al) * 12, tz = cz + (az / al) * 12, rot = Math.atan2(-az, ax) + Math.PI / 2;
    const term = new THREE.Mesh(new RoundedBoxGeometry(22, 6, 8, 2, 0.4), concrete); term.position.set(tx, 3, tz); term.rotation.y = rot; sc.add(term);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(20, 2.4, 8.2), new THREE.MeshStandardMaterial({ color: 0x35586b, metalness: 0.8, roughness: 0.1 })); glass.position.set(tx, 3.4, tz); glass.rotation.y = rot; sc.add(glass);
  }

  // Ambohimanga: a wooded mound with the royal wooden house on top
  rova(cx, cz) {
    const sc = this.scene;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(24, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ map: (() => { const t = tex.grass(); t.repeat.set(6, 6); return t; })(), roughness: 0.95 }));
    hill.scale.y = 0.42; hill.position.set(cx, 0, cz); sc.add(hill);
    const wood = new THREE.MeshStandardMaterial({ color: 0x3b2a1f, roughness: 0.8 });
    const house = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 5), wood); house.position.set(cx, 10 + 2.5, cz); sc.add(house);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 4.4, 6, 4, 1).scale(1, 1, 1.25), new THREE.MeshStandardMaterial({ color: 0x2a1e17, roughness: 0.9 })); roof.rotation.y = Math.PI / 4; roof.position.set(cx, 18, cz); sc.add(roof);
    for (const sd of [-1, 1]) { const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 2.2, 6), wood); horn.position.set(cx + sd * 0.9, 21.6, cz); horn.rotation.z = sd * 0.5; sc.add(horn); }
    const wallStone = new THREE.MeshStandardMaterial({ map: tex.stone(), roughness: 0.9 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(9, 0.6, 8, 48).rotateX(Math.PI / 2), wallStone); ring.position.set(cx, 9.6, cz); ring.scale.y = 1.6; sc.add(ring);
  }

  // distance from a point to the centre line (coarse, for decor placement)
  trackDist(x, z) { let m = 1e9; for (let i = 0; i < N; i += 4) { const p = this.P[i]; m = Math.min(m, Math.hypot(x - p.x, z - p.z)); } return m; }
  // nearest sample index around a guess
  nearest(x, z, guess) {
    let best = guess, bd = 1e18;
    for (let k = -40; k <= 40; k++) { const i = (guess + k + N) % N, p = this.P[i], d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }

  /* ---------- players ---------- */
  // time trial: no items, and the ghost of the best run
  setGhost(g) {
    this.ghost = g; const mesh = makeVehicle(g.veh, g.color); this.scene.add(mesh); g.mesh = mesh;
    mesh.traverse((o) => { if (!o.isMesh) return; o.castShadow = false; o.material.transparent = true; o.material.opacity = 0.32; o.material.depthWrite = false; });
    this.moveGhost(0);
  }
  moveGhost(t) {
    const g = this.ghost, n = g.d.length / 4, f = Math.max(0, Math.min(n - 1.001, t * 10)), i = Math.floor(f), a = f - i;
    const A = i * 4, B = Math.min(n - 1, i + 1) * 4, d = g.d, m = g.mesh;
    m.position.set((d[A] + (d[B] - d[A]) * a) / 20, this.Y[d[A + 3]] || 0, (d[A + 1] + (d[B + 1] - d[A + 1]) * a) / 20);
    const y0 = d[A + 2] / 100; m.rotation.y = y0 + wrap(d[B + 2] / 100 - y0) * a;
    m.visible = t < g.t + 0.5; m.userData.spin(t * 20);
  }

  machine(p) { const veh = vehicleId(p.veh); return { veh, V: VEHICLES[veh], mesh: makeVehicle(veh, p.color, { face: p.face, tone: p.tone ?? undefined, sex: p.sex, skin: p.skin, car: p.car, carTone: p.carTone }) }; }
  // sizes that change with the kind of machine: contact box, half track, distance of the camera
  size = [3.1, 1.65]; half = 0.72; near = 6.1;
  spawn(p, i) {
    const s = (N - 8 - Math.floor(i / 2) * 9) % N, off = (i % 2 ? -1 : 1) * 3.4, P = this.P[s], n = this.Nn[s];
    const { veh, V, mesh } = this.machine(p); this.scene.add(mesh);
    enableShadows(mesh);
    if (this.ctx.rich) compact(mesh, !p.face && !p.car);
    const tag = makeTag(p.name, p.color); tag.position.y = 2.6; mesh.add(tag);
    p.k = { pt: 0, pb: 0, gas: 0, brk: 0, bump: 0, st: { drift: 0, pads: 0, items: 0, walls: 0, hits: 0, dist: 0 }, maxLap: 0, splits: [], bestLap: null, V, veh, hv: null, vis: 0, gear: 1, rpm: 0, shift: 0, ax: 0, ay: 0, y: this.Y[s], pitch: 0, x: P.x + n.x * off, z: P.z + n.z * off, yaw: Math.atan2(-this.T[s].z, this.T[s].x), speed: 0, s, lap: 0, ft: null, spin: 0, boost: 0, drift: 0, dSide: 0, item: null, itemHeld: false, prog: s - N, wheel: 0, botMax: V.top * (this.diff ? this.diff.speed - 0.05 + this.r() * 0.08 : 0.91 + this.r() * 0.13), botLane: (this.r() - 0.5) * 6, botItemT: 2 + this.r() * 4 };
    p.mesh = mesh; p.tag = tag; p.k.guard = makeShield(); mesh.add(p.k.guard);
  }
  remove(p) { if (p.mesh) this.scene.remove(p.mesh); }

  local(p, inp, dt) {
    const k = p.k, V = k.V, sim = this.ctx.drive === 'sim'; if (k.out != null) { k.speed = 0; return; }
    if (k.ft != null) { k.speed *= 1 - 1.5 * dt; this.move(p, dt); return; }
    if (!this.ctx.running()) { if (this.ctx.time() < 0) k.hold = inp && inp.pre ? (k.hold || 0) + dt : 0; return; }
    if (!k.gone) this.launch(p);
    let thr = 0, steer = 0, brake = 0, drift = false, use = false;
    if (p.bot) {
      const target = (k.s + (sim ? 9 + Math.round(Math.abs(k.speed) * 0.3) : 14)) % N, tp = this.P[target], n = this.Nn[target];
      // spread out on straights, back to the middle of the road in corners
      const A = this.T[k.s], B = this.T[(k.s + 22) % N], open = clamp((A.x * B.x + A.z * B.z - 0.8) / 0.19, 0.15, 1), lane = k.botLane * open;
      // move over for a slower car just ahead
      let dodge = 0; if (this.cars) for (const o of this.cars) { const j = o.k; if (o === p || !j) continue; const ds = (j.s - k.s + N) % N; if (ds > 0 && ds * this.len / N < 13 && Math.abs(j.lat - k.lat) < 2.2 && j.speed < k.speed + 2) dodge = (k.lat >= j.lat ? 1 : -1) * 2.6; }
      k.dodge = (k.dodge || 0) + (dodge - (k.dodge || 0)) * Math.min(1, dt * 3); const ll = clamp(lane + k.dodge, -6, 6);
      const tx = tp.x + n.x * ll, tz = tp.z + n.z * ll;
      const want = Math.atan2(-(tz - k.z), tx - k.x);
      const d = wrap(want - k.yaw);
      steer = clamp(-d * 2.2, -1, 1); thr = Math.abs(d) > 0.9 ? 0.5 : 1;
      if (k.speed > this.cornerSpeed(k, sim)) { thr = 0; brake = 1; }
      k.botItemT -= dt; if (k.item && k.botItemT < 0) { use = true; k.botItemT = 3 + Math.random() * 5; }
      // a flick in the air, for the boost on landing
      if (k.air > 0.5 && !k.trick && Math.random() < 0.03) drift = true;
      if (Math.random() < 0.002) k.botLane = (Math.random() - 0.5) * (sim ? 4 : 8);
    } else {
      const full = inp.pad && this.keysId !== 'moto'; // karts: RB hops and drifts, B or LT brakes, LB or X uses the item, Y looks back
      if (inp.pad) { thr = Math.max(inp.gas || 0, inp.a0 ? 1 : 0); brake = Math.max(inp.lt || 0, inp.y > 0.85 || (full && inp.b0) ? 1 : 0); drift = full ? inp.rb : inp.b0; steer = Math.sign(inp.x) * Math.abs(inp.x) ** 1.5; }
      else { thr = inp.a || inp.y < -0.4 ? 1 : 0; brake = inp.y > 0.4 ? 1 : 0; drift = inp.b; steer = inp.x; }
      use = full ? inp.it : inp.c; k.look = !!inp.look && this.keysId !== 'moto';
    }
    const flying = k.air > 0.02 && k.vy != null; if (flying) { if (drift && !k.airHeld && !k.trick) { k.trick = 0.01; k.trickSide = Math.sign(steer) || 1; if (!p.bot) this.ctx.sfx.swing(); } k.airHeld = drift; drift = false; steer *= 0.35; brake = 0; } else k.airHeld = drift;
    // the hop that opens a drift
    if (drift && !k.driftHeld && !flying && !sim && k.speed > 6 && k.spin <= 0) { k.hop = 0.26; if (!p.bot) this.ctx.sfx.swing(); } k.driftHeld = drift; k.hop = Math.max(0, (k.hop || 0) - dt);
    this.draft(p, dt);
    const max = (p.bot ? k.botMax * this.elastic(p, dt) : V.top) * (k.boost > 0 ? 1.3 : 1) * (1 + 0.1 * Math.min(1, k.draft)) * (!flying && this.offroad(p) ? V.off : 1) * (k.stall > 0 ? 0.35 : 1);
    if (k.stall > 0) k.stall -= dt;
    if (k.spin > 0) { k.spin -= dt; k.yaw += dt * 12; k.speed *= 1 - 3 * dt; thr = 0; }
    // the wheels turn progressively, so that a key press is not a full lock
    k.vis += clamp(steer - k.vis, -dt * 4.5, dt * 4.5);
    // pedals travel progressively too, which softens keyboard driving
    if (!p.bot) { k.pt += clamp(thr - k.pt, -dt * 9, dt * 5); k.pb += clamp(brake - k.pb, -dt * 12, dt * 7); thr = k.pt; brake = k.pb > 0.04 ? k.pb : 0; }
    k.gas = thr; k.brk = brake;
    const u0 = k.speed;
    if (sim) this.driveSim(p, k, V, dt, thr, brake, drift, max);
    else {
      if (k.hv == null) k.hv = k.yaw;
      if (brake) k.speed -= (k.speed > 0 ? V.brake * 1.1 : 14) * dt * brake;
      else if (thr) k.speed += (k.speed < max ? V.accel * 1.25 * (1 - 0.55 * clamp(k.speed / max, 0, 1) ** 2) : -20) * dt * thr;
      else k.speed *= 1 - 0.7 * dt;
    }
    if (k.speed > max) k.speed += (max - k.speed) * Math.min(1, 3 * dt);
    k.speed = Math.max(-10, k.speed);
    if (k.boost > 0) { k.boost -= dt; k.speed = Math.max(k.speed, V.top * 1.2); }
    // drifting: tighter turns, a mini-turbo when released after a while
    const drifting = drift && Math.abs(steer) > 0.3 && k.speed > 14;
    if (drifting) { k.st.drift += dt; if (!k.dSide) { k.dSide = Math.sign(steer); k.driftM = 0; } const was = driftLevel(k.drift); k.drift += dt; k.driftM += k.speed * dt; if (driftLevel(k.drift) > was && !p.bot) { this.ctx.rumble(p, 0.25, 60); this.ctx.sfx.spark(driftLevel(k.drift)); } }
    else if (!flying) { const lv = driftLevel(k.drift); if (lv) { k.boost = Math.max(k.boost, DRIFT[lv - 1].boost); this.ctx.rumble(p, 0.4, 120); if (!p.bot) this.ctx.sfx.boost(); this.style(p, `Dérapage de ${Math.round(k.driftM)} m`, k.driftM * 3); } k.drift = 0; k.dSide = 0; }
    if (!sim) {
      const turn = (drifting ? 2.9 : 2.1) * V.agil * clamp(k.speed / 12, -1, 1);
      if (k.spin <= 0) {
        const w = k.vis * turn / (1 + (k.speed / 62) ** 2 * 0.4); k.yaw -= w * dt; k.ay = k.speed * w * 0.6;
        // the car leans on its tyres: its path follows the nose with a delay, longer in a drift
        const s = wrap(k.yaw - k.hv); k.hv += s * Math.min(1, dt * (drifting ? 3.4 : this.offroad(p) ? 6 : 10));
        if (Math.abs(s) > 0.7) k.hv = k.yaw - Math.sign(s) * 0.7;
        if (drifting) k.speed -= k.speed * Math.abs(s) * 0.12 * dt;
      } else k.hv += wrap(k.yaw - k.hv) * Math.min(1, dt * 2);
    }
    this.gearbox(k, V, dt);
    k.ax += ((k.speed - u0) / dt - k.ax) * Math.min(1, dt * 8);
    // items
    if (k.roll > 0) { k.roll -= dt; if (k.roll <= 0) { k.item = k.got; k.uses = ITEMS[k.item].uses || 1; if (!p.bot) { this.ctx.sfx.pick(); this.ctx.rumble(p, 0.3, 90); } } }
    if (use && !k.itemHeld && k.item) this.useItem(p);
    k.itemHeld = use;
    if (k.shield > 0) k.shield -= dt;
    this.move(p, dt);
    this.fly(p, dt);
    this.rescue(p, thr, dt);
  }

  /* ---------- extras: start, slipstream, jumps, rescue, style ---------- */
  launch(p) {
    const k = p.k; k.gone = true; if (this.trial) return; const r = p.bot ? (Math.random() < (this.diff ? this.diff.speed - 0.6 : 0.3) ? 'good' : '') : startResult(k.hold || 0);
    if (r === 'good') { k.boost = p.bot ? 0.45 : 0.9; if (!p.bot) { this.ctx.toast('Départ canon', '', 1400); this.ctx.sfx.boost(); this.ctx.rumble(p, 0.5, 200); this.style(p, 'Départ canon', 150); } }
    else if (r === 'early') { k.stall = 0.7; this.ctx.toast('Trop tôt', 'Les roues patinent : accélérez au dernier feu rouge.', 2200); this.ctx.rumble(p, 0.3, 300); }
  }
  // close behind another car the air is thinner: a little faster, then a boost to overtake
  draft(p, dt) {
    const k = p.k; let on = false; k.draft = k.draft || 0;
    if (!this.trial && this.cars && k.speed > 15) { const c = Math.cos(k.hv ?? k.yaw), s = -Math.sin(k.hv ?? k.yaw); for (const o of this.cars) { const j = o.k; if (o === p || !j || j.x == null || j.ft != null) continue; const dx = j.x - k.x, dz = j.z - k.z, lon = dx * c + dz * s, lat = -dx * s + dz * c; if (lon > 3.6 && lon < 17 && Math.abs(lat) < 1.8 && j.speed > 12) { on = true; break; } } }
    k.draft = on ? k.draft + dt : Math.max(0, k.draft - dt * 2.5);
    if (k.draft > 1.7) { k.draft = 0; k.boost = Math.max(k.boost, 0.8); if (!p.bot) { this.ctx.sfx.boost(); this.ctx.rumble(p, 0.4, 120); this.style(p, 'Aspiration', 100); } }
  }
  // computer drivers push when they are behind the best player and ease off when far ahead
  elastic(p, dt) {
    const k = p.k; if (this.trial || !this.cars) return 1; let best = null; for (const o of this.cars) if (!o.bot && o.k && o.k.prog != null && (best == null || o.k.prog > best)) best = o.k.prog;
    if (best == null) return 1; const w = band(this.ctx.level ?? 1, ((best - k.prog) * this.len) / N); k.band = (k.band || 1) + (w - (k.band || 1)) * Math.min(1, dt * 0.8); return k.band;
  }
  fly(p, dt) {
    const k = p.k; k.air = k.air || 0;
    if (k.vy == null) { // on the ground, perhaps on a ramp
      k.air = 0;
      if (k.speed > 6) for (const r of this.ramps) { const d = (((k.s - r.s + N) % N) * this.len) / N; if (d > RAMP.len + 2 || Math.abs(k.lat - r.off) > RAMP.half) continue; k.air = Math.min(1, d / RAMP.len) * RAMP.high; if (d >= RAMP.len - 0.8) { k.vy = 2.6 + k.speed * 0.115; k.airT = 0; k.trick = 0; if (!p.bot) { this.ctx.sfx.jump(); this.ctx.rumble(p, 0.4, 90); } } break; }
      return;
    }
    k.airT += dt; k.air += k.vy * dt; k.vy -= RAMP.g * dt; if (k.trick) k.trick = Math.min(1, k.trick + dt / 0.55);
    if (k.air > 0) return;
    k.air = 0; k.vy = null; const ok = k.trick >= 1, T = k.airT; k.squash = 1;
    if (k.trick && !ok) k.speed *= 0.82; else if (ok) k.boost = Math.max(k.boost, 1.1);
    if (!p.bot) { this.ctx.rumble(p, 0.6, 140); this.ctx.sfx.stomp(); if (ok) this.ctx.sfx.boost(); this.style(p, ok ? 'Saut avec figure' : 'Saut', T * 200 + (ok ? 250 : 0)); } k.trick = 0;
  }
  // stuck against something, or driving the wrong way: back on the road after a moment
  rescue(p, thr, dt) {
    const k = p.k, T = this.T[k.s], h = k.hv ?? k.yaw, along = Math.cos(h) * T.x - Math.sin(h) * T.z; if (k.ft != null) return;
    k.wrong = along < -0.35 && k.speed > 5 ? (k.wrong || 0) + dt : 0; k.stuck = Math.abs(k.speed) < 2.2 && thr > 0.4 && !(k.spin > 0) && !(k.stall > 0) ? (k.stuck || 0) + dt : 0;
    k.grind = p.bot && Math.abs(k.lat) > this.wall - 0.4 ? (k.grind || 0) + dt : 0; // a computer driver pinned against a barrier
    if (k.stuck < 2 && k.wrong < 3.5 && k.grind < 1.4) return;
    const P = this.P[k.s]; k.x = P.x; k.z = P.z; k.yaw = k.hv = Math.atan2(-T.z, T.x); k.speed = 9; k.vis = 0; k.lat = 0; k.stuck = k.wrong = k.grind = 0; k.drift = 0; k.dSide = 0; if (!p.bot) { this.ctx.toast('Remis en piste', '', 1200); this.ctx.sfx.pick(); }
  }
  style(p, label, pts) { const k = p.k; if (p.bot) return; pts = Math.round(pts / 10) * 10; if (pts <= 0) return; k.st.style = (k.st.style || 0) + pts; k.flash = { label, pts, until: this.ctx.time() + 1.7 }; }
  // what deserves the middle of the screen right now: { label, big, sub, hot }
  notice(p) {
    const k = p.k, t = this.ctx.time(), n1 = (v) => v.toFixed(1).replace('.', ',');
    if (t < 0) return { label: 'Départ', big: 'Prêt ?', sub: 'Accélérez au dernier feu rouge' };
    if (k.ft != null) return null;
    if (k.out != null) return { label: 'Éliminé', big: this.watch(p).name, sub: 'Vous suivez la tête de course' };
    if (this.variant === 'knock' && !this.ended && this.nextOut - t < 9 && this.cars && this.cars.length > 1 && this.ranking(this.cars).pop() === p) return { label: 'Vous êtes dernier', big: `${Math.max(0, Math.ceil(this.nextOut - t))} s`, sub: 'Doublez quelqu’un pour rester en course', hot: true };
    if (k.wrong > 0.7) return { label: 'Contresens', big: 'Faites demi-tour', sub: '', hot: true };
    for (const h of this.hazards.values()) if (h.type === 'omby' && h.target === p.id) return { label: 'Attention', big: 'Un zébu vous charge', sub: 'Changez de côté, ou parez avec un lamba', hot: true };
    if (k.flash && t < k.flash.until && !(k.drift > 0.4)) return { label: k.flash.label, big: `+${k.flash.pts} pts`, sub: k.boost > 0 ? `Turbo ${n1(k.boost)} s` : '', hot: true };
    if (k.vy != null && k.airT > 0.05) return { label: 'Saut', big: k.trick >= 1 ? 'Figure réussie' : k.trick ? 'Figure…' : `${n1(k.air)} m`, sub: k.trick ? '' : 'Dérapage en l’air : figure', hot: true };
    if (k.drift > 0.15) { const l = driftLevel(k.drift); return { label: 'Dérapage en cours', big: `${Math.round(k.driftM)} m`, sub: l ? `Mini-turbo ${l} sur 3, relâchez` : '', hot: true, level: l }; }
    if (k.boost > 0) return { label: 'Turbo actif', big: `${n1(k.boost)} s`, sub: '', hot: true };
    if (k.draft > 0.35) return { label: 'Aspiration', big: `${Math.min(100, Math.round((k.draft / 1.7) * 100))} %`, sub: 'Restez derrière', hot: true };
    return null;
  }

  // Simulation: the tyres only hold so much. Braking and cornering share that grip, the car runs
  // wide when it is too fast, and the handbrake lets the rear slide.
  driveSim(p, k, V, dt, thr, brake, hand, max) {
    if (k.hv == null) k.hv = k.yaw;
    const u = k.speed, au = Math.abs(u), grip = V.grip * (this.offroad(p) ? 0.55 + V.off * 0.4 : 1);
    let long = 0;
    if (thr && u < max) long = V.accel * thr * (1 - 0.75 * Math.min(1, au / V.top) ** 2) * (k.shift > 0 ? 0.25 : 1);
    if (brake) long = (u > 0.5 ? -Math.min(V.brake, grip * 1.35) : -V.accel * 0.45) * brake;
    k.speed += long * dt;
    if (!thr && !brake) k.speed -= (1.6 + 0.004 * u * u) * Math.sign(u) * Math.min(1, au) * dt;
    const used = Math.min(0.75, Math.abs(long) / (grip * 1.6));
    const lat = grip * Math.sqrt(1 - used * used);
    let r = 0;
    if (k.spin <= 0) {
      const lock = 0.55 / (1 + au / 30);
      r = u * Math.tan(k.vis * lock) / V.wb;
      const lim = (lat / Math.max(au, 7)) * (hand ? 1.9 : 1.05);
      r = clamp(r, -lim, lim);
      k.yaw -= r * dt;
    }
    k.ay = u * r;
    // the direction of travel follows the nose only as fast as the tyres allow
    const slip = wrap(k.yaw - k.hv), rate = (lat / Math.max(au, 7)) * (hand ? 0.55 : 1.15);
    if (k.spin <= 0) k.hv += clamp(slip * 9, -rate, rate) * dt;
    const left = wrap(k.yaw - k.hv);
    if (k.spin <= 0 && Math.abs(left) > 0.75) k.hv = k.yaw - Math.sign(left) * 0.75;
    if (k.spin <= 0) k.speed -= k.speed * Math.abs(left) * 0.55 * dt;
    if (Math.abs(left) > 0.22 && au > 12 && !p.bot) this.ctx.rumble(p, 0.2, 40);
  }

  // highest speed from which the coming corners can still be taken
  cornerSpeed(k, sim = true) {
    const V = k.V, ds = this.len / N;
    let allowed = 1e3;
    for (let j = 4; j < 120; j += 6) {
      const a = this.T[(k.s + j) % N], b = this.T[(k.s + j + 8) % N];
      const bend = Math.acos(clamp(a.x * b.x + a.z * b.z, -1, 1));
      if (bend < 0.03) continue;
      const corner = !sim ? (1.62 * V.agil / (bend / (8 * ds))) ** 2 : V.grip * (this.diff ? this.diff.corner : 0.62) / (bend / (8 * ds));
      allowed = Math.min(allowed, Math.sqrt(corner + 2 * V.brake * 0.35 * Math.max(0, j * ds - 4)));
    }
    return allowed;
  }

  // automatic gearbox: used for the engine sound, the dashboard and a short lift at each shift
  gearbox(k, V, dt) {
    const f = clamp(Math.abs(k.speed) / V.top, 0, 1), n = V.gears;
    const edge = (g) => (g / n) ** 1.15;
    let g = Math.min(n, k.gear);
    if (g < n && f > edge(g)) { g++; k.shift = 0.13; }
    else if (g > 1 && f < edge(g - 1) - 0.05) g--;
    k.gear = g; k.shift = Math.max(0, k.shift - dt);
    k.rpm = n === 1 ? f : clamp(0.3 + 0.7 * (f - edge(g - 1) * 0.55) / (edge(g) - edge(g - 1) * 0.55), 0.12, 1);
  }

  // cars touch: they push each other aside and share their speed
  // the two cars exchange momentum along the line of the shock; the lighter one gives way
  contacts(p) {
    const k = p.k; if (!this.cars || this.ctx.time() < 0 || k.out != null) return;
    const c = Math.cos(k.yaw), s = -Math.sin(k.yaw), mk = massOf(k);
    for (const o of this.cars) {
      const j = o.k; if (o === p || !j || j.x == null || j.out != null) continue; if (Math.abs((k.air || 0) - (j.air || 0)) > 1.1) continue;
      const dx = j.x - k.x, dz = j.z - k.z; if (dx * dx + dz * dz > 14) continue;
      const lon = dx * c + dz * s, lat = -dx * s + dz * c, pl = this.size[0] - Math.abs(lon), pw = this.size[1] - Math.abs(lat); if (pl <= 0 || pw <= 0) continue;
      const side = pw < pl, sg = Math.sign((side ? lat : lon) || 1), nx = side ? -s * sg : c * sg, nz = side ? c * sg : s * sg, mj = massOf(j), share = o.local ? mj / (mk + mj) : 1, pen = Math.min(side ? pw : pl, 0.6);
      k.x -= nx * pen * share; k.z -= nz * pen * share; if (o.local) { j.x += nx * pen * (1 - share); j.z += nz * pen * (1 - share); }
      const hk = k.hv ?? k.yaw, hj = j.hv ?? j.yaw, ax = Math.cos(hk) * k.speed, az = -Math.sin(hk) * k.speed, bx = Math.cos(hj) * j.speed, bz = -Math.sin(hj) * j.speed, vn = (ax - bx) * nx + (az - bz) * nz; if (vn <= 0) continue;
      const J = (1.35 * vn) / (1 / mk + 1 / mj); this.push(k, -nx * J / mk, -nz * J / mk, side ? sg * clamp(vn * lon * 0.012, -0.16, 0.16) : 0); if (o.local) this.push(j, nx * J / mj, nz * J / mj, side ? -sg * clamp(vn * lon * 0.012, -0.16, 0.16) : 0);
      if (vn > 3.5) { if (!p.bot) { this.ctx.rumble(p, Math.min(1, vn / 14), 130); this.ctx.sfx.hit(); } if (!o.bot && o.local) this.ctx.rumble(o, Math.min(1, vn / 14), 130); k.jolt = j.jolt = Math.min(1, vn / 12); if (this.fx) for (let q = 0; q < 5; q++) this.fx.puff(k.x + nx * 1.4, (this.Y[k.s] || 0) + 0.6, k.z + nz * 1.4, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, 0.13, 0xffd27a, 0.3, 0.95, true); }
    }
  }
  // changes the velocity of a car, keeping its nose where it was except for a small turn
  push(k, vx, vz, turn) {
    const h = k.hv ?? k.yaw, x = Math.cos(h) * k.speed + vx, z = -Math.sin(h) * k.speed + vz, v = Math.hypot(x, z); if (v < 0.5) { k.speed = 0; return; } const d = Math.atan2(-z, x), back = Math.cos(wrap(d - k.yaw)) < 0;
    k.speed = back ? -Math.min(v, 6) : v; k.hv = back ? wrap(d + Math.PI) : d; const s = wrap(k.yaw - k.hv); if (Math.abs(s) > 0.7) k.hv = k.yaw - Math.sign(s) * 0.7; k.yaw += turn;
  }

  newLap(p) {
    const k = p.k; if (k.lap <= k.maxLap) return; k.maxLap = k.lap; if (k.lap < 2) return;
    const t = this.ctx.time(), i = k.splits.length, lap = t - (k.splits[i - 1] || 0); k.splits.push(t);
    if (k.bestLap == null || lap < k.bestLap) k.bestLap = lap;
    if (p.bot || !this.ctx.solo || k.lap > this.laps) return;
    const g = this.ghost && this.ghost.laps[i], d = g != null ? t - g : null;
    this.ctx.toast(k.lap === this.laps ? 'Dernier tour' : `Tour ${k.lap}`, `Tour précédent en ${fmt(lap)}` + (d == null ? '' : `, ${d < 0 ? 'en avance' : 'en retard'} de ${Math.abs(d).toFixed(2)} s sur votre record`), 2600);
  }

  offroad(p) { return Math.abs(p.k.lat || 0) > HALF + 0.6; }

  move(p, dt) {
    const k = p.k;
    const head = k.hv ?? k.yaw, fx = Math.cos(head), fz = -Math.sin(head);
    k.x += fx * k.speed * dt; k.z += fz * k.speed * dt;
    k.wheel += k.speed * dt; if (k.ft == null) k.st.dist += Math.abs(k.speed) * dt;
    this.contacts(p);
    // keep inside the tyre walls
    const prevS = k.s;
    k.s = this.nearest(k.x, k.z, k.s);
    const P = this.P[k.s], n = this.Nn[k.s];
    k.lat = (k.x - P.x) * n.x + (k.z - P.z) * n.z;
    // hills: follow the road height, slow down uphill and speed up downhill
    if (this.terrain) {
      const a = this.Y[(k.s + 4) % N], b = this.Y[(k.s - 4 + N) % N], seg = (this.len / N) * 8;
      const along = (fx * this.T[k.s].x + fz * this.T[k.s].z), slope = ((a - b) / seg) * along;
      k.speed -= 9.8 * slope * dt * 0.9; k.pitch = Math.atan(slope); k.y = this.Y[k.s];
    }
    if (Math.abs(k.lat) > this.wall) {
      const sd = Math.sign(k.lat); k.x -= n.x * (k.lat - sd * this.wall); k.z -= n.z * (k.lat - sd * this.wall); k.lat = sd * this.wall;
      // the barrier sends back the part of the speed that goes into it and rubs off some of the rest
      const vx = fx * k.speed, vz = fz * k.speed, vn = (vx * n.x + vz * n.z) * sd;
      if (vn > 0.2) {
        const t = this.T[k.s], along = Math.atan2(-t.z, t.x) + (Math.cos(k.hv ?? k.yaw) * t.x - Math.sin(k.hv ?? k.yaw) * t.z < 0 ? Math.PI : 0), rub = 1 - Math.min(0.55, vn * 0.028);
        this.push(k, -n.x * sd * vn * 1.22, -n.z * sd * vn * 1.22, 0); k.speed *= rub; k.yaw += wrap(along - k.yaw) * clamp(vn * 0.05, 0.05, 0.45);
        if (vn > 4) { k.st.walls++; k.jolt = Math.min(1, vn / 14); this.ctx.rumble(p, Math.min(1, vn / 16), 140); if (!p.bot && vn > 7) this.ctx.sfx.hit(); if (this.fx) for (let q = 0; q < 6; q++) this.fx.puff(k.x + n.x * sd, (this.Y[k.s] || 0) + 0.7, k.z + n.z * sd, vx * 0.3 + (Math.random() - 0.5) * 7, vz * 0.3 + (Math.random() - 0.5) * 7, 0.13, 0xffd27a, 0.32, 0.95, true); }
      }
    }
    // laps: crossing the start line forwards / backwards
    if (prevS > N * 0.8 && k.s < N * 0.2) { k.lap++; this.newLap(p); }
    else if (prevS < N * 0.2 && k.s > N * 0.8) k.lap--;
    k.prog = k.lap * N + k.s - N;
    if (k.ft == null && k.lap > this.laps) { k.ft = this.ctx.time(); if (this.firstFinish == null) this.firstFinish = k.ft; this.ctx.rumble(p, 0.8, 300); if (!p.bot) { this.ctx.toast('Arrivée', `${p.name} en ${fmt(k.ft)}`, 3000); this.ctx.sfx.finish(); } }
    if (k.ft != null) return;
    // boost pads
    for (const pd of this.pads) { const d = (k.s - pd.s + N) % N; if (d < 6 && Math.abs(k.lat - pd.off) < 2.8) { if (k.boost < 0.8) { k.st.pads++; this.ctx.rumble(p, 0.3, 80); if (!p.bot && p.dev) this.ctx.sfx.boost(); } k.boost = Math.max(k.boost, 1.1); } }
    // item boxes
    for (const b of this.boxes) {
      if (b.back > 0) continue;
      if (Math.hypot(b.mesh.position.x - k.x, b.mesh.position.z - k.z) < 1.9) { b.back = 3; b.mesh.visible = false; if (!k.item && !(k.roll > 0)) { const R = this.ranking(this.cars || [p]); k.got = pickItem(R.indexOf(p) + 1, R.length); k.roll = 1.1; if (!p.bot) { this.ctx.rumble(p, 0.2, 60); this.ctx.sfx.light(); } } }
    }
    // hazards (banana peels, coconuts)
    for (const [id, h] of this.hazards) {
      if (h.owner === p.id && (h.age < 0.6 || h.type === 'omby')) continue;
      if (k.air < 0.9 && Math.hypot(h.x - k.x, h.z - k.z) < (h.type === 'omby' ? 2.2 : 1.8)) {
        if (k.shield > 0) { k.shield = 0; if (!p.bot) { this.ctx.sfx.block(); this.ctx.rumble(p, 0.5, 150); this.style(p, 'Coup paré', 100); } }
        else { k.spin = h.type === 'omby' ? 1.3 : 1.1; k.st.hits++; this.ctx.rumble(p, 1, 400); if (!p.bot && p.dev) this.ctx.sfx.hit(); }
        this.ctx.emit({ k: 'rm', id }); this.dropHazard(id);
      }
    }
  }

  useItem(p) {
    const k = p.k, it = k.item; k.uses = (k.uses || 1) - 1; if (k.uses <= 0) { k.item = null; k.st.items++; }
    if (it === 'lamba') { k.shield = 9; if (!p.bot) this.ctx.sfx.pick(); return; }
    if (it === 'turbo' || it === 'trio') { k.boost = Math.max(k.boost, it === 'trio' ? 1.1 : 1.6); this.ctx.rumble(p, 0.5, 200); if (!p.bot) this.ctx.sfx.boost(); return; }
    const id = p.id + ':' + (this.uid++);
    const fx = Math.cos(k.yaw), fz = -Math.sin(k.yaw);
    if (it === 'akondro') this.ctx.emit({ k: 'drop', id, owner: p.id, type: 'akondro', x: k.x - fx * 2.6, z: k.z - fz * 2.6 });
    else if (it === 'omby') { const R = this.ranking(this.cars || [p]), a = R[R.indexOf(p) - 1]; this.ctx.emit({ k: 'drop', id, owner: p.id, type: 'omby', target: a ? a.id : null, x: k.x + fx * 3, z: k.z + fz * 3, s: k.s, lat: k.lat }); if (!p.bot) this.ctx.sfx.stomp(); }
    else { // thrown where the car points, or behind when looking back; it bounces off the sides of the road
      const T = this.T[k.s], n = this.Nn[k.s], d = k.look ? -1 : 1, side = clamp((fx * n.x + fz * n.z) * 60, -20, 20) * d; this.ctx.emit({ k: 'drop', id, owner: p.id, type: 'voanio', x: k.x + fx * 3 * d, z: k.z + fz * 3 * d, s: k.s, lat: k.lat, d, lv: +side.toFixed(1) });
    }
  }

  /* ---------- elimination: the last one leaves at every signal ---------- */
  // the host watches the clock and names who is out, so that every device agrees
  hostTick(dt, players) {
    if (this.variant !== 'knock' || this.ended || !this.ctx.running()) return; const t = this.ctx.time(), up = this.ranking(players).filter((p) => p.k.out == null);
    if (up.length <= 1) { if (!this.ending) { this.ending = true; this.ctx.emit({ k: 'end', id: up[0] ? up[0].id : null, t }); } return; }
    if (t >= this.nextOut && !(this.asked >= this.nextOut)) { this.asked = this.nextOut; this.ctx.emit({ k: 'out', id: up[up.length - 1].id, t: +t.toFixed(2), next: this.nextOut + 20 }); }
  }
  knocked(ev) {
    const all = this.field || [], p = all.find((q) => q.id === ev.id);
    if (ev.k === 'end') { this.ended = { id: ev.id, t: ev.t }; if (p && !p.bot && p.local) { this.ctx.toast('Vainqueur', `${p.name} reste seul en piste`, 3000); this.ctx.rumble(p, 0.8, 300); } this.ctx.sfx.finish(); return; }
    this.nextOut = ev.next; if (!p || p.k.out != null) return; p.k.out = ev.t; p.k.speed = 0; p.k.item = null; p.mesh.visible = false; if (this.fx) for (let i = 0; i < 16; i++) this.fx.puff(p.k.x, (this.Y[p.k.s] || 0) + 0.8, p.k.z, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, 0.9, 0xd9c7ad, 0.9, 0.6);
    const mine = p.local && !p.bot; this.ctx.toast(mine ? 'Éliminé' : `${p.name} est éliminé`, `Il reste ${all.filter((q) => q.k && q.k.out == null).length} pilotes`, 2200); if (mine) { this.ctx.rumble(p, 1, 400); this.ctx.sfx.hit(); } else this.ctx.sfx.light();
  }
  watch(p) { if (!p.k || p.k.out == null) return p; return this.ranking(this.cars || [p])[0] || p; }
  // the line under the place: laps, or what the rules of the day ask for
  progress(p, n) {
    const k = p.k, t = Math.max(0, this.ctx.time()); if (this.variant === 'knock') return this.ended ? 'Course terminée' : `Élimination dans ${Math.max(0, Math.ceil(this.nextOut - t))} s`; return n ? `Tour ${Math.max(1, Math.min(this.laps, k.lap))} sur ${this.laps}` : '';
  }
  event(ev) {
    if (ev.k === 'out' || ev.k === 'end') { this.knocked(ev); return; }
    if (ev.k === 'drop') {
      if (this.hazards.has(ev.id)) return;
      const mesh = ev.type === 'omby' ? makeZebu() : ev.type === 'akondro'
        ? new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.2, 12, 24, Math.PI * 1.4), new THREE.MeshStandardMaterial({ color: 0xf2cf3a, roughness: 0.5 }))
        : new THREE.Mesh(new THREE.SphereGeometry(0.6, 28, 20), new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.8 }));
      if (ev.type === 'akondro') mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(ev.x, 0.45 + this.groundAt(ev.x, ev.z), ev.z); mesh.castShadow = true; this.scene.add(mesh);
      this.hazards.set(ev.id, { ...ev, mesh, age: 0, life: ev.type === 'akondro' ? 40 : ev.type === 'omby' ? 9 : 4 });
    } else if (ev.k === 'rm') this.dropHazard(ev.id);
  }
  dropHazard(id) { const h = this.hazards.get(id); if (!h) return; this.scene.remove(h.mesh); h.mesh.traverse((o) => o.geometry && o.geometry.dispose()); this.hazards.delete(id); }

  pack(p) { const k = p.k; return [+k.x.toFixed(2), +k.z.toFixed(2), +k.yaw.toFixed(3), +k.speed.toFixed(1), k.s, k.lap, k.ft, k.spin > 0 ? 1 : 0, k.boost > 0 ? 1 : 0, k.drift > 0 ? k.dSide : 0, +(k.air || 0).toFixed(2), k.shield > 0 ? 1 : 0]; }
  remote(p, d) { const k = p.k; [k.tx, k.tz, k.tyaw, k.speed, k.s, k.lap, k.ft] = d; k.spinV = d[7]; k.boostV = d[8]; k.dSide = d[9]; k.air = d[10] || 0; k.shield = d[11] || 0; k.prog = k.lap * N + k.s - N; if (k.ft != null && this.firstFinish == null) this.firstFinish = k.ft; if (k.tx0 == null) { k.x = k.tx; k.z = k.tz; k.yaw = k.tyaw; k.tx0 = 1; } }

  // tyre marks, smoke and dust, from what the tyres are doing
  effects(p, dt) {
    const k = p.k; if (k.hv == null || !p.local) return;
    const sp = Math.abs(k.speed), slip = Math.abs(wrap(k.yaw - k.hv)), off = this.offroad(p), y = (this.Y[k.s] || 0), c = Math.cos(k.yaw), s = -Math.sin(k.yaw), wb = k.V.wb * 0.5;
    const skid = off || k.air > 0.1 ? 0 : clamp((slip - 0.1) * 3, 0, 1) * clamp(sp / 10, 0, 1) + (k.brk > 0.85 && sp > 9 ? 0.4 : 0) + (k.gas > 0.9 && sp < 7 && sp > 0.5 ? 0.45 : 0) + (k.spin > 0 ? 0.8 : 0); k.skid = Math.min(1, skid);
    for (const sd of [-1, 1]) { const x = k.x - c * wb - s * this.half * sd, z = k.z - s * wb + c * this.half * sd; this.fx.mark(p.id + sd, x, y + 0.035, z, Math.cos(k.hv), -Math.sin(k.hv), 0.13, off ? 0 : k.skid * (this.ultra ? 0.34 : 0.62));
      if (k.skid > 0.35 && Math.random() < dt * 34 * k.skid) this.fx.puff(x, y + 0.25, z, c * k.speed * 0.25, s * k.speed * 0.25, 0.9 + k.skid, 0xd6d8da, 1.1, 0.34);
      if (off && !(k.air > 0.1) && sp > 7 && Math.random() < dt * 26) this.fx.puff(x, y + 0.2, z, c * k.speed * 0.2, s * k.speed * 0.2, 1 + sp * 0.03, this.T0.ground === 'asphalt' ? 0xb0aba2 : 0xa98a63, 1.2, 0.42); }
    const lv = driftLevel(k.drift); if (lv && Math.random() < dt * 46) { const sd = Math.random() < 0.5 ? -1 : 1; this.fx.puff(k.x - c * wb - s * 0.75 * sd, y + 0.18, k.z - s * wb + c * 0.75 * sd, -c * 2 - s * sd * 2, -s * 2 + c * sd * 2, 0.24, DRIFT[lv - 1].color, 0.35, 0.95, true); }
    if (k.draft > 0.35 && Math.random() < dt * 18) this.fx.puff(k.x + c * 2 + (Math.random() - 0.5) * 3, y + 0.8 + Math.random(), k.z + s * 2 + (Math.random() - 0.5) * 3, -c * 16, -s * 16, 0.16, 0xffffff, 0.3, 0.5, true);
    if (k.boost > 0 && Math.random() < dt * 30) this.fx.puff(k.x - c * 1.9, y + 0.5, k.z - s * 1.9, -c * 3, -s * 3, 0.5, 0xffb45a, 0.4, 0.6);
  }
  frame(dt, t, players) {
    this.field = players; this.cars = players.filter((p) => !p.k || p.k.out == null); if (!this.fx) this.fx = new Fx(this.scene); if (this.ultra) this.fx.tint = this.place.mood === 'dusk' ? 0x9a7a62 : 0xd9bf9e; this.fx.update(dt); wind.value = t;
    if (this.crowd) this.crowd.userData.u.uT.value = t;
    for (const p of players) if (p.k && dt > 0) this.effects(p, dt);
    for (const p of players) {
      const k = p.k; if (!k) continue;
      if (!p.local && k.tx != null) { const a = 1 - Math.exp(-dt * 12); k.x += (k.tx - k.x) * a; k.z += (k.tz - k.z) * a; let d = k.tyaw - k.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); k.yaw += d * a; k.wheel += k.speed * dt; }
      const m = p.mesh, u = m.userData;
      const ky = this.Y[k.s] || 0; m.rotation.order = 'YZX'; m.rotation.z += ((k.pitch || 0) - m.rotation.z) * Math.min(1, dt * 8);
      m.position.set(k.x, ky + (k.air || 0) + (k.hop > 0 ? Math.sin((1 - k.hop / 0.26) * Math.PI) * 0.34 : 0), k.z); if (k.guard) { k.guard.visible = k.shield > 0; k.guard.rotation.y = t; } m.rotation.y = k.yaw + (k.dSide ? k.dSide * -0.1 : 0) + ((p.local ? k.spin > 0 : k.spinV) ? t * 10 : 0) + (k.trick && !this.flips ? (1 - (1 - Math.min(1, k.trick)) ** 2) * Math.PI * 2 * (k.trickSide || 1) : 0); if (k.vy != null) m.rotation.z += (clamp(k.vy * 0.03, -0.2, 0.22) - m.rotation.z) * Math.min(1, dt * 6);
      // body roll and dive follow the forces on the car
      const S = k.sus || (k.sus = { r: 0, rv: 0, p: 0, pv: 0, h: 0, hv: 0 }), soft = SOFT[k.veh] || 1, rough = this.offroad(p) && !(k.air > 0.1) ? 1 : this.place && this.place.road === 'pave' ? 0.35 : 0.08, sp = Math.min(1, Math.abs(k.speed) / 24), D = Math.min(dt, 0.033);
      if (k.jolt) { S.rv += (Math.random() - 0.5) * 3 * k.jolt; S.pv += 1.4 * k.jolt; S.hv += 0.9 * k.jolt; k.jolt = 0; } if (k.squash === 1) S.hv -= 1.7; k.squash = Math.max(0, (k.squash || 0) - dt * 4);
      const spring = (x, v, to, w, z) => v + ((to - x) * w * w - 2 * z * w * v) * D;
      S.rv = spring(S.r, S.rv, clamp((k.ay || 0) * 0.0036 * soft, -0.13, 0.13) + (Math.random() - 0.5) * 0.05 * rough * sp, 11, 0.32); S.r += S.rv * D; S.pv = spring(S.p, S.pv, clamp((k.ax || 0) * 0.0015 * soft, -0.055, 0.04) + (Math.random() - 0.5) * 0.03 * rough * sp, 10, 0.34); S.p += S.pv * D; S.hv = spring(S.h, S.hv, (Math.random() - 0.5) * 0.12 * rough * sp, 15, 0.3); S.h += S.hv * D;
      u.body.rotation.x = clamp(S.r, -0.2, 0.2); u.body.rotation.z = clamp(S.p, -0.11, 0.11); u.body.position.y = clamp(S.h, -0.13, 0.12);
      u.spin(k.wheel); u.steer((p.local ? k.vis : 0) * 0.45);
      u.flame.visible = !this.fx && (p.local ? k.boost > 0 : !!k.boostV); u.flame.scale.x = 0.8 + Math.random() * 0.5;
    }
    if (this.trial && players[0] && players[0].k) {
      // ten positions a second, whatever the frame rate
      const k = players[0].k, now = this.ctx.time(), run = this.run || (this.run = []);
      if (k.ft == null) while (run.length / 4 <= now * 10 && now >= 0) run.push(Math.round(k.x * 20), Math.round(k.z * 20), Math.round(wrap(k.yaw) * 100), k.s);
      if (this.ghost) this.moveGhost(now);
    }
    for (const b of this.boxes) { b.mesh.rotation.y += dt * 1.2; b.mesh.rotation.x = Math.sin(t + b.mesh.position.x) * 0.3; if (b.back > 0) { b.back -= dt; if (b.back <= 0) b.mesh.visible = true; } }
    for (const [id, h] of this.hazards) {
      h.age += dt;
      if (h.type === 'voanio') { // coconuts roll along the track
        h.run = (h.run ?? h.s) + ((h.d || 1) * 70 * dt) / (this.len / N); h.s = ((Math.floor(h.run) % N) + N) % N; h.lat += (h.lv || 0) * dt; if (Math.abs(h.lat) > HALF + 1.2 && h.lat * h.lv > 0) { h.lv = -h.lv; if (this.ctx.sfx.block && Math.random() < 0.5) this.fx && this.fx.puff(h.x || 0, 0.6 + this.Y[h.s], h.z || 0, 0, 0, 0.8, 0xc9a77c, 0.5, 0.4); }
        const P = this.P[h.s], n = this.Nn[h.s]; h.x = P.x + n.x * h.lat; h.z = P.z + n.z * h.lat; h.mesh.position.set(h.x, 0.6 + this.Y[h.s], h.z); h.mesh.rotation.z -= dt * 10;
      }
      if (h.type === 'omby') { // runs along the road towards the driver it was sent after
        const o = players.find((q) => q.id === h.target), j = o && o.k; h.run = (h.run ?? h.s) + (Math.max(41, j ? j.speed + 7 : 0) * dt) / (this.len / N); h.s = Math.floor(h.run) % N; h.lat += clamp((j ? clamp(j.lat, -HALF, HALF) : 0) - h.lat, -dt * 3.2, dt * 3.2);
        const f = h.run % 1, P = this.P[h.s], Q = this.P[(h.s + 1) % N], n = this.Nn[h.s], T = this.T[h.s]; h.x = P.x + (Q.x - P.x) * f + n.x * h.lat; h.z = P.z + (Q.z - P.z) * f + n.z * h.lat; h.mesh.position.set(h.x, this.Y[h.s] + Math.abs(Math.sin(t * 11)) * 0.16, h.z); h.mesh.rotation.y = Math.atan2(-T.z, T.x); h.mesh.userData.run(t);
        if (Math.random() < dt * 20) this.fx.puff(h.x, this.Y[h.s] + 0.2, h.z, 0, 0, 0.8, 0xc9a77c, 0.7, 0.4);
        for (const [id2, q] of this.hazards) if (q.type === 'akondro' && Math.hypot(q.x - h.x, q.z - h.z) < 2) { this.dropHazard(id2); h.life = 0; }
      }
      if (h.age > h.life) this.dropHazard(id);
    }
  }

  camera(p, cam, dt) {
    // low and close behind, looking where the car is going; it stretches back with speed and shakes on rough ground
    const k = p.k, dir = k.hv != null ? k.yaw - wrap(k.yaw - k.hv) * 0.55 : k.yaw, sp = Math.max(0, k.speed), g = cam.userData;
    if (g.yaw == null || Math.hypot(cam.position.x - k.x, cam.position.z - k.z) > 30) { g.yaw = dir; g.d = 6.4; g.y = this.Y[k.s] || 0; }
    g.yaw += wrap(dir - g.yaw) * (1 - Math.exp(-dt * 7)); g.d += (this.near + sp * 0.028 + clamp((k.ax || 0) * 0.03, -0.7, 0.8) - g.d) * (1 - Math.exp(-dt * 4));
    const ky = (this.Y[k.s] || 0) + (k.air || 0) * 0.7, fx = Math.cos(g.yaw), fz = -Math.sin(g.yaw), t = performance.now() / 1000, off = this.offroad(p) && k.ft == null; g.y += (ky - g.y) * (1 - Math.exp(-dt * 9));
    const sh = (off ? 0.05 : 0.007) * Math.min(1, sp / 25) + (k.bump > 0 ? 0.08 : 0), jx = Math.sin(t * 47) * sh, jy = Math.sin(t * 61 + 1) * sh;
    const lb = k.look && k.ft == null ? -1 : 1;
    cam.position.set(k.x - fx * g.d * lb - fz * jx, g.y + 2.35 + jy, k.z - fz * g.d * lb + fx * jx);
    cam.lookAt(k.x + fx * 6 * lb, ky + 1.05 + jy * 0.5, k.z + fz * 6 * lb);
    const fov = 60 + Math.min(20, sp * 0.36) + (k.boost > 0 ? 5 : 0); if (Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 4)); cam.updateProjectionMatrix(); }
    followSun(this.scene, k.x, ky, k.z);
  }

  useKey(p) { const d = this.ctx.device ? this.ctx.device(p) : 'kb1'; return { kb1: 'E', kb2: '/', touch: 'Objet' }[d] || (this.ctx.ps && this.ctx.ps(p) ? 'L1 ou □' : 'LB ou X'); }
  ranking(players) {
    return players.filter((p) => p.k).slice().sort((a, b) => {
      const A = a.k, B = b.k; if (A.out != null || B.out != null) return A.out == null ? -1 : B.out == null ? 1 : B.out - A.out;
      if (A.ft != null && B.ft != null) return A.ft - B.ft;
      if (A.ft != null) return -1; if (B.ft != null) return 1;
      return B.prog - A.prog;
    });
  }

  hud(p, players) {
    const k = p.k, rank = this.ranking(players).indexOf(p) + 1, t = Math.max(0, this.ctx.time());
    const lap = Math.max(1, Math.min(this.laps, k.lap));
    const left = this.firstFinish != null && k.ft == null ? Math.max(0, Math.ceil(this.firstFinish + 25 - t)) : null;
    const kmh = Math.round(Math.max(0, k.speed) * 3.6), frac = k.V.gears > 1 ? k.rpm : Math.min(1, Math.max(0, k.speed) / 50);
    const gear = k.speed < -0.5 ? 'R' : k.V.gears > 1 ? String(k.gear) : '';
    const arc = 2 * Math.PI * 52 * 0.75;
    const goal = this.ctx.goals && this.ctx.goals.find((g) => t <= g[1]), no = this.notice(p);
    return `<div class="tower">${this.trial ? '' : `<div class="pos">${rank}<sup>${rank === 1 ? 'er' : 'e'}</sup></div>`}<div class="info"><b>${this.progress(p, true)}</b><span>${this.trial ? (goal ? `${goal[0]} : ${fmt(goal[1])}` : 'Contre-la-montre') : `${this.variant === 'knock' ? players.filter((q) => q.k && q.k.out == null).length + ' en piste' : players.length + ' pilotes'}`}</span></div></div>` +
      `<div class="clock">${this.variant === 'stunt' ? fmt(Math.max(0, 90 - t)) : fmt(k.ft ?? t)}${left != null ? `<small>Fin de course dans ${left} s</small>` : ''}</div>` +
      `<div class="dial"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="rgba(20,33,61,.84)"/><circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="8" stroke-dasharray="${arc} 999" transform="rotate(135 60 60)" stroke-linecap="round"/><circle cx="60" cy="60" r="52" fill="none" stroke="${k.boost > 0 || (k.V.gears > 1 && k.rpm > 0.9) ? '#e0483a' : '#ffc93c'}" stroke-width="8" stroke-dasharray="${arc * frac} 999" transform="rotate(135 60 60)" stroke-linecap="round"/></svg><b>${kmh}<small>km/h</small></b>${gear ? `<em class="gear">${gear}</em>` : ''}</div>` +
      (this.trial || this.flips || k.out != null ? '' : `<div class="itemslot ${k.item ? 'full' : ''}"><div class="ic"><svg><use href="#${k.roll > 0 ? spinIcon() : k.item ? ITEMS[k.item].icon : 'i-box'}"/></svg></div><span>${k.item ? `<b>${ITEMS[k.item].hint}${k.uses > 1 ? `, encore ${k.uses}` : ''}</b><br>${this.useKey(p)} pour l’utiliser` : k.roll > 0 ? 'Tirage de l’objet…' : 'Passez dans une boîte pour gagner un objet'}</span></div>`) +
      (this.gauge ? this.gauge(p) : '') + (no ? `<div class="turbo">${no.label} : ${no.big}${no.sub ? `<small>${no.sub}</small>` : ''}</div>` : '') +
      `<div class="minimap"><svg viewBox="0 0 100 100"><path d="${this.mapPath}" class="mm-road"/>` +
      players.filter((q) => q.k && q.k.out == null).map((q) => { const [x, y] = this.map(q.k.x, q.k.z); return `<circle cx="${x}" cy="${y}" r="${q === p ? 4.2 : 3}" fill="#${q.color.toString(16).padStart(6, '0')}" stroke="#fff" stroke-width="${q === p ? 1.6 : 0.8}"/>`; }).join('') + `</svg></div>`;
  }

  results(players) {
    if (this.variant === 'knock') { const men = players.filter((p) => !p.bot); if (!this.ended && !(men.length && men.every((p) => p.k.out != null) && !this.ctx.online && this.ctx.time() > Math.max(...men.map((p) => p.k.out)) + 2.5)) return null; this.ended = this.ended || {}; return { title: 'Élimination', rows: this.ranking(players).map((p, i) => ({ id: p.id, name: p.name + (p.bot ? ' (ordi)' : ''), color: p.color, value: p.k.out != null ? `Éliminé à ${fmt(p.k.out)}` : i ? 'En course' : this.ended.id ? 'Vainqueur' : 'En tête' })) }; }
    const humans = players.filter((p) => !p.bot);
    const t = this.ctx.time();
    const allDone = humans.every((p) => p.k && p.k.ft != null);
    if (!allDone && !(this.firstFinish != null && t > this.firstFinish + 25)) return null;
    return { title: 'Classement', rows: this.ranking(players).map((p) => ({ id: p.id, name: p.name + (p.bot ? ' (ordi)' : ''), color: p.color, value: p.k.ft != null ? fmt(p.k.ft) : 'Tour ' + Math.max(1, Math.min(this.laps, p.k.lap)) })) };
  }
}

function chevrons() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#fff';
  for (let i = 0; i < 3; i++) { const x = 12 + i * 38; g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 22, 32); g.lineTo(x, 56); g.lineTo(x + 12, 56); g.lineTo(x + 34, 32); g.lineTo(x + 12, 8); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function qTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#ffc93c'; g.beginPath(); g.roundRect(8, 8, 112, 112, 22); g.fill(); g.fillStyle = '#14213d'; g.font = '800 84px "Bricolage Grotesque Variable", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 66, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
