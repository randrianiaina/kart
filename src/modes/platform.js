// Platform race: a course of floating platforms over the city. First to the finish arch wins.
import { dressValley, blockMaterials } from '../ultra.js';
import { THREE, makeTag, sceneWithSky, followSun, enableShadows, tex, makeCharacter, animateCharacter, makeHouse, makeLabel, rng, glow, COLORS, RoundedBoxGeometry } from '../gfx.js';
import { newBody, stepBody } from '../char.js';

const fmt = (s) => (s == null ? '—' : `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`);
const YAW = -Math.PI / 2; // camera behind the runner, looking down the course (+X)

export default class Platform {
  static title = 'Course de plateformes'; static icon = '🏃';
  static goal = 'Atteignez l’arche d’arrivée. A saute, deux fois en l’air. B fait courir.';

  constructor(ctx) {
    this.ctx = ctx; this.r = rng(ctx.seed);
    this.scene = sceneWithSky(ctx.renderer, 0xc6dcea, 0.0035);
    this.solids = []; this.movers = []; this.pads = []; this.checkpoints = []; this.firstFinish = null;
    this.build();
    enableShadows(this.scene);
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
    this.length = this.finish.x;
    if (this.ctx.ultra) { this.scene.userData.moodId = 'clear'; dressValley(sc, this.length, -40); return; }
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

  spawn(p, i) {
    const [sx, sz] = this.spawnPts[i % this.spawnPts.length];
    p.b = newBody(sx, 0.05, sz); p.b.face = 0; p.cp = 0; p.ft = null; p.fell = 0;
    p.mesh = makeCharacter(p.color, { face: p.face, tone: p.tone ?? undefined, sex: p.sex, skin: p.skin }); this.scene.add(p.mesh); enableShadows(p.mesh);
    const tag = makeTag(p.name, p.color); tag.position.y = 1.85; p.mesh.add(tag); p.tag = tag;
  }
  remove(p) { if (p.mesh) this.scene.remove(p.mesh); }

  local(p, inp, dt) {
    if (!inp) return;
    const b = p.b;
    if (p.ft != null) { inp = { x: 0, y: 0, a: false, b: false }; }
    stepBody(b, inp, dt, this.solids, null, { yaw: YAW, speed: 9, jump: 11.5, onJump: () => { this.ctx.rumble(p, 0.2, 50); this.ctx.sfx.jump(); } });
    // bounce pads
    for (const s of this.pads) if (b.on && b.ground === s && Math.hypot(b.x - s.bx, b.z - s.bz) < 2) { b.vy = 21; b.on = false; this.ctx.rumble(p, 0.5, 120); this.ctx.sfx.boost(); }
    // checkpoints
    for (let i = p.cp + 1; i < this.checkpoints.length; i++) { const c = this.checkpoints[i]; if (Math.abs(b.x - c.x) < 4.5 && Math.abs(b.z - c.z) < 4.5 && Math.abs(b.y - c.y) < 2) { p.cp = i; this.ctx.toast('Point de contrôle', p.name, 1400); this.ctx.sfx.pick(); this.ctx.rumble(p, 0.3, 100); } }
    // fell off: back to the last checkpoint
    if (b.y < -25) { const c = this.checkpoints[p.cp]; b.x = c.x; b.y = c.y + 0.5; b.z = c.z; b.vx = b.vy = b.vz = 0; p.fell++; this.ctx.rumble(p, 0.8, 250); }
    // finish
    if (p.ft == null && b.x > this.finish.x - 1 && b.y > this.finish.y - 1) { p.ft = this.ctx.time(); if (this.firstFinish == null) this.firstFinish = p.ft; this.ctx.toast('Arrivée', `${p.name} en ${fmt(p.ft)}`, 3000); this.ctx.sfx.finish(); this.ctx.rumble(p, 0.8, 300); }
  }

  // once per simulation step: moving platforms follow the shared clock, with velocities for riding
  step(dt) {
    const t = Math.max(0, this.ctx.time());
    for (const s of this.movers) {
      const [nx, ny, nz] = this.moverAt(s, t), [ox, oy, oz] = s.last || [nx, ny, nz];
      s.vx = (nx - ox) / dt; s.vy = (ny - oy) / dt; s.vz = (nz - oz) / dt; s.last = [nx, ny, nz];
      s.x0 = nx - s.w / 2; s.x1 = nx + s.w / 2; s.z0 = nz - s.d / 2; s.z1 = nz + s.d / 2; s.y1 = ny; s.y0 = ny - s.h;
    }
  }

  pack(p) { const b = p.b; return [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2), +b.face.toFixed(2), +Math.hypot(b.vx, b.vz).toFixed(1), b.on ? 1 : 0, p.ft]; }
  remote(p, d) { const b = p.b; [b.tx, b.ty, b.tz, b.tface, b.tspd, b.ton, p.ft] = d; if (p.ft != null && this.firstFinish == null) this.firstFinish = p.ft; if (!b.seen) { b.x = b.tx; b.y = b.ty; b.z = b.tz; b.seen = 1; } }

  frame(dt, t, players) {
    const ct = Math.max(0, this.ctx.time());
    for (const s of this.movers) { const [x, y, z] = this.moverAt(s, ct); s.mesh.position.set(x, y - s.h / 2, z); }
    for (const c of this.checkpoints) if (c.flag) c.flag.userData.cloth.rotation.y = Math.sin(t * 3 + c.x) * 0.3;
    for (const p of players) {
      const b = p.b; if (!b) continue;
      let spd = Math.hypot(b.vx, b.vz), on = b.on;
      if (!p.local && b.tx != null) { const a = 1 - Math.exp(-dt * 14); b.x += (b.tx - b.x) * a; b.y += (b.ty - b.y) * a; b.z += (b.tz - b.z) * a; let d = b.tface - b.face; d = Math.atan2(Math.sin(d), Math.cos(d)); b.face += d * a; spd = b.tspd; on = !!b.ton; b.walk += spd * dt; }
      p.mesh.position.set(b.x, b.y, b.z); p.mesh.rotation.y = b.face;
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

  ranking(players) {
    return players.filter((p) => p.b).slice().sort((A, B) => {
      if (A.ft != null && B.ft != null) return A.ft - B.ft;
      if (A.ft != null) return -1; if (B.ft != null) return 1;
      return B.b.x - A.b.x;
    });
  }

  hud(p, players) {
    const t = Math.max(0, this.ctx.time()), rank = this.ranking(players).indexOf(p) + 1;
    const pct = Math.max(0, Math.min(100, Math.round((p.b.x / this.length) * 100)));
    const left = this.firstFinish != null && p.ft == null ? Math.max(0, Math.ceil(this.firstFinish + 40 - t)) : null;
    const dots = players.filter((q) => q.b).map((q) => `<i class="${q === p ? 'me' : ''}" style="--c:#${q.color.toString(16).padStart(6, '0')};left:${Math.max(0, Math.min(100, (q.b.x / this.length) * 100))}%"></i>`).join('');
    return `<div class="tower"><div class="pos">${rank}<sup>${rank === 1 ? 'er' : 'e'}</sup></div><div class="info"><b>${pct} % du parcours</b><span>${p.fell ? p.fell + (p.fell > 1 ? ' chutes' : ' chute') : 'Aucune chute'}</span></div></div>` +
      `<div class="clock">${fmt(p.ft ?? t)}${left != null ? `<small>Fin de course dans ${left} s</small>` : ''}</div>` +
      `<div class="track"><div class="line"></div><div class="flag"></div>${dots}</div>`;
  }

  results(players) {
    const t = this.ctx.time();
    const allDone = players.every((p) => p.ft != null);
    if (!allDone && !(this.firstFinish != null && t > this.firstFinish + 40) && t < 600) return null;
    return { title: 'Classement', rows: this.ranking(players).map((p) => ({ id: p.id, name: p.name, color: p.color, value: p.ft != null ? fmt(p.ft) : Math.round((p.b.x / this.length) * 100) + ' %' })) };
  }

  event() {}
}
