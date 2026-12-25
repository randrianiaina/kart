// Platform race: a course of floating platforms over the city. First to the finish arch wins.
import { band } from '../karting.js';
import { blend } from '../variants.js';
import { dressValley, blockMaterials } from '../ultra.js';
import { THREE, makeTag, sceneWithSky, followSun, enableShadows, tex, makeCharacter, animateCharacter, makeHouse, makeLabel, rng, glow, COLORS, RoundedBoxGeometry } from '../gfx.js';
import { newBody, stepBody } from '../char.js';
import { makeWave } from '../wave.js';

const fmt = (s) => (s == null ? '—' : `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`);
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), V1 = new THREE.Vector3();
const YAW = -Math.PI / 2; // camera behind the runner, looking down the course (+X)

export default class Platform {
  static title = 'Course de plateformes'; static icon = '🏃';
  static goal = 'A saute, deux fois en l’air. B fait courir, X donne un élan. Dix pièces : un sprint.';

  constructor(ctx) {
    this.ctx = ctx; this.r = rng(ctx.seed);
    this.scene = sceneWithSky(ctx.renderer, 0xc6dcea, 0.0035); this.scene.userData.floor = -36; // the town lies far below the platforms
    this.solids = []; this.movers = []; this.pads = []; this.checkpoints = []; this.firstFinish = null;
    this.build();
    enableShadows(this.scene); if (ctx.variant === 'wave') { this.wave = makeWave(); this.scene.add(this.wave); this.pushed = blend({ easy: 138, normal: 113, hard: 97 }, ctx.level ?? 1); }
  }

  build() {
    const r = this.r, sc = this.scene;
    const mats = this.ctx.ultra ? blockMaterials() : [0x4fd8e8, 0xc9ef62, 0xff8a96, 0xffc857].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.1 }));
    const topM = new THREE.MeshStandardMaterial({ map: (() => { const t = tex.stone(); t.repeat.set(2, 2); return t; })(), roughness: 0.8 });
    const add = (x, y, z, w, d, h = 1.2, kind = 'static', extra = {}) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(0.3, h / 3)), mats[Math.floor(r() * mats.length)]); g.add(body);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.06, d - 0.3), topM); top.position.y = h / 2 + 0.01; g.add(top);
      g.position.set(x, y - h / 2, z); sc.add(g);
      const s = { x0: x - w / 2, x1: x + w / 2, y0: y - h, y1: y, z0: z - d / 2, z1: z + d / 2, w, d, h, bx: x, by: y, bz: z, mesh: g, kind, ...extra };
      this.solids.push(s); if (kind !== 'static') this.movers.push(s);
      return s;
    };
    // start pad
    add(0, 0, 0, 16, 14, 2);
    this.spawnPts = [[-4, -3], [-4, 3], [-7, -3], [-7, 3], [-4, 0], [-7, 0]];
    let x = 8, y = 0, z = 0, n = 0;
    this.checkpoints.push({ x: 0, y: 0.1, z: 0 });
    while (x < 420) {
      const t = r();
      const gap = 2.2 + r() * 3;
      if (t < 0.34) { // simple hop
        const w = 5 + r() * 5, d = 5 + r() * 5; y = Math.max(-2, Math.min(14, y + (r() - 0.35) * 3)); z = Math.max(-10, Math.min(10, z + (r() - 0.5) * 6));
        x += gap + w / 2; add(x, y, z, w, d); x += w / 2;
      } else if (t < 0.5) { // moving sideways
        const w = 5, d = 5; x += gap + w / 2;
        add(x, y, z, w, d, 1, 'move', { ax: 0, az: 5 + r() * 3, ay: 0, sp: 0.9 + r() * 0.7, ph: r() * 6 }); x += w / 2;
      } else if (t < 0.62) { // lift
        const w = 5, d = 5; x += gap + w / 2;
        add(x, y + 2, z, w, d, 1, 'move', { ax: 0, az: 0, ay: 2.5, sp: 1 + r() * 0.6, ph: r() * 6 }); y += 3; x += w / 2;
      } else if (t < 0.74) { // stairs of small blocks
        for (let k = 0; k < 4; k++) { x += 2.6; y += 0.9; add(x, y, z + (k % 2 ? 1.5 : -1.5), 2.4, 2.4, 0.8); }
        x += 1.2;
      } else if (t < 0.84) { // narrow beam
        const L = 10 + r() * 6; x += gap + L / 2; add(x, y, z, L, 1.6, 0.6); x += L / 2;
      } else { // bounce pad up to a high platform
        const w = 5; x += gap + w / 2; const s = add(x, y, z, w, w, 1.2); this.pads.push(s);
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 0.3, 32), glow(COLORS.gold, 1.4)); pad.position.set(x, y + 0.15, z); sc.add(pad);
        x += w / 2 + 3; y += 6; const w2 = 7; x += w2 / 2; add(x, y, z, w2, 7); x += w2 / 2;
      }
      n++;
      if (n % 7 === 0) { // checkpoint platform with a flag
        const w = 9; x += 3 + w / 2; add(x, y, z, w, 9, 1.4);
        this.checkpoints.push({ x, y: y + 0.1, z });
        const flag = new THREE.Group(); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 12), new THREE.MeshStandardMaterial({ color: 0xeef1ea, metalness: 0.6, roughness: 0.3 })); pole.position.y = 2; flag.add(pole);
        const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1), new THREE.MeshStandardMaterial({ color: COLORS.sky, side: THREE.DoubleSide, roughness: 0.7 })); cloth.position.set(0.9, 3.4, 0); flag.add(cloth);
        flag.position.set(x, y, z + 3.5); sc.add(flag); flag.userData.cloth = cloth; this.checkpoints[this.checkpoints.length - 1].flag = flag;
        x += w / 2;
      }
    }
    // finish platform and arch
    const w = 14; x += 4 + w / 2; add(x, y, z, w, 14, 2);
    this.finish = { x: x - 2, y, z };
    const arch = new THREE.Group(), chk = tex.checker(); chk.repeat.set(6, 1);
    for (const sd of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 7, 20), new THREE.MeshStandardMaterial({ color: 0xeef1ea, metalness: 0.5, roughness: 0.3 })); post.position.set(0, 3.5, sd * 5.5); arch.add(post); }
    const banner = new THREE.Mesh(new RoundedBoxGeometry(0.6, 1.6, 11.6, 3, 0.2), new THREE.MeshStandardMaterial({ map: chk, roughness: 0.6 })); banner.position.y = 7; arch.add(banner);
    const lab = makeLabel('ARRIVÉE', 9); lab.position.set(-0.32, 7, 0); lab.rotation.y = -Math.PI / 2; arch.add(lab);
    arch.position.set(this.finish.x, y, z); sc.add(arch);
    this.length = this.finish.x; this.makeCoins();
    if (this.ctx.rich) { this.scene.userData.moodId = 'clear'; dressValley(sc, this.length, -40); return; }
    // city far below and around
    const grass = tex.grass(); grass.repeat.set(grass.userData.photo ? 170 : 60, grass.userData.photo ? 100 : 60);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 800).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95 })); ground.position.set(220, -40, 0); ground.userData.noCast = true; sc.add(ground);
    const wall = tex.wall(9), WALLC = [0xa05c3d, 0xc9b48f, 0xd8cdb5, 0x8e4f37, 0xb9875c, 0xe4d6a7], ROOF = [0x6b2f25, 0x7a3a2c, 0x5d6366];
    for (let i = 0; i < 160; i++) {
      const hx = -60 + r() * 560, hz = (r() < 0.5 ? -1 : 1) * (24 + r() * 90), h = 6 + r() * 16;
      const hs = makeHouse(5 + r() * 5, h, 5 + r() * 5, WALLC[i % 6], ROOF[i % 3], wall); hs.position.set(hx, -40, hz); sc.add(hs);
    }
    // the Rova on its hill, far ahead
    const hill = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ map: (() => { const t = tex.laterite(); t.repeat.set(8, 4); return t; })(), roughness: 0.95 }));
    hill.position.set(this.length + 160, -40, 0); hill.scale.y = 0.5; sc.add(hill);
    const rova = new THREE.Mesh(new RoundedBoxGeometry(24, 12, 16, 3, 0.6), new THREE.MeshStandardMaterial({ color: 0xb9875c, roughness: 0.8 })); rova.position.set(this.length + 160, 6, 0); sc.add(rova);
  }

  moverAt(s, t) { return [s.bx + Math.sin(t * s.sp + s.ph) * (s.ax || 0), s.by + Math.sin(t * s.sp + s.ph) * (s.ay || 0), s.bz + Math.sin(t * s.sp + s.ph) * (s.az || 0)]; }

  // rows of coins on the platforms and over the gaps
  makeCoins() {
    this.coins = []; const S = this.solids, r = this.r;
    for (let i = 1; i < S.length - 1; i++) {
      const s = S[i]; if (s.kind !== 'static') continue;
      if (s.w >= 5 && r() < 0.6) for (const o of [-1.5, 0, 1.5]) this.coins.push({ x: s.bx + o, y: s.by + 0.95, z: s.bz + (r() < 0.5 ? 0 : 1) });
      const n = S[i + 1]; if (n.kind === 'static' && n.by - s.by < 2 && r() < 0.45) for (const q of [0.3, 0.5, 0.7]) this.coins.push({ x: s.x1 + (n.x0 - s.x1) * q, y: Math.max(s.by, n.by) + 1.6 + Math.sin(q * Math.PI) * 0.9, z: s.bz + (n.bz - s.bz) * q });
    }
    for (const c of this.coins) c.back = 0;
    const m = (this.coinMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.34, 0.34, 0.09, 20).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf5b83d, metalness: 0.85, roughness: 0.25, emissive: 0x7a4a08, emissiveIntensity: 0.5 }), Math.max(1, this.coins.length))); m.frustumCulled = false; m.userData.noCast = true; this.scene.add(m);
  }

  // where the wave stands: it starts well behind and reaches the arch in about the time a runner needs
  front(t = this.ctx.time()) { const u = Math.max(0, t); return -42 + ((this.length + 42) * (u * 0.76 + (u * u * 0.24) / this.pushed)) / this.pushed; }
  spawn(p, i) {
    p.coins = 0; p.rush = 0; if (p.bot) p.ai = { at: 0, wait: 0.2 + Math.random() * 0.5, sk: blend({ easy: 0.35, normal: 0.62, hard: 0.9 }, this.ctx.level ?? 1) - i * 0.06, jump: 0, miss: 0 };
    const [sx, sz] = this.spawnPts[i % this.spawnPts.length];
    p.b = newBody(sx, 0.05, sz); p.b.face = 0; p.cp = 0; p.ft = null; p.fell = 0;
    p.mesh = makeCharacter(p.color, { face: p.face, tone: p.tone ?? undefined, sex: p.sex, skin: p.skin }); this.scene.add(p.mesh); enableShadows(p.mesh);
    const tag = makeTag(p.name, p.color); tag.position.y = 1.85; p.mesh.add(tag); p.tag = tag;
  }
  remove(p) { if (p.mesh) this.scene.remove(p.mesh); }

  // a computer runner: heads for the next platform, waits for the moving ones, jumps at the edge
  runner(p, dt) {
    const b = p.b, S = this.solids, a = p.ai, o = { x: 0, y: 0, a: false, b: false, c: false }; if (!this.ctx.running()) return o;
    const t = Math.max(0, this.ctx.time()), i = b.on && b.ground ? S.indexOf(b.ground) : -1;
    if (i >= 0 && i !== a.at) { a.at = i; if (i > (a.far || 0)) { a.far = i; a.miss = 0; } a.wait = Math.random() < 0.85 - a.sk * 0.75 ? 0.2 + Math.random() * (1.5 - a.sk * 1.3) : 0; a.late = Math.random() * (1 - a.sk) * 0.5; }
    const cur = S[a.at], next = S[a.at + 1]; if (!next) { o.y = -1; return o; }
    // where the next platform will be when the jump lands
    const gap = Math.max(0, next.x0 - b.x), air = b.vy * b.vy + 60 * (b.y - next.by), ahead = b.on ? 0.62 : clampN(air > 0 ? (b.vy + Math.sqrt(air)) / 30 : 0.1, 0.03, 0.9), [nx, ny, nz] = next.kind === 'static' ? [next.bx, next.by, next.bz] : this.moverAt(next, t + ahead);
    const go = (x, z, k = 1) => { const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz) || 1; o.y = -(dx / d) * k * Math.min(1, d); o.x = (dz / d) * k * Math.min(1, d); return d; };
    if (b.on) {
      if (this.pads.includes(cur)) { go(cur.bx, cur.bz); return o; }
      const edge = cur.x1 - 0.55 - b.x, zt = clampN(nz, cur.z0 + 0.6, cur.z1 - 0.6);
      if (a.wait > 0) { a.wait -= dt; go(Math.min(b.x + 1, cur.x1 - 1.4), zt, 0.4); return o; }
      // for a moving platform: within reach when the jump lands, and still there a little later
      const reach = Math.max(0.9, 2.5 - a.miss * 0.35), ready = ny - b.y < 2.6 && (next.kind === 'static' ? Math.abs(nz - b.z) < next.d * 0.5 + 1.2 : Math.abs(nz - b.z) < reach && Math.abs(this.moverAt(next, t + ahead + 0.3)[2] - b.z) < reach + 0.9);
      if (edge > 1.2) go(cur.x1 + 1, zt); else if (ready) { go(nx, nz); if (edge < 0.45) { o.a = !b.jumpHeld; a.jump = 0; } } else go(cur.x1 - 0.7, zt, 0.6);
      o.b = edge > (a.sk > 0.7 ? 0 : 2.5) && a.sk > 0.45 && Math.abs(zt - b.z) < 1.2; return o;
    }
    // in the air: steer to the landing spot, second jump when falling short
    a.jump += dt; go(Math.max(nx - next.w * 0.2, Math.min(nx, b.x + 4)), nz); const T = Math.max(0.01, (next.x0 + 0.6 - b.x) / Math.max(2, b.vx)), fall = b.y + b.vy * T - 15 * T * T;
    o.a = b.jumpHeld ? b.vy > 0 && a.jump < 0.32 : b.jumps < 2 && b.vy < 1.5 && a.jump > 0.25 && b.x < next.x1 && (fall < ny + 0.2 || b.y < ny + 0.3);
    o.b = b.x < next.x0 - 2.5; o.c = b.jumps >= 2 && b.dashCd <= 0 && b.vy < 0 && b.x < next.x0 && b.x > next.x0 - 5 && fall < ny && Math.abs(nz - b.z) < 1.5; return o;
  }

  // rivals wait a little when far ahead of the best player, and hurry when left behind
  pace(p) { const H = (this.field || []).filter((q) => !q.bot && q.b); if (!H.length) return 1; return band(this.ctx.level ?? 1, Math.max(...H.map((q) => q.b.x)) - p.b.x) ** 1.6; }

  local(p, inp, dt) {
    if (p.bot) inp = this.runner(p, dt); if (!inp) return;
    const b = p.b, say = !p.bot; if (p.out != null) return;
    if (this.wave && p.ft == null && b.x < this.front() + 0.6) { p.out = this.ctx.time(); if (say) { this.ctx.toast('Rattrapé par la vague', `${p.name}, à ${Math.max(0, Math.round((b.x / this.length) * 100))} % du parcours`, 2600); this.ctx.rumble(p, 1, 420); this.ctx.sfx.hit(); } return; }
    p.rush = Math.max(0, p.rush - dt);
    if (p.ft != null) { inp = { x: 0, y: 0, a: false, b: false }; }
    stepBody(b, inp, dt, this.solids, null, { yaw: YAW, speed: 9, jump: 11.5, dash: true, rush: (p.rush > 0 ? 1.3 : 1) * (p.bot ? this.pace(p) : 1), onDash: () => { if (say) { this.ctx.rumble(p, 0.35, 80); this.ctx.sfx.swing(); } }, onJump: () => { if (say) { this.ctx.rumble(p, 0.2, 50); this.ctx.sfx.jump(); } } });
    for (const c of this.coins) if (c.back <= 0 && Math.abs(c.x - b.x) < 1 && Math.abs(c.z - b.z) < 1 && Math.abs(c.y - b.y - 0.9) < 1.4) { c.back = 7; p.coins++; if (say) this.ctx.sfx.pick(); if (p.coins % 10 === 0) { p.rush = 3; if (say) { this.ctx.toast('Sprint', 'Dix pièces ramassées', 1400); this.ctx.sfx.boost(); } } }
    // bounce pads
    for (const s of this.pads) if (b.on && b.ground === s && Math.hypot(b.x - s.bx, b.z - s.bz) < 2) { b.vy = 21; b.on = false; b.spring = true; b.jumps = 1; if (p.ai) { p.ai.jump = 0; p.ai.at = this.solids.indexOf(s); } if (say) { this.ctx.rumble(p, 0.5, 120); this.ctx.sfx.boost(); } }
    // checkpoints
    for (let i = p.cp + 1; i < this.checkpoints.length; i++) { const c = this.checkpoints[i]; if (Math.abs(b.x - c.x) < 4.5 && Math.abs(b.z - c.z) < 4.5 && Math.abs(b.y - c.y) < 2) { p.cp = i; if (say) { this.ctx.toast('Point de contrôle', p.name, 1400); this.ctx.sfx.pick(); this.ctx.rumble(p, 0.3, 100); } } }
    // fell off: back to the last checkpoint
    if (b.y < -25 || (b.vy < -8 && b.y < this.floorAt(b.x) - 9)) { const c = this.checkpoints[p.cp]; if (this.wave) while (p.cp < this.checkpoints.length - 1 && this.checkpoints[p.cp].x < this.front() + 5 && this.checkpoints[p.cp + 1].x < b.x) p.cp++; b.x = c.x; b.y = c.y + 0.5; b.z = c.z; b.vx = b.vy = b.vz = 0; p.fell++; this.ctx.rumble(p, 0.8, 250); if (p.ai) { p.ai.at = this.solids.findIndex((s) => Math.abs(s.bx - c.x) < 0.1); p.ai.wait = 0.4; p.ai.miss++; } }
    // finish
    if (p.ft == null && b.x > this.finish.x - 1 && b.y > this.finish.y - 1) { p.ft = this.ctx.time(); if (this.firstFinish == null) this.firstFinish = p.ft; if (say) { this.ctx.toast('Arrivée', `${p.name} en ${fmt(p.ft)}`, 3000); this.ctx.sfx.finish(); this.ctx.rumble(p, 0.8, 300); } }
  }

  // lowest platform around: below it there is nothing left to land on
  floorAt(x) { let m = 99; for (const s of this.solids) if (s.x1 > x - 9 && s.x0 < x + 16) m = Math.min(m, s.y1); return m === 99 ? -16 : m; }

  // once per simulation step: moving platforms follow the shared clock, with velocities for riding
  step(dt) {
    const t = Math.max(0, this.ctx.time());
    for (const s of this.movers) {
      const [nx, ny, nz] = this.moverAt(s, t), [ox, oy, oz] = s.last || [nx, ny, nz];
      s.vx = (nx - ox) / dt; s.vy = (ny - oy) / dt; s.vz = (nz - oz) / dt; s.last = [nx, ny, nz];
      s.x0 = nx - s.w / 2; s.x1 = nx + s.w / 2; s.z0 = nz - s.d / 2; s.z1 = nz + s.d / 2; s.y1 = ny; s.y0 = ny - s.h;
    }
  }

  pack(p) { const b = p.b; return [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2), +b.face.toFixed(2), +Math.hypot(b.vx, b.vz).toFixed(1), b.on ? 1 : 0, p.ft, p.out ?? null]; }
  remote(p, d) { const b = p.b; [b.tx, b.ty, b.tz, b.tface, b.tspd, b.ton, p.ft, p.out] = d; if (p.ft != null && this.firstFinish == null) this.firstFinish = p.ft; if (!b.seen) { b.x = b.tx; b.y = b.ty; b.z = b.tz; b.seen = 1; } }

  frame(dt, t, players) {
    this.field = players; if (this.wave) this.wave.userData.flow(this.front(), t, dt);
    const ct = Math.max(0, this.ctx.time());
    for (const s of this.movers) { const [x, y, z] = this.moverAt(s, ct); s.mesh.position.set(x, y - s.h / 2, z); }
    for (const c of this.checkpoints) if (c.flag) c.flag.userData.cloth.rotation.y = Math.sin(t * 3 + c.x) * 0.3;
    { const m = new THREE.Matrix4(); this.coins.forEach((c, i) => { c.back -= dt; const k = c.back > 0 ? 0.0001 : 1; m.makeRotationY(t * 2.4 + c.x).scale(V1.set(k, k, k)).setPosition(c.x, c.y + Math.sin(t * 2 + c.x) * 0.07, c.z); this.coinMesh.setMatrixAt(i, m); }); this.coinMesh.instanceMatrix.needsUpdate = true; }
    for (const p of players) {
      const b = p.b; if (!b) continue; p.mesh.visible = p.out == null; if (p.out != null) continue;
      let spd = Math.hypot(b.vx, b.vz), on = b.on;
      if (!p.local && b.tx != null) { const a = 1 - Math.exp(-dt * 14); b.x += (b.tx - b.x) * a; b.y += (b.ty - b.y) * a; b.z += (b.tz - b.z) * a; let d = b.tface - b.face; d = Math.atan2(Math.sin(d), Math.cos(d)); b.face += d * a; spd = b.tspd; on = !!b.ton; b.walk += spd * dt; }
      p.mesh.position.set(b.x, b.y, b.z); p.mesh.rotation.order = 'YXZ'; p.mesh.rotation.y = b.face; p.mesh.rotation.z += ((b.dash > 0 ? -0.5 : 0) - p.mesh.rotation.z) * Math.min(1, dt * 16);
      animateCharacter(p.mesh, spd, on, b.walk * 1.6 + t * 0.001);
    }
  }

  camera(p, cam, dt) {
    const b = p.b, a = 1 - Math.exp(-dt * 6);
    const tx = b.x - 9, ty = b.y + 4.5, tz = b.z * 0.6;
    cam.position.x += (tx - cam.position.x) * a; cam.position.y += (ty - cam.position.y) * a; cam.position.z += (tz - cam.position.z) * a;
    cam.lookAt(b.x + 4, b.y + 1, b.z * 0.8);
    if (cam.fov !== 62) { cam.fov = 62; cam.updateProjectionMatrix(); }
    followSun(this.scene, b.x, b.y, b.z);
  }

  watch(p) { return p.out == null ? p : this.ranking(this.field || [p])[0] || p; }
  ranking(players) {
    return players.filter((p) => p.b).slice().sort((A, B) => {
      if (A.ft != null && B.ft != null) return A.ft - B.ft;
      if (A.ft != null) return -1; if (B.ft != null) return 1; if ((A.out == null) !== (B.out == null)) return A.out == null ? -1 : 1;
      return B.b.x - A.b.x;
    });
  }

  gap(p) { const d = Math.max(0, Math.round(p.b.x - this.front())); return p.out != null ? 'Rattrapé par la vague' : `Vague à ${d} m`; }
  hud(p, players) {
    const t = Math.max(0, this.ctx.time()), rank = this.ranking(players).indexOf(p) + 1;
    const pct = Math.max(0, Math.min(100, Math.round((p.b.x / this.length) * 100)));
    const left = this.firstFinish != null && p.ft == null ? Math.max(0, Math.ceil(this.firstFinish + 40 - t)) : null;
    const dots = players.filter((q) => q.b).map((q) => `<i class="${q === p ? 'me' : ''}" style="--c:#${q.color.toString(16).padStart(6, '0')};left:${Math.max(0, Math.min(100, (q.b.x / this.length) * 100))}%"></i>`).join('');
    return `<div class="tower"><div class="pos">${rank}<sup>${rank === 1 ? 'er' : 'e'}</sup></div><div class="info"><b>${pct} % du parcours</b><span>${p.fell ? p.fell + (p.fell > 1 ? ' chutes' : ' chute') : 'Aucune chute'}, ${p.coins} pièce${p.coins > 1 ? 's' : ''}</span></div></div>` +
      `<div class="clock">${fmt(p.ft ?? t)}${this.wave && p.ft == null ? `<small>${this.gap(p)}</small>` : left != null ? `<small>Fin de course dans ${left} s</small>` : ''}</div>` +
      `<div class="track"><div class="line"></div>${this.wave ? `<u style="width:${Math.max(0, Math.min(100, (this.front() / this.length) * 100))}%"></u>` : ''}<div class="flag"></div>${dots}</div>`;
  }

  results(players) {
    const t = this.ctx.time();
    const allDone = players.filter((p) => !p.bot).every((p) => p.ft != null || p.out != null);
    if (!allDone && !(this.firstFinish != null && t > this.firstFinish + 40) && t < 600) return null;
    if (this.wave && t < Math.max(...players.filter((p) => !p.bot).map((p) => p.ft ?? p.out ?? 0)) + 2) return null;
    return { title: this.wave ? (players.some((p) => !p.bot && p.ft != null) ? 'Échappés à la vague' : 'La vague a gagné') : 'Classement', rows: this.ranking(players).map((p) => ({ id: p.id, name: p.name + (p.bot ? ' (ordi)' : ''), color: p.color, value: p.ft != null ? fmt(p.ft) : Math.max(0, Math.round((p.b.x / this.length) * 100)) + ' %' })) };
  }

  skill(p) { if (!this.wave) { const R = this.ranking(this.field || [p]), n = R.length; return n < 2 ? null : 1 - (2 * R.indexOf(p)) / (n - 1); } return p.ft != null ? 0.8 : -1 + p.b.x / this.length; }
  event() {}
}
