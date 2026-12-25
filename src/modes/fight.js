// "Baston": a cartoon brawl on the steps of Analakely, two to four fighters, last one standing
// wins the round. First to two rounds wins.
import { dressStairs } from '../ultra.js';
import { THREE, makeTag, sceneWithSky, followSun, enableShadows, tex, makeCharacter, makeHouse, makeTree, rng, glow, RoundedBoxGeometry, PLAYER_COLORS } from '../gfx.js';

import { humansReady, SKINS } from '../human.js';
import { Lead } from '../sync.js';
import { blend } from '../variants.js';
import { natureReady, plantTrees, wind } from '../nature.js';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const EDGE = 10, NEED = 2, ROUND = 60;
// t0: wind-up, t1: the blow lands until, t2: recovery until (seconds)
const MOVES = {
  jab: { t0: 0.07, t1: 0.15, t2: 0.27, reach: 1.45, dmg: 5, push: 2.4, stun: 0.37 },
  cross: { t0: 0.09, t1: 0.17, t2: 0.32, reach: 1.55, dmg: 6, push: 2.6, stun: 0.42 },
  hook: { t0: 0.13, t1: 0.23, t2: 0.5, reach: 1.6, dmg: 10, push: 7.5, stun: 0.42, up: 3 },
  kick: { t0: 0.17, t1: 0.29, t2: 0.56, reach: 1.95, dmg: 11, push: 6.5, stun: 0.38 },
  sweep: { t0: 0.15, t1: 0.27, t2: 0.6, reach: 1.85, dmg: 7, push: 3, stun: 0.5, fall: true, low: true },
  air: { t0: 0.05, t1: 0.42, t2: 0.5, reach: 1.6, dmg: 9, push: 5, stun: 0.36 },
  special: { t0: 0.3, t1: 0.62, t2: 0.95, reach: 1.9, dmg: 24, push: 11, stun: 0.7, up: 6.5, fall: true, dash: 15 },
  // answers a guard at close range
  throw: { t0: 0.13, t1: 0.24, t2: 0.6, reach: 1.25, dmg: 12, push: 8.5, stun: 0.6, up: 4.5, fall: true, grab: true },
};
const KEYS = Object.keys(MOVES);
const LEVEL = { easy: { wait: 0.5, block: 0.12, hit: 0.45, dmg: 0.75 }, normal: { wait: 0.3, block: 0.34, hit: 0.65, dmg: 1 }, hard: { wait: 0.17, block: 0.6, hit: 0.85, dmg: 1.1 } };
const BOTS = ['Rado', 'Fara', 'Hery'];

export default class Fight {
  static title = 'Baston'; static shared = true; static synced = true;
  static goal = 'X frappe, B pare. B et une direction : esquive. Parez au dernier moment pour contrer.';

  constructor(ctx) {
    this.ctx = ctx; this.r = rng(ctx.seed); this.count = clamp((ctx.opt && ctx.opt.fighters) || 2, 2, 6); this.level = blend(LEVEL, ctx.level ?? 1); this.surv = ctx.variant === 'survival'; this.kos = 0;
    this.scene = sceneWithSky(ctx.renderer, 0xe3cfb4, 0.006);
    this.all = []; this.round = 1; this.left = ROUND; this.pause = 0; this.over = false; this.stop = 0; this.shake = 0; this.sparks = [];
    this.build(); enableShadows(this.scene);
  }

  build() {
    const sc = this.scene, r = this.r;
    const stone = tex.stone(); stone.repeat.set(26, 8);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 26).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: stone, roughness: 0.85 })); floor.position.z = 2; floor.userData.noCast = true; sc.add(floor);
    if (this.ctx.rich) { floor.visible = false; this.scene.userData.moodId = 'clear'; this.fans = dressStairs(sc, this.ctx.renderer, r); this.marks(); return; }
    const stair = tex.stone(); stair.repeat.set(10, 0.4);
    const sm = new THREE.MeshStandardMaterial({ map: stair, color: 0xe9dcc6, roughness: 0.9 });
    for (let k = 0; k < 13; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(17, 0.42 * (k + 1), 1), sm); s.position.set(0, 0.21 * (k + 1), -6 - k); sc.add(s); }
    const wall = tex.wall(9), WC = [0xa05c3d, 0xc9b48f, 0xd8cdb5, 0x8e4f37, 0xb9875c], RC = [0x6b2f25, 0x7a3a2c, 0x5d6366];
    for (let i = 0; i < 22; i++) { const sd = i % 2 ? 1 : -1, row = Math.floor(i / 2), h = makeHouse(5.5 + r() * 2.5, 6 + r() * 5, 5 + r() * 2, WC[i % 5], RC[i % 3], wall); const c = row % 4, l = Math.floor(row / 4); h.position.set(sd * (12.5 + c * 8 + r()), l * 4.2, -9.5 - l * 9); sc.add(h); }
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 18, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ map: (() => { const t = tex.grass(); t.repeat.set(46, 22); return t; })(), roughness: 0.95 })); hill.scale.set(70, 13, 34); hill.position.set(0, -2, -48); hill.userData.noCast = true; sc.add(hill);
    if (natureReady()) sc.add(plantTrees([[-11.5, 0, -5.4, 0.8, 1, 0], [11.5, 0, -5.4, 0.85, 1, 0], [-25, 0, -5, 0.9, 0, 0], [25, 0, -5, 0.9, 1, 0], [-18, 0, -24, 1.1, 0, 0], [16, 0, -26, 1.1, 0, 0], [-7, 0, -30, 1.1, 1, 0], [8, 0, -34, 1.2, 0, 0]], r, false));
    else for (const [x, z] of [[-10.5, -5], [10.5, -5], [-24, -4.5], [24, -4.5]]) { const t = makeTree(1.25, 'jacaranda'); t.position.set(x, 0, z); sc.add(t); }
    // market stalls and lanterns frame the ring
    const cloth = [0xe0483a, 0x2e9e6a, 0xffc93c, 0x3fb6e8];
    for (let i = 0; i < 4; i++) { const x = [-15.5, -20, 15.5, 20][i], g = new THREE.Group(); const roof = new THREE.Mesh(new RoundedBoxGeometry(3.6, 0.14, 2.6, 2, 0.05), new THREE.MeshStandardMaterial({ color: cloth[i], roughness: 0.8 })); roof.position.y = 2.7; roof.rotation.x = 0.16; g.add(roof); const tb = new THREE.Mesh(new RoundedBoxGeometry(3.2, 0.9, 1.5, 2, 0.05), new THREE.MeshStandardMaterial({ color: 0x8a5f3a, roughness: 0.85 })); tb.position.y = 0.45; g.add(tb); for (const [px, pz] of [[-1.6, -1.1], [1.6, -1.1], [-1.6, 1.1], [1.6, 1.1]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 8), tb.material); p.position.set(px, 1.35, pz); g.add(p); } for (let k = 0; k < 14; k++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 9), new THREE.MeshStandardMaterial({ color: cloth[(k + i) % 4], roughness: 0.6 })); f.position.set(-1.3 + (k % 7) * 0.43, 1.03, k < 7 ? -0.25 : 0.25); g.add(f); } g.position.set(x, 0, -3.4); sc.add(g); }
    for (const x of [-EDGE - 1, EDGE + 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 3.6, 12), new THREE.MeshStandardMaterial({ color: 0x23262d, metalness: 0.5, roughness: 0.5 })); p.position.set(x, 1.8, -2); sc.add(p); const l = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), glow(0xffd98a, 1.5)); l.position.set(x, 3.75, -2); sc.add(l); }
    this.marks();
  }
  // the edges of the ring and the sparks of the blows
  marks() {
    const sc = this.scene;
    const line = new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.7 });
    for (const x of [-EDGE, EDGE]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 5), line); s.position.set(x, 0.02, 0); sc.add(s); }
    const spark = new THREE.SphereGeometry(0.075, 10, 8).scale(1, 0.38, 0.38);
    for (let i = 0; i < 14; i++) { const s = new THREE.Mesh(spark, glow(0xffe08a, 2.4)); s.visible = false; s.userData = { t: 0, v: [0, 0, 0] }; sc.add(s); this.sparks.push(s); }
  }

  add(p, bot) {
    const n = this.all.length, mesh = makeCharacter(p.color, { face: p.face, tone: p.tone ?? undefined, sex: p.sex || (n % 2 ? 'woman' : 'man'), skin: p.skin || SKINS[(n * 2 + 1) % 6], trousers: true, shorts: [0x20242c, 0x2b3a55, 0x3b2f28, 0x2d3a30][n % 4], trim: 0xf2f0ea, gloves: true }); mesh.scale.setScalar(1.75); this.scene.add(mesh); enableShadows(mesh);
    if (!mesh.userData.human) elbows(mesh);
    const tag = makeTag(p.name, p.color); tag.position.y = 1.62; tag.visible = !(this.ctx.ultra && this.count === 2); mesh.add(tag);
    const f = { id: p.id, name: p.name, color: p.color, p, bot, mesh, wins: 0, prev: {}, dealt: 0, wait: 0, plan: {} };
    this.all.push(f); return f;
  }
  spawn(p) { p.g = this.add(p, false); }
  // a player who leaves an online game is replaced by the computer
  remove(p) { if (p.g) { p.g.bot = true; p.g.name += ' (ordi)'; } }
  begin() {
    if (this.surv) { for (const f of this.all) f.team = 0; const C = [0x8a4a2f, 0x4a5a3a, 0x5a4632, 0x39434f]; for (let i = 0; i < 3; i++) this.add({ id: 'F' + i, name: BOTS[i], color: C[i] }, true).team = 1; this.men = this.all.filter((f) => !f.team); this.reset(); this.surge(true); return; }
    const used = this.all.map((f) => f.color), free = PLAYER_COLORS.filter((c) => !used.includes(c));
    for (let i = 0; this.all.length < this.count; i++) { const f = this.add({ id: 'F' + i, name: BOTS[i], color: free[i % free.length] }, true); }
    this.reset();
  }
  reset() {
    const n = this.all.length;
    this.all.forEach((f, i) => Object.assign(f, { x: n === 2 ? (i ? 3 : -3) : -6 + (12 * i) / (n - 1), y: 0, vx: 0, vy: 0, dir: i < n / 2 ? 1 : -1, hp: 100, power: f.power || 0, guard: 100, move: null, t: 0, stun: 0, down: 0, chain: 0, chainT: 0, block: false, ko: false, hits: null, dodge: 0, dodgeCd: 0, combo: 0, comboT: 0, fresh: 0, evade: 0, ghost: false, clean: true, walk: 0, inv: 0 }));
    this.left = ROUND;
  }

  local(p, inp) { p.inp = inp || {}; }

  /* ---------- survival: wave after wave ---------- */
  // every fifth wave brings one bigger, tougher opponent
  boss() { return this.surv && this.round % 5 === 0; }
  surge(first) {
    const n = this.round, W = this.all.filter((f) => f.team), H = this.men, big = this.boss(), on = big ? Math.min(3, H.length) : Math.min(3, (n < 4 ? 1 : n < 9 ? 2 : 3) + (H.length > 1 ? 1 : 0)), keep = H.map((f) => [f.ko ? 40 : Math.min(100, (f.hp ?? 100) + 22), f.power || 0]);
    this.reset(); this.level = blend(LEVEL, clamp((this.ctx.level ?? 1) - 0.7 + n * 0.14, 0, 2)); H.forEach((f, i) => { f.x = -1.5 - i * 1.3; f.dir = 1; if (!first) [f.hp, f.power] = keep[i]; }); W.forEach((f, i) => { f.off = f.ko = i >= on; f.x = i % 2 && on > 2 ? -8.5 : 4 + i * 1.8; f.dir = f.x > 0 ? -1 : 1; f.hp = big && !i ? 100 : Math.min(85, 34 + n * 5); f.power = 0; f.name = big && !i ? 'Le costaud' : BOTS[i]; });
  }

  hostTick(dt) {
    if (!this.ctx.running() || this.over) return;
    if (this.slow > 0) { this.slow -= dt; dt *= 0.32; } // the last blow is seen in slow motion
    if (this.stop > 0) { this.stop -= dt; return; } // a short freeze makes each blow felt
    if (this.pause > 0) { this.pause -= dt; for (const f of this.all) this.body(f, dt); if (this.pause <= 0) { if (this.surv) { if (this.men.every((f) => f.ko)) this.over = true; else { this.round++; this.surge(); this.ctx.toast(`Vague ${this.round}`, this.boss() ? 'Un costaud arrive' : `${this.all.filter((f) => f.team && !f.off).length > 1 ? 'Ils sont plusieurs' : 'Un nouvel adversaire'}`, 1500); this.ctx.sfx.go(); } } else if (this.all.some((f) => f.wins >= NEED)) this.over = true; else { this.round++; this.reset(); this.ctx.toast(`Manche ${this.round}`, '', 1200); this.ctx.sfx.go(); } } return; }
    if (!this.surv) this.left -= dt;
    const up = this.all.filter((f) => !f.ko);
    for (const f of up) {
      const foe = this.foe(f), inp = f.bot ? this.brain(f, foe, dt) : f.p.inp || {};
      this.act(f, inp, foe, dt);
    }
    for (const f of this.all) this.body(f, dt);
    for (const f of up) this.strike(f);
    // fighters do not walk through each other
    for (let i = 0; i < up.length; i++) for (let j = i + 1; j < up.length; j++) { const a = up[i], b = up[j], d = b.x - a.x; if (Math.abs(d) < 0.8 && Math.abs(a.y - b.y) < 1.4 && !(a.dodge > 0) && !(b.dodge > 0) && !a.down && !b.down) { const s = (d >= 0 ? 1 : -1) * (0.8 - Math.abs(d)) / 2; a.x -= s; b.x += s; } }
    const alive = this.all.filter((f) => !f.ko);
    if (this.surv) { const men = alive.some((f) => !f.team), foes = alive.some((f) => f.team); if (!men || !foes) { this.pause = 2.2; this.ctx.toast(men ? `Vague ${this.round} repoussée` : 'K.-O.', men ? 'Vous reprenez des forces' : `${this.round - 1} vague${this.round > 2 ? 's' : ''} repoussée${this.round > 2 ? 's' : ''}`, 2000); this.ctx.sfx.finish(); } return; }
    if (alive.length <= 1 || this.left <= 0) {
      const best = alive.slice().sort((a, b) => b.hp - a.hp), win = best.length && !(best[1] && best[1].hp === best[0].hp) ? best[0] : null;
      if (win) { win.wins++; win.cheer = true; if (win.clean) win.perfect = true; }
      this.pause = 2.6; this.ctx.toast(this.left <= 0 ? 'Temps écoulé' : 'K.-O. !', win ? `${win.name} gagne la manche${win.clean ? ', sans un coup reçu' : ''}` : 'Égalité, on rejoue', 2300); this.ctx.sfx.finish();
    }
  }
  foe(f) { let b = null, bd = 1e9; for (const o of this.all) if (o !== f && !o.ko && !(this.surv && o.team === f.team)) { const d = Math.abs(o.x - f.x) + (o.down ? 2 : 0); if (d < bd) { bd = d; b = o; } } return b; }

  act(f, inp, foe, dt) {
    const press = (k) => inp[k] && !f.prev[k];
    f.want = press('c') ? 0.17 : Math.max(0, (f.want || 0) - dt); // a blow asked for a little early still comes out
    f.chainT -= dt; f.block = false; f.dodge = Math.max(0, (f.dodge || 0) - dt); f.dodgeCd = Math.max(0, (f.dodgeCd || 0) - dt); if (f.comboT > 0) f.comboT -= dt;
    const side = Math.abs(inp.x || 0) > 0.5 ? Math.sign(inp.x) : 0, flick = side && side !== f.prevSide; f.prevSide = side; if (!inp.b) f.rest = (f.rest || 0) + dt;
    if (f.guard < 100) f.guard = Math.min(100, f.guard + dt * 14);
    if (f.dodge > 0) { f.prev = { a: inp.a, b: inp.b, c: inp.c, y: inp.y || 0 }; return; }
    if (f.stun <= 0 && f.down <= 0 && !f.move) {
      const x = inp.x || 0, ground = f.y <= 0;
      if (foe && ground) f.dir = foe.x >= f.x ? 1 : -1;
      // guard and a direction: a quick step that blows go through
      if (ground && inp.b && flick && f.dodgeCd <= 0 && f.guard > 15) { f.dodge = 0.27; f.dodgeCd = 0.55; f.guard -= 15; f.vx = side * 12.5; f.inv = Math.max(f.inv, 0.25); f.ghost = true; f.rest = 0; this.ctx.sfx.swing(); f.prev = { a: inp.a, b: inp.b, c: inp.c, y: inp.y || 0 }; return; }
      if (ground && inp.b && !(f.want > 0 && f.power >= 100)) { if (press('b')) { f.fresh = (f.rest || 0) > 0.22 && (!f.bot || Math.random() < this.level.block * 0.45) ? 0.17 : 0; f.rest = 0; } else f.fresh = Math.max(0, (f.fresh || 0) - dt); f.block = true; f.vx *= 1 - Math.min(1, dt * 14); }
      else { const sp = x * f.dir >= 0 ? 5 : 4; if (ground) f.vx += (x * sp - f.vx) * Math.min(1, dt * 14); else f.vx += (x * 4.6 - f.vx) * Math.min(1, dt * 3); }
      if (ground && (press('a') || ((inp.y || 0) < -0.7 && !(f.prev.y < -0.7)))) { f.vy = 9.6; f.y = 0.01; this.ctx.sfx.jump(); }
      if (f.want > 0) {
        f.want = 0; let k;
        if (inp.b && f.power >= 100 && ground) { k = 'special'; f.power = 0; }
        else if (!ground) k = 'air';
        else if ((inp.y || 0) > 0.5) k = 'sweep';
        else if (foe && x * f.dir > 0.4 && foe.block && foe.y <= 0 && Math.abs(foe.x - f.x) < 1.15) k = 'throw';
        else if (Math.abs(x) > 0.4) k = 'kick';
        else { k = ['jab', 'cross', 'hook'][f.chainT > 0 ? f.chain : 0]; f.chain = f.chainT > 0 ? (f.chain + 1) % 3 : 1; f.chainT = 0.62; }
        f.move = k; f.t = 0; if (foe && (k === 'jab' || k === 'cross' || k === 'hook')) { const d = Math.abs(foe.x - f.x); if (d < 2.3) f.vx = f.dir * clamp((d - 0.95) * 10, 0, 6.5); } // the fighter steps in, so blows can follow each other
        f.hits = new Set(); this.ctx.sfx.swing();
      }
    }
    f.prev = { a: inp.a, b: inp.b, c: inp.c, y: inp.y || 0 };
  }

  body(f, dt) {
    f.stun = Math.max(0, f.stun - dt); f.inv = Math.max(0, f.inv - dt);
    if (f.inv <= 0) f.ghost = false;
    if (f.down > 0 && f.y <= 0) { f.down -= dt; if (f.down <= 0) f.inv = 0.45; }
    if (f.move) { const m = MOVES[f.move]; f.t += dt; if (m.dash && f.t > m.t0 && f.t < m.t1) f.vx = f.dir * m.dash; else if (f.y <= 0) f.vx *= 1 - Math.min(1, dt * 9); if (f.t >= m.t2 || (f.move === 'air' && f.y <= 0 && f.t > 0.12)) f.move = null; }
    else if ((f.stun > 0 || f.down > 0 || f.ko) && f.y <= 0) f.vx *= 1 - Math.min(1, dt * 6);
    f.x += f.vx * dt; if (Math.abs(f.x) > EDGE - 0.4) { const s = Math.sign(f.x); f.x = s * (EDGE - 0.4); if (f.stun > 0 && f.vx * s > 4.5 && !f.ko) { f.vx *= -0.55; f.stun = Math.max(f.stun, 0.3); f.hp = Math.max(1, f.hp - 3); this.shake = 0.2; this.ctx.sfx.punch(0.7); this.burst(f.x, f.y + 1.2, 8); if (f.comboT > 0) f.comboT += 0.2; } else if (f.vx * s > 0) f.vx = 0; }
    if (f.y > 0 || f.vy > 0) { f.y += f.vy * dt; f.vy -= 25 * dt; if (f.y <= 0) { f.y = 0; f.vy = 0; } }
    if (f.y <= 0) f.walk += Math.abs(f.vx) * dt;
  }

  strike(f) {
    if (!f.move) return; const m = MOVES[f.move]; if (f.t < m.t0 || f.t > m.t1) return;
    for (const o of this.all) {
      if (o === f || (this.surv && o.team === f.team) || o.ko || o.inv > 0 || f.hits.has(o) || o.down > 0) continue;
      const d = (o.x - f.x) * f.dir; if (d < -0.3 || d > m.reach || Math.abs(o.y - f.y) > (m.low ? 0.5 : 1.5)) continue;
      f.hits.add(o);
      const guard = o.block && o.dir !== f.dir && !m.grab, k = f.bot && !o.bot ? this.level.dmg * (this.surv ? (this.boss() && f.name === 'Le costaud' ? 0.95 : 0.7) : 1) : 1;
      let dmg = m.dmg * k * (guard ? 0.12 : 1);
      if (guard && o.fresh > 0 && f.move !== 'special') { // parried at the last moment: the attacker is wide open
        o.fresh = 0; o.guard = Math.min(100, o.guard + 20); o.power = Math.min(100, (o.power || 0) + 18); f.move = null; f.stun = 0.62; f.vx = -f.dir * 3; this.stop = 0.1; this.ctx.sfx.post(); this.burst((o.x + f.x) / 2, 1.5, 14); this.say(o, 'Parade parfaite'); if (o.p.inp) this.ctx.rumble(o.p, 0.6, 120); continue;
      }
      if (guard) { o.guard -= m.dmg * 2.6; o.vx = f.dir * m.push * 0.6; if (o.guard <= 0) { o.guard = 60; o.stun = 1; o.block = false; this.ctx.toast('Garde brisée', o.name, 900); } this.ctx.sfx.block(); }
      else {
        // blows that follow one another count together, each a little weaker
        const chain = f.comboT > 0 && f.comboOn === o && (o.stun > 0 || o.y > 0); f.combo = chain ? f.combo + 1 : 1; f.comboOn = o; f.comboT = 1.25; dmg *= 0.9 ** (f.combo - 1); f.comboDmg = (chain ? f.comboDmg : 0) + dmg; f.best = Math.max(f.best || 0, f.combo); if (m.grab) this.say(f, 'Projection');
        o.stun = m.stun; o.move = null; o.vx = f.dir * m.push; if (m.up) { o.vy = m.up; o.y = Math.max(o.y, 0.01); } if (m.fall) o.down = 0.55; o.clean = false;
        this.stop = m.dmg > 9 ? 0.09 : 0.045; this.shake = Math.min(0.35, m.dmg * 0.013); this.ctx.sfx.punch(m.dmg / 24); if (o.p.inp) this.ctx.rumble(o.p, clamp(m.dmg / 14, 0.3, 1), 130);
        this.burst(o.x - f.dir * 0.25, o.y + (m.low ? 0.4 : 1.55), m.dmg);
      }
      o.hp -= dmg; f.dealt += dmg; f.power = Math.min(100, (f.power || 0) + (guard ? 5 : m.dmg * 1.7)); o.power = Math.min(100, (o.power || 0) + dmg * 1.1);
      if (o.hp <= 0) { o.hp = 0; o.ko = true; f.kos = (f.kos || 0) + 1; o.move = null; o.vx = f.dir * 7; o.vy = 5; o.y = Math.max(o.y, 0.01); this.stop = 0.22; if (this.all.filter((q) => !q.ko).length <= 1) this.slow = 0.95; }
    }
  }
  say(f, text) { f.note = { text, until: this.ctx.time() + 1.1 }; }
  // text above a fighter's bar: a combo or a special action
  noteOf(f) { if (f.said != null) return f.said; const t = this.ctx.time(); return f.combo > 1 && f.comboT > 0 ? `${f.combo} coups, ${Math.round(f.comboDmg)} dégâts` : f.note && t < f.note.until ? f.note.text : ''; }
  burst(x, y, n) { if (this.ctx.share) this.ctx.share('burst', x, y, n); let c = 4 + Math.round(n / 3); for (const s of this.sparks) { if (s.visible || c-- <= 0) continue; const a = Math.random() * 6.3; s.visible = true; s.position.set(x, y, 0.45); s.userData.t = 0.32; s.userData.v = [Math.cos(a) * 5, Math.sin(a) * 5, Math.random() * 3]; } }

  // the computer: approach, strike in range, parry some blows it sees coming
  brain(f, foe, dt) {
    const L = this.level, o = {}; if (!foe) return o;
    f.wait -= dt; const d = Math.abs(foe.x - f.x), to = foe.x >= f.x ? 1 : -1, threat = foe.move && d < MOVES[foe.move].reach + 0.5 && foe.dir === -to;
    if (threat && f.saw !== foe.hits) { f.saw = foe.hits; const q = Math.random(); f.parry = q < L.block ? 0.35 : 0; if (q > 1 - L.block * 0.35 && f.dodgeCd <= 0 && f.y <= 0 && !f.move) { f.evade = 0.1; f.evadeTo = Math.abs(f.x + -to * 3) < EDGE - 1 ? -to : to; } }
    if (f.evade > 0) { f.evade -= dt; o.b = true; o.x = f.evadeTo; return o; }
    f.parry = Math.max(0, (f.parry || 0) - dt);
    if (f.parry > 0) { o.b = true; return o; }
    if (f.wait <= 0) {
      f.wait = L.wait * (0.6 + Math.random() * 0.9); const q = Math.random(); f.plan = {};
      if (foe.down > 0 || foe.inv > 0.2) f.plan = { x: d < 2.6 ? -to : 0 };
      else if (f.power >= 100 && d < 4.5 && q < 0.6) f.plan = { b: true, c: true };
      else if (d < 1.15 && foe.block && q < L.hit * 0.75) f.plan = { c: true, x: to };
      else if (d < 1.55) { if (q < L.hit) f.plan = q < L.hit * 0.6 ? { c: true } : q < L.hit * 0.8 ? { c: true, x: to } : { c: true, y: 1 }; else f.plan = q > 0.93 ? { a: true, x: -to } : { x: -to * 0.8 }; }
      else if (d < 2.1 && q < L.hit * 0.7) f.plan = { c: true, x: to };
      else if (d < 4 && q > 0.93) f.plan = { a: true, x: to, air: true };
      else f.plan = { x: to * (q < 0.85 ? 1 : 0) };
      f.tap = 0;
    }
    Object.assign(o, f.plan); if (f.plan.c || f.plan.a) { f.tap += dt; if (f.tap > 0.06) { o.c = o.a = false; o.b = false; } }
    if (f.plan.air && f.y > 0.9 && d < 1.8) o.c = true;
    return o;
  }

  frame(dt, t) {
    wind.value = t; if (this.fans) this.fans.userData.u.uT.value = t;
    for (const f of this.all) {
      if (f.mesh.userData.human) { this.person(f, f.mesh, f.mesh.userData.human, dt, t); continue; }
      const g = f.mesh, u = g.userData, m = f.move && MOVES[f.move], w = Math.sin(f.walk * 2.6), mv = Math.min(1, Math.abs(f.vx) / 3), a = 1 - Math.exp(-dt * 26);
      // arms: shoulder angle then elbow bend, left and right; a fighting guard by default
      const bob = Math.sin(t * 5 + f.x) * 0.06;
      let P = { ll: w * 0.7 * mv - 0.14, lr: -w * 0.7 * mv + 0.14, al: 0.8 + bob, bl: 1.75, ar: 0.35 + bob, br: 2.05, lean: -0.06, y: bob * 0.3 };
      if (f.y > 0) { P.ll = 0.7; P.lr = -0.2; }
      if (f.block) { P.al = 1.3; P.bl = 1.55; P.ar = 1.15; P.br = 1.7; P.lean = 0.12; }
      if (m) {
        const k = f.t < m.t0 ? -0.5 : f.t < m.t1 ? 1 : 0.35;
        if (f.move === 'jab') { P.al = k > 0 ? 1.6 : 0.3; P.bl = k > 0 ? 0 : 2; P.lean = -0.12; }
        if (f.move === 'cross') { P.ar = k > 0 ? 1.6 : -0.1; P.br = k > 0 ? 0 : 2; P.lean = -0.22; }
        if (f.move === 'hook') { P.ar = k > 0 ? 1.85 : -0.9; P.br = k > 0 ? 0.9 : 1.6; P.lean = k > 0 ? 0.06 : -0.3; }
        if (f.move === 'kick') { P.lr = k > 0 ? 1.62 : 0.5; P.lean = k > 0 ? 0.35 : 0; }
        if (f.move === 'sweep') { P.lr = k > 0 ? 1.4 : 0.3; P.ll = -0.9; P.lean = 0.3; P.y = -0.42; }
        if (f.move === 'air') { P.lr = 1.25; P.ll = -0.5; P.lean = 0.1; }
        if (f.move === 'special') { P.al = P.ar = k > 0 ? 1.57 : -0.7; P.bl = P.br = k > 0 ? 0 : 1.6; P.lean = k > 0 ? -0.4 : 0.25; P.y = -0.12; }
      } else if (f.stun > 0) { P.al = 0.5; P.ar = 0.1; P.bl = P.br = 0.5; P.lean = 0.38; }
      if (f.down > 0 || f.ko) { P.lean = 1.5; P.y = 0.12; P.al = 2.6; P.ar = 2.8; P.bl = P.br = 0.2; P.ll = 0.1; P.lr = -0.1; }
      if (this.surv ? this.pause > 0 && !f.team && !f.ko : this.pause > 0 && f.wins && !f.ko && this.all.filter((q) => !q.ko).length === 1) { P.al = P.ar = 2.8; P.bl = P.br = 0.2; P.y = Math.abs(Math.sin(t * 7)) * 0.16; P.lean = 0; }
      const q = f.pose || (f.pose = { ...P }); for (const k in P) q[k] += (P[k] - q[k]) * a;
      u.legL.rotation.z = q.ll; u.legR.rotation.z = q.lr; u.armL.rotation.z = q.al; u.armR.rotation.z = q.ar; u.elbowL.rotation.z = q.bl; u.elbowR.rotation.z = q.br;
      g.rotation.order = 'YXZ'; g.rotation.set(0, f.dir > 0 ? -0.22 : Math.PI + 0.22, q.lean); g.position.set(f.x, f.y + q.y, (this.all.indexOf(f) - (this.all.length - 1) / 2) * (this.all.length > 2 ? 0.45 : 0.1));
      if (this.surv && f.team) { const s = this.boss() && f.name === 'Le costaud' ? 2.12 : 1.75; if (g.scale.x !== s) g.scale.setScalar(s); }
    g.visible = !f.off && !(f.inv > 0 && !f.ghost && Math.floor(t * 18) % 2);
    }
    for (const s of this.sparks) if (s.visible) { const u = s.userData; u.t -= dt; s.position.x += u.v[0] * dt; s.position.y += u.v[1] * dt; s.position.z += u.v[2] * dt; s.scale.setScalar(Math.max(0.01, u.t * 3.4)); s.rotation.z = Math.atan2(u.v[1], u.v[0]); if (u.t <= 0) s.visible = false; }
    this.shake = Math.max(0, this.shake - dt * 1.2);
  }
  // recorded boxing, falls and hits, timed on the game's own blows; the kicks are posed
  person(f, g, h, dt, t) {
    const m = f.move && MOVES[f.move], win = this.pause > 0 && !f.ko && this.all.filter((q) => !q.ko).length === 1; if (this.stop > 0) dt *= 0.15;
    const at = (a, b, c, d) => (f.t < m.t0 ? a + (b - a) * (f.t / m.t0) : f.t < m.t1 ? b + (c - b) * ((f.t - m.t0) / (m.t1 - m.t0)) : c + (d - c) * Math.min(1, (f.t - m.t1) / (m.t2 - m.t1)));
    const down = f.down > 0 || f.ko; f.fall = down ? (f.fall || 0) + dt * (f.ko ? 1.25 : 2.4) : 0; f.hurt = f.stun > 0 && !down ? (f.hurt || 0) + dt : 0;
    let y = 0, leg = 0, guard = 0;
    if (down) h.pose('Death01', Math.min(f.ko ? 2.36 : 1.35, 0.25 + f.fall), dt, 16);
    else if (win) h.pose('Dance_Loop', (t * 0.9) % 0.98, dt, 9);
    else if (m && (f.move === 'jab')) h.pose('Punch_Jab', at(0.05, 0.25, 0.4, 0.8), dt, 40);
    else if (m && (f.move === 'cross' || f.move === 'hook' || f.move === 'special')) h.pose('Punch_Cross', at(0.05, 0.36, 0.52, 0.95), dt, 40);
    else if (m && f.move === 'throw') h.pose('Punch_Cross', at(0.05, 0.3, 0.5, 0.95), dt, 40);
    else if (m && f.move === 'sweep') { h.pose('Crouch_Idle_Loop', 0.4, dt, 26); leg = 2; }
    else if (f.y > 0.02) { h.pose('Jump_Loop', 0.4, dt, 14); if (f.move === 'air') leg = 3; }
    else if (f.hurt > 0) h.pose(f.name.length % 2 ? 'Hit_Head' : 'Hit_Chest', Math.min(0.32, f.hurt * 1.1), dt, 34);
    else if (Math.abs(f.vx) > 0.7 && !m) { h.move(Math.abs(f.vx), dt, 1.3); guard = 1; }
    else { h.pose('Punch_Enter', 0.78 + Math.sin(t * 4 + f.x) * 0.02, dt, 16); if (m && f.move === 'kick') leg = 1; }
    if (f.block) guard = 2;
    const q = f.look || (f.look = { y: 0, dir: f.dir }); q.dir += (f.dir - q.dir) * (1 - Math.exp(-dt * 18));
    g.rotation.order = 'YXZ'; g.rotation.set(0, Math.PI * 0.5 - q.dir * (Math.PI * 0.5) - 0.18 * q.dir, 0); g.position.set(f.x, f.y + y, (this.all.indexOf(f) - (this.all.length - 1) / 2) * (this.all.length > 2 ? 0.45 : 0.1)); h.update(dt);
    if (m && f.move === 'special') h.lean(at(-0.1, 0.35, 0.45, 0));
    if (m && f.move === 'hook') h.lean(at(0, 0.12, 0.2, 0));
    if (guard === 1) { h.point('upperarm_l', 0.4, -0.65, 0.65, 0.85); h.point('lowerarm_l', -0.2, 0.85, 0.5, 0.85); h.point('upperarm_r', -0.4, -0.75, 0.45, 0.85); h.point('lowerarm_r', 0.25, 0.9, 0.4, 0.85); }
    if (guard === 2) { h.lean(0.16); h.point('upperarm_l', 0.12, -0.25, 1); h.point('lowerarm_l', -0.22, 1, 0.12); h.point('upperarm_r', -0.12, -0.25, 1); h.point('lowerarm_r', 0.22, 1, 0.12); }
    if (leg === 1) { const a = at(0.5, 1.45, 1.6, 0.1), c = at(-1.1, 1.4, 1.58, -0.3); h.lean(at(0, -0.4, -0.45, 0)); h.point('thigh_r', -0.05, -Math.cos(a), Math.sin(a)); h.point('calf_r', 0, -Math.cos(c), Math.sin(c)); }
    if (leg === 2) { const w = at(0.2, 1, 1, 0.1); h.point('thigh_r', -0.1, -0.42, 1, w); h.point('calf_r', 0, -0.3, 1, w); }
    if (leg === 3) { h.lean(-0.15); h.point('thigh_r', 0, -0.4, 1); h.point('calf_r', 0, -0.32, 1); }
    if (win) { h.point('upperarm_l', 0.45, 1, 0.1); h.point('lowerarm_l', 0.1, 1, 0); h.point('upperarm_r', -0.45, 1, 0.1); h.point('lowerarm_r', -0.1, 1, 0); }
    if (f.dodge > 0) h.lean(f.vx * f.dir > 0 ? 0.5 : -0.35);
    if (m && f.move === 'throw') { h.lean(at(0, 0.35, 0.5, 0)); h.point('upperarm_l', 0.2, 0.15, 1); h.point('lowerarm_l', 0, 0.1, 1); h.point('upperarm_r', -0.2, 0.15, 1); h.point('lowerarm_r', 0, 0.1, 1); }
    g.visible = !(f.inv > 0 && !f.ghost && Math.floor(t * 18) % 2);
  }
  camera(p, cam, dt) {
    const xs = this.all.filter((f) => !f.off && (!f.ko || this.pause > 0)).map((f) => f.x || 0), lo = Math.min(...xs), hi = Math.max(...xs), mid = (lo + hi) / 2, asp = innerWidth / innerHeight;
    const z = clamp((hi - lo + 5.5) / Math.min(asp, 1.9) / 0.72, 5.9, 21), a = cam.userData.on ? 1 - Math.exp(-dt * 5) : 1; cam.userData.on = true; cam.fov = 38;
    const s = cam.userData.s || (cam.userData.s = { x: mid, z }); s.x += (clamp(mid, -6, 6) - s.x) * a; s.z += (z - s.z) * a;
    const k = this.shake; cam.position.set(s.x + (Math.random() - 0.5) * k, 2 + s.z * 0.1 + (Math.random() - 0.5) * k, s.z); cam.lookAt(s.x, (this.all.length > 2 ? 1.95 : 1.35) + s.z * 0.035, 0); // two rows of bars need more room at the top
    followSun(this.scene, 0, 0, 0);
  }
  // whose bars are on screen: the players on the left, their opponents on the right
  shown() { if (!this.surv) return this.all; const H = this.men, W = this.all.filter((f) => f.team && !f.off), out = []; for (let i = 0; i < Math.max(H.length, W.length); i++) out.push(H[i] || { blank: true }, W[i] || { blank: true }); while (out.length && out[out.length - 1].blank) out.pop(); return out; }
  hud() {
    const hx = (c) => '#' + c.toString(16).padStart(6, '0'), bar = (f, i) => f.blank ? '<div class="fb blank"></div>' : `<div class="fb ${i % 2 ? 'r' : ''} ${f.ko ? 'ko' : ''}" style="--c:${hx(f.color)}" data-note="${this.noteOf(f)}"><div class="fbn"><b>${esc(f.name)}</b><span>${this.surv ? (f.team ? '' : `${f.kos || 0} K.-O.`) : '●'.repeat(f.wins) + '○'.repeat(Math.max(0, NEED - f.wins))}</span></div><div class="fbh"><i style="width:${Math.round(f.hp ?? 100)}%"></i></div><div class="fbp ${f.power >= 100 ? 'full' : ''}"><i style="width:${Math.round(f.power || 0)}%"></i></div></div>`;
    const ready = this.all.find((f) => !f.bot && f.p.local && f.power >= 100 && !f.ko);
    const A = this.shown(); return `<div class="fbars n${A.length}">${A.map(bar).join('')}</div><div class="ftime">${this.surv ? `<small>Vague</small>${this.round}` : Math.max(0, Math.ceil(this.left))}</div>` + (ready ? `<div class="turbo">Attaque spéciale : B puis X</div>` : '');
  }
  results() {
    if (!this.over) return null;
    if (this.surv) { const n = this.round - 1; return { title: `${n} vague${n > 1 ? 's' : ''} repoussée${n > 1 ? 's' : ''}`, rows: this.men.slice().sort((a, b) => (b.kos || 0) - (a.kos || 0) || b.dealt - a.dealt).map((f) => ({ id: f.id, name: f.name, color: f.color, value: `${f.kos || 0} K.-O.` })) }; }
    const rows = this.all.slice().sort((a, b) => b.wins - a.wins || b.dealt - a.dealt).map((f) => ({ id: f.id, name: f.name + (f.bot ? ' (ordi)' : ''), color: f.color, value: `${f.wins} manche${f.wins > 1 ? 's' : ''}` }));
    const w = rows[0], me = this.all.filter((f) => !f.bot);
    return { title: me.length === 1 ? (me[0].id === w.id ? 'Vous gagnez le combat' : `${this.all.find((f) => f.id === w.id).name} gagne le combat`) : `${w.name} gagne le combat`, rows };
  }
  scoreOf() { return this.surv ? { score: this.round - 1, unit: `vague${this.round > 2 ? 's' : ''} repoussée${this.round > 2 ? 's' : ''}`, worth: 9 } : {}; }
  skill(p) { if (this.surv) return clamp((this.round - 7) / 6, -1, 1); const f = this.all.find((q) => q.id === p.id), top = Math.max(...this.all.map((q) => q.wins)); return f.wins === top ? 1 : f.wins ? -0.3 : -0.9; }
  outcome(p) { const f = this.all.find((q) => q.id === p.id), place = 1 + this.all.filter((q) => q !== f && q.wins > f.wins).length; return { finished: this.over, place, of: this.all.length, perfect: !!f.perfect }; }
  event() {}
  pack() { return []; }
  remote() {}

  /* ---------- the same fight on several devices (see sync.js) ---------- */
  snap() {
    const c = [], F = []; for (const f of this.all) {
      c.push(f.x, f.y, f.vx, f.hp, f.power || 0); const n = this.noteOf(f), q = (v) => Math.round((v || 0) * 100) / 100;
      F.push([f.move ? KEYS.indexOf(f.move) : -1, q(f.t), q(f.stun), q(f.down), f.dir, (f.block ? 1 : 0) | (f.ko ? 2 : 0) | (f.ghost ? 4 : 0) | (f.perfect ? 8 : 0) | (f.bot ? 16 : 0) | (f.off ? 32 : 0), q(f.dodge), q(f.inv), f.wins, Math.round(f.dealt), n, f.kos || 0]);
    }
    return { c, d: { F, g: [this.round, this.left, this.pause, this.over ? 1 : 0, this.stop > 0 ? 1 : 0].map((v) => Math.round(v * 100) / 100) } };
  }
  jump = 2.5;
  free = (i) => i % 5 > 1; // health and power may change at one go
  put(c, d, age, dt) {
    [this.round, this.left, this.pause] = d.g; this.over = !!d.g[3]; this.stop = d.g[4] ? 0.05 : 0; const go = this.stop > 0 ? 0 : age;
    d.F.forEach((q, i) => {
      const f = this.all[i]; if (!f) return; [f.x, f.y, f.vx, f.hp, f.power] = c.slice(i * 5, i * 5 + 5);
      f.move = q[0] < 0 ? null : KEYS[q[0]]; f.t = q[1] + go; f.stun = Math.max(0, q[2] - go); f.down = Math.max(0, q[3] - go); f.dir = q[4]; f.block = !!(q[5] & 1); f.ko = !!(q[5] & 2); f.ghost = !!(q[5] & 4); f.perfect = !!(q[5] & 8); if (q[5] & 16 && !f.bot) { f.bot = true; f.name += ' (ordi)'; }
      f.dodge = Math.max(0, q[6] - go); f.inv = Math.max(0, q[7] - go); f.wins = q[8]; f.dealt = q[9]; f.said = q[10]; f.kos = q[11] || 0; f.off = !!(q[5] & 32); if (this.surv && f.team) f.name = this.boss() && f.id === 'F0' ? 'Le costaud' : BOTS[+f.id[1]]; f.walk += Math.abs(f.vx) * dt;
      // one's own fighter answers at once
      if (f.p.local && !f.bot) { const L = f.lead || (f.lead = new Lead()), x = (f.p.inp || {}).x || 0, ok = this.ctx.running() && !this.pause && !f.move && !f.block && !f.stun && !f.down && !f.ko && !f.dodge; L.push(ok ? x * (x * f.dir >= 0 ? 5 : 4) : 0, 0, dt, this.ctx.lag()); f.x = clamp(f.x + L.x, -EDGE + 0.4, EDGE - 0.4); if (ok && Math.abs(x) > 0.2 && Math.abs(f.vx) < 0.8) f.vx = x * 4; }
    });
    for (const f of this.all) if (f.p.local && !f.bot && f.lead) for (const o of this.all) if (o !== f && !o.ko && !o.down && Math.abs(o.y - f.y) < 1.4) { const was = f.x - f.lead.x < o.x ? -1 : 1; if ((f.x - o.x) * was < 0.8) f.x = o.x + was * 0.8; }
  }
  effect(name, a) { if (name === 'burst') { this.burst(a[0], a[1], a[2]); this.shake = Math.min(0.35, a[2] * 0.013); } }
}
// the shared character has straight arms: fighters get forearms, with bigger fists
function elbows(P) {
  for (const sd of ['L', 'R']) {
    const A = P.userData['arm' + sd], [upper, hand] = A.children, E = new THREE.Group();
    const fore = upper.clone(); upper.scale.y = 0.56; upper.position.y = -0.11; E.position.y = -0.21; fore.scale.set(0.92, 0.52, 0.92); fore.position.y = -0.1;
    hand.position.y = -0.23; hand.scale.setScalar(1.35); E.add(fore, hand); A.add(E); P.userData['elbow' + sd] = E;
  }
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
