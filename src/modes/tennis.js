// Tennis on clay, in singles or doubles. A lifts the ball, X hits flat, B slices (back: lob,
// towards oneself: drop shot). Preparing the stroke early gives power; the player plays the ball
// as soon as it is in reach. One device decides everything (see sync.js for online play).
import { THREE, makeTag, sceneWithSky, followSun, enableShadows, makeCharacter, animateCharacter, rng, glow } from '../gfx.js';
import { humansReady, SKINS } from '../human.js';
import { wind } from '../nature.js';
import { buildClay, makeRacket, COURT, netAt } from '../clay.js';
import { Lead } from '../sync.js';
import { blend } from '../variants.js';

const { L, W, D, S } = COURT, G = 9.8, R = 0.06, hyp = Math.hypot;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const LEVEL = {
  easy: { run: 4.7, wait: 0.34, wide: 0.5, err: 0.6, miss: 0.12, pace: 0.72, bold: 0.08, serve: 0.2 },
  normal: { run: 5.6, wait: 0.2, wide: 0.8, err: 0.45, miss: 0.04, pace: 0.92, bold: 0.28, serve: 0.42 },
  hard: { run: 6.5, wait: 0.08, wide: 0.95, err: 0.34, miss: 0.012, pace: 1.12, bold: 0.5, serve: 0.72 },
};
// speed without and with a full preparation, gravity felt in flight (spin), then what is left after the bounce
const SHOTS = {
  lift: { v: [17, 25], g: 13, up: 0.82, on: 0.8, clear: 0.55, name: 'Lifté' },
  flat: { v: [20, 33], g: 9.8, up: 0.74, on: 0.74, clear: 0.16, name: 'À plat' },
  slice: { v: [13.5, 17], g: 7.6, up: 0.52, on: 0.74, clear: 0.2, name: 'Coupé' },
  drop: { v: [8, 9], g: 9.8, up: 0.5, on: 0.42, clear: 0.3, name: 'Amorti' },
  lob: { v: [9.5, 10.5], g: 9.8, up: 0.7, on: 0.72, clear: 3.4, name: 'Lob' },
  serve: { v: [20, 32], g: 10.5, up: 0.76, on: 0.7, clear: 0.1, name: 'Service' },
};
const TYPES = Object.keys(SHOTS), POINTS = ['0', '15', '30', '40'];
const RUN = 6.4, SWING = 0.42, AIMED = 90;

export default class Tennis {
  static title = 'Tennis'; static shared = true; static synced = true;
  static goal = 'Préparez votre coup tôt : A lifté, X à plat, B coupé. Le stick vise.';

  constructor(ctx) {
    this.ctx = ctx; this.r = rng(ctx.seed); const o = ctx.opt || {}; this.need = [2, 3, 6].includes(o.games) ? o.games : 3; this.versus = !!o.versus; this.double = !!o.double;
    this.level = blend(LEVEL, ctx.level ?? 1); this.one = ctx.variant === 'tie'; this.aimed = ctx.variant === 'targets'; if (this.aimed) { this.double = false; this.level = { ...this.level, miss: 0, err: 0.2, pace: 0.62 + 0.1 * (ctx.level ?? 1), bold: 0, wide: 0.55, wait: 0.05, run: 6.6 }; } this.scene = sceneWithSky(ctx.renderer, 0xe9c79c, 0.0045); this.scene.userData.moodId = 'gold'; this.scene.userData.renderer = ctx.renderer;
    this.where = 'Antsirabe, terre battue'; this.humans = []; this.men = []; this.pts = [0, 0]; this.games = [0, 0]; this.tie = false; this.over = false; this.phase = 'wait'; this.wait = 1; this.server = 0; this.turn = [0, 0]; this.fault = 0; this.stats = [0, 1].map(() => ({ aces: 0, winners: 0, points: 0 }));
    this.ball = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, g: G, n: 0, last: -1, kind: 'lift', live: false }; this.rally = 0; this.best = 0; this.call = null; this.joy = 0;
    if (this.one) { this.tie = true; this.tieFirst = 0; this.need = 1; }
    this.fans = buildClay(this.scene, ctx.renderer, ctx.ultra).fans; this.makeBall(); enableShadows(this.scene);
  }
  makeBall() {
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), new THREE.MeshStandardMaterial({ color: 0xd9ec3a, emissive: 0x7f8f10, emissiveIntensity: 0.5, roughness: 0.7 })); this.scene.add(this.ballMesh);
    this.trail = Array.from({ length: 9 }, (_, i) => { const m = new THREE.Mesh(this.ballMesh.geometry, new THREE.MeshBasicMaterial({ color: 0xf2f7a0, transparent: true, opacity: 0.32 * (1 - i / 9), depthWrite: false })); m.scale.setScalar(0.9 - i * 0.07); m.visible = false; m.userData.noCast = true; this.scene.add(m); return m; }); this.path = [];
    // where the ball will land, shown on the player's side
    this.spot = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.34, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff2c2, transparent: true, opacity: 0.85, depthWrite: false })); this.spot.position.y = 0.02; this.spot.visible = false; this.spot.userData.noCast = true; this.scene.add(this.spot);
    this.dust = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc98058, transparent: true, opacity: 0.7, roughness: 1 })); m.visible = false; m.userData = { t: 0, v: [0, 0, 0], noCast: true }; this.scene.add(m); return m; });
  }

  /* ---------- players ---------- */
  spawn(p, i) { p.team = this.versus || this.aimed ? i % 2 : 0; p.tp = 0; p.chain = 0; this.humans.push(p); }
  remove(p) { this.humans = this.humans.filter((q) => q !== p); if (p.man) { p.man.human = null; if (p.man.tag) p.man.tag.visible = false; } }
  begin() {
    if (this.aimed) this.makeTargets();
    const H = [0, 1].map((t) => this.humans.filter((h) => h.team === t)); if (Math.max(H[0].length, H[1].length) > 1) this.double = true;
    const c0 = this.humans[0] ? this.humans[0].color : 0x2f7df6, own = H[1][0] && H[1][0].color !== c0 ? H[1][0].color : null; this.colors = [c0, own ?? (c0 === 0xffc93c || c0 === 0xf28c28 ? 0x2f7df6 : 0xffc93c)];
    const BN = ['Rado', 'Fara', 'Hery'], n = this.double ? 2 : 1; let bi = 0; this.X = this.double ? D : W;
    for (let t = 0; t < 2; t++) for (let i = 0; i < n; i++) {
      const h = H[t][i] || null, k = t * 2 + i, name = h ? h.name : BN[bi++ % 3], sd = t ? -1 : 1;
      const mesh = makeCharacter(this.colors[t], { sex: h ? h.sex || 'man' : k % 2 ? 'woman' : 'man', skin: h ? h.skin || SKINS[k] : SKINS[(k * 2 + 3) % 6], face: h && h.face, tone: h ? h.tone : undefined, shorts: 0xf4f1e8, socks: 0xf4f1e8, lowSocks: true, shoes: 0xf2efe6, trim: 0xffffff }); mesh.scale.setScalar(1.3); this.scene.add(mesh); enableShadows(mesh);
      const racket = makeRacket([0xc9402f, 0x27455c, 0x3d6b43, 0x8a4a9a][k]); racket.scale.setScalar(1.12); this.scene.add(racket); enableShadows(racket);
      const m = { team: t, i, side: sd, human: h, name, mesh, racket, x: sd * 1.5, z: sd * (L + 0.8), vx: 0, vz: 0, yaw: sd * Math.PI / 2, prep: 0, kind: null, swing: 0, hand: 1, cool: 0, react: 0, stam: 1, tag: null }; this.men.push(m); if (h) { h.man = m; h.prev = {}; }
      if (h && (this.humans.length > 1 || !h.local)) { m.tag = makeTag(this.ctx.online && h.local ? 'Vous' : name, h.color); this.scene.add(m.tag); }
    }
    this.names = [0, 1].map((t) => this.team(t).map((m) => m.name).join(' et ')); this.place();
  }
  team(t) { return this.men.filter((m) => m.team === t); }
  // a player sees the court from behind their own baseline; on a shared screen, from the first player's
  eye(p) { const q = this.ctx.online ? p : this.humans[0]; return q && q.team === 1 ? -1 : 1; }
  world(h) { const i = h.inp || {}, e = !this.ctx.online || h.local || this.ctx.isHost ? this.eye(h) : 1; return [(i.x || 0) * e, (i.y || 0) * e]; }

  /* ---------- score ---------- */
  deuce() { return (this.pts[0] + this.pts[1]) % 2 === 0; }
  serving() { const t = this.server, M = this.team(t); return M[this.turn[t] % M.length]; }
  // the two sides take their places for the next point
  spots() {
    const s = this.serving(), sd = s.side, a = this.deuce() ? 1 : -1, out = new Map(); out.set(s, [sd * a * (this.double ? 2.4 : 1.1), sd * (L + 0.35)]);
    const mate = this.team(s.team).find((m) => m !== s); if (mate) out.set(mate, [-sd * a * 2.3, sd * 4.4]);
    const R2 = this.team(1 - s.team), recv = R2[(this.pts[0] + this.pts[1]) % R2.length]; this.receiver = recv; out.set(recv, [-sd * a * 3.1, -sd * (L + 0.9)]); const m2 = R2.find((m) => m !== recv); if (m2) out.set(m2, [sd * a * 2.3, -sd * 6.6]); return out;
  }
  place() { for (const [m, [x, z]] of this.spots()) { m.x = x; m.z = z; m.vx = m.vz = 0; m.prep = m.swing = 0; m.kind = null; m.yaw = m.side * Math.PI / 2; } this.phase = 'serve'; this.t = 0; this.rally = 0; const b = this.ball; b.live = false; b.n = 0; b.last = -1; this.ai = 0.9 + Math.random() * 0.7; }
  say(text, sub) { this.call = { text, sub: sub || '', until: this.ctx.time() + 2 }; }
  point(team, why) {
    if (this.phase === 'dead') return;
    if (this.aimed) { this.phase = 'dead'; this.wait = 1; this.ball.live = false; this.best = Math.max(this.best, this.rally); const h = this.ball.by && this.ball.by.human; if (why === 'Dehors' || why === 'Filet') { if (h) h.chain = 0; if (h) this.say(why); } return; }
    const st = this.stats[team], w = this.ball.last === team && this.rally > 0; st.points++; if (why === 'Ace') st.aces++; else if (w && why === 'Point gagnant') st.winners++;
    this.phase = 'dead'; this.wait = 2.3; this.ball.live = false; this.fault = 0; this.joy = 1; this.won = team; this.best = Math.max(this.best, this.rally); this.ctx.sfx.crowd(clamp(0.25 + this.rally * 0.07, 0.3, 0.9)); for (const h of this.humans) if (h.team === team) this.ctx.rumble(h, 0.4, 160);
    const p = this.pts; p[team]++; const a = p[team], b = p[1 - team]; let sub = '';
    if (this.tie ? a >= (this.one ? 10 : 7) && a - b >= 2 : a >= 4 && a - b >= 2) {
      this.games[team]++; if (this.one) this.final = team ? [b, a] : [a, b]; this.pts = [0, 0]; const x = this.games[team], y = this.games[1 - team]; sub = `Jeu, ${this.names[team]}`;
      if (this.tie || (x >= this.need && x - y >= 2)) { this.over = true; sub = `Jeu, set et match, ${this.names[team]}`; this.wait = 3.4; }
      else { this.tie = x === this.need && y === this.need; this.turn[this.server]++; this.server = 1 - this.server; if (this.tie) { sub = 'Jeu décisif'; this.tieFirst = this.server; } }
    } else if (this.tie) { const n = p[0] + p[1]; this.server = Math.floor((n + 1) / 2) % 2 ? 1 - this.tieFirst : this.tieFirst; sub = `${p[0]} à ${p[1]}`; }
    else if (a >= 3 && a === b) sub = 'Égalité'; else if (a > 3 || b > 3) sub = `Avantage, ${this.names[a > b ? team : 1 - team]}`; else { const s = this.server; sub = p[0] === p[1] ? `${POINTS[p[0]]} partout` : `${POINTS[p[s]]} à ${POINTS[p[1 - s]]}`; }
    this.say(why, sub);
  }
  shown(t) { const [a, b] = [this.pts[t], this.pts[1 - t]]; return this.tie ? String(a) : a >= 3 && b >= 3 ? (a > b ? 'Av.' : '40') : POINTS[Math.min(3, a)]; }

  local(p, inp) { p.inp = inp || { x: 0, y: 0 }; }

  /* ---------- targets: ninety seconds of balls to place ---------- */
  makeTargets() {
    const sides = this.humans.some((h) => h.team === 1) ? [-1, 1] : [-1], M = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false }); this.rings = [];
    for (const sd of sides) for (const [r, v, c] of [[1.55, 100, 0xf2f0ea], [1.15, 200, 0xffc93c], [0.8, 400, 0xe0483a]]) { const g = new THREE.Group(), a = new THREE.Mesh(new THREE.RingGeometry(0.84, 1, 56).rotateX(-Math.PI / 2), M(c, 0.95)), b = new THREE.Mesh(new THREE.CircleGeometry(0.84, 48).rotateX(-Math.PI / 2), M(c, 0.32)); a.userData.noCast = b.userData.noCast = true; g.add(a, b); this.scene.add(g); const q = { sd, r, v, mesh: g, x: 0, z: 0, pop: 0 }; this.rings.push(q); this.moveRing(q); }
  }
  moveRing(q) { for (let k = 0; k < 40; k++) { q.x = (Math.random() * 2 - 1) * (W - 0.4 - q.r * 0.5); q.z = q.sd * (3.2 + Math.random() * (L - 3.6 - q.r * 0.5)); if (!this.rings.some((o) => o !== q && o.sd === q.sd && hyp(o.x - q.x, o.z - q.z) < o.r + q.r + 0.5)) break; } }
  hitRing(b) {
    const h = b.by && b.by.human; if (!h) return; const q = this.rings.filter((o) => hyp(o.x - b.x, o.z - b.z) < o.r + 0.12).sort((x, y) => y.v - x.v)[0]; if (!q) { h.chain = 0; return; }
    h.chain = Math.min(5, h.chain + 1); const won = q.v * h.chain; h.tp += won; this.say(`+${won}`, h.chain > 1 ? `${h.name}, série ×${h.chain}` : h.name); this.joy = 1; this.ctx.sfx.gem(); this.ctx.rumble(h, 0.5, 140); q.pop = 1; this.moveRing(q);
  }
  // the ball machine: a soft ball from the far baseline
  feed() {
    const t = this.humans.some((h) => h.team === 1) ? (this.feeds = (this.feeds || 0) + 1) % 2 : 1, m = this.team(t)[0], b = this.ball; for (const q of this.men) { q.x = q === m ? 0 : q.x * 0.6; q.z = q.side * (L + 0.5); }
    b.x = m.x + 0.4; b.y = 1.1; b.z = m.z - m.side * 0.3; this.isServe = false; this.phase = 'play'; this.launch(m, 'lift', (Math.random() * 2 - 1) * 2.6, -m.side * (7.6 + Math.random() * 2), 0.05); m.swing = SWING; this.rally = 1;
  }

  /* ---------- one step ---------- */
  hostTick(dt) {
    if (!this.ctx.running()) return; if (this.finished) return; if (this.aimed && !this.over && this.ctx.time() >= AIMED) { this.over = true; this.phase = 'dead'; this.wait = 1.6; this.ball.live = false; this.say('Terminé'); this.ctx.sfx.finish(); } this.t = (this.t || 0) + dt; this.joy = Math.max(0, this.joy - dt * 0.5);
    for (const m of this.men) { m.cool = Math.max(0, m.cool - dt); m.swing = Math.max(0, m.swing - dt); }
    if (this.phase === 'dead') {
      this.wait -= dt; this.fly(dt, true); const at = this.over ? null : this.spots(); for (const m of this.men) { m.prep = 0; if (at && this.wait < 1.5) this.goTo(m, ...at.get(m), 6); else m.want = [0, 0]; this.walk(m, dt); }
      if (this.wait <= 0) { if (this.over) { this.finished = true; return; } this.place(); if (this.aimed) this.feed(); } for (const h of this.humans) this.after(h); return;
    }
    if (this.aimed && this.phase === 'serve') this.feed();
    const s = this.serving();
    if (this.phase === 'serve' || this.phase === 'toss') this.serve(s, dt);
    this.guess(dt);
    for (const m of this.men) {
      if (m === s && this.phase !== 'play') { m.want = m.want || [0, 0]; if (this.phase === 'serve') this.walk(m, dt); continue; }
      if (m.human) this.drive(m, dt); else this.brain(m, dt); this.walk(m, dt);
    }
    if (this.phase === 'play') { this.fly(dt); if (this.phase === 'play') for (const m of this.men) this.reach(m); }
    else if (this.phase === 'toss') { const b = this.ball; b.y += b.vy * dt; b.vy -= G * dt; b.x = s.x + s.side * 0.28; b.z = s.z - s.side * 0.32; if (b.y < 1.5 && b.vy < 0) { this.phase = 'serve'; this.t = 0.3; } }
    else { const b = this.ball; b.x = s.x - s.side * 0.3; b.y = 1.05; b.z = s.z - s.side * 0.35; b.vx = b.vy = b.vz = 0; }
    for (const h of this.humans) this.after(h);
  }
  after(h) { const i = h.inp || {}; h.prev = { a: i.a, b: i.b, c: i.c }; }

  /* ---------- the serve: once to toss, once to hit at the top ---------- */
  serve(s, dt) {
    const h = s.human, i = (h && h.inp) || {}, P = (h && h.prev) || {}, press = h && ((i.a && !P.a) || (i.c && !P.c) || (i.b && !P.b)), a = this.deuce() ? 1 : -1; s.yaw = s.side * Math.PI / 2;
    if (this.phase === 'serve') {
      if (h) { const [x] = this.world(h), lo = 0.35, hi = this.double ? D - 0.4 : W - 0.4, k = s.side * a, q = clamp((s.x + x * 2.6 * dt) * k, lo, hi) * k; s.want = [(q - s.x) / dt, 0]; } else s.want = [0, 0];
      if (this.t > 0.35 && (press || (!h && this.t > this.ai))) { this.phase = 'toss'; this.t = 0; s.want = [0, 0]; const b = this.ball; b.y = 1.7; b.vy = 6.1; this.ctx.sfx.swing(); s.plan = 0.62 + (Math.random() - 0.5) * 0.5 * (1.2 - this.level.serve) * 0.8; }
      return;
    }
    // the ball is at its highest 0.62 s after the toss
    if (this.t > 0.2 && (press || (!h && this.t >= s.plan))) {
      const q = clamp(1 - Math.abs(this.t - 0.66) / 0.34, 0, 1), second = this.fault > 0, w = h ? this.world(h)[0] : (Math.random() < 0.5 ? -1 : 1) * this.level.wide, box = -s.side * a, b = this.ball, power = (h ? q : q * this.level.serve) * (second ? 0.35 : 1);
      const x = clamp(W / 2 + w * box * (W / 2 - 0.35), 0.35, W - 0.3) * box, e = (0.16 + (1 - q) * 0.75 + (h ? 0 : this.level.err * 0.45)) * (second ? 0.45 : 1);
      this.phase = 'play'; b.live = true; b.n = 0; b.y = 2.72; this.box = box; this.isServe = true; this.launch(s, 'serve', x + (Math.random() - 0.5) * 2 * e, -s.side * (S - 0.75 - power * 0.35 + (Math.random() - 0.5) * 2 * e), power); this.grade = h && q > 0.86 ? 'Service parfait' : ''; if (this.grade) this.say(this.grade); s.swing = SWING; s.serving = true;
    }
  }

  /* ---------- the ball ---------- */
  launch(m, kind, tx, tz, power, slack = 0) {
    const b = this.ball, Q = SHOTS[kind], v = Q.v[0] + (Q.v[1] - Q.v[0]) * power, dx = tx - b.x, dz = tz - b.z, d = hyp(dx, dz); let t = d / v, vy = 0;
    for (let k = 0; k < 90; k++) { vy = (R - b.y + 0.5 * Q.g * t * t) / t; const tn = Math.abs(b.z) / (Math.abs(dz) / t); if (b.z * tz > 0 || b.y + vy * tn - 0.5 * Q.g * tn * tn >= netAt(b.x + (dx / t) * tn) + Q.clear - slack) break; t *= 1.03; }
    // a stroke that catches the net
    if (slack > 0.4 && b.z * tz < 0) { const tn = Math.abs(b.z) / (Math.abs(dz) / t), y = b.y + vy * tn - 0.5 * Q.g * tn * tn; vy -= Math.max(0, y - netAt(0) + 0.12 + Math.random() * 0.35) / tn; }
    b.vx = dx / t; b.vz = dz / t; b.vy = vy; b.g = Q.g; b.kind = kind; b.last = m.team; b.by = m; b.n = 0; b.live = true; this.rally++; this.plan = null; for (const q of this.men) q.react = 0; m.kind = null; m.prep = 0; m.cool = 0.35;
    this.ctx.sfx.racket(clamp(v / 30, 0.35, 1)); if (m.human) this.ctx.rumble(m.human, 0.2 + power * 0.4, 80);
  }
  fly(dt, dead) {
    const b = this.ball; if (dead && b.y <= R && Math.abs(b.vy) < 0.4 && hyp(b.vx, b.vz) < 0.2) return; const z0 = b.z;
    b.x += b.vx * dt; b.y += b.vy * dt - 0.5 * b.g * dt * dt; b.z += b.vz * dt; b.vy -= b.g * dt;
    // the net
    if (z0 * b.z < 0 && Math.abs(b.x) < 6.4) { const h = netAt(b.x); if (b.y < h) { b.z = z0; if (h - b.y < 0.045) { b.z = -Math.sign(z0) * 0.03; b.vy = 1.6; b.vz *= 0.35; b.vx *= 0.5; this.cord = true; } else { b.vz *= -0.12; b.vx *= 0.3; b.vy = Math.min(b.vy, 0); } this.ctx.sfx.block(); } }
    if (Math.abs(b.z) > 18.2) { b.z = Math.sign(b.z) * 18.2; b.vz *= -0.15; b.vx *= 0.3; } if (Math.abs(b.x) > 9.3) { b.x = Math.sign(b.x) * 9.3; b.vx *= -0.2; }
    if (b.y > R || b.vy > 0) return;
    const Q = SHOTS[b.kind] || SHOTS.lift; b.y = R; const vy = -b.vy; b.vy = vy * (dead ? 0.55 : Q.up); if (b.vy < 0.5) b.vy = 0; b.vx *= dead ? 0.7 : Q.on; b.vz *= dead ? 0.7 : Q.on; b.g = G; if (vy > 1.2) { this.puff(b.x, b.z); this.ctx.sfx.bounce(clamp(vy / 12, 0.2, 0.8)); }
    if (dead) return; b.n++;
    const to = b.last ? 1 : -1, ok = this.isServe ? b.z * to > 0 && Math.abs(b.z) < S + 0.09 && b.x * this.box > -0.09 && Math.abs(b.x) < W + 0.09 : b.z * to > 0 && Math.abs(b.z) < L + 0.09 && Math.abs(b.x) < this.X + 0.09;
    if (b.n === 1) {
      if (ok) { if (this.isServe && this.cord) { this.cord = false; this.say('Filet', 'Service à remettre'); this.again(); return; } this.cord = false; if (this.aimed) this.hitRing(b); return; }
      const net = b.z * to <= 0;
      if (this.isServe) { this.cord = false; if (this.fault) { this.fault = 0; this.point(1 - b.last, 'Double faute'); } else { this.fault = 1; this.say(net ? 'Filet' : 'Faute', 'Deuxième service'); this.again(); } return; }
      this.cord = false; this.point(1 - b.last, net ? 'Filet' : 'Dehors');
    } else this.point(b.last, this.isServe && this.rally === 1 ? 'Ace' : 'Point gagnant');
  }
  again() { const f = this.fault; this.ball.live = false; this.phase = 'dead'; this.wait = 1.5; this.won = -1; this.fault = f; }
  puff(x, z) { if (this.ctx.share) this.ctx.share('puff', x, z); let n = 5; for (const d of this.dust) { if (d.visible || !n--) continue; const a = Math.random() * 6.3; d.visible = true; d.position.set(x, 0.05, z); d.userData.t = 0.4; d.userData.v = [Math.cos(a) * 1.1, 1 + Math.random(), Math.sin(a) * 1.1]; } }

  // the path to come, up to the second bounce: where each player could play the ball
  guess() {
    const b = this.ball; if (!b.live || this.phase !== 'play') { this.plan = null; return; } if (this.plan && this.plan.n === b.n && this.plan.r === this.rally) { this.plan.t0 += 1 / 60; return; }
    const Q = SHOTS[b.kind]; let { x, y, z, vx, vy, vz, g, n } = b; const P = [], n0 = n; let land = n ? null : undefined, dt = 1 / 40;
    for (let k = 0; k < 170; k++) { x += vx * dt; y += vy * dt; z += vz * dt; vy -= g * dt; if (y < R && vy < 0) { y = R; if (n === 0) land = [x, z]; n++; if (n >= 2) { P.end = (k + 1) * dt; break; } vy *= -Q.up; vx *= Q.on; vz *= Q.on; g = G; } P.push([(k + 1) * dt, x, y, z, n]); }
    this.plan = { n: n0, r: this.rally, t0: 0, P, land }; this.land = land || this.land;
  }
  // the best place to meet the ball for a player: the earliest comfortable one, or the least bad
  meet(m, speed) {
    const q = this.plan; if (!q) return null; let best = null, bs = 1e9;
    for (const [t0, x, y, z, n] of q.P) { const t = t0 - q.t0; if (t < 0.05 || z * m.side < 0.6 || y > 2.35 || y < 0.25) continue; if (this.isServe && n < 1) continue; const hand = x > m.x === m.side > 0 ? 1 : -1, px = x - m.side * hand * 0.75, pz = z + m.side * 0.25, need = Math.max(0, hyp(px - m.x, pz - m.z) - 0.25) / speed, late = Math.max(0, need - t); const s = late * 8 + Math.abs(y - 1) * 0.9 + (n < 1 ? (Math.abs(m.z) < 6 ? 0.1 : 0.9) : 0) + t * 0.12; if (s < bs) { bs = s; best = { t, x: px, z: pz, y, late, n }; } }
    return best;
  }
  mine(m) { const b = this.ball; return b.live && b.last !== m.team && this.phase === 'play'; }
  out() { const l = this.plan && this.plan.n === 0 && this.plan.land; if (!l) return 0; const lim = this.isServe ? S : L; return Math.max(Math.abs(l[1]) - lim, Math.abs(l[0]) - (this.isServe ? W : this.X)); }

  /* ---------- a person ---------- */
  drive(m, dt) {
    const h = m.human, i = h.inp || {}, P = h.prev || {}, [x, y] = this.world(h), len = Math.max(1, hyp(x, y)), press = (k) => i[k] && !P[k];
    if (press('a')) this.ready(m, 'lift'); else if (press('c')) this.ready(m, 'flat'); else if (press('b')) this.ready(m, 'slice');
    if (m.kind && !this.mine(m) && this.ball.last === m.team && m.prep > 0.5) { m.kind = null; m.prep = 0; }
    if (m.kind) m.prep = Math.min(1, m.prep + dt / 0.65);
    const sp = RUN * (m.kind ? 0.62 : 1); m.want = [(x / len) * sp, (y / len) * sp]; m.aim = [x, -y * m.side];
    // while the stroke is being prepared, the feet adjust to the ball by themselves
    if (m.kind && this.mine(m)) { const q = this.meet(m, 5); if (q && q.late < 0.35) { const dx = q.x - m.x, dz = q.z - m.z, d = hyp(dx, dz), v = Math.min(3.9, d / Math.max(0.12, q.t)); if (d > 0.08) { m.want[0] = m.want[0] * 0.3 + (dx / d) * v; m.want[1] = m.want[1] * 0.3 + (dz / d) * v; } } }
  }
  ready(m, kind) { if (m.cool > 0) return; m.kind = kind; m.prep = 0.001; }

  /* ---------- the computer ---------- */
  brain(m, dt) {
    const V = this.level, mate = this.team(m.team).find((q) => q !== m), mates = m.team === 0 && this.humans.some((h) => h.team === 0) ? LEVEL.normal : V, run = mates.run; m.react += dt;
    let home = this.double ? [mate ? (mate.x === m.x ? (m.i ? 1 : -1) : Math.sign(m.x - mate.x)) * 2.4 : 0, m.side * (m.up ? 4.2 : L + 0.4)] : [clamp((this.ball.x || 0) * 0.12, -0.6, 0.6), m.side * (L + 0.7)];
    if (this.phase !== 'play') { const at = this.spots().get(m); m.up = this.double && Math.abs(at[1]) < 8; m.want = [0, 0]; return; }
    if (this.mine(m) && m.react > mates.wait) {
      const q = this.meet(m, run), other = mate && this.meet(mate, mate.human ? RUN : run);
      const yields = other && q && (mate.human ? other.late < 0.05 && Math.abs(other.x - mate.x) < Math.abs(q.x - m.x) + 1 : other.late + Math.abs(other.x - mate.x) * 0.1 < q.late + Math.abs(q.x - m.x) * 0.1 - 0.01);
      if (this.isServe && this.receiver !== m) { m.want = [0, 0]; return; }
      if (q && !yields) {
        if (this.ball.n === 0 && this.out() > 0.12 + (1 - V.wide) * 0.8) { m.want = [0, 0]; m.kind = null; return; } // leaves a ball that is going out
        this.goTo(m, q.x, q.z, run); if (q.t < 0.75 && !m.kind) this.ready(m, 'lift'); if (m.kind) m.prep = Math.min(1, m.prep + dt / 0.65); return;
      }
    } else if (!this.mine(m)) m.kind = null;
    this.goTo(m, home[0], home[1], run * 0.8);
  }
  goTo(m, x, z, sp) { const dx = x - m.x, dz = z - m.z, d = hyp(dx, dz); m.want = d < 0.06 ? [0, 0] : [(dx / d) * Math.min(sp, d * 6), (dz / d) * Math.min(sp, d * 6)]; }
  walk(m, dt) {
    const w = m.want || [0, 0], a = Math.min(1, dt * (m.swing > 0.2 ? 5 : 10)); m.vx += (w[0] - m.vx) * a; m.vz += (w[1] - m.vz) * a; m.x = clamp(m.x + m.vx * dt, -8.4, 8.4); m.z += m.vz * dt; m.z = m.side * clamp(m.z * m.side, 0.9, 16.8);
    const sp = hyp(m.vx, m.vz), net = m.side * Math.PI / 2, go = sp > 2.2 && !m.kind && m.swing <= 0 ? Math.atan2(-m.vz, m.vx) : net, d = wrap(go - net); m.yaw += wrap(net + clamp(d, -1.9, 1.9) - m.yaw) * Math.min(1, dt * 9);
  }

  /* ---------- the stroke ---------- */
  reach(m) {
    const b = this.ball; if (!m.kind || m.cool > 0 || !this.mine(m) || (this.isServe && (b.n < 1 || (this.double && this.receiver !== m)))) return;
    const dx = b.x - m.x, dz = b.z - m.z, d = hyp(dx, dz); if (d > 1.65 || b.y > 2.7 || b.z * m.side < 0.15) return;
    const away = dx * (b.vx - m.vx) + dz * (b.vz - m.vz) > 0, front = -dz * m.side; if (!(away || (d < 1.05 && front < 0.55) || (b.n === 1 && b.vy < -3.2 && b.y < 0.75))) return;
    const V = this.level, h = m.human, foes = this.team(1 - m.team), far = Math.max(0, d - 1) / 0.65, hurry = hyp(m.vx, m.vz) / RUN; let kind = m.kind, power = m.prep, ax, deep = 0, e, slack = 0; m.hand = dx * m.side > -0.1 ? 1 : -1;
    if (h) {
      ax = m.aim ? m.aim[0] : 0; deep = m.aim ? m.aim[1] : 0; if (kind === 'slice') { if (deep > 0.5) kind = 'lob'; else if (deep < -0.5) kind = 'drop'; }
      e = 0.24 + far * 0.75 + hurry * 0.4 + Math.min(0.3, this.rally * 0.012) + (kind === 'flat' ? 0.12 + power * 0.16 : 0) + (1 - power) * 0.12; if (kind === 'flat' && b.y < 0.55) slack = Math.random() * 0.5; if (far > 0.7) slack = Math.max(slack, Math.random() * 0.62);
      ax *= this.X - 0.55;
    } else {
      const L2 = m.team === 0 && this.humans.some((q) => q.team === 0) ? LEVEL.normal : V, f = foes.slice().sort((p, q) => Math.abs(p.z) - Math.abs(q.z))[0], q = Math.random(), close = foes.length === 1 && Math.abs(f.z) < 6.5;
      kind = close && q < 0.5 ? 'lob' : far > 0.6 ? 'slice' : q < 0.05 && Math.abs(m.z) < 10 ? 'drop' : b.y > 0.65 && far < 0.35 && q > 1 - L2.bold ? 'flat' : q < 0.17 ? 'slice' : 'lift'; const mx = foes.reduce((s, p) => s + p.x, 0) / foes.length, side = foes.length > 1 ? (Math.random() < 0.5 ? -1 : 1) : Math.abs(mx) > 0.8 && Math.random() < 0.72 ? -Math.sign(mx) : Math.random() < 0.5 ? -1 : 1;
      ax = side * this.X * L2.wide * (0.45 + Math.random() * 0.55); e = L2.err * (0.5 + far * 0.8 + hurry * 0.4); power = clamp(power * L2.pace * (0.7 + Math.random() * 0.4), 0, 1.1); // the further the reach and the faster the ball, the more mistakes
      if (Math.random() < (L2.miss + Math.min(0.1, this.rally * L2.miss * 0.05)) * (1 + far * 2.6 + hurry + Math.max(0, hyp(b.vx, b.vz) - 12) * 0.05)) { if (Math.random() < 0.45) slack = 0.9; else if (Math.random() < 0.55) deep = 2.4; else ax = Math.sign(ax) * (this.X + 0.5 + Math.random() * 0.7); }
    }
    const depth = { lift: 9.3, flat: 9.4, slice: 8.9, drop: 2.4, lob: 10.5 }[kind] + (kind === 'drop' || kind === 'lob' ? 0 : (h ? clamp(deep, -1, 1) : deep) * 1.35), volley = b.n === 0, z = kind === 'lob' || kind === 'drop' ? depth : volley ? depth - 1.4 : depth, g = () => (Math.random() + Math.random() - 1) * e * 2;
    if (b.y < 0.35) b.y = 0.35; this.isServe = false; this.launch(m, kind, ax + g(), -m.side * (z + g()), volley && kind === 'flat' ? Math.min(1, power + 0.35) : power, slack); m.swing = SWING; m.serving = false;
    if (h && m.prep === 0 && power > 0.95 && d < 1.2) this.grade = 'Coup parfait';
  }

  /* ---------- drawing ---------- */
  frame(dt, t) {
    wind.value = t; const b = this.ball; for (const m of this.men) this.person(m, dt, t);
    this.ballMesh.position.set(b.x, b.y, b.z); this.path.unshift([b.x, b.y, b.z]); if (this.path.length > 20) this.path.pop(); const fast = b.live && hyp(b.vx, b.vz) > 9; this.trail.forEach((q, i) => { const p = this.path[i + 1]; q.visible = fast && !!p; if (p) q.position.set(...p); });
    for (const d of this.dust) if (d.visible) { const u = d.userData; u.t -= dt; d.position.x += u.v[0] * dt; d.position.y += u.v[1] * dt; d.position.z += u.v[2] * dt; u.v[1] -= 5 * dt; d.scale.setScalar(Math.max(0.01, 1.2 - u.t)); d.material.opacity = Math.max(0, u.t * 1.6); if (u.t <= 0) d.visible = false; }
    if (this.rings) for (const q of this.rings) { q.pop = Math.max(0, q.pop - dt * 2.2); q.mesh.position.set(q.x, 0.025, q.z); q.mesh.scale.setScalar(q.r * (1 + Math.sin(t * 3 + q.v) * 0.03) * (q.pop > 0 ? 1 - q.pop * 0.9 : 1)); }
    const l = this.mark && this.mark(); this.spot.visible = !!l; if (l) { this.spot.position.set(l[0], 0.02, l[1]); this.spot.scale.setScalar(1 + Math.sin(t * 9) * 0.12); }
    if (this.fans) { const u = this.fans.userData.u; u.uT.value = t; u.uJoy.value += ((this.joy > 0.3 ? 0.26 : 0.02) - u.uJoy.value) * Math.min(1, dt * 5); }
  }
  mark() { const b = this.ball; if (this.phase !== 'play' || !b.live || b.n) return null; const l = this.landing(); return l && this.humans.some((h) => h.local && h.man && b.last !== h.team) ? l : null; }
  landing() { const b = this.ball, g = b.g, d = b.vy * b.vy + 2 * g * (b.y - R); if (d < 0) return null; const t = (b.vy + Math.sqrt(d)) / g; return t > 0.03 ? [b.x + b.vx * t, b.z + b.vz * t] : null; }

  person(m, dt, t) {
    const g = m.mesh, h = g.userData.human, sp = hyp(m.vx, m.vz), u = m.swing > 0 ? 1 - m.swing / SWING : -1, tossing = this.phase !== 'play' && this.phase !== 'dead' && this.serving() === m, back = m.hand < 0; g.rotation.order = 'YXZ';
    // which hand: chosen when the ball comes, before the swing
    if (m.kind && u < 0 && this.ball.live) m.hand = (this.ball.x + this.ball.vx * 0.25 - m.x) * m.side > -0.1 ? 1 : -1;
    const Pz = u >= 0 ? (m.serving ? serveAt(u) : (back ? BACK : FORE)(u)) : tossing ? tossAt(this.phase === 'toss' ? this.t / 0.62 : 0) : m.kind ? (back ? BACK : FORE)(-1) : IDLE(sp), q = m.pose || (m.pose = Pz.map((v) => v.slice())), k = 1 - Math.exp(-dt * (u >= 0 ? 45 : 14));
    Pz.forEach((v, i) => v.forEach((x, j) => { q[i][j] += (x - q[i][j]) * k; })); const [ua, la, rk, ul, ll, tw] = q;
    g.position.set(m.x, 0, m.z); g.rotation.set(0, m.yaw + tw[0], 0); if (m.tag) m.tag.position.set(m.x, 2.45, m.z);
    if (!h) { animateCharacter(g, sp, true, t); const A = g.userData.armR; if (A) A.rotation.z = u >= 0 ? 2.4 - u * 3 : m.kind ? -0.8 : 0.5; }
    const cheer = this.phase === 'dead' && this.won === m.team && this.wait > 1.1;
    if (h) {
      h.move(sp, dt, 0.97); h.update(dt); h.lean(tw[1], 0); if (cheer) { h.point('upperarm_l', 0.4, 0.7, 0.5); h.point('lowerarm_l', 0.1, 1, 0.25); }
      else { h.point('upperarm_l', ...ul, 0.9); h.point('lowerarm_l', ...ll, 0.9); } h.point('upperarm_r', ...ua, 0.96); h.point('lowerarm_r', ...la, 0.96);
      g.updateMatrixWorld(true); const H = h.bones.hand_r; if (H) { _v.setFromMatrixPosition(H.matrixWorld); m.racket.position.copy(_v); }
    } else { m.racket.position.set(m.x + Math.sin(m.yaw) * 0.45, 0.95, m.z + Math.cos(m.yaw) * 0.45); }
    // the racket points where the stroke wants it, in the player's own frame (left, up, forward)
    const a = g.rotation.y, fx = Math.cos(a), fz = -Math.sin(a), lx = -Math.sin(a), lz = -Math.cos(a); _d.set(rk[0] * lx + rk[2] * fx, rk[1], rk[0] * lz + rk[2] * fz).normalize(); m.racket.quaternion.setFromUnitVectors(_up, _d);
    _f.set(fx, 0, fz).addScaledVector(_d, -_d.x * fx - _d.z * fz); if (_f.lengthSq() > 0.02) { _f.normalize(); _w.crossVectors(_d, _f); _m.makeBasis(_w, _d, _f); m.racket.quaternion.setFromRotationMatrix(_m); }
    m.racket.position.addScaledVector(_d, 0.02);
  }

  camera(p, cam, dt) {
    const e = this.eye(p), man = p.man, asp = innerWidth / innerHeight, b = this.ball, own = man && (this.ctx.online || this.humans.length === 1), x = own ? man.x * 0.42 + b.x * 0.14 : b.x * 0.25, z = own ? Math.max(0, Math.abs(man.z) - L) * 0.85 : 0.8;
    const s = cam.userData.s || (cam.userData.s = { x, z }), a = 1 - Math.exp(-dt * 3.2); s.x += (x - s.x) * a; s.z += (z - s.z) * a; cam.fov = asp < 0.8 ? 62 : asp < 1.3 ? 52 : 42; cam.position.set(s.x, asp < 0.8 ? 7.4 : 5.5, e * (20.4 + s.z)); cam.lookAt(s.x * 0.62, 0.2, e * 1.9);
    // the cloth behind the camera's own player is hidden
    if (this.hid !== e) { this.hid = e; this.scene.traverse((o) => { if (o.userData.end) o.visible = o.userData.end !== e; }); followSun(this.scene, 0, 0, 0); }
  }

  /* ---------- on screen ---------- */
  hint(p) { p = p.man && this.humans.find((h) => h.local && h.man === this.serving()) || p;
    const s = this.men.length ? this.serving() : null; if (!s || !p.man) return ''; const K = { kb1: 'Espace', kb2: 'Entrée' }[this.ctx.device ? this.ctx.device(p) : 'pad'] || (this.ctx.ps && this.ctx.ps(p) ? '✕' : 'A');
    if (s === p.man && this.phase === 'serve') return this.fault ? `Deuxième service, ${K} pour lancer la balle` : `${K} : lancez la balle`; if (s === p.man && this.phase === 'toss') return `${K} quand la balle est au plus haut`; return '';
  }
  notice() { return this.call && this.ctx.time() < this.call.until ? this.call : null; }
  board() { if (this.aimed) return this.humans.map((h) => ({ name: h.name, color: h.color, games: h.tp.toLocaleString('fr-FR'), pts: h.chain > 1 ? `×${h.chain}` : '', serve: false })); return [0, 1].map((t) => ({ name: this.names[t], color: this.colors[t], games: this.games[t], pts: this.over ? '' : this.shown(t), serve: this.server === t && !this.over })); }
  leftTime() { const s = Math.max(0, Math.ceil(AIMED - Math.max(0, this.ctx.time()))); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  hud(p) {
    const n = this.notice(), h = this.hint(p), c = p.man && p.man.kind ? p.man.prep : 0;
    return (this.aimed ? `<div class="clock">${this.leftTime()}</div>` : '') + `<div class="tboard${this.aimed ? ' pts' : ''}">${this.board().map((r) => `<div style="--c:#${r.color.toString(16).padStart(6, '0')}"><i class="${r.serve ? 'on' : ''}"></i><span>${esc(r.name)}</span><b>${r.games}</b><em>${r.pts}</em></div>`).join('')}</div>` + (n ? `<div class="tcall"><b>${esc(n.text)}</b><span>${esc(n.sub)}</span></div>` : h ? `<div class="goal">${h}</div>` : '') + (c > 0.02 ? `<div class="fpow" style="bottom:64px;--c:#${(p.color || 0xffc93c).toString(16).padStart(6, '0')}"><i style="width:${Math.round(c * 100)}%"></i></div>` : '');
  }
  results(players) {
    if (!this.finished) return null;
    if (this.aimed) { const R = this.humans.slice().sort((a, b) => b.tp - a.tp); return { title: R.length > 1 ? (R[0].tp === R[1].tp ? 'Égalité' : `${R[0].name} gagne`) : `${R[0].tp.toLocaleString('fr-FR')} points`, rows: R.map((h) => ({ id: h.id, name: h.name, color: h.color, value: `${h.tp.toLocaleString('fr-FR')} points` })) }; }
    const me = players.find((q) => q.local && !q.bot) || players[0], w = this.games[0] > this.games[1] ? 0 : 1, id = (t) => (me.team === t ? me.id : 'T' + t);
    const rows = [w, 1 - w].map((t) => ({ id: id(t), name: this.names[t], color: this.colors[t], value: this.final ? `${this.final[t]} points` : `${this.games[t]} jeu${this.games[t] > 1 ? 'x' : ''}` })), sc = this.final ? `${this.final[w]} à ${this.final[1 - w]}` : `${this.games[w]} à ${this.games[1 - w]}`;
    return { title: me.man && (this.ctx.online || this.humans.length === 1 || !this.versus) ? `${me.team === w ? 'Victoire' : 'Défaite'}, ${sc}` : `${this.names[w]} gagne${this.double ? 'nt' : ''}, ${sc}`, rows };
  }
  scoreOf(p) { return this.aimed ? { score: p.tp, unit: 'points', worth: 0.007 } : {}; }
  skill(p) { if (this.aimed) return clamp((p.tp - 5000) / 5000, -1, 1); const t = p.team || 0, [a, b] = this.final ? [this.final[t], this.final[1 - t]] : [this.games[t], this.games[1 - t]]; return clamp(((a - b) / Math.max(1, a + b)) * 1.8, -1, 1); }
  outcome(p) { const t = p.team || 0; return { finished: !!this.finished, place: this.games[t] > this.games[1 - t] ? 1 : 2, of: 2, aces: this.stats[t].aces, rally: this.best }; }
  event() {}
  pack() { return []; }
  remote() {}

  /* ---------- the same match on several devices (see sync.js) ---------- */
  snap() {
    const b = this.ball, q = (v) => Math.round((v || 0) * 100) / 100, c = [b.x, b.y, b.z, b.vx, b.vy, b.vz]; for (const m of this.men) c.push(m.x, m.z, m.vx, m.vz, m.yaw);
    return { c, d: { b: [q(b.g), b.n, b.last, b.live ? 1 : 0], M: this.men.map((m) => [m.kind ? TYPES.indexOf(m.kind) : -1, q(m.prep), q(m.swing), m.hand, m.serving ? 1 : 0, m.human ? this.humans.indexOf(m.human) : -1]), p: this.pts, G: this.games, s: [this.server, ...this.turn, this.tie ? 1 : 0, this.over ? 1 : 0, this.finished ? 1 : 0, this.fault, this.won ?? -1], f: this.phase, t: q(this.t), w: q(this.wait), j: q(this.joy), k: this.notice() ? [this.call.text, this.call.sub] : 0, S: this.stats.map((x) => x.aces), r: this.best, F: this.final || 0, T: this.aimed ? [this.rings.map((o) => [q(o.x), q(o.z)]), this.humans.map((h) => [h.tp, h.chain])] : 0 } };
  }
  jump = 3;
  angles = (i) => i >= 6 && (i - 6) % 5 === 4;
  free = (i) => i > 2 && (i < 6 || (i - 6) % 5 > 1);
  put(c, d, age, dt) {
    const b = this.ball; [b.x, b.y, b.z, b.vx, b.vy, b.vz] = c; [b.g, b.n, b.last] = d.b; b.live = !!d.b[3]; this.pts = d.p; this.games = d.G; [this.server, this.turn[0], this.turn[1]] = d.s; this.tie = !!d.s[3]; this.over = !!d.s[4]; this.finished = !!d.s[5]; this.fault = d.s[6]; this.won = d.s[7]; this.phase = d.f; this.t = d.t + age; this.wait = d.w - age; this.joy = d.j; this.call = d.k ? { text: d.k[0], sub: d.k[1], until: 1e9 } : null; d.S.forEach((v, i) => { this.stats[i].aces = v; }); this.best = d.r; this.final = d.F || null; if (d.T && this.rings) { this.rings.forEach((o, i) => { const [x, z] = d.T[0][i]; if (hyp(o.x - x, o.z - z) > 0.05) { o.x = x; o.z = z; o.pop = 1; } }); this.humans.forEach((h, i) => { if (d.T[1][i]) [h.tp, h.chain] = d.T[1][i]; }); }
    this.men.forEach((m, i) => {
      const o = 6 + i * 5, q = d.M[i]; m.x = c[o]; m.z = c[o + 1]; m.vx = c[o + 2]; m.vz = c[o + 3]; m.yaw = c[o + 4]; m.kind = q[0] < 0 ? null : TYPES[q[0]]; m.prep = q[0] < 0 ? 0 : Math.min(1, q[1] + age / 0.65); m.swing = Math.max(0, q[2] - age); m.hand = q[3]; m.serving = !!q[4]; if (q[5] < 0) m.human = null;
      const h = m.human; if (h && h.local) { const L1 = h.lead || (h.lead = new Lead()), [x, y] = this.world(h), len = Math.max(1, hyp(x, y)), ok = this.ctx.running() && this.phase !== 'dead' && !(this.serving() === m && this.phase !== 'play'), sp = ok ? RUN * (m.kind ? 0.62 : 1) : 0; L1.push((x / len) * sp, (y / len) * sp, dt, this.ctx.lag()); m.x = clamp(m.x + L1.x, -8.4, 8.4); m.z = m.side * clamp((m.z + L1.z) * m.side, 0.9, 16.8); if (ok && hyp(x, y) > 0.3 && hyp(m.vx, m.vz) < 1.5) { m.vx = x * 4; m.vz = y * 4; } }
    });
  }
  effect(name, a) { if (name === 'puff') this.puff(a[0], a[1]); }
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3(), _w = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4();

/* ---------- the strokes, posed: right upper arm, forearm, racket, left arm (2), [turn, lean] ---------- */
// directions in the player's frame: left, up, forward
const through = (K) => (u) => { if (u < 0) return K[0]; const x = Math.min(0.999, u) * (K.length - 1), i = Math.floor(x), f = x - i, e = f * f * (3 - 2 * f); return K[i].map((v, a) => v.map((q, j) => q + (K[i + 1][a][j] - q) * e)); };
const FORE = through([
  [[-0.8, -0.35, -0.55], [-0.75, 0.1, -0.65], [-0.45, 0.65, -0.65], [0.5, -0.1, 0.85], [0.25, 0.15, 0.95], [-0.75, 0.12]],
  [[-0.7, -0.5, 0.45], [-0.65, -0.1, 0.75], [-0.95, 0.05, 0.25], [0.7, -0.4, 0.3], [0.4, 0.3, 0.6], [0.1, 0.16]],
  [[-0.1, -0.15, 1], [0.35, 0.35, 0.8], [0.35, 0.75, 0.5], [0.7, -0.5, 0.1], [0.4, 0.5, 0.5], [0.5, 0.1]],
  [[0.45, 0.05, 0.85], [0.8, 0.5, -0.1], [0.7, 0.1, -0.7], [0.6, -0.6, 0.1], [0.3, 0.5, 0.6], [0.6, 0.06]],
]);
const BACK = through([
  [[0.65, -0.35, 0.55], [0.95, -0.05, -0.1], [0.6, 0.6, -0.55], [0.55, -0.5, 0.4], [0.7, 0.1, 0.35], [0.8, 0.12]],
  [[0.15, -0.5, 0.85], [0.35, -0.1, 0.9], [0.9, 0.05, 0.35], [0.6, -0.6, -0.1], [0.6, 0.1, 0.4], [0.2, 0.14]],
  [[-0.5, -0.1, 0.85], [-0.5, 0.3, 0.8], [-0.35, 0.75, 0.55], [0.7, -0.4, -0.5], [0.6, 0, -0.5], [-0.35, 0.06]],
  [[-0.85, 0.2, 0.45], [-0.75, 0.6, 0.1], [-0.6, 0.8, -0.2], [0.7, -0.4, -0.55], [0.6, 0, -0.5], [-0.5, 0.02]],
]);
const serveAt = through([
  [[-0.85, 0.35, -0.3], [-0.25, 0.75, -0.55], [0.1, -0.55, -0.8], [0.3, 0.9, 0.3], [0.1, 1, 0.2], [-0.5, -0.18]],
  [[-0.35, 0.95, 0.15], [-0.1, 1, 0.2], [-0.05, 1, 0.25], [0.5, 0.2, 0.6], [0.2, 0.1, 0.8], [0.1, 0.12]],
  [[-0.2, 0.1, 1], [0.15, -0.35, 0.9], [0.2, -0.7, 0.7], [0.4, -0.6, 0.3], [0.2, 0.1, 0.7], [0.45, 0.4]],
  [[0.3, -0.55, 0.75], [0.6, -0.7, 0.2], [0.6, -0.7, -0.3], [0.5, -0.7, 0], [0.2, 0.1, 0.7], [0.5, 0.35]],
]);
const tossAt = (u) => { const a = [[-0.45, -0.75, 0.45], [-0.1, 0.05, 1], [0.15, 0.55, 0.8], [0.25, -0.75, 0.55], [0.05, -0.1, 1], [-0.45, 0.05]], b = [[-0.9, 0.2, -0.35], [-0.35, 0.85, -0.3], [0.2, 0.75, -0.6], [0.2, 0.95, 0.35], [0.05, 1, 0.2], [-0.6, -0.16]], e = clamp(u * 1.25, 0, 1), k = e * e * (3 - 2 * e); return a.map((v, i) => v.map((q, j) => q + (b[i][j] - q) * k)); };
const IDLE = (sp) => { const r = clamp(sp / 5, 0, 1); return [[-0.4, -0.85, 0.35 + 0.1 * r], [0.35 - 0.2 * r, 0.05, 0.9], [0.45 - 0.3 * r, 0.75, 0.45], [0.42, -0.8, 0.4], [-0.35 + 0.3 * r, 0.15, 0.9], [0, 0.2]]; };
