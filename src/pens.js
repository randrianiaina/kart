// Penalty shoot-out, played on the football pitch: five kicks each, then sudden death.
// The host runs it; the others receive the same few values with the rest of the match.
import { THREE, followSun } from './gfx.js';
import { makeCrowd, humansReady } from './human.js';
import { blend } from './variants.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), BAR = 2.3, G = 9.8;
const KEEP = { easy: { guess: 0.3, late: 0.16, err: 0.55 }, normal: { guess: 0.48, late: 0.1, err: 0.38 }, hard: { guess: 0.66, late: 0.04, err: 0.22 } };

export function startPens(m) {
  const d = clamp(m.F.box * 1.2, 6.6, 11); m.pens = { log: [[], []], st: 'rest', t: 0.2, team: 1, aim: 0, charge: 0, dive: null, spot: m.F.L - d, last: '' }; m.phase = 'pens'; m.halt = 0;
  const c = (m.cursor = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 10, 36).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc93c }))); c.visible = false; c.userData.noCast = true; m.scene.add(c); m.keepLevel = blend(KEEP, m.ctx.level ?? 1); if (!m.court) stand(m); line(m); next(m);
}
// behind the goal: boards and a stand full of people
function stand(m) {
  const { L } = m.F, half = 15, conc = new THREE.MeshStandardMaterial({ color: 0xb8b2a6, roughness: 0.9 }), seats = [], C = [0x14213d, 0xe0483a, 0x2e9e6a, 0x1d6f97];
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, 7.3), new THREE.MeshStandardMaterial({ color: C[i], roughness: 0.6 })); b.position.set(L + 3.1, 0.48, (i - 1.5) * 7.5); m.scene.add(b); }
  for (let k = 0; k < 6; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7 * (k + 1), half * 2), conc); s.position.set(L + 5 + k * 1.1, 0.35 * (k + 1), 0); s.receiveShadow = true; m.scene.add(s); for (let z = -half + 0.6; z < half; z += 0.74) if (m.r() < 0.88) seats.push([L + 5 + k * 1.1, 0.7 * (k + 1), z + (m.r() - 0.5) * 0.25, -Math.PI / 2]); }
  if (humansReady()) { m.fans2 = makeCrowd(m.ctx.renderer, seats, m.r); m.scene.add(m.fans2); }
}
// everybody waits at the half-way line except the kicker and the goalkeeper
function line(m) { for (const t of [0, 1]) m.team(t).forEach((q, i) => { q.x = -1.2 - (i % 2) * 0.9; q.z = (t ? 1 : -1) * (1.6 + i * 1.05); q.vx = q.vz = 0; q.yaw = 0; q.turn = undefined; q.human = null; q.dive = q.down = q.lunge = 0; }); }
const who = (m, t, n) => { const H = m.humans.filter((h) => h.team === t); return H.length ? H[n % H.length] : null; };
function next(m) {
  const P = m.pens, b = m.ball; line(m); P.team = 1 - P.team; const n = P.log[P.team].length, L = m.F.L;
  const k = m.team(P.team)[1 + ((m.n - 2 - (n % (m.n - 1)) + (m.n - 1)) % (m.n - 1))], g = m.team(1 - P.team)[0]; P.k = m.men.indexOf(k); P.g = m.men.indexOf(g);
  for (const h of m.humans) h.man = null; const hk = who(m, P.team, n), hg = who(m, 1 - P.team, n); if (hk) { hk.man = k; k.human = hk; hk.f.charge = 0; } if (hg) { hg.man = g; g.human = hg; }
  k.x = P.spot - 2.1; k.z = 0.7; k.yaw = 0; g.x = L - 0.25; g.z = 0; g.yaw = Math.PI; g.turn = 1; Object.assign(b, { x: P.spot, y: 0.17, z: 0, vx: 0, vy: 0, vz: 0, owner: null });
  P.st = 'aim'; P.t = 0; P.aim = 0; P.charge = 0; P.dive = null; P.wait = 1.4 + Math.random() * 1.1; for (const h of [hk, hg]) if (h) h.f.prev = { a: true, b: true, c: true };
}

export function tickPens(m, dt) {
  const P = m.pens, b = m.ball, k = m.men[P.k], g = m.men[P.g], { L, goal } = m.F, hk = k.human, hg = g.human, press = (h, q) => h.inp && h.inp[q] && !h.f.prev[q]; P.t += dt; k.kick = Math.max(0, k.kick - dt);
  if (P.st === 'aim') {
    if (hk) {
      const i = hk.inp || {}, held = i.c || i.a; P.aim = clamp(P.aim + (i.x || 0) * goal * 1.5 * dt, -goal - 0.2, goal + 0.2); if (held && !hk.f.prev.lock) P.charge = Math.min(1, P.charge + dt / 0.95);
      hk.f.prev.lock = held && P.charge === 0; hk.f.charge = P.charge; if ((!held && P.charge > 0.04) || P.t > 9) { P.charge = Math.max(0.25, P.charge); shoot(m, P.aim, P.charge, 0.1 + 0.3 * P.charge ** 2); }
    } else if (P.t > P.wait) {
      // the computer looks where the goalkeeper goes
      const early = P.dive && Math.random() < 0.75, side = early ? -P.dive.side || 1 : Math.random() < 0.5 ? -1 : 1, V = m.keepLevel; shoot(m, side * goal * (0.5 + Math.random() * 0.42), 0.35 + Math.random() * 0.5, V.err);
    }
  } else if (P.st === 'run') { // two steps, then the kick
    k.vx = 5.4; k.vz = -1.7; k.x += k.vx * dt; k.z += k.vz * dt; if (P.t > 0.36) { k.vx = k.vz = 0; k.kick = 0.3; Object.assign(b, P.shot); P.st = 'fly'; P.t = 0; m.ctx.sfx.kick(clamp(Math.hypot(b.vx, b.vz) / 25, 0.4, 1)); if (hk) m.ctx.rumble(hk, 0.4, 90); }
  } else if (P.st === 'fly' || (P.st === 'rest' && P.t < 2)) {
    const x0 = b.x; b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt; b.vy -= G * dt; if (b.y < 0.17) { b.y = 0.17; b.vy = b.vy < -1.4 ? -b.vy * 0.5 : 0; } if (P.st === 'rest') { const q = Math.exp(-dt * 1.6); b.vx *= q; b.vz *= q; if (P.last === 'But !' && b.x > L + 1.2) { b.x = L + 1.2; b.vx = 0; b.z = clamp(b.z, -goal + 0.2, goal - 0.2); } }
    if (P.st === 'fly' && x0 < L - 0.3 && b.x >= L - 0.3) judge(m); else if (P.st === 'fly' && (P.t > 2.4 || b.x < P.spot - 1)) end(m, 'Raté', false);
  }
  // the goalkeeper: small steps before the kick, then one dive
  if (P.st !== 'rest') {
    if (hg) { const i = hg.inp || {}; if (!P.dive) { if (P.st === 'aim') g.z = clamp(g.z + (i.x || 0) * 1.6 * dt, -goal * 0.35, goal * 0.35); if (['a', 'b', 'c'].some((q) => press(hg, q))) P.dive = { side: Math.abs(i.x || 0) > 0.3 ? Math.sign(i.x) : 0, t: 0 }; } }
    else if (P.st === 'fly' && !P.dive && P.t > m.keepLevel.late) { const z = P.shot.tz, ok = Math.random() < m.keepLevel.guess; P.dive = { side: Math.abs(z) < 0.45 && ok ? 0 : ok ? Math.sign(z) : Math.random() < 0.25 ? 0 : -Math.sign(z), t: 0 }; }
  }
  const D = P.dive; if (D) { D.t += dt; const to = D.side * goal * 0.6, q = Math.min(1, D.t / 0.42); if (D.z0 == null) D.z0 = g.z; g.z = D.z0 + (to - D.z0 * Math.abs(D.side)) * (1 - (1 - q) ** 2) * Math.abs(D.side); g.diveSide = D.side || 1; g.dive = D.side && D.t < 1.5 ? Math.max(0.05, 0.7 - D.t * 0.45) : 0; }
  if (P.st === 'rest' && P.t > 2.3) { if (settled(P.log)) { m.over = true; m.ctx.sfx.whistle(2); } else next(m); }
  for (const h of m.humans) { const i = h.inp || {}, l = h.f.prev.lock; h.f.prev = { a: i.a, b: i.b, c: i.c, lock: l && (i.a || i.c) }; }
}
function shoot(m, z, power, err) {
  const P = m.pens, L = m.F.L, tz = z + (Math.random() + Math.random() - 1) * err, y = 0.3 + power * 2.08 + (Math.random() - 0.5) * err * 0.5, v = 15 + 10 * power, dx = L - P.spot, t = Math.hypot(dx, tz) / v; P.shot = { vx: dx / t, vz: tz / t, vy: (Math.max(0.17, y) - 0.17) / t + (G / 2) * t, tz }; P.st = 'run'; P.t = 0;
}
function judge(m) {
  const P = m.pens, b = m.ball, g = m.men[P.g], { goal } = m.F, D = P.dive, az = Math.abs(b.z), diving = D && D.side, reach = diving ? 1.02 : 0.66, high = diving ? 1.95 : 2.05, off = diving ? (b.z - g.z) * D.side : Math.abs(b.z - g.z);
  if (az < goal + 0.1 && b.y < high && (diving ? off > -0.75 && off < reach : off < reach)) { b.vx *= -0.32; b.vz = (b.z >= g.z ? 1 : -1) * 4; b.vy = 2.5; if (g.human) m.ctx.rumble(g.human, 0.8, 250); m.ctx.sfx.block(); return end(m, 'Arrêté !', false); }
  if ((Math.abs(az - goal) < 0.15 && b.y < BAR + 0.1) || (az < goal && Math.abs(b.y - BAR) < 0.13)) { b.vx *= -0.5; b.vz *= -0.4; m.ctx.sfx.post(); return end(m, az < goal - 0.15 ? 'Sur la barre' : 'Poteau', false); }
  if (az < goal && b.y < BAR) return end(m, 'But !', true); end(m, b.y >= BAR ? 'Au-dessus' : 'À côté', false);
}
function end(m, text, ok) {
  const P = m.pens; P.log[P.team].push(ok ? 1 : 0); P.st = 'rest'; P.t = 0; P.last = text; m.score = P.log.map((l) => l.reduce((a, v) => a + v, 0)); m.call = { text, until: m.ctx.time() + 2 }; m.ctx.sfx.crowd(ok ? 0.9 : 0.5); const h = m.men[P.k].human; if (ok && h) h.goals++; for (const q of m.humans) m.ctx.rumble(q, 0.4, 160);
}
function settled([a, b]) { const s = (l) => l.reduce((x, v) => x + v, 0), A = s(a), B = s(b); if (a.length <= 5 && b.length <= 5) return A > B + 5 - b.length || B > A + 5 - a.length; return a.length === b.length && A !== B; }

const P0 = (m) => m.pens.last === 'But !' && m.pens.st === 'rest';
/* ---------- drawing ---------- */
export function pensCamera(m, cam, dt) {
  const P = m.pens, L = m.F.L, asp = innerWidth / innerHeight, s = cam.userData.p || (cam.userData.p = { z: 0 }); s.z += (clamp(m.ball.z, -2, 2) - s.z) * (1 - Math.exp(-dt * 3)); cam.fov = asp < 0.8 ? 62 : 40; cam.position.set(P.spot - 7.4, 2.7, s.z * 0.3 - 0.9); cam.lookAt(L, 1.15, s.z * 0.25); followSun(m.scene, L, 0, 0);
}
export function pensDraw(m, t) {
  if (m.fans2) { const u = m.fans2.userData.u; u.uT.value = t; u.uJoy.value += ((P0(m) ? 0.5 : 0.06) - u.uJoy.value) * 0.06; }
  const P = m.pens, k = m.men[P.k], h = k && k.human, own = h && h.local && P.st === 'aim' && !(m.versus && !m.ctx.online && m.humans.length > 1), c = m.cursor; c.visible = !!own; if (own) { c.position.set(m.F.L - 0.05, 0.3 + P.charge * 2.08, P.aim); c.scale.setScalar(1 + Math.sin(t * 8) * 0.08); c.material.color.setHex(P.charge > 0.93 ? 0xe0483a : 0xffc93c); }
}
export const pensDots = (m, t) => { const l = m.pens.log[t], n = Math.max(5, m.pens.log[0].length, m.pens.log[1].length); return Array.from({ length: Math.min(n, 8) }, (_, i) => { const v = l[n > 8 ? i + n - 8 : i]; return `<i class="${v == null ? '' : v ? 'ok' : 'no'}"></i>`; }).join(''); };
export function pensHint(m, p) {
  const P = m.pens; if (m.call && m.ctx.time() < m.call.until) return m.call.text; const key = { kb1: ['E', 'Espace'], kb2: ['/', 'Entrée'], touch: ['Tir', 'Passe'] }[m.ctx.device ? m.ctx.device(p) : 'pad'] || (m.ctx.ps && m.ctx.ps(p) ? ['□', '✕'] : ['X', 'A']), me = m.ctx.online ? p : null, k = m.men[P.k], g = m.men[P.g], mine = (q) => q && q.human && q.human.local && (!me || q.human === me); if (P.st !== 'aim' && P.st !== 'run') return '';
  const name = (q) => (m.humans.length > 1 ? `${q.human.name} : ` : ''); if (mine(k) && P.st === 'aim') return `${name(k)}${name(k) ? 'v' : 'V'}isez, tenez ${key[0]} pour la puissance, relâchez pour tirer`; if (mine(g)) return `${name(g)}${name(g) ? 'u' : 'U'}ne direction et ${key[1]} pour plonger`; return '';
}
export const pensPack = (m) => { const P = m.pens, q = (v) => Math.round(v * 100) / 100; return [P.log, P.st, P.k, P.g, q(P.aim), q(P.charge), P.spot, P.last]; };
export function pensPut(m, d) { const P = m.pens; [P.log, P.st, P.k, P.g, P.aim, P.charge, P.spot, P.last] = d; m.phase = 'pens'; m.men.forEach((q, i) => { q.turn = i === P.g ? 1 : undefined; }); }
