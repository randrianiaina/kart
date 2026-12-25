// Games that one device decides (football, brawl, tennis): the host plays every blow and every ball,
// sends the state of the game about thirty times a second, and the others draw it.
// - Host: records sounds, messages and vibrations so that the other devices replay them.
// - Others: send their controls, draw between the last two states, and move their own player at once.
const RATE = 33, HOLD = 0.075;
const round = (v) => Math.round(v * 100) / 100;

export class Host {
  constructor(game, conn) { this.game = game; this.conn = conn; this.fx = []; this.last = 0; }
  // the same context, whose effects also reach the other devices
  wrap(ctx, sfx) {
    const fx = this.fx, toast = ctx.toast, rumble = ctx.rumble;
    ctx.sfx = new Proxy(sfx, { get: (o, k) => (typeof o[k] !== 'function' || k === 'drive' || k === 'silence' ? o[k] : (...a) => { if (fx.length < 40) fx.push(['s', k, a.map((v) => (typeof v === 'number' ? round(v) : v))]); return o[k](...a); }) });
    ctx.toast = (...a) => { fx.push(['t', a]); toast(...a); };
    ctx.rumble = (p, s, ms) => { if (p && p.local) rumble(p, s, ms); else if (p) fx.push(['r', p.id, round(s), ms]); };
    ctx.share = (name, ...a) => fx.push(['m', name, a.map(round)]);
  }
  // controls received from another device: one set per step, so that a quick tap is never lost
  input(p, d) { if (!Array.isArray(d)) return; const n = (v) => Math.max(-1, Math.min(1, +v || 0)); (p.queue || (p.queue = [])).push({ x: n(d[0]), y: n(d[1]), a: !!(d[2] & 1), b: !!(d[2] & 2), c: !!(d[2] & 4), r: (d[2] >> 3) & 511, cx: n(d[4]), cy: n(d[5]) }); p.echo = +d[3] || 0; if (p.queue.length > 30) p.queue.splice(0, 20); }
  step(players) {
    for (const p of players) {
      if (p.local) continue; const q = p.queue; if (!p.inp) p.inp = { x: 0, y: 0 }; if (!q || !q.length) continue;
      p.inp = q.shift(); if (q.length > 5 && ['a', 'b', 'c', 'r'].every((k) => q[0][k] === p.inp[k])) p.inp = q.shift(); // catching up after a hitch
    }
  }
  send(t) {
    if (t - this.last < RATE) return; this.last = t; const g = this.game, e = {};
    for (const p of g.players) if (!p.local && p.echo) e[p.id] = p.echo;
    const s = g.mode.snap(); this.conn.broadcast({ t: 'w', k: round(g.clock * 10) / 10, c: s.c.map(round), d: s.d, e, fx: this.fx.splice(0) });
  }
}

export class Guest {
  constructor(game, conn, sfx, me) { this.game = game; this.conn = conn; this.sfx = sfx; this.me = me; this.buf = []; this.head = null; this.sent = ''; this.at = 0; this.rtt = 0.08; }
  // from the controls to the picture: the way there and back, plus the wait that keeps the motion smooth
  lag() { return Math.min(0.32, this.rtt + HOLD + 0.02); }
  receive(m) {
    if (!Array.isArray(m.c)) return; const B = this.buf; if (B.length && m.k < B[B.length - 1].k) B.length = 0;
    B.push({ k: m.k, c: m.c, d: m.d }); if (B.length > 40) B.shift();
    const e = m.e && m.e[this.me]; if (e) { const r = (performance.now() - e) / 1000; if (r > 0 && r < 2) this.rtt += (r - this.rtt) * 0.1; }
    const g = this.game, x = g.ctx;
    if (m.fx && m.fx.length) setTimeout(() => { for (const f of m.fx) { if (f[0] === 's') { if (typeof this.sfx[f[1]] === 'function') this.sfx[f[1]](...f[2]); } else if (f[0] === 't') x.toast(...f[1]); else if (f[0] === 'r') { const p = g.players.find((q) => q.id === f[1]); if (p && p.local) x.rumble(p, f[2], f[3]); } else if (f[0] === 'm' && g.mode.effect) g.mode.effect(f[1], f[2]); } }, HOLD * 1000);
  }
  // at once when a button changes, otherwise about thirty times a second
  controls(p, t) {
    const i = p.inp || {}, r2 = (v) => Math.round((v || 0) * 20) / 20, b = (i.a ? 1 : 0) | (i.b ? 2 : 0) | (i.c ? 4 : 0) | ((i.r || 0) << 3), dir = (v) => (Math.abs(v || 0) > 0.45 ? Math.sign(v) : 0), key = [b, Math.sign(r2(i.x)), Math.sign(r2(i.y)), dir(i.x), dir(i.y), dir(i.cx), dir(i.cy)].join('/');
    if (key === this.sent && t - this.at < RATE) return; this.sent = key; this.at = t; this.conn.send({ t: 's', id: p.id, d: [r2(i.x), r2(i.y), b, Math.round(performance.now()), r2(i.cx), r2(i.cy)] });
  }
  // moves the drawing time forward and puts the game in the state of that moment
  advance(dt) {
    const B = this.buf; if (!B.length) return null; const last = B[B.length - 1].k, want = last - HOLD;
    if (this.head == null || Math.abs(this.head - want) > 0.6) this.head = want; else this.head += dt * (1 + Math.max(-0.12, Math.min(0.12, (want - this.head) * 1.6)));
    this.head = Math.min(this.head, last);
    while (B.length > 2 && B[1].k <= this.head) B.shift();
    const a = B[0], b = B[1] || a, u = b.k > a.k ? Math.max(0, Math.min(1, (this.head - a.k) / (b.k - a.k))) : 1, M = this.game.mode, ang = M.angles, jump = M.jump || 3;
    const c = a.c.length === b.c.length ? a.c.map((v, i) => { let q = b.c[i] - v; if (ang && ang(i)) { q = Math.atan2(Math.sin(q), Math.cos(q)); return v + q * u; } return Math.abs(q) > jump && !(M.free && M.free(i)) ? v : v + q * u; }) : a.c;
    M.put(c, a.d, Math.max(0, this.head - a.k), dt); return this.head;
  }
}

// How far one's own player has already gone since the state being drawn: the controls of the last moments.
export class Lead {
  constructor() { this.h = []; this.now = 0; this.x = 0; this.z = 0; }
  clear() { this.h.length = 0; this.x = this.z = 0; }
  push(vx, vz, dt, lag) {
    this.now += dt; this.h.push([this.now, vx * dt, vz * dt]); while (this.h.length && this.h[0][0] < this.now - lag) this.h.shift();
    let x = 0, z = 0; for (const e of this.h) { x += e[1]; z += e[2]; } const a = Math.min(1, dt * 22); this.x += (x - this.x) * a; this.z += (z - this.z) * a;
  }
}
