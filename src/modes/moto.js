// Motorbike race on the city circuits, among the taxis. Holding the front wheel up (wheelie) fills
// the turbo; the bike falls back past the balance point. Built on the kart race.
import Kart from './kart.js';
import { THREE, enableShadows } from '../gfx.js';
import { compact } from '../batch.js';
import { BIKES, bikeId, makeMoto } from '../bikes.js';
import { makeVehicle } from '../vehicles.js';

const N = 900, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// angles in radians: where the bike balances, the good zone around it, where it falls over backwards
export const WHEELIE = { bal: 0.96, lo: 0.62, hi: 1.12, max: 1.38 };
const STUNT = 90;
const deg = (a) => Math.round((a * 180) / Math.PI);

export default class Moto extends Kart {
  static title = 'Moto'; static icon = '🏍';
  static goal = 'B lève la roue avant et remplit le turbo, X l’utilise. Trop haut, c’est la chute.';
  size = [2.1, 0.8]; half = 0.03; near = 4.7; keysId = 'moto'; flips = true;

  constructor(ctx) {
    super(ctx); for (const b of this.boxes) this.scene.remove(b.mesh); this.boxes = [];
    // the traffic follows the clock, so every device sees it in the same place
    const C = [0xe9dcc0, 0xd9a03a, 0xc9402f, 0x3f7f7a, 0xe9dcc0, 0x7d8a96], n = this.trial ? 0 : clamp(Math.round(this.len / 105), 4, 8); this.traffic = [];
    for (let i = 0; i < n; i++) {
      const id = ['taxi', 'taxibe', 'taxi', 'omby'][i % 4], mesh = makeVehicle(id, C[i % 6]), oncoming = i % 3 === 2; mesh.traverse((o) => { if (o.userData && o.userData.driver) o.visible = false; }); enableShadows(mesh); if (ctx.rich) compact(mesh); this.scene.add(mesh);
      this.traffic.push({ mesh, s0: (90 + ((i + 0.5) * (N - 120)) / n) % N, v: (oncoming ? -7.5 : 8.5 + (i % 2) * 2.5), lat: oncoming ? -5.4 : 5.2, x: 0, z: 0, s: 0, long: id === 'taxibe' ? 2.4 : 2.1 });
    }
    this.moveTraffic(0, 0);
  }
  // stunts: tricks that follow one another within four seconds multiply, a fall ends the chain
  style(p, label, pts) {
    if (this.variant !== 'stunt') return super.style(p, label, pts); const k = p.k, t = this.ctx.time(); if (this.ended || pts <= 0 || t >= STUNT) return; k.chain = t < (k.chainT || 0) ? Math.min(5, (k.chain || 1) + 1) : 1; k.chainT = t + 4; pts = Math.round((pts * k.chain) / 10) * 10;
    k.st.style = (k.st.style || 0) + pts; k.flash = { label: k.chain > 1 ? `${label}, enchaînement ×${k.chain}` : label, pts, until: t + 1.7 };
  }
  hostTick(dt, players) { if (this.variant !== 'stunt') return super.hostTick(dt, players); if (!this.ended && !this.ending && this.ctx.time() >= STUNT) { this.ending = true; this.ctx.emit({ k: 'end', id: null, t: STUNT }); } }
  knocked(ev) { if (this.variant !== 'stunt') return super.knocked(ev); this.ended = { t: ev.t }; this.ctx.sfx.finish(); }
  ranking(players) { return this.variant !== 'stunt' ? super.ranking(players) : players.filter((p) => p.k).slice().sort((a, b) => (b.k.st.style || 0) - (a.k.st.style || 0)); }
  progress(p, n) { return this.variant !== 'stunt' ? super.progress(p, n) : `${(p.k.st.style || 0).toLocaleString('fr-FR')} points`; }
  results(players) { if (this.variant !== 'stunt') return super.results(players); if (!this.ended) return null; return { title: 'Cascades', rows: this.ranking(players).map((p) => ({ id: p.id, name: p.name + (p.bot ? ' (ordi)' : ''), color: p.color, value: `${(p.k.st.style || 0).toLocaleString('fr-FR')} points` })) }; }
  scoreOf(p) { return this.variant === 'stunt' ? { score: p.k.st.style || 0, unit: 'points de cascade', worth: 0.012 } : {}; }
  machine(p) { const veh = bikeId(p.moto || (p.bot ? Object.keys(BIKES)[p.id.charCodeAt(1) % 3] : 'scrambler')); return { veh, V: BIKES[veh], mesh: makeMoto(veh, p.color, { face: p.face, tone: p.tone ?? undefined, sex: p.sex, skin: p.skin }) }; }
  spawn(p, i) { super.spawn(p, i); Object.assign(p.k, { wa: 0, wv: 0, wd: 0, turbo: 0, fall: 0, safe: 0, best: 0, leanA: 0 }); p.tag.position.y = 2.35; }

  moveTraffic(t, dt) {
    const step = this.len / N; for (const c of this.traffic) {
      const f = (((c.s0 + (c.v * Math.max(0, t)) / step) % N) + N) % N, i = Math.floor(f), a = f - i, P = this.P[i], Q = this.P[(i + 1) % N], n = this.Nn[i], T = this.T[i]; c.s = i; c.x = P.x + (Q.x - P.x) * a + n.x * c.lat; c.z = P.z + (Q.z - P.z) * a + n.z * c.lat;
      const yaw = Math.atan2(-T.z, T.x) + (c.v < 0 ? Math.PI : 0); c.mesh.position.set(c.x, this.Y[i] || 0, c.z); c.mesh.rotation.y = c.mesh.userData.at == null ? yaw : c.mesh.rotation.y + wrap(yaw - c.mesh.rotation.y) * Math.min(1, dt * 8 + 0.02); c.mesh.userData.at = 1; c.mesh.userData.spin(Math.abs(c.v) * t);
    }
  }

  local(p, inp, dt) {
    const k = p.k; this.moveTraffic(this.ctx.time(), 0); if (k.out != null) { k.speed = 0; k.wa = 0; return; }
    if (k.fall > 0) { // on the ground: the rider gets back on after a moment
      k.fall -= dt; k.speed *= Math.max(0, 1 - 2.4 * dt); k.vis *= 0.9; k.wa *= 1 - Math.min(1, dt * 5); k.boost = 0; k.drift = 0; this.move(p, dt); this.fly(p, dt);
      if (k.fall <= 0) { const T = this.T[k.s], P = this.P[k.s], n = this.Nn[k.s], l = clamp(k.lat, -5, 5); k.x = P.x + n.x * l; k.z = P.z + n.z * l; k.yaw = k.hv = Math.atan2(-T.z, T.x); k.speed = 6; k.safe = 2; k.wa = k.wv = 0; } return;
    }
    if (k.safe > 0) k.safe -= dt;
    let lever = false, lean = 0, gas = 0, use = false, i2 = inp;
    if (p.bot) { const b = this.wheelieBot(p, dt); lever = b.lever; lean = b.lean; gas = 1; use = k.turbo > 60 && Math.random() < 0.01; }
    else if (inp) {
      lever = !!(inp.pad ? inp.b0 : inp.b); lean = clamp((inp.y || 0), -1, 1); gas = inp.pad ? Math.max(inp.gas || 0, inp.a0 ? 1 : 0) : inp.a || inp.y < -0.4 ? 1 : 0; use = !!inp.c;
      const air = k.air > 0.02 && k.vy != null, up = k.wa > 0.08; i2 = { ...inp, c: false }; if (!air) { i2.b = i2.b0 = false; } if (up) { i2.a = i2.a0 = !!gas || i2.a; if (inp.pad) i2.gas = gas; i2.x = (inp.x || 0) * 0.55; if (!inp.pad) i2.y = 0; }
    }
    if (use && !k.used && k.turbo >= 20 && k.ft == null && this.ctx.running()) { k.boost = Math.max(k.boost, 0.5 + (k.turbo / 100) * 2.2); k.turbo = 0; this.ctx.rumble(p, 0.6, 220); if (!p.bot) this.ctx.sfx.boost(); } k.used = use;
    super.local(p, i2, dt); if (k.vy == null && !p.bot) k.airHeld = lever; if (k.ft != null || !this.ctx.running()) { k.wa = Math.max(0, k.wa - dt * 2); return; }
    this.wheelie(p, lever, lean, gas, dt); this.crash(p, dt);
  }

  // the bike turns around its rear wheel: weight pulls it down before the balance point and over it after
  wheelie(p, lever, lean, gas, dt) {
    const k = p.k, V = k.V; if (k.vy != null) { k.wv = 0; k.wa = Math.max(0, k.wa - dt * 0.6); return; }
    const can = k.speed > 5 && !(k.stall > 0), was = k.wa; if (k.wa <= 0 && !(lever && can)) { k.wv = 0; return; }
    const w = -5.6 * Math.sin(WHEELIE.bal - k.wa), pull = lever && can ? 7.2 * V.lift * (0.6 + 0.4 * gas) : -3.4, brake = !lever && lean > 0.4 && k.brk > 0.3 ? -9 : 0;
    k.wv += (w + pull + lean * 2.6 * (k.wa > 0.1 ? 1 : 0) + brake - k.wv * 2.3) * dt; k.wa += k.wv * dt; if (k.speed < 4) k.wv -= 5 * dt;
    if (k.wa <= 0) { // front wheel back on the road
      const hard = k.wv < -3; k.wa = k.wv = 0; if (was > 0.02 && k.wd > 6) { if (!p.bot) { this.ctx.sfx.stomp(); this.ctx.rumble(p, hard ? 0.7 : 0.3, 110); } k.best = Math.max(k.best, k.wd); this.style(p, `Roue arrière, ${Math.round(k.wd)} m`, k.wd * 3 + k.wz * 60); if (hard) k.speed *= 0.93; k.squash = 1; } k.wd = k.wz = 0; return;
    }
    if (k.wa > 0.16) { const good = k.wa > WHEELIE.lo && k.wa < WHEELIE.hi; k.wd = (k.wd || 0) + k.speed * dt; k.wz = (k.wz || 0) + (good ? dt : 0); k.turbo = Math.min(100, k.turbo + (good ? 24 : 9) * dt); if (good) k.speed += (V.top * 1.1 - k.speed) * Math.min(1, dt * 0.35); if (good && !p.bot && Math.random() < dt * 8) this.ctx.rumble(p, 0.08, 40); }
    if (k.wa > WHEELIE.max) { this.drop(p, 'Trop haut', 'Relâchez B avant la zone rouge.'); }
  }
  // computer riders lift the wheel on straight roads and hold it near the balance point
  wheelieBot(p, dt) {
    const show = this.variant === 'stunt', lv = this.ctx.level ?? 1, k = p.k, A = this.T[k.s], B = this.T[(k.s + (show ? 22 : 34)) % N], straight = A.x * B.x + A.z * B.z > 0.985; k.show = Math.max(0, (k.show || 0) - dt); if (straight && k.show <= 0 && k.wa <= 0 && k.speed > (show ? 13 : 18) && Math.random() < dt * (show ? 0.9 + lv * 1.3 : 0.4)) k.show = show ? 2 + lv * 1.6 + Math.random() * 2.4 : 1.4 + Math.random() * 2.4;
    const aim = 0.82; return { lever: k.show > 0 && straight && k.wa + k.wv * 0.32 < aim, lean: k.wa > 0.98 ? -1 : 0 };
  }
  drop(p, title, sub) { const k = p.k; if (k.fall > 0 || k.safe > 0) return; k.chainT = 0; k.fall = 1.7; k.side = Math.random() < 0.5 ? -1 : 1; k.wd = k.wz = 0; k.wv = 0; k.boost = 0; k.st.hits++; this.ctx.rumble(p, 1, 420); if (!p.bot) { this.ctx.sfx.hit(); this.ctx.toast(title, sub || '', 1800); } }

  // the cars of the street: a collision throws the rider off, a close pass is worth points
  crash(p, dt) {
    const k = p.k; if (k.air > 1.1) return; let close = false;
    for (const c of this.traffic) {
      const dx = c.x - k.x, dz = c.z - k.z; if (dx * dx + dz * dz > 60) continue; const T = this.T[c.s], lon = dx * T.x + dz * T.z, lat = Math.abs(-dx * T.z + dz * T.x), rel = Math.abs(k.speed - c.v);
      if (Math.abs(lon) < c.long + 0.5 && lat < 1.25) { if (k.safe > 0) return; if (rel < 6) { k.speed = Math.min(k.speed, Math.max(0, c.v) * 0.9); return; } this.drop(p, 'Collision', 'Doublez les taxis avec de la marge.'); return; }
      if (Math.abs(lon) < 1.6 && lat < 2.15 && rel > 9) close = c;
    }
    if (close && k.nearCar !== close) { k.nearCar = close; k.turbo = Math.min(100, k.turbo + 12); this.style(p, 'Frôlement', 120 + (k.wa > 0.2 ? 120 : 0)); if (!p.bot) this.ctx.sfx.swing(); } if (!close && k.nearCar && Math.hypot(k.nearCar.x - k.x, k.nearCar.z - k.z) > 14) k.nearCar = null;
  }

  notice(p) {
    const k = p.k, t = this.ctx.time(); if (t < 0) return { label: 'Départ', big: 'Prêt ?', sub: 'Accélérez au dernier feu rouge' }; if (k.ft != null) return null;
    if (k.fall > 0) return { label: 'Chute', big: 'Relevez la moto', sub: '', hot: true };
    if (k.wa > 0.16 && k.vy == null) { const good = k.wa > WHEELIE.lo && k.wa < WHEELIE.hi, high = k.wa >= WHEELIE.hi; return { label: 'Roue arrière', big: `${Math.round(k.wd || 0)} m`, sub: high ? 'Trop haut, relâchez B' : good ? 'Équilibre' : 'Montez encore', hot: true, warn: high }; }
    return super.notice(p);
  }
  // the angle of the bike, with the good zone in the middle, and the turbo it fills
  gauge(p) {
    const k = p.k, a = clamp(k.wa || 0, 0, 1.5708), pt = (x, r) => `${(50 - Math.cos(x) * r).toFixed(1)} ${(52 - Math.sin(x) * r).toFixed(1)}`, arc = (x, y, c, w = 7) => `<path d="M${pt(x, 40)}A40 40 0 0 1 ${pt(y, 40)}" fill="none" stroke="${c}" stroke-width="${w}"/>`, q = Math.round(k.turbo || 0), key = { kb1: 'E', kb2: '/' }[this.ctx.device ? this.ctx.device(p) : 'pad'] || 'X';
    return `<div class="wgauge${k.wa > WHEELIE.hi ? ' hot' : ''}"><svg viewBox="4 6 52 52" aria-hidden="true">${arc(0, WHEELIE.lo, 'rgba(255,255,255,.28)')}${arc(WHEELIE.lo, WHEELIE.hi, '#58d08f')}${arc(WHEELIE.hi, 1.5708, '#e0483a')}<path d="M50 52L${pt(a, 37)}" stroke="#fff6e4" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="52" r="4" fill="#fff6e4"/></svg><div><small>Roue arrière</small><b>${deg(a)}°</b><small>Turbo${q >= 20 ? `, ${key}` : ''}</small><div class="wbar${q >= 100 ? ' full' : ''}"><i style="width:${q}%"></i></div></div></div>`;
  }

  pack(p) { const k = p.k, d = super.pack(p); d.push(+(k.wa || 0).toFixed(2), k.fall > 0 ? k.side : 0, k.trick ? +k.trick.toFixed(2) : 0, +(k.leanA || 0).toFixed(2), k.st.style || 0); return d; }
  remote(p, d) { super.remote(p, d); const k = p.k; k.wa1 = d[12] || 0; k.fallV = d[13] || 0; k.trick = d[14] || 0; k.lean1 = d[15] || 0; k.st.style = d[16] || 0; }

  frame(dt, t, players) {
    this.moveTraffic(this.ctx.time(), dt); super.frame(dt, t, players);
    for (const p of players) {
      const k = p.k; if (!k) continue; const u = p.mesh.userData, a = Math.min(1, dt * 9); if (!p.local) { k.wa += ((k.wa1 || 0) - k.wa) * Math.min(1, dt * 12); }
      // the bike leans into the turn; on the ground it lies on its side
      const down = p.local ? k.fall > 0 : !!k.fallV, side = p.local ? k.side || 1 : k.fallV || 1, want = p.local ? clamp(k.vis * clamp(k.speed / 26, 0, 1.15), -1, 1) * 0.72 * (k.wa > 0.1 ? 0.6 : 1) : k.lean1 || 0; k.leanA += ((down ? side * 1.42 : want) - k.leanA) * (down ? Math.min(1, dt * 7) : a);
      u.body.rotation.x = 0; u.body.rotation.z = 0; u.lift.rotation.z = k.wa; u.flip.rotation.x = k.leanA; const f = k.trick ? 1 - (1 - Math.min(1, k.trick)) ** 1.6 : 0; u.flip.rotation.z = f * Math.PI * 2; u.flip.position.set(0, 0.75 * Math.cos(k.leanA) + (down ? 0.16 : 0), 0.75 * Math.sin(k.leanA)); if (k.out != null) p.mesh.visible = false; else if (k.safe > 0) p.mesh.visible = Math.floor(t * 14) % 2 === 0; else p.mesh.visible = true;
      if (down) p.mesh.rotation.y += Math.sin(Math.min(1, (1.7 - Math.max(0, k.fall)) * 0.6) * Math.PI) * 0.9 * side;
      u.steer((p.local ? k.vis : 0) * 0.22); if (k.wa > 0.1 && p.local && this.fx && Math.random() < dt * 16) this.fx.puff(k.x - Math.cos(k.yaw) * 0.8, (this.Y[k.s] || 0) + 0.15, k.z + Math.sin(k.yaw) * 0.8, 0, 0, 0.45, 0xc9b9a6, 0.6, 0.3);
    }
  }
  camera(p, cam, dt) { super.camera(p, cam, dt); const k = p.k, l = clamp((k.leanA || 0), -0.7, 0.7); cam.position.y -= 0.35; cam.rotateZ(-l * 0.13); }
}
