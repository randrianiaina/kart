// BMX down the steps of Fianarantsoa: speed, jumps, figures and handrails. The run is timed, and
// every thousand points of figures takes a second off.
import { THREE, makeTag, sceneWithSky, followSun, enableShadows } from '../gfx.js';
import { makeBmx } from '../bikes.js';
import { makeCourse, buildDownhill, HW } from '../downhill.js';
import { compact, mergeUnder } from '../batch.js';
import { Fx, wind } from '../nature.js';
import { blend } from '../variants.js';

const G = 9.8, TAU = Math.PI * 2, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const fmt = (s) => (s == null ? '—' : `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`), num = (n) => Math.round(n).toLocaleString('fr-FR').replace(/\u202f/g, ' ');
const LEVEL = { easy: { v: 0.86, slip: 0.2, bold: 0.35 }, normal: { v: 0.95, slip: 0.1, bold: 0.6 }, hard: { v: 1.02, slip: 0.05, bold: 0.85 } };
export const final = (p) => (p.ft == null ? null : p.ft - p.b.pts / 1000);

export default class Bmx {
  static title = 'BMX';
  static goal = 'A tenu puis relâché : saut. En l’air, le stick fait les figures. Retombez droit.';

  constructor(ctx) {
    this.ctx = ctx; this.level = blend(LEVEL, ctx.level ?? 1); this.scene = sceneWithSky(ctx.renderer, 0xe0c9a0, 0.0028); this.scene.userData.moodId = 'clear'; this.scene.userData.slope = true; this.scene.userData.renderer = ctx.renderer;
    this.C = makeCourse(); this.end = this.C.len - 22; this.fans = buildDownhill(this.scene, ctx.renderer, this.C).fans; this.first = null; this.grace = ctx.variant === 'style' ? 45 : 25; enableShadows(this.scene); if (ctx.rich) mergeUnder(this.scene, { cell: 130 });
  }
  spawn(p, i) {
    const m = makeBmx(p.color, { sex: p.sex, skin: p.skin, face: p.face, tone: p.tone ?? undefined }); this.scene.add(m); enableShadows(m); if (this.ctx.rich) compact(m, !p.face); p.mesh = m; const t = makeTag(p.name, p.color); t.position.y = 2.15; m.add(t); p.tag = t;
    const lat = [-2.7, -0.9, 0.9, 2.7, -1.8, 1.8][i % 6], s = 1.5 - Math.floor(i / 4) * 1.8; p.b = { s: Math.max(0.6, s), lat, v: 0, vl: 0, vy: 0, y: this.C.base(1), x: 0, z: 0, yaw: 0, air: false, p: 0, pr: 0, w: 0, wr: 0, bar: 0, sup: 0, fly: 0, crouch: 0, charge: 0, fall: 0, safe: 0, pts: 0, wheel: 0, pedal: 0, T: 0, got: {}, chain: 0, chainT: 0, falls: 0, tricks: 0, grind: null, grindM: 0, best: 0, lane: lat, near: 0 }; this.put(p.b);
  }
  remove(p) { if (p.mesh) this.scene.remove(p.mesh); }
  put(b) { const [x, z, yaw] = this.C.at(b.s, b.lat); b.x = x; b.z = z; b.yaw = yaw; }

  local(p, inp, dt) {
    const b = p.b, C = this.C, run = this.ctx.running(); if (!run) { b.crouch += ((inp && inp.pre ? 0.8 : 0.3) - b.crouch) * 0.1; if (this.ctx.time() < 0) b.hold = inp && inp.pre ? (b.hold || 0) + dt : 0; return; }
    if (!b.gone) { b.gone = true; const good = p.bot ? Math.random() < this.level.bold * 0.6 : b.hold > 0.02 && b.hold < 0.75; if (good) { b.v = 6; if (!p.bot) { this.ctx.toast('Départ canon', '', 1300); this.ctx.sfx.boost(); } } }
    const I = p.ft != null ? { x: 0, y: 0 } : p.bot ? this.brain(p, dt) : inp || {}, x = I.x || 0, y = I.y || 0, press = (k) => I[k] && !b.prev?.[k], release = (k) => !I[k] && b.prev?.[k];
    if (b.safe > 0) b.safe -= dt; if (b.chainT > 0 && !b.air) { b.chainT -= dt; if (b.chainT <= 0) b.chain = 0; }
    if (b.fall > 0) { b.fall -= dt; b.v *= Math.max(0, 1 - 2.2 * dt); b.s += b.v * dt; const g = C.ground(b.s, b.lat); if (b.y > g) { b.vy -= G * dt; b.y = Math.max(g, b.y + b.vy * dt); } else b.y = g; if (b.fall <= 0) { b.v = 4; b.safe = 1.6; b.air = false; b.p = Math.atan(C.slope(b.s, b.lat)); b.w = b.pr = b.wr = b.vy = 0; b.bar = b.sup = 0; b.lat = clamp(b.lat, -3.6, 3.6); } b.prev = { a: I.a, b: I.b, c: I.c }; this.finish(p); this.put(b); return; }
    // left and right across the street, less in the air
    if (!b.grind) { const grip = b.air ? 1.2 : 7, side = p.ft != null ? -b.lat * 0.5 : b.air ? 0 : x * (3.2 + Math.min(4, b.v * 0.28)); if (!b.air || x) b.vl += (side - b.vl) * Math.min(1, dt * (b.air ? 0.4 : grip)); b.lat += b.vl * dt; }
    if (Math.abs(b.lat) > HW - 0.25) { b.lat = Math.sign(b.lat) * (HW - 0.25); if (Math.abs(b.vl) > 3 && !b.air) { b.v *= 0.94; if (!p.bot) this.ctx.rumble(p, 0.3, 60); } b.vl *= -0.25; }
    if (b.grind) this.slide(p, I, press, dt); else if (b.air) this.airborne(p, I, x, y, press, dt); else this.roll(p, I, x, y, press, release, dt);
    b.prev = { a: I.a, b: I.b, c: I.c }; b.wheel += b.v * dt; this.finish(p); this.put(b);
  }

  roll(p, I, x, y, press, release, dt) {
    const b = p.b, C = this.C, m = C.slope(b.s, b.lat), th = Math.atan(m), top = p.bot ? this.level.v : 1, stairs = C.onStairs(b.s), brake = p.ft != null || I.b || y > 0.5;
    b.v += (-G * Math.sin(th) * 0.8 - 0.0135 * b.v * b.v - 0.25 - (stairs ? 1.1 : 0)) * dt; if (brake) b.v -= 9 * dt; else if (b.v < 15 * top && !I.a) { b.v += (b.v < 7 ? 6 : 3.4) * top * dt; b.pedal += (4 + b.v * 0.75) * dt; } else b.pedal += wrap(0 - b.pedal) * dt * 5; b.v = clamp(b.v, p.ft != null ? 0 : 1.5, 24);
    if (stairs && !p.bot && Math.random() < dt * 18) this.ctx.rumble(p, 0.15, 30); b.shake = stairs ? 1 : 0;
    // crouching at the top of a bump and standing up in the dip gives speed
    if (!stairs && !brake && Math.abs(m) > 0.09) { const good = m < 0 ? I.a : !I.a; if (C.bumpy(b.s) && good) b.v += Math.abs(m) * 7 * dt; }
    // crouch to load the jump, let go to take off
    if (I.a) b.charge = Math.min(1, b.charge + dt / 0.45); const pop = release('a') && b.charge > 0 ? 2.1 + b.charge * 2.4 : 0; if (!I.a && !pop) b.charge = 0; b.crouch += ((I.a ? 0.55 + b.charge * 0.45 : 0.3) - b.crouch) * Math.min(1, dt * 10);
    for (const q of C.junk) if (Math.abs(q.s - b.s) < 0.65 && Math.abs(q.lat - b.lat) < 0.7 && b.safe <= 0) { this.crash(p, 'Obstacle'); return; }
    const s1 = b.s + b.v * Math.cos(th) * dt, vy = b.v * Math.sin(th), g1 = C.ground(s1, b.lat), fly = b.y + vy * dt - 0.5 * G * dt * dt; b.s = s1; b.p += wrap(th - b.p) * Math.min(1, dt * 16);
    if (pop || fly > g1 + 0.035) { b.vy = vy + pop; b.y = Math.max(g1, b.y + b.vy * dt); b.air = true; b.T = 0; b.y0 = b.y; b.got = {}; b.pr = b.wr = 0; b.w = 0; b.p0 = b.p; b.bar = b.sup = 0; b.charge = 0; b.plan = null; if (!p.bot && pop) this.ctx.sfx.jump(); return; }
    b.y = g1; b.vy = vy;
  }

  // in the air the stick turns the bike, and it straightens by itself when let go
  airborne(p, I, x, y, press, dt) {
    const b = p.b, C = this.C, h = Math.cos(Math.atan(C.slope(b.s, b.lat))); b.T += dt; b.vy -= G * dt; b.y += b.vy * dt; b.s += b.v * (h > 0.97 ? 1 : 0.97) * dt; const g = C.ground(b.s, b.lat);
    if (p.bot) this.trickBot(p, dt); else {
      const to = Math.atan(C.slope(b.s + b.v * 0.25, b.lat)), near = b.p - Math.round((b.p - to) / TAU) * TAU, turn = b.w - Math.round(b.w / TAU) * TAU;
      if (b.T > 0.08 && Math.abs(y) > 0.35) b.pr += (y * 6.6 - b.pr) * Math.min(1, dt * 11); else b.pr += (clamp((to - near) * 7, -5.4, 5.4) - b.pr) * Math.min(1, dt * 9);
      if (b.T > 0.08 && Math.abs(x) > 0.35) b.wr += (-x * 7.4 - b.wr) * Math.min(1, dt * 11); else b.wr += (clamp(-turn * 8, -6, 6) - b.wr) * Math.min(1, dt * 9);
      b.p += b.pr * dt; b.w += b.wr * dt; if (press('b') && b.bar <= 0) { b.bar = 0.001; this.ctx.sfx.swing(); } b.sup = I.c ? Math.min(1, b.sup + dt * 4.5) : Math.max(0, b.sup - dt * 5.5); if (I.c && b.sup > 0.8) b.got.sup = (b.got.sup || 0) + dt;
    }
    if (b.bar > 0) { b.bar += dt / 0.42; if (b.bar >= 1) { b.bar = 0; b.got.bar = (b.got.bar || 0) + 1; if (!p.bot) this.ctx.sfx.spark(1); } }
    b.crouch += ((Math.abs(b.pr) > 2 || Math.abs(b.wr) > 2 ? 0.85 : 0.45) - b.crouch) * Math.min(1, dt * 9);
    // onto a handrail
    const r = C.railAt(b.s, b.lat); if (r && b.vy < 1 && Math.abs(b.y - C.railY(r, b.s)) < 0.42 && this.straight(b, 0.9)) { this.land(p, true); b.grind = r; b.grindM = 0; b.air = false; b.lat = r.lat; b.vl = 0; if (!p.bot) { this.ctx.sfx.block(); this.ctx.rumble(p, 0.5, 120); } return; }
    if (b.y <= g) { b.y = g; b.air = false; if (b.T < 0.16) { b.vy = 0; return; } this.land(p, false); }
  }
  straight(b, tol) { const to = Math.atan(this.C.slope(b.s, b.lat)); return Math.abs(wrap(b.p - to)) < tol && Math.abs(wrap(b.w)) < tol + 0.15 && b.bar <= 0 && b.sup < 0.5; }
  land(p, rail) {
    const b = p.b, C = this.C, to = Math.atan(C.slope(b.s, b.lat)); if (!this.straight(b, 0.95)) { this.crash(p, b.sup >= 0.5 || b.bar > 0 ? 'Figure pas terminée' : 'Mauvaise réception'); return; }
    const flips = Math.round((b.p - to) / TAU), spins = Math.abs(Math.round(b.w / TAU)), L = []; let pts = 0; const add = (n, v) => { L.push(n); pts += v; };
    if (flips) add(`${Math.abs(flips) > 1 ? 'Double s' : 'S'}alto ${flips > 0 ? 'arrière' : 'avant'}`, (flips > 0 ? 550 : 650) * Math.abs(flips) ** 1.5); if (spins) add(`${spins * 360}`, 450 * spins ** 1.4); if (b.got.bar) add(b.got.bar > 1 ? `${b.got.bar} barspins` : 'Barspin', 250 * b.got.bar); if (b.got.sup > 0.15) add('Superman', 200 + 500 * Math.min(1.2, b.got.sup));
    if (L.length) { b.tricks++; b.chain++; b.chainT = 4.5; const k = (1 + (L.length - 1) * 0.5) * Math.min(3, 1 + (b.chain - 1) * 0.25), won = Math.round((pts * k) / 10) * 10; b.pts += won; b.best = Math.max(b.best, won); b.v += 1.6 + L.length * 0.8; b.flash = { text: L.join(' + '), pts: won, chain: b.chain, until: this.ctx.time() + 2 }; if (!p.bot) { this.ctx.sfx.gem(); this.ctx.rumble(p, 0.6, 160); } }
    else if (b.T > 0.8) { b.pts += Math.round(b.T * 10) * 10; b.flash = { text: 'Beau saut', pts: Math.round(b.T * 10) * 10, chain: 0, until: this.ctx.time() + 1.2 }; }
    b.p = to; b.w = b.pr = b.wr = 0; b.vy = 0; b.sup = 0; b.squash = 1; if (!rail && !p.bot) { this.ctx.sfx.stomp(); this.ctx.rumble(p, Math.min(0.8, b.T * 0.5), 110); }
  }
  slide(p, I, press, dt) {
    const b = p.b, C = this.C, r = b.grind; b.v += (1.6 - b.v * 0.03) * dt; b.s += b.v * 0.95 * dt; b.grindM += b.v * dt; b.y = C.railY(r, b.s); b.p += wrap(Math.atan((C.railY(r, b.s + 0.5) - b.y) / 0.5) - b.p) * Math.min(1, dt * 14); b.crouch += (0.6 - b.crouch) * Math.min(1, dt * 8); b.vl = 0; if (!p.bot && Math.random() < dt * 20) this.ctx.rumble(p, 0.2, 30);
    const out = b.s > r.s1; if (!out && !press('a')) return; const won = Math.round((120 + b.grindM * 45) / 10) * 10; b.pts += won; b.chain++; b.chainT = 4.5; b.flash = { text: `Rampe glissée, ${Math.round(b.grindM)} m`, pts: won, chain: b.chain, until: this.ctx.time() + 1.8 }; if (!p.bot) this.ctx.sfx.spark(2); b.grind = null; b.air = true; b.T = 0.2; b.vy = out ? 0.6 : 4.2; b.got = {}; b.plan = null;
  }
  crash(p, why) { const b = p.b; if (b.safe > 0 && why === 'Obstacle') return; b.fall = 1.5; b.falls++; b.chain = 0; b.side = b.vl > 0 ? 1 : -1; b.grind = null; b.air = false; b.vy = Math.min(0, b.vy); this.ctx.rumble(p, 1, 380); if (!p.bot) { this.ctx.sfx.hit(); this.ctx.toast('Chute', why, 1500); } }
  finish(p) {
    const b = p.b; if (p.ft == null && b.s >= this.end) { p.ft = this.ctx.time(); if (this.first == null) this.first = p.ft; if (!p.bot) { this.ctx.toast('Arrivée', `${fmt(p.ft)}, ${num(b.pts)} points`, 3000); this.ctx.sfx.finish(); this.ctx.rumble(p, 0.8, 300); } } if (b.s > this.C.len - 3) { b.s = this.C.len - 3; b.v = 0; }
  }

  /* ---------- the computer ---------- */
  brain(p, dt) {
    const b = p.b, C = this.C, o = { x: 0, y: 0 }; b.think = (b.think || 0) - dt; if (b.think <= 0) { b.think = 0.5 + Math.random() * 0.5; const ramp = C.ramps.find((r) => r.s > b.s + 2 && r.s < b.s + 32), rail = C.rails.find((r) => r.s0 > b.s + 4 && r.s0 < b.s + 24); b.lane = ramp && Math.random() < this.level.bold + 0.2 ? ramp.lat : rail && Math.random() < this.level.bold * 0.4 ? rail.lat : Math.random() < 0.3 ? (Math.random() - 0.5) * 4 : b.lane; }
    for (const q of C.junk) if (q.s > b.s && q.s < b.s + 12 && Math.abs(q.lat - b.lane) < 1.1) b.lane = q.lat - Math.sign(q.lat) * 1.8; o.x = clamp((b.lane - b.lat) * 0.9 - b.vl * 0.12, -1, 1);
    const lip = C.ramps.find((r) => b.s > r.s && b.s < r.s + r.len && Math.abs(b.lat - r.lat) < r.half), top = C.stairs.find(([a]) => a - b.s > 0 && a - b.s < 3) || C.tables.find(([a]) => b.s > a && b.s < a + 4.4), rail = C.rails.find((r) => r.s0 - b.s > 0 && r.s0 - b.s < 5 && Math.abs(r.lat - b.lat) < 0.5); if (lip || (top && b.v > 9) || rail) o.a = true; if (b.prev && b.prev.a && !(lip && b.s < lip.s + lip.len - 0.5) && !(top && b.s < (top[0] || 0) - 0.5)) o.a = false; return o;
  }
  trickBot(p, dt) {
    const b = p.b, C = this.C; if (!b.plan) { let T = 0, s = b.s, y = b.y, v = b.vy; while (T < 3) { T += 0.05; s += b.v * 0.05; v -= G * 0.05; y += v * 0.05; if (y < C.ground(s, b.lat)) break; } const q = Math.random(), go = q < this.level.bold && T > 0.95, to = Math.atan(C.slope(s, b.lat)); b.plan = { T, t: 0, p0: b.p, to, flip: go && q < this.level.bold * 0.55 ? (Math.random() < 0.8 ? 1 : -1) : 0, spin: go && q >= this.level.bold * 0.55 ? 1 : 0, bad: go && Math.random() < this.level.slip, sup: !go && T > 0.9 && Math.random() < 0.4 }; }
    const L = b.plan; L.t += dt; const f = clamp((L.t - 0.05) / (L.T * 0.84), 0, 1), e = f * f * (3 - 2 * f), k = L.bad ? 0.62 : 1; b.p = L.p0 + (L.to - L.p0 + L.flip * TAU * k) * e; b.w = L.spin * TAU * k * e; b.pr = L.flip * 4; if (L.sup) { b.sup = f > 0.2 && f < 0.7 ? Math.min(1, b.sup + dt * 5) : Math.max(0, b.sup - dt * 6); if (b.sup > 0.8) b.got.sup = (b.got.sup || 0) + dt; }
  }

  /* ---------- network ---------- */
  pack(p) { const b = p.b, q = (v) => Math.round(v * 100) / 100; return [q(b.s), q(b.lat), q(b.y), q(b.v), q(b.p), q(b.w), p.ft, b.pts, (b.air ? 1 : 0) | (b.fall > 0 ? 2 : 0) | (b.grind ? 4 : 0), q(b.sup), q(b.crouch)]; }
  remote(p, d) { const b = p.b; [b.s1, b.lat1, b.y1, b.v, b.p1, b.w1, p.ft, b.pts] = d; b.air = !!(d[8] & 1); b.fallV = !!(d[8] & 2); b.grind = d[8] & 4 ? {} : null; b.sup = d[9]; b.crouch = d[10]; if (p.ft != null && this.first == null) this.first = p.ft; if (!b.seen) { b.seen = true; b.s = b.s1; b.lat = b.lat1; b.y = b.y1; } }
  event() {}

  /* ---------- drawing ---------- */
  frame(dt, t, players) {
    this.all = players; wind.value = t; if (this.fans) this.fans.userData.u.uT.value = t; if (!this.fx) { this.fx = new Fx(this.scene); if (this.ctx.ultra) this.fx.tint = 0xd9bf9e; } this.fx.update(dt);
    for (const p of players) {
      const b = p.b, m = p.mesh, u = m.userData; if (!b) continue;
      if (!p.local && b.s1 != null) { b.s1 += b.v * dt; const a = 1 - Math.exp(-dt * 11); b.s += (b.s1 - b.s) * a; b.lat += (b.lat1 - b.lat) * a; b.y += (b.y1 - b.y) * a; b.p += wrap(b.p1 - b.p) * a; b.w += wrap(b.w1 - b.w) * a; b.wheel += b.v * dt; b.pedal += b.v * dt * 0.5; this.put(b); }
      const down = p.local ? b.fall > 0 : b.fallV; b.lie = (b.lie || 0) + ((down ? 1 : 0) - (b.lie || 0)) * Math.min(1, dt * 9); b.squash = Math.max(0, (b.squash || 0) - dt * 3.5); b.turn = (b.turn || 0) + (clamp(-b.vl * 0.1, -0.5, 0.5) - (b.turn || 0)) * Math.min(1, dt * 8);
      m.position.set(b.x, b.y + (b.shake && !b.air && b.v > 3 ? Math.abs(Math.sin(b.wheel * 7.5)) * 0.035 : 0), b.z); m.rotation.order = 'YZX'; m.rotation.y = b.yaw + (b.air ? 0 : b.turn * 0.6); const roll = -b.turn * (b.air ? 0.3 : 0.75) + b.lie * 1.35 * (b.side || 1);
      u.flip.rotation.order = 'YZX'; u.flip.rotation.set(roll, b.w + (b.grind ? 0.12 * Math.sin(t * 9) : 0), b.p); u.flip.position.set(0, b.air || Math.abs(b.w) > 0.1 ? 0.62 : 0.6 * Math.cos(roll) + b.lie * 0.14, b.air ? 0 : 0.6 * Math.sin(roll));
      u.spin(b.wheel); u.steer((b.bar > 0 ? b.bar * TAU : 0) - (b.air ? 0 : clamp(-b.turn * 0.5, -0.4, 0.4))); const c = clamp(b.crouch + Math.sin(Math.min(1, b.squash) * Math.PI) * 0.5, 0, 1); u.ride({ crouch: c, back: b.air ? 0.1 : clamp(-b.p * 0.9, 0, 0.6), pedal: b.pedal, fly: b.sup, loose: b.bar > 0, look: b.air ? -clamp(b.pr * 0.08, -0.4, 0.4) : 0 }, dt); m.visible = !(b.safe > 0 && Math.floor(t * 14) % 2);
      if (dt > 0 && b.grind && Math.random() < dt * 60) this.fx.puff(b.x, b.y + 0.1, b.z, -Math.cos(b.yaw) * 3 + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4, 0.14, 0xffc05a, 0.35, 0.95, true); if (dt > 0 && b.squash > 0.75 && !b.grind) this.fx.puff(b.x, b.y + 0.1, b.z, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 0.7, 0xd2b08a, 0.6, 0.35);
    }
  }
  camera(p, cam, dt) {
    const b = p.b, g = cam.userData, fx = Math.cos(b.yaw), fz = -Math.sin(b.yaw); p.camYaw = b.yaw - Math.PI / 2; const y = b.air ? b.y - 0.35 : b.y; if (g.y == null || Math.abs(g.y - y) > 12) { g.y = y; g.l = b.lat; }
    g.y += (y - g.y) * (1 - Math.exp(-dt * 6)); g.l += (b.lat * 0.82 - g.l) * (1 - Math.exp(-dt * 6)); const back = 4.5 + b.v * 0.06, s = b.s - back, [x, z] = this.C.at(s, g.l), hy = Math.max(g.y + 2.05, this.C.base(Math.max(0, s)) + 1.15); cam.position.set(x, hy, z);
    cam.lookAt(b.x + fx * 4, g.y + 0.55 + this.C.slope(Math.min(this.C.len - 8, b.s + 6), 0) * 2.2, b.z + fz * 4); const f = 58 + Math.min(18, b.v * 0.75); if (Math.abs(cam.fov - f) > 0.1) { cam.fov += (f - cam.fov) * (1 - Math.exp(-dt * 4)); cam.updateProjectionMatrix(); } followSun(this.scene, b.x, b.y, b.z);
  }

  /* ---------- on screen ---------- */
  ranking(players) { if (this.ctx.variant === 'style') return players.filter((p) => p.b).slice().sort((a, c) => c.b.pts - a.b.pts); return players.filter((p) => p.b).slice().sort((a, c) => { const A = final(a), B = final(c); if (A != null && B != null) return A - B; if (A != null) return -1; if (B != null) return 1; return c.b.s + c.b.pts / 80 - (a.b.s + a.b.pts / 80); }); }
  notice(p) {
    const b = p.b, t = this.ctx.time(); if (t < 0) return { label: 'Départ', big: 'Prêt ?', sub: 'Pédalez au dernier feu rouge' }; if (p.ft != null && this.ctx.variant === 'style') return { label: 'Total', big: `${num(b.pts)} points`, sub: `Meilleure figure : ${num(b.best)}` }; if (p.ft != null) return { label: 'Temps final', big: fmt(final(p)), sub: `${num(b.pts)} points, ${(b.pts / 1000).toFixed(1).replace('.', ',')} s en moins` }; if (b.fall > 0) return { label: 'Chute', big: 'Relevez-vous', sub: '', hot: true };
    if (b.grind) return { label: 'Rampe', big: `${Math.round(b.grindM)} m`, sub: 'A pour sauter', hot: true };
    if (b.air && b.T > 0.25) { const f = Math.abs(b.p - b.p0), n = []; if (f > 2) n.push(b.p > b.p0 ? 'Salto arrière' : 'Salto avant'); if (Math.abs(b.w) > 2) n.push('360'); if (b.sup > 0.5) n.push('Superman'); if (b.bar > 0 || b.got.bar) n.push('Barspin'); return { label: 'En l’air', big: n.join(' + ') || `${(b.y - this.C.ground(b.s, b.lat)).toFixed(1).replace('.', ',')} m`, sub: this.straight(b, 0.95) ? 'Droit' : 'Redressez avant de toucher le sol', hot: true }; }
    if (b.flash && t < b.flash.until) return { label: b.flash.chain > 1 ? `Enchaînement ×${b.flash.chain}` : 'Réussi', big: b.flash.text, sub: `+${num(b.flash.pts)} points`, hot: true }; return null;
  }
  hud(p, players) {
    const b = p.b, rank = this.ranking(players).indexOf(p) + 1, t = Math.max(0, this.ctx.time()), n = this.notice(p), left = this.first != null && p.ft == null ? Math.max(0, Math.ceil(this.first + this.grace - t)) : null, at = (q) => clamp((q.b.s / this.end) * 100, 0, 100), hx = (c) => '#' + c.toString(16).padStart(6, '0');
    return `<div class="tower">${players.length > 1 ? `<div class="pos">${rank}<sup>${rank === 1 ? 'er' : 'e'}</sup></div>` : ''}<div class="info"><b>${num(b.pts)} points</b><span>${Math.round(b.v * 3.6)} km/h</span></div></div><div class="clock">${fmt(p.ft ?? t)}${left != null ? `<small>Fin de course dans ${left} s</small>` : ''}</div>` + (n ? `<div class="turbo">${n.label} : ${n.big}${n.sub ? `<small>${n.sub}</small>` : ''}</div>` : '') +
      `<div class="track"><div class="line"></div><div class="flag"></div>${players.filter((q) => q.b).map((q) => `<i class="${q === p ? 'me' : ''}" style="--c:${hx(q.color)};left:${at(q)}%"></i>`).join('')}</div>`;
  }
  results(players) {
    const t = this.ctx.time(), men = players.filter((p) => !p.bot), done = men.every((p) => p.ft != null); if (!done && !(this.first != null && t > this.first + this.grace)) return null; if (done && men.length && t < Math.max(...men.map((p) => p.ft)) + 1.2) return null;
    if (this.ctx.variant === 'style') return { title: 'Concours de figures', rows: this.ranking(players).map((p) => ({ id: p.id, name: p.name + (p.bot ? ' (ordi)' : ''), color: p.color, value: `${num(p.b.pts)} points` })) };
    return { title: 'Classement', rows: this.ranking(players).map((p) => ({ id: p.id, name: p.name + (p.bot ? ' (ordi)' : ''), color: p.color, value: p.ft != null ? `${fmt(final(p))} (${num(p.b.pts)} pts)` : `${Math.round((p.b.s / this.end) * 100)} %` })) };
  }
  scoreOf(p) { return this.ctx.variant === 'style' ? { score: p.b.pts, unit: 'points de figures', worth: 0.004 } : {}; }
  outcome(p) { const R = this.ranking(this.all || [p]); return { finished: p.ft != null, place: R.indexOf(p) + 1, of: R.length, st: { style: Math.round(p.b.pts / 4) }, clean: p.b.falls === 0 && p.ft != null, big: p.b.best }; }
}
