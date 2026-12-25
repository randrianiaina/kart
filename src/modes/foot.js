// Football, 5, 7 or 11 a side, seen from the side line. Local players share one screen; every
// other footballer is driven by the computer. Simplified rules: no offside and no fouls.
import { THREE, MOBILE, makeTag, sceneWithSky, followSun, enableShadows, canvasTex, tex, makeCharacter, bakeCharacter, animateCharacter, makeHouse, makeLabel, rng, glow, RoundedBoxGeometry } from '../gfx.js';

import { humansReady, makeCrowd, SKINS } from '../human.js';
import { photo, wind } from '../nature.js';
import { buildCourt, CUT } from '../court.js';
import { Lead } from '../sync.js';
import { blend } from '../variants.js';
import { BTN, bits } from '../controls.js';
import { Net } from '../goalnet.js';
import { startPens, tickPens, pensCamera, pensDraw, pensDots, pensHint, pensPack, pensPut } from '../pens.js';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const hyp = Math.hypot;
export const SIZES = {
  3: { L: 15, W: 8.6, goal: 1.7, box: 3.6, name: 'À 3, murs actifs' },
  5: { L: 20, W: 12.5, goal: 2.3, box: 5, name: 'À 5' },
  7: { L: 26, W: 17, goal: 2.9, box: 7, name: 'À 7' },
  11: { L: 36, W: 24, goal: 3.66, box: 11, name: 'À 11' },
};
// positions of a side attacking towards +x, as fractions of the half pitch; the goalkeeper first
const SHAPE = {
  3: [[-0.95, 0], [-0.42, -0.42], [0.2, 0.36]],
  5: [[-0.96, 0], [-0.55, 0], [-0.1, -0.55], [-0.1, 0.55], [0.4, 0]],
  7: [[-0.96, 0], [-0.58, -0.42], [-0.58, 0.42], [-0.08, -0.66], [-0.16, 0], [-0.08, 0.66], [0.42, 0]],
  11: [[-0.97, 0], [-0.6, -0.72], [-0.68, -0.25], [-0.68, 0.25], [-0.6, 0.72], [-0.12, -0.45], [-0.2, 0], [-0.12, 0.45], [0.4, -0.62], [0.48, 0], [0.4, 0.62]],
};
const LEVEL = { easy: { run: 0.88, tackle: 0.3, keeper: 2.3, react: 0.16, think: 0.5, aim: 0.95 }, normal: { run: 0.97, tackle: 0.48, keeper: 3.1, react: 0.07, think: 0.34, aim: 0.8 }, hard: { run: 1.04, tackle: 0.66, keeper: 4.1, react: 0.03, think: 0.22, aim: 0.65 } };
const BAR = 2.3;
const RUN = 6, SPRINT = 7.9;

export default class Foot {
  static title = 'Football'; static shared = true; static synced = true;
  static goal = 'Passe, profondeur, centre, tir, gestes : toutes les commandes sont dans le menu Pause.';

  constructor(ctx) {
    this.ctx = ctx; this.r = rng(ctx.seed);
    const o = ctx.opt || {};
    this.n = SHAPE[o.size] ? +o.size : 5; this.F = SIZES[this.n]; this.minutes = o.minutes || 3; this.court = this.n === 3;
    this.names = this.court ? ['Toamasina', 'Mahajanga'] : ['Zébus', 'Lémuriens'];
    this.where = this.court ? 'Toamasina, front de mer. 3 contre 3, murs actifs' : `Stade de Tana, ${this.n} contre ${this.n}`; this.versus = !!o.versus;
    this.level = blend(LEVEL, ctx.level ?? 1);
    this.scene = sceneWithSky(ctx.renderer, 0xc4dbea, 0.0022);
    this.scene.userData.moodId = this.court ? 'coast' : 'gold'; this.scene.userData.renderer = ctx.renderer;
    this.help = [0, 0]; this.rushOut = [0, 0]; this.men = []; this.score = [0, 0]; this.humans = []; this.goals = [];
    this.ball = { x: 0, y: 0.11, z: 0, vx: 0, vy: 0, vz: 0, owner: null, free: 0, last: 0, lastMan: null };
    this.halt = 0; this.pausedFor = 0; this.phase = 'kick'; this.over = false; this.think = 0; this.tick = 0; this.golden = ctx.variant === 'golden'; this.shoot5 = ctx.variant === 'pens';
    this.build();
    enableShadows(this.scene);
  }

  /* ---------- stadium ---------- */
  build() {
    const { L, W, goal, box } = this.F, sc = this.scene, r = this.r;
    if (this.court) { this.fans = buildCourt(this.F, sc, goal, BAR); this.crowd = []; this.goalPosts(); this.makeBall(); return; }
    const grass = tex.grass(), lawn = grass.userData.photo; grass.repeat.set(lawn ? 150 : 40, lawn ? 150 : 40);
    const around = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95 })); around.position.y = -0.06; around.userData.noCast = true; sc.add(around);
    // the pitch: mown stripes and white lines, drawn to scale
    const M = 3, pw = 2 * (L + M), ph = 2 * (W + M), S = Math.min(2048 / pw, 40);
    const t = canvasTex(Math.round(pw * S), Math.round(ph * S), (g, w, h) => {
      const X = (x) => (x + L + M) * S, Z = (z) => (z + W + M) * S;
      const stripe = (2 * L) / 12;
      g.fillStyle = '#4b8a3b'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i += 2) { g.fillStyle = '#579a45'; g.fillRect(X(-L + i * stripe), 0, stripe * S, h); }
      for (let i = 0; i < 26000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(20,60,15,.16)' : 'rgba(190,220,120,.12)'; g.fillRect(r() * w, r() * h, 1.6, 3.4); }
      g.strokeStyle = '#f4f7f0'; g.lineWidth = 0.12 * S; g.fillStyle = '#f4f7f0';
      g.strokeRect(X(-L), Z(-W), 2 * L * S, 2 * W * S);
      g.beginPath(); g.moveTo(X(0), Z(-W)); g.lineTo(X(0), Z(W)); g.stroke();
      g.beginPath(); g.arc(X(0), Z(0), box * 0.55 * S, 0, 7); g.stroke(); g.beginPath(); g.arc(X(0), Z(0), 0.18 * S, 0, 7); g.fill();
      for (const sd of [-1, 1]) {
        const bw = box, bh = Math.min(W - 1, goal + box * 0.72);
        g.strokeRect(X(sd > 0 ? L - bw : -L), Z(-bh), bw * S, 2 * bh * S);
        g.strokeRect(X(sd > 0 ? L - bw * 0.36 : -L), Z(-goal - 1.4), bw * 0.36 * S, 2 * (goal + 1.4) * S);
        g.beginPath(); g.arc(X(sd * (L - bw * 0.68)), Z(0), 0.16 * S, 0, 7); g.fill();
        for (const z of [-1, 1]) { g.beginPath(); g.arc(X(sd * L), Z(z * W), 0.9 * S, sd > 0 ? (z > 0 ? Math.PI : Math.PI / 2) : (z > 0 ? -Math.PI / 2 : 0), (sd > 0 ? (z > 0 ? Math.PI : Math.PI / 2) : (z > 0 ? -Math.PI / 2 : 0)) + Math.PI / 2); g.stroke(); }
      }
    });
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, color: 0xb9c2ad, roughness: 0.95, userData: { bright: true } })); if (lawn) mown(pitch.material, grass.image, pw, ph); pitch.userData.noCast = true; sc.add(pitch);
    this.goalPosts();
    const white = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.3, metalness: 0.2 });
    // advertising boards on the far side and behind the goals
    const boardM = [0x14213d, 0xe0483a, 0x2e9e6a, 0x1d6f97].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
    const board = (x, z, rot, i) => { const b = new THREE.Mesh(new RoundedBoxGeometry(7.6, 0.95, 0.14, 2, 0.04), boardM[i % 4]); b.position.set(x, 0.48, z); b.rotation.y = rot; sc.add(b); if (i % 3 === 0) { const l = makeLabel('TANA RUSH', 3.4); l.position.set(x + Math.sin(rot) * 0.09, 0.5, z + Math.cos(rot) * 0.09); l.rotation.y = rot; sc.add(l); } };
    let bi = 0; for (let x = -L; x <= L; x += 8) board(x, -W - M + 0.4, 0, bi++);
    for (const sd of [-1, 1]) for (let z = -W; z <= W; z += 8) if (Math.abs(z) > goal + 4) board(sd * (L + M), z, -sd * Math.PI / 2, bi++);
    // stands with a crowd
    const steps = this.n === 11 ? 12 : this.n === 7 ? 8 : 5, conc = new THREE.MeshStandardMaterial({ color: 0xb8b2a6, roughness: 0.9 });
    const seats = [];
    for (let k = 0; k < steps; k++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(2 * L + 6, 0.7 * (k + 1), 1.1), conc); s.position.set(0, 0.35 * (k + 1), -W - M - 1.6 - k * 1.1); sc.add(s);
      for (let x = -L - 2; x < L + 2; x += 0.72) if (r() < 0.86) seats.push([x + (r() - 0.5) * 0.25, 0.7 * (k + 1), -W - M - 1.6 - k * 1.1]);
    }
    if (humansReady()) { this.fans = makeCrowd(this.ctx.renderer, seats, r); sc.add(this.fans); this.crowd = []; }
    else {
    const body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.24, 0.42, 4, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), seats.length);
    const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), seats.length);
    const m = new THREE.Matrix4(), c = new THREE.Color(), CL = [0xe0483a, 0xffc93c, 0x2f7df6, 0xf2f0ea, 0x2e9e6a, 0xf28c28, 0x26303a], SK = [0x8a5a3c, 0x6f452c, 0xa87148, 0xc08a5c];
    seats.forEach(([x, y, z], i) => { body.setMatrixAt(i, m.makeTranslation(x, y + 0.45, z)); body.setColorAt(i, c.setHex(CL[Math.floor(r() * 7)])); head.setMatrixAt(i, m.makeTranslation(x, y + 1.02, z)); head.setColorAt(i, c.setHex(SK[Math.floor(r() * 4)])); });
    body.userData.noCast = head.userData.noCast = true; sc.add(body, head); this.crowd = [body, head];
    }
    // the town behind the stand, climbing its hill
    const wall = tex.wall(9), WC = [0xa05c3d, 0xc9b48f, 0xd8cdb5, 0x8e4f37, 0xb9875c], RC = [0x6b2f25, 0x7a3a2c, 0x5d6366];
    for (let i = 0; i < 46; i++) { const row = i % 3, h = makeHouse(5 + r() * 4, 5 + r() * 6, 5 + r() * 4, WC[i % 5], RC[i % 3], wall); h.position.set((i / 46 - 0.5) * (2 * L + 130) + r() * 4, row * 5, -W - M - steps * 1.1 - 22 - row * 11); sc.add(h); }
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95 })); hill.scale.set(L + 95, 15, 42); hill.position.set(0, -4, -W - M - steps * 1.1 - 46); hill.userData.noCast = true; sc.add(hill);
    // floodlight masts
    for (const x of [-1, 1]) { const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 17, 12), white); mast.position.set(x * (L + 5), 8.5, -W - 5); sc.add(mast); const lamp = new THREE.Mesh(new RoundedBoxGeometry(3.4, 1.5, 0.3, 2, 0.08), glow(0xfff6d8, 1.1)); lamp.position.set(x * (L + 5), 17, -W - 4.8); sc.add(lamp); }
    this.makeBall();
  }

  // posts, bar and a net at both ends
  goalPosts() {
    const { L, goal } = this.F, sc = this.scene;
    const white = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.3, metalness: 0.2 });
    this.nets = {};
    for (const sd of [-1, 1]) {
      const G = new THREE.Group(), dp = 1.5;
      for (const z of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, BAR, 16), white); p.position.set(0, BAR / 2, z * goal); G.add(p); }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, goal * 2 + 0.14, 16).rotateX(Math.PI / 2), white); bar.position.y = BAR; G.add(bar);
      const thin = new THREE.CylinderGeometry(0.03, 0.03, 1, 8); for (const z of [-1, 1]) { const a = new THREE.Mesh(thin, white); a.scale.y = dp * 0.6; a.rotation.z = Math.PI / 2; a.position.set(sd * dp * 0.3, BAR, z * goal); G.add(a); const b = new THREE.Mesh(thin, white), h = hyp(BAR, dp * 0.4); b.scale.y = h; b.rotation.z = sd * Math.atan2(dp * 0.4, BAR); b.position.set(sd * dp * 0.8, BAR / 2, z * goal); G.add(b); }
      this.nets[sd] = new Net(sc, sd, L, goal, BAR, dp);
      G.position.x = sd * L; sc.add(G);
    }
  }
  makeBall() {
    const sc = this.scene;
    const bt = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#f7f7f4'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b2438'; for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) { g.beginPath(); g.arc((x + (y % 2) * 0.5) * w / 6 + 10, (y + 0.5) * h / 4, 9, 0, 7); g.fill(); } });
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.17, 28, 20), new THREE.MeshStandardMaterial({ map: bt, roughness: 0.45, userData: { bright: true } })); sc.add(this.ballMesh);
  }

  /* ---------- players ---------- */
  spawn(p, i) {
    p.team = this.versus ? i % 2 : 0; p.f = { charge: 0, stam: 1, hold: 0, tap: 0, feint: 0, prev: {}, idle: 0 }; p.goals = 0; this.humans.push(p);
    this.colors = this.colors || [p.color, p.color === 0xffc93c || p.color === 0xf28c28 ? 0x2f7df6 : 0xffc93c];
    if (p.team === 1 && p.color !== this.colors[0]) this.colors[1] = p.color;
  }
  remove(p) { this.humans = this.humans.filter((q) => q !== p); if (p.man) p.man.human = null; for (const o of [p.ring, p.tag, p.cone, ...(p.bar || [])]) if (o) this.scene.remove(o); }

  // all the footballers, once every local player has joined
  begin() {
    const real = humansReady(), light = this.n === 11 || MOBILE, trims = [0xffffff, 0x14213d], shorts = [0xf4f4f0, 0x14213d];
    const baked = real ? null : this.colors.map((c) => [bakeCharacter(c), bakeCharacter(new THREE.Color(c).lerp(new THREE.Color(0x101418), 0.55).getHex())]);
    for (let team = 0; team < 2; team++) SHAPE[this.n].forEach((s, i) => {
      const face = i > 0 && this.humans.find((h) => h.team === team && h.face && !h.f.faceUsed);
      if (face) face.f.faceUsed = true;
      const mesh = real ? makeCharacter(i ? this.colors[team] : [0x2a2f36, 0x3f9b57][team], { trousers: false, lod: light && !face, number: [1, 4, 8, 10, 9, 7, 11, 5, 6, 3, 2][i], gloves: !i, longSleeves: !i, shorts: i ? shorts[team] : 0x1b1e23, trim: i ? trims[team] : 0xffffff, sex: (i * 5 + team * 3) % 4 === 1 ? 'woman' : 'man', skin: SKINS[(i * 7 + team * 3) % 6], face: face && face.face, tone: face ? face.tone : undefined })
        : face ? makeCharacter(this.colors[team], { face: face.face, tone: face.tone }) : baked[team][i ? 0 : 1]();
      mesh.scale.setScalar(1.3); this.scene.add(mesh); enableShadows(mesh);
      this.men.push({ team, i, dir: team ? -1 : 1, base: s, keeper: i === 0, mesh, x: 0, z: 0, vx: 0, vz: 0, yaw: team ? Math.PI : 0, cool: 0, down: 0, lunge: 0, kick: 0, hold: 0, plan: 0, dive: 0, human: null, act: null });
    });
    this.humans.forEach((h, i) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 8, 40).rotateX(Math.PI / 2), glow(h.color, 1.5)); ring.position.y = 0.05; this.scene.add(ring); h.ring = ring;
      const flat = (c, o) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.17).translate(0.5, 0, 0).rotateX(-0.9), new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true, toneMapped: false })); q.renderOrder = o; q.visible = false; q.userData.noCast = true; this.scene.add(q); return q; }; h.bar = [flat(0x14213d, 8), flat(0xffc93c, 9)];
      h.cone = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.27, 3).rotateX(Math.PI), glow(h.color, 1.3)); h.cone.userData.noCast = true; this.scene.add(h.cone);
      const tag = makeTag(this.humans.length > 1 && !(this.ctx.online && h.local) ? h.name : 'Vous', h.color); this.scene.add(tag); h.tag = tag;
      const mates = this.team(h.team); this.control(h, mates[mates.length - 1 - (this.versus ? Math.floor(i / 2) : i) % (mates.length - 1)]);
    });
    this.scene.traverse((o) => { if (o.isMesh && o.parent && o.parent.userData && o.parent.userData.legL) o.frustumCulled = false; });
    this.kickoff(0, true); if (this.shoot5) startPens(this);
  }
  team(t) { return this.men.filter((m) => m.team === t); }
  control(h, man) { if (!man || man.human) return; if (h.man) h.man.human = null; h.man = man; man.human = h; h.f.charge = 0; }

  kickoff(team, now) {
    if (this.hist) this.hist.length = 0;
    const { L, W } = this.F, b = this.ball;
    for (const m of this.men) {
      m.x = Math.min(m.base[0] * 0.92, m.keeper ? -0.96 : -0.06) * L * m.dir; m.z = m.base[1] * W * 0.85; m.vx = m.vz = 0; m.yaw = m.team ? Math.PI : 0; m.down = m.lunge = m.hold = m.cool = m.dive = 0; m.act = null;
    }
    const c = this.team(team).slice(-1)[0], c2 = this.team(team).slice(-2)[0]; c.x = -0.5 * c.dir; c.z = 0; c2.x = -1.2 * c2.dir; c2.z = 3.2;
    Object.assign(b, { x: 0, y: 0.17, z: 0, vx: 0, vy: 0, vz: 0, owner: c, free: 0, last: team, lastMan: c });
    c.hold = 0.6; this.phase = 'play'; this.halt = now ? 0 : 0.9; this.safe = 1.2; this.kickTeam = team;
    const h = this.humans.find((q) => q.team === team); if (h) this.control(h, c);
  }

  local(p, inp) { p.inp = inp || { x: 0, y: 0 }; }

  /* ---------- one simulation step ---------- */
  hostTick(dt) {
    if (!this.ctx.running() || this.over) return;
    if (this.pens) { this.tick++; tickPens(this, dt); return; }
    this.tick++; if (this.phase === 'play' || this.halt > 4.7) this.keepFrame();
    const b = this.ball, { L, W, goal } = this.F;
    if (this.phase === 'goal' && this.halt < 3.5 && this.halt > 0.3 && this.humans.some((h) => h.inp && (h.inp.a || h.inp.c))) this.halt = 0.3; // skip the replay
    if (this.halt > 0) { this.halt -= dt; if (this.phase === 'goal') this.pausedFor += dt; // the clock stands still while a goal is celebrated
      if (this.halt <= 0 && this.phase === 'goal') { if (this.golden) { this.over = true; this.ctx.sfx.whistle(2); return; } this.kickoff(this.conceded); } if (this.phase === 'goal') this.moveBall(dt); return; }
    if (this.ctx.time() >= (this.golden ? 8 : this.minutes) * 60 + this.pausedFor && !b.owner?.hold) { this.over = true; this.ctx.sfx.whistle(2); return; }
    this.safe = Math.max(0, this.safe - dt); for (const t of [0, 1]) { this.help[t] = Math.max(0, this.help[t] - dt); this.rushOut[t] = Math.max(0, this.rushOut[t] - dt); }
    // which side has the ball, and who is closest to it on each side
    this.poss = b.owner ? b.owner.team : -1;
    const ahead = 0.35, px = b.x + b.vx * ahead, pz = b.z + b.vz * ahead;
    this.near = [0, 1].map((t) => this.team(t).filter((m) => !m.down).sort((a, c) => hyp(a.x - px, a.z - pz) - hyp(c.x - px, c.z - pz)));
    for (const h of this.humans) this.drive(h, dt);
    for (const m of this.men) { if (!m.human) this.brain(m, dt); this.step1(m, dt); }
    this.separate();
    this.moveBall(dt);
    this.claim();
    // goals and lines
    if (Math.abs(b.x) > L + 0.1) {
      const side = Math.sign(b.x);
      if (Math.abs(b.z) < goal && b.y < BAR && !b.owner) return this.goal(side > 0 ? 0 : 1);
      const def = side > 0 ? 1 : 0;
      if (b.last === def && !(b.owner && b.owner.keeper)) this.restart(1 - def, side * (L - 0.3), Math.sign(b.z || 1) * (W - 0.3), 'Corner');
      else this.restart(def, side * (L - this.F.box * 0.4), 0, 'Six mètres', true);
    } else if (Math.abs(b.z) > W + 0.1) this.restart(1 - b.last, clamp(b.x, -L + 1, L - 1), Math.sign(b.z) * (W - 0.1), 'Touche');
  }

  restart(team, x, z, label, keeper) {
    const b = this.ball, men = this.team(team), man = keeper ? men[0] : men.filter((m) => !m.keeper).sort((a, c) => hyp(a.x - x, a.z - z) - hyp(c.x - x, c.z - z))[0];
    man.x = x - man.dir * 0.4; man.z = z; man.vx = man.vz = 0; man.hold = 0.7; man.down = 0; man.yaw = Math.atan2(z > W0(this) ? 1 : z < -W0(this) ? -1 : 0, keeper ? man.dir : 0.001);
    Object.assign(b, { x, y: 0.17, z, vx: 0, vy: 0, vz: 0, owner: man, free: 0, last: team, lastMan: man });
    // opponents keep their distance
    for (const m of this.team(1 - team)) { const d = hyp(m.x - x, m.z - z); if (d < 4) { const a = d > 0.1 ? 4 / d : 0; m.x = x + (m.x - x) * a; m.z = z + (m.z - z) * a || -Math.sign(z) * 4; } }
    this.halt = 0.45; this.safe = 1.1; this.ctx.sfx.whistle(1); this.call = { text: label, until: this.ctx.time() + 1.6 };
    const h = this.humans.find((q) => q.team === team); if (h && !man.keeper) this.control(h, man);
  }

  goal(team) {
    this.score[team]++; const m = this.ball.lastMan, own = m && m.team !== team, h = m && !own && (m.human || (m.scoredFor || null));
    if (h) h.goals++;
    this.goals.push({ team, t: this.ctx.time() });
    this.phase = 'goal'; this.conceded = 1 - team; this.halt = this.hist && this.hist.length > 80 ? 5.4 : 2.8; this.curl = null; this.scorer = own ? null : m;
    this.ctx.sfx.whistle(1); this.ctx.sfx.crowd();
    this.ctx.toast(own ? 'But contre son camp' : 'But !', `${this.names[0]} ${this.score[0]}, ${this.names[1]} ${this.score[1]}`, 2400);
    for (const q of this.humans) this.ctx.rumble(q, 0.8, 350);
  }

  /* ---------- a human controls one footballer at a time (buttons: see controls.js) ---------- */
  // sprint: the right trigger, or the right shoulder button with the ball
  runs(h, mine) { const r = bits(h.inp || {}, BTN.S, BTN.R2, BTN.W); return !!(r & BTN.R2 || (mine && r & BTN.R1)); }
  // the trigger measures out the sprint; a key is a full sprint
  pace(h) { const g = (h.inp && h.inp.gas) || 0; return g > 0.05 && g < 0.95 ? 0.35 + 0.65 * g : 1; }
  drive(h, dt) {
    const f = h.f, inp = h.inp || {}, b = this.ball, r = bits(inp, BTN.S, BTN.R2, BTN.W), was = f.pr || 0, on = (k) => !!(r & k), press = (k) => !!(r & k && !(was & k)), release = (k) => !!(!(r & k) && was & k), now = this.ctx.time();
    // the ball goes to a team-mate: control follows
    if (b.owner && b.owner.team === h.team && !b.owner.keeper && b.owner !== h.man && !b.owner.human) this.control(h, b.owner);
    let m = h.man; const mine = b.owner === m, ix = inp.x || 0, iy = inp.y || 0, len = hyp(ix, iy), run = this.runs(h, mine);
    { const go = run && !f.tired && len > 0.2; f.stam = clamp(f.stam + (go ? -0.13 * this.pace(h) : 0.16) * dt, 0, 1); if (f.stam <= 0) f.tired = true; else if (f.stam > 0.25) f.tired = false; } // sprinting tires, jogging rests
    f.feint = Math.max(0, f.feint - dt);
    // the right stick counts once each time it is pushed
    const cl = hyp(inp.cx || 0, inp.cy || 0), flick = cl > 0.6 && !f.stick; if (cl > 0.6) f.stick = true; else if (cl < 0.4) f.stick = false;
    if (press(BTN.R2)) { if (mine && now - f.tap < 0.3 && f.feint <= 0 && f.stam > 0.15 && !m.down) this.feint(h, inp); f.tap = now; }
    if (m && !m.down && m.lunge <= 0) {
      const sp = (run && f.stam > 0.02 && !f.tired ? RUN + (SPRINT - RUN) * this.pace(h) : RUN) * (mine ? 0.93 : 1), n = Math.max(1, len);
      m.want = [(ix / n) * sp, (iy / n) * sp];
      if (mine) {
        if (flick && f.feint <= 0) this.gesture(h, inp.cx, inp.cy);
        if (press(BTN.W)) f.charge = 0.001; else if (on(BTN.W) && f.charge > 0) f.charge = Math.min(1, f.charge + dt / 0.75);
        if (on(BTN.L1) || on(BTN.R1)) { f.kind = on(BTN.L1) ? 'lob' : 'curl'; f.kindAt = now; } // still counts when both buttons are let go together
        if (f.charge > 0 && press(BTN.S)) this.fakeShot(h, ix, iy); // the shot is held back
        else if (f.charge > 0 && release(BTN.W)) {
          if (m.x * m.dir < -this.F.L * 0.42) this.clear(m, ix, iy); else this.shoot(m, f.charge, iy, now - (f.kindAt ?? -9) < 0.12 ? f.kind : '');
          f.charge = 0;
        } else if (f.charge > 0) { /* the shot is being prepared */ }
        else { // passes: a tap is guided, holding adds power; with the left shoulder button the through ball goes over the defence
          const k = press(BTN.S) ? BTN.S : press(BTN.N) ? BTN.N : press(BTN.E) ? BTN.E : 0; if (k) f.pass = { k, t: 0, up: on(BTN.L1) }; const q = f.pass;
          if (q) { q.t += dt; q.up ||= on(BTN.L1); if (!on(q.k) || q.t > 0.8) { f.pass = null; const pw = clamp((q.t - 0.1) / 0.6, 0, 1); if (q.k === BTN.E) this.high(m, ix, iy, h, pw); else this.pass(m, ix, iy, h, q.k === BTN.N, pw, q.up && q.k === BTN.N); } }
        }
      } else {
        f.charge = 0; f.pass = null;
        if (press(BTN.L1) || flick) { const pick = this.choose(h, flick ? inp : null); if (pick) { this.control(h, pick); f.pr = r; return; } }
        const o = b.owner && b.owner.team !== m.team ? b.owner : null, dx = b.x - m.x, dz = b.z - m.z, d = hyp(dx, dz) || 1;
        if (on(BTN.L2)) { // closing down: face the ball, small quick steps, ready to take it
          m.want = [(ix / n) * RUN * 0.74, (iy / n) * RUN * 0.74]; m.jockey = 0.12;
          if (o && !o.keeper && d < 1.25 && m.cool <= 0 && !this.safe) { m.cool = 0.5; if (Math.random() < 0.5) this.steal(m, o); }
        } else if (on(BTN.S) && !(b.owner && b.owner.team === m.team)) { // pressing: straight at the ball, a standing tackle in reach
          const t = clamp(d / 8, 0, 0.7), v = o || b, tx = b.x + v.vx * t - m.x, tz = b.z + v.vz * t - m.z, l = hyp(tx, tz) || 1, q = f.tired ? RUN : RUN * 1.16; m.want = [(tx / l) * q + ix * 1.2, (tz / l) * q + iy * 1.2];
          if (o && !o.keeper && d < 1.3 && m.cool <= 0 && !this.safe) { m.cool = 0.7; if (Math.random() < 0.58) this.steal(m, o); else this.ctx.sfx.kick(0.2); }
        }
        if (press(BTN.E)) this.lunge(m);
        if (press(BTN.W)) this.shoulder(m, ix, iy);
        if (on(BTN.R1)) this.help[h.team] = 0.15;
        if (on(BTN.N)) { f.rush = (f.rush || 0) + dt; if (f.rush > 0.12) this.rushOut[h.team] = 0.15; } else f.rush = 0;
      }
    } else { f.charge = 0; f.pass = null; }
    f.pr = r; f.prev = { a: inp.a, b: inp.b, c: inp.c };
  }
  // the next man: the closest to the ball, or the one the right stick points at
  choose(h, to) {
    const m = h.man, L = this.near[h.team].filter((q) => !q.keeper && !q.human && q !== m); if (!to || !m) return L[0];
    const l = hyp(to.cx, to.cy) || 1; let best = null, bs = 0.35; for (const q of L) { const dx = q.x - m.x, dz = q.z - m.z, d = hyp(dx, dz) || 1, s = (dx * to.cx + dz * to.cy) / d / l - d * 0.012; if (s > bs) { bs = s; best = q; } } return best;
  }
  // right stick with the ball: to the side, a hook; forwards, a turn on the ball; backwards, a drag back
  gesture(h, cx, cy) {
    const m = h.man, l = hyp(cx, cy) || 1, a = wrap(Math.atan2(-cy / l, cx / l) - m.yaw), f = h.f; if (f.stam < 0.08 || m.down) return;
    if (Math.abs(a) > 2.2) { f.feint = 0.9; f.stam -= 0.08; m.yaw = wrap(m.yaw + Math.PI); m.burst = 0.2; m.vx = Math.cos(m.yaw) * 6.5; m.vz = -Math.sin(m.yaw) * 6.5; this.safe = Math.max(this.safe, 0.3); this.ctx.sfx.swing(); this.trick(m, 'Râteau', 1.9, 0.55); return; }
    this.feint(h, { x: cx, y: cy }); if (Math.abs(a) < 0.7) m.spin = 0.42; this.trick(m, Math.abs(a) < 0.7 ? 'Roulette' : 'Crochet', 0, 0);
  }
  trick(m, text, reach, p) { this.call = { text, until: this.ctx.time() + 0.8 }; for (const o of this.men) if (reach && o.team !== m.team && !o.human && !o.keeper && hyp(o.x - m.x, o.z - m.z) < reach && Math.random() < p) { o.down = 0.35; o.cool = 0.9; } }
  // the leg goes back, the ball stays: opponents in front commit themselves
  fakeShot(h, ix, iy) {
    const m = h.man, f = h.f, len = hyp(ix, iy); f.charge = 0; m.kick = 0.3; m.cool = 0.2; this.safe = Math.max(this.safe, 0.4); if (len > 0.3) { m.yaw = Math.atan2(-iy / len, ix / len); m.burst = 0.18; m.vx = (ix / len) * 7.5; m.vz = (iy / len) * 7.5; }
    this.ctx.sfx.swing(); this.trick(m, 'Feinte de frappe', 3.4, 0.75); for (const o of this.men) if (o.keeper && o.team !== m.team && Math.abs(o.x - m.x) < 9 && Math.random() < 0.4) { o.dive = 0.5; o.diveSide = Math.random() < 0.5 ? 1 : -1; }
  }
  // far from danger: a long, high kick up the field
  clear(m, ix, iy) { this.kickBall(m, m.dir * 19, clamp(iy, -1, 1) * 9 + (Math.random() - 0.5) * 3, 8.6); this.curl = null; this.call = { text: 'Dégagement', until: this.ctx.time() + 0.8 }; }
  // shoulder to shoulder, or a clearance when the ball is loose and near
  shoulder(m, ix, iy) {
    const b = this.ball, d = hyp(b.x - m.x, b.z - m.z), o = b.owner; if (!o && d < 1.7 && b.y < 2.1) { b.last = m.team; this.clear(m, ix, iy); return; }
    if (m.cool > 0) return; m.cool = 0.75; const foe = o && o.team !== m.team ? o : this.closestFoe(m); if (!foe) return; const dx = foe.x - m.x, dz = foe.z - m.z, e = hyp(dx, dz) || 1; m.burst = 0.16; m.vx += (dx / e) * 3.5; m.vz += (dz / e) * 3.5; this.ctx.sfx.swing(); if (e > 1.45 || foe.keeper) return;
    foe.vx += (dx / e) * 5; foe.vz += (dz / e) * 5; foe.burst = 0.18; this.ctx.sfx.punch(0.25); if (m.human) this.ctx.rumble(m.human, 0.4, 90); if (foe.human) this.ctx.rumble(foe.human, 0.5, 120);
    // side by side the charge often frees the ball, from behind it rarely does
    if (foe === o && !this.safe) { const behind = Math.cos(wrap(Math.atan2(-dz, dx) - foe.yaw)) > 0.75; if (Math.random() < (behind ? 0.25 : 0.62)) { b.owner = null; b.last = m.team; b.lastMan = foe; b.free = 0.22; b.vx = foe.vx * 0.5 + (dx / e) * 3; b.vz = foe.vz * 0.5 + (dz / e) * 3; foe.cool = 0.6; } }
  }
  // a pass through the air: a cross into the box from the side, otherwise over the opponents' heads
  high(m, sx, sy, h, power = 0) {
    const b = this.ball; this.curl = null; const { L, W, box, goal } = this.F, len = hyp(sx, sy), ax = len > 0.3 ? sx / len : Math.cos(m.yaw), az = len > 0.3 ? sy / len : -Math.sin(m.yaw), wide = m.x * m.dir > L * 0.35 && Math.abs(m.z) > goal * 1.2; let best = null, bs = -1e9;
    for (const q of this.men) { if (q.team !== m.team || q === m || q.down || q.keeper) continue; const dx = q.x - m.x, dz = q.z - m.z, d = hyp(dx, dz); if (d < 4 || d > 44) continue; const cos = (dx * ax + dz * az) / d, into = wide ? 2 - Math.abs(q.z) / W * 2 + (q.x * m.dir) / L : 0, s = cos * (wide ? 1.4 : 3) + into - Math.abs(d - 12 - power * 16) * (0.02 + power * 0.03); if (cos > (wide ? -0.3 : 0.3) && s > bs) { bs = s; best = q; } }
    let tx = m.x + ax * (15 + power * 14), tz = m.z + az * (15 + power * 14); if (best) { const T = 0.9; tx = best.x + best.vx * T * 0.8; tz = best.z + best.vz * T * 0.8; } if (wide && best) { tx = m.dir * clamp(tx * m.dir, L - box, L - 2); tz = clamp(tz, -goal * 1.2, goal * 1.2); }
    tx = clamp(tx, -L + 1.5, L - 1.5); tz = clamp(tz, -W + 1, W - 1); const dx = tx - m.x, dz = tz - m.z, d = Math.max(2, hyp(dx, dz)), T = 0.62 + d * 0.027; this.kickBall(m, (dx / T) * 1.03, (dz / T) * 1.03, 4.9 * T);
    if (wide) { const a = m.dir * 5; b.vx += (a * T) / 2; this.curl = { h: null, t: T, bend: 0, bx: -a }; } // a cross swings away from the goalkeeper
    if (best) { best.chase = T + 0.9; if (h) this.control(h, best); } if (wide) this.call = { text: 'Centre', until: this.ctx.time() + 0.8 }; return true;
  }

  feint(h, inp) {
    const m = h.man, f = h.f, len = hyp(inp.x || 0, inp.y || 0), foe = this.closestFoe(m); let ax = len > 0.3 ? inp.x / len : Math.cos(m.yaw), az = len > 0.3 ? inp.y / len : -Math.sin(m.yaw);
    // straight at a defender: slip to the free side
    if (foe) { const dx = foe.x - m.x, dz = foe.z - m.z, d = hyp(dx, dz) || 1; if (d < 3 && (dx * ax + dz * az) / d > 0.55) { const s = ax * dz - az * dx > 0 ? -1 : 1, x = ax * 0.62 - az * s * 0.78; az = az * 0.62 + ax * s * 0.78; ax = x; } }
    f.feint = 1.3; f.stam = Math.max(0, f.stam - 0.16); m.burst = 0.24; m.vx = ax * 10.5; m.vz = az * 10.5; m.yaw = Math.atan2(-az, ax); this.safe = Math.max(this.safe, 0.34); this.ctx.sfx.swing(); this.ctx.rumble(h, 0.25, 70);
    for (const o of this.men) if (o.team !== m.team && !o.human && !o.keeper && hyp(o.x - m.x, o.z - m.z) < 2.6 && Math.random() < 1 - this.level.tackle * 0.8) { o.down = 0.4; o.cool = 1; }
  }

  lunge(m) {
    if (m.cool > 0 || m.down) return;
    const b = this.ball, d = Math.atan2(-(b.z - m.z), b.x - m.x);
    if (hyp(b.x - m.x, b.z - m.z) < 4) m.yaw = d;
    m.lunge = 0.36; m.cool = 1; m.vx = Math.cos(m.yaw) * 9.5; m.vz = -Math.sin(m.yaw) * 9.5;
  }

  /* ---------- the computer ---------- */
  brain(m, dt) {
    const b = this.ball, { L, W, goal, box } = this.F, lv = m.team === 0 && this.humans.some((h) => h.team === 0) ? LEVEL.normal : this.level;
    m.plan -= dt;
    if (m.keeper) return this.keep(m, lv);
    if (b.owner === m) {
      if (m.hold > 0) { m.hold -= dt; m.want = [0, 0]; if (m.hold <= 0) this.pass(m, 0, 0); return; }
      if (m.plan <= 0) {
        m.plan = lv.think * (0.7 + Math.random() * 0.8);
        const dx = L * m.dir - m.x, d = hyp(dx, m.z), foe = this.closestFoe(m), near = foe ? hyp(foe.x - m.x, foe.z - m.z) : 99;
        const range = Math.min(21, L * 0.66), angle = Math.abs(m.z) / Math.max(1, Math.abs(dx));
        if (d < range && angle < 1.25 && Math.random() < 0.4 + 0.6 * (1 - d / range)) return this.shoot(m, clamp(d / range, 0.35, 0.9), (Math.random() < 0.5 ? -1 : 1) * lv.aim);
        if ((near < 2.6 && Math.random() < 0.75) || Math.random() < 0.13) { if (this.pass(m, 0, 0)) return; }
        // run at the goal, bending away from the closest opponent
        let gx = m.dir, gz = clamp(-m.z / Math.max(4, Math.abs(dx)), -0.8, 0.8);
        if (foe && near < 5 && (foe.x - m.x) * m.dir > -0.5) gz += Math.sign(m.z - foe.z || Math.random() - 0.5) * (5 - near) * 0.28;
        if (Math.abs(m.z) > W - 2) gz = -Math.sign(m.z) * 0.5;
        const l = hyp(gx, gz); m.act = [gx / l, gz / l];
      }
      const sp = RUN * lv.run * 0.98; m.want = m.act ? [m.act[0] * sp, m.act[1] * sp] : [0, 0];
      return;
    }
    if (m.chase > 0) { m.chase -= dt; if (!b.owner) return this.goTo(m, b.x + b.vx * 0.4, b.z + b.vz * 0.4, SPRINT); m.chase = 0; }
    const rank = this.near[m.team].filter((q) => !q.keeper).indexOf(m), humanNear = this.humans.some((h) => h.team === m.team && h.man && this.near[m.team].filter((q) => !q.keeper).indexOf(h.man) < 1);
    const helped = this.help[m.team] > 0 && this.near[m.team].find((q) => !q.keeper && !q.human) === m, chase = this.poss !== m.team && (helped || (rank >= 0 && rank < (humanNear ? 1 : this.n === 11 ? 2 : 1)));
    if (chase) {
      const o = b.owner, d = hyp(b.x - m.x, b.z - m.z), lead = clamp(d / 8, 0, 0.9);
      // the second man covers the way to the goal
      const back = rank === 1 && o && !helped ? 3 : 0, tx = b.x + (o ? o.vx : b.vx) * lead - m.dir * back, tz = b.z + (o ? o.vz : b.vz) * lead * 0.8;
      this.goTo(m, tx, tz, (d > 5 || helped ? SPRINT : RUN * 1.04) * lv.run);
      if (o && o.team !== m.team && d < 1.35 && m.cool <= 0 && !this.safe && !o.keeper) {
        m.cool = 0.75 + Math.random() * 0.5;
        if (Math.random() < lv.tackle * (0.85 + (o.gap || 0) * 0.5)) this.steal(m, o); else m.down = 0.35;
      }
      return;
    }
    // keep the shape: slide with the ball, higher up when in possession
    const push = this.poss === m.team ? 0.17 : this.poss === -1 ? 0.04 : -0.1;
    let tx = (m.base[0] * 0.72 + push) * L * m.dir + b.x * 0.42, tz = m.base[1] * W * 0.86 + b.z * 0.26;
    if (this.poss === m.team) { const w = Math.sin(this.ctx.time() * 0.7 + m.i * 2.1); tx += w * 2.2; tz += Math.cos(this.ctx.time() * 0.6 + m.i * 1.7) * 2; }
    tx = clamp(tx, -L + 2, L - 2); tz = clamp(tz, -W + 1.5, W - 1.5);
    this.goTo(m, tx, tz, RUN * lv.run * (hyp(tx - m.x, tz - m.z) > 7 ? 1.2 : 0.9));
  }

  keep(m, lv) {
    const b = this.ball, { L, goal, box } = this.F, gx = -L * m.dir;
    if (b.owner === m) {
      m.want = [0, 0]; m.hold = m.hold > 0 ? m.hold : 0.9; m.hold -= 1 / 60;
      if (m.hold <= 0.02) { m.hold = 0; if (!this.pass(m, 0, 0)) this.kickBall(m, m.dir * 15, (Math.random() - 0.5) * 9, 7); }
      return;
    }
    if (this.rushOut[m.team] > 0 && !(b.vx * m.dir < -14) && (b.x - gx) * m.dir < L * 0.75 && this.poss !== m.team) { // called out by the player
      const o = b.owner, d = hyp(b.x - m.x, b.z - m.z); if (d < 1.15 && m.cool <= 0 && !this.safe) { m.cool = 0.6; if (o ? Math.random() < 0.7 : b.y < 2.1) { if (o) { o.down = 0.45; o.cool = 0.8; } b.owner = m; b.last = m.team; b.lastMan = m; m.hold = 0.9; this.safe = 1; this.ctx.sfx.crowd(0.4); return; } }
      return this.goTo(m, b.x + (o || b).vx * 0.2, b.z + (o || b).vz * 0.2, SPRINT);
    }
    // a shot on its way: go to where it will cross the line
    const coming = b.vx * m.dir < -4 && !b.owner; m.seen = coming ? (m.seen || 0) + 1 / 60 : 0; const toward = coming && m.seen > lv.react;
    let tz = clamp(b.z * 0.42, -goal + 0.4, goal - 0.4), out = clamp((1 - Math.abs(b.x - gx) / (L * 1.1)) * 1.2, 0.4, 1.4), sp = 4.4;
    if (toward) { const t = (gx - b.x) / b.vx, z = b.z + b.vz * t; if (t > 0 && t < 1.6 && Math.abs(z) < goal + 1.2) { tz = z; sp = lv.keeper; if (Math.abs(z - m.z) > 1 && t < 0.45 && m.dive <= 0) { m.dive = 0.7; m.diveSide = Math.sign(z - m.z); } } }
    // come out for a loose ball in the box
    if (!b.owner && hyp(b.vx, b.vz) < 7 && b.y < 1.2 && b.vy < 1 && Math.abs(b.x - gx) < box && Math.abs(b.z) < goal + box * 0.6 && this.near[1 - m.team][0] && hyp(this.near[1 - m.team][0].x - b.x, this.near[1 - m.team][0].z - b.z) > hyp(m.x - b.x, m.z - b.z)) return this.goTo(m, b.x, b.z, SPRINT);
    this.goTo(m, gx + m.dir * out, tz, sp);
  }

  goTo(m, x, z, sp) { const dx = x - m.x, dz = z - m.z, d = hyp(dx, dz); m.want = d < 0.12 ? [0, 0] : [(dx / d) * Math.min(sp, d * 5), (dz / d) * Math.min(sp, d * 5)]; }
  closestFoe(m) { let best = null, bd = 1e9; for (const o of this.men) if (o.team !== m.team && !o.down) { const d = hyp(o.x - m.x, o.z - m.z); if (d < bd) { bd = d; best = o; } } return best; }

  /* ---------- actions on the ball ---------- */
  kickBall(m, vx, vz, vy) {
    const b = this.ball; b.owner = null; b.free = 0.28; b.vx = vx; b.vz = vz; b.vy = vy; b.last = m.team; b.lastMan = m; m.kick = 0.3; m.hold = 0; m.scoredFor = m.human;
    if (hyp(vx, vz) > 1) m.yaw = Math.atan2(-vz, vx);
    this.ctx.sfx.kick(clamp(hyp(vx, vz) / 25, 0.3, 1));
  }
  shoot(m, power, aim, kind) {
    if (kind === 'lob') { // over a goalkeeper who has come out
      const { L } = this.F, dx = L * m.dir + 1.3 * m.dir - this.ball.x, dz = clamp(aim, -1, 1) * (this.F.goal - 0.6) - this.ball.z, d = Math.max(3, hyp(dx, dz)), T = 0.86 + d * 0.034 + (power - 0.4) * 0.25; this.kickBall(m, (dx / T) * 1.05, (dz / T) * 1.05, 4.9 * T + (0.35 - 0.17) / T); this.curl = null; if (m.human) this.ctx.rumble(m.human, 0.25, 70); return;
    }
    const { L, goal } = this.F, tx = L * m.dir, round = kind === 'curl', err = (round ? 0.3 : m.human ? 0.62 : 0.7) * (0.4 + power) * (Math.random() - 0.5) * 2;
    const tz = clamp(aim, -1, 1) * (goal - 0.35) + err, dx = tx - this.ball.x, dz = tz - this.ball.z, d = Math.max(1, hyp(dx, dz)), v = (16 + 14 * power) * (round ? 0.84 : 1);
    // enough lift to arrive under the bar at that speed
    const t = d / (v * 0.92), h = 0.3 + power * 1.75 + (power > 0.92 ? 0.8 : 0);
    this.kickBall(m, (dx / d) * v, (dz / d) * v, clamp((h - 0.17) / t + 4.9 * t, 0.5, 9));
    // for a moment after the shot, moving the stick away from the aim bends the ball
    this.curl = m.human ? { h: m.human, t: 0.75, y0: clamp(aim, -1, 1) } : null;
    // placed shot: starts wide of the target and bends back towards it
    if (round) { const side = Math.abs(aim) > 0.3 ? Math.sign(aim) : Math.sign(-m.z) || 1, a = side * 11, w = (a * t * t) / 2 / t; this.ball.vz += w; this.curl = { h: m.human, t, bend: -a }; }
    if (m.human) this.ctx.rumble(m.human, 0.4, 90);
  }
  pass(m, sx, sy, h, deep, power = 0, over) {
    this.curl = null;
    const len = hyp(sx, sy), ax = len > 0.3 ? sx / len : Math.cos(m.yaw), az = len > 0.3 ? sy / len : -Math.sin(m.yaw);
    let best = null, bs = -1e9;
    for (const q of this.men) {
      if (q.team !== m.team || q === m || q.down || (q.keeper && h)) continue;
      const dx = q.x - m.x, dz = q.z - m.z, d = hyp(dx, dz); if (d < 2.5 || d > 34) continue;
      const cos = (dx * ax + dz * az) / d;
      let s = h ? cos * 3 - d * 0.03 : (dx * m.dir) * 0.09 - d * 0.04 + Math.random() * 0.8;
      // a pass through an opponent is a bad idea, more so for the computer
      for (const o of this.men) if (o.team !== m.team) { const u = clamp(((o.x - m.x) * dx + (o.z - m.z) * dz) / (d * d), 0, 1), off = hyp(m.x + dx * u - o.x, m.z + dz * u - o.z); if (u > 0.05 && off < 1.6) s -= (1.6 - off) * (h ? 0.25 : 1.1); }
      if (h && cos < 0.35) s -= 3;
      if (s > bs) { bs = s; best = q; }
    }
    if (!best) { if (h) { this.kickBall(m, ax * 13, az * 13, 1); return true; } return false; }
    const d0 = hyp(best.x - m.x, best.z - m.z), T = 0.25 + d0 / 20, run = deep ? Math.min(7.5, 3 + d0 * 0.3) + power * 3.5 : 0, { L, W } = this.F, tx = clamp(best.x + best.vx * T * 0.8 + run * m.dir, -L + 2, L - 2), tz = clamp(best.z + best.vz * T * 0.8, -W + 1, W - 1), dx = tx - m.x, dz = tz - m.z, d = Math.max(1, hyp(dx, dz));
    const v = clamp(8 + d * 0.85, 10, 29) * (1 + power * 0.3);
    // over the defenders when one of them stands on the line
    const lob = over || (deep && this.men.some((o) => { if (o.team === m.team) return false; const u = clamp(((o.x - m.x) * dx + (o.z - m.z) * dz) / (d * d), 0, 1); return u > 0.12 && u < 0.85 && hyp(m.x + dx * u - o.x, m.z + dz * u - o.z) < 1.3; }));
    if (lob) { const T2 = 0.55 + d * 0.028; this.kickBall(m, dx / T2 * 0.94, dz / T2 * 0.94, 4.9 * T2 * 1.0); } else this.kickBall(m, (dx / d) * v, (dz / d) * v, d > 20 ? 5.5 : 0.6);
    if (deep) { best.chase = 1.4; if (h) this.control(h, best); }
    return true;
  }
  steal(m, o) {
    const b = this.ball; b.owner = m; b.last = m.team; b.lastMan = m; m.cool = 0.4; m.hold = 0; o.down = 0.45; o.cool = 0.8; this.safe = 0.35; this.ctx.sfx.kick(0.4);
    if (o.human) this.ctx.rumble(o.human, 0.5, 140); if (m.human) this.ctx.rumble(m.human, 0.3, 80);
  }

  /* ---------- movement ---------- */
  step1(m, dt) {
    m.cool = Math.max(0, m.cool - dt); m.kick = Math.max(0, m.kick - dt); m.down = Math.max(0, m.down - dt); m.dive = Math.max(0, m.dive - dt); m.spin = Math.max(0, (m.spin || 0) - dt);
    const { L, W } = this.F;
    if (m.lunge > 0) {
      m.lunge -= dt; const b = this.ball, d = hyp(b.x - m.x, b.z - m.z);
      if (d < 1.25 && b.y < 0.8 && !this.safe) { const o = b.owner; if (o && o.team !== m.team && !(o.keeper)) { this.steal(m, o); m.lunge = 0; } else if (!o) { b.owner = m; b.last = m.team; b.lastMan = m; m.lunge = 0; } }
      if (m.lunge <= 0 && this.ball.owner !== m) m.down = 0.5; // missed: a moment on the ground
    } else if (m.burst > 0) m.burst -= dt;
    else {
      const w = m.down > 0 ? [0, 0] : m.want || [0, 0], a = Math.min(1, dt * (m.down > 0 ? 5 : 9.5 - 3.2 * clamp((hyp(m.vx, m.vz) - RUN) / (SPRINT - RUN), 0, 1)));
      m.vx += (w[0] - m.vx) * a; m.vz += (w[1] - m.vz) * a;
      if (m.jockey > 0) { m.jockey -= dt; m.yaw += wrap(Math.atan2(-(this.ball.z - m.z), this.ball.x - m.x) - m.yaw) * Math.min(1, dt * 14); }
      else if (hyp(m.vx, m.vz) > 0.6) m.yaw += wrap(Math.atan2(-m.vz, m.vx) - m.yaw) * Math.min(1, dt * 12);
      else if (m.kick <= 0 && this.ball.owner !== m) m.yaw += wrap(Math.atan2(-(this.ball.z - m.z), this.ball.x - m.x) - m.yaw) * Math.min(1, dt * 5);
    }
    m.x = clamp(m.x + m.vx * dt, -L - 1.5, L + 1.5); m.z = clamp(m.z + m.vz * dt, -W - 1.5, W + 1.5);
    if (this.court) { m.x = clamp(m.x, -L + 0.4, L - 0.4); m.z = clamp(m.z, -W + 0.4, W - 0.4); const o = Math.abs(m.x) + Math.abs(m.z) - (L + W - CUT - 0.55); if (o > 0) { m.x -= Math.sign(m.x) * o / 2; m.z -= Math.sign(m.z) * o / 2; } }
  }
  separate() {
    const M = this.men;
    for (let i = 0; i < M.length; i++) for (let j = i + 1; j < M.length; j++) {
      const a = M[i], c = M[j], dx = c.x - a.x, dz = c.z - a.z, d = hyp(dx, dz);
      if (d < 0.75 && d > 1e-4) { const k = (0.75 - d) / 2 / d; a.x -= dx * k; a.z -= dz * k; c.x += dx * k; c.z += dz * k; }
    }
  }
  // the walls of the small court send the ball back
  bounce() {
    const b = this.ball, { L, W, goal } = this.F, R = 0.17, held = !!b.owner, keep = 0.74; let hit = 0;
    if (Math.abs(b.z) > W - R) { hit = Math.abs(b.vz); b.z = Math.sign(b.z) * (W - R); if (!held) b.vz *= -keep; }
    if (Math.abs(b.x) > L - R && (held || !(Math.abs(b.z) < goal && b.y < BAR))) { hit = Math.max(hit, Math.abs(b.vx)); b.x = Math.sign(b.x) * (L - R); if (!held) b.vx *= -keep; }
    const o = Math.abs(b.x) + Math.abs(b.z) - (L + W - CUT - R * 1.4);
    if (o > 0) { const sx = Math.sign(b.x), sz = Math.sign(b.z), v = (b.vx * sx + b.vz * sz) / 2; b.x -= sx * o / 2; b.z -= sz * o / 2; if (!held && v > 0) { b.vx -= sx * v * (1 + keep); b.vz -= sz * v * (1 + keep); hit = Math.max(hit, v); } }
    if (!held && hit > 3) this.ctx.sfx.kick(Math.min(0.5, hit * 0.03));
  }
  moveBall(dt) {
    const b = this.ball, { L, goal } = this.F;
    b.free = Math.max(0, b.free - dt);
    if (b.owner) { // dribbling: the ball runs just in front of the feet
      const o = b.owner, sp = hyp(o.vx, o.vz), u = (o.stepT = ((o.stepT || 0) + dt / (sp > RUN + 0.6 ? 0.62 : 0.44)) % 1), push = 4 * u * (1 - u) * clamp(sp / RUN, 0, 1) * (sp > RUN + 0.6 ? 0.85 : 0.34), reach = 0.46 + push; // short touches at a jog, longer ones at a sprint
      o.gap = push;
      const tx = o.x + Math.cos(o.yaw) * reach, tz = o.z - Math.sin(o.yaw) * reach, a = Math.min(1, dt * (16 - push * 6)), held = o.keeper && o.hold > 0;
      b.x += (tx - b.x) * a; b.z += (tz - b.z) * a; b.y += ((held ? 0.95 : 0.17) - b.y) * a; b.vx = o.vx; b.vz = o.vz; b.vy = 0; if (this.court) this.bounce(); return;
    }
    const px = b.x, q = this.curl; if (q) { q.t -= dt; const i = (q.h && q.h.inp) || {}; if (q.t <= 0) this.curl = null; else if (q.bend || q.bx) { b.vz += q.bend * dt; b.vx += (q.bx || 0) * dt; } else if (hyp(b.vx, b.vz) > 8) { b.vz += ((i.y || 0) - (q.y0 || 0)) * 13 * dt; b.vx += (i.x || 0) * 3 * dt; } }
    b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt; b.vy -= 9.8 * dt;
    if (b.y < 0.17) { b.y = 0.17; b.vy = b.vy < -1.4 ? -b.vy * 0.52 : 0; if (b.vy) { b.vx *= 0.86; b.vz *= 0.86; } }
    const k = Math.exp(-dt * (b.y < 0.2 ? 0.62 : 0.1)); b.vx *= k; b.vz *= k;
    // posts, bar and the inside of the net
    if (Math.abs(px) < L && Math.abs(b.x) >= L) {
      const z = Math.abs(b.z), post = Math.abs(z - goal) < 0.17 && b.y < BAR + 0.1, bar = z < goal && Math.abs(b.y - BAR) < 0.16;
      if (post || bar) { b.x = px; b.vx *= -0.55; if (post) b.vz += Math.sign(b.z) * (z > goal ? 3 : -3); this.ctx.sfx.post(); }
    }
    if (this.court && this.phase !== 'goal') this.bounce();
    if (this.phase === 'goal' && Math.abs(b.x) > L + 1.2) { b.x = Math.sign(b.x) * (L + 1.2); b.vx = 0; b.vz *= 0.5; }
    if (this.phase === 'goal' && Math.abs(b.z) > goal - 0.2 && Math.abs(b.x) > L) { b.z = Math.sign(b.z) * (goal - 0.2); b.vz = 0; }
  }
  // who picks up a loose ball
  claim() {
    const b = this.ball; if (b.owner) return;
    const v = hyp(b.vx, b.vz);
    // a defender in the way of a hard shot blocks it with the body
    if (v >= 17 && b.free <= 0.2 && b.y < 1.75) for (const m of this.near[1 - b.last]) { if (m.keeper || m.down > 0 || m.hitBall > this.tick) continue; const dx = b.x - m.x, dz = b.z - m.z, d = hyp(dx, dz); if (d > 0.42) continue; const nx = d > 0.05 ? dx / d : -b.vx / v, nz = d > 0.05 ? dz / d : -b.vz / v, vn = b.vx * nx + b.vz * nz; if (vn >= 0) continue; b.vx -= 1.5 * vn * nx; b.vz -= 1.5 * vn * nz; b.vx *= 0.62; b.vz *= 0.62; b.vy = 2 + Math.random() * 3.5; b.last = m.team; b.lastMan = m; b.free = 0.12; this.curl = null; m.hitBall = this.tick + 30; m.vx += -nx * 1.6; m.vz += -nz * 1.6; this.ctx.sfx.kick(0.7); this.ctx.sfx.crowd(0.35); return; }
    for (const m of [...this.near[0], ...this.near[1]].sort((p, q) => hyp(p.x - b.x, p.z - b.z) - hyp(q.x - b.x, q.z - b.z)).slice(0, 4)) {
      if (m.down > 0 || (b.free > 0 && (m === b.lastMan || (b.free > 0.14 && m.team === b.last)))) continue;
      const d = hyp(m.x - b.x, m.z - b.z);
      if (m.keeper) {
        const inBox = Math.abs(b.x + this.F.L * m.dir) < this.F.box + 1;
        if (d < (m.dive > 0 ? 1.28 : 0.78) && b.y < 2.15 && inBox) {
          if (v < 15 || Math.random() < 0.35) { b.owner = m; m.hold = 0.9; this.safe = 1; if (v > 12) this.ctx.sfx.crowd(0.5); }
          else { b.vx = m.dir * v * 0.35; b.vz = (b.z >= m.z ? 1 : -1) * v * 0.45; b.vy = 3; b.free = 0.25; this.ctx.sfx.kick(0.6); this.ctx.sfx.crowd(0.5); }
          b.last = m.team; b.lastMan = m; return;
        }
      } else if (d < (m.jockey > 0 ? 1.45 : 0.85) && b.y < (m.jockey > 0 ? 1.3 : 1.05) && (v < (m.jockey > 0 ? 23 : 19) || Math.random() < 0.12)) {
        b.owner = m; b.last = m.team; b.lastMan = m; m.plan = 0.12; m.hold = 0; return;
      }
    }
  }

  // the last seconds of play, kept to show the goal again in slow motion
  keepFrame() {
    const H = this.hist || (this.hist = []), b = this.ball, a = new Float32Array(3 + this.men.length * 8); a[0] = b.x; a[1] = b.y; a[2] = b.z;
    this.men.forEach((m, i) => a.set([m.x, m.z, m.vx, m.vz, m.yaw, m.kick, m.lunge, m.dive * (m.diveSide || 1)], 3 + i * 8)); H.push(a); if (H.length > 170) H.shift();
  }
  replayAt() { return this.phase === 'goal' && this.hist && this.hist.length > 80 && this.halt < 3.5 && this.halt > 0.3 && !this.over ? 1 - (this.halt - 0.3) / 3.2 : -1; }

  /* ---------- drawing ---------- */
  frame(dt, t) {
    const u = this.replayAt(); this.replay = u >= 0; if (!this.replay) { this.draw1(dt, t); return; }
    // the men and the ball take their recorded places while this image is drawn
    const H = this.hist, n = Math.min(H.length, 150), a = H[Math.min(H.length - 1, H.length - n + Math.floor(u * n))], b = this.ball, keep = this.men.map((m) => [m.x, m.z, m.vx, m.vz, m.yaw, m.kick, m.lunge, m.dive, m.diveSide, m.down]), kb = [b.x, b.y, b.z, b.owner];
    this.men.forEach((m, i) => { const o = 3 + i * 8; m.x = a[o]; m.z = a[o + 1]; m.vx = a[o + 2]; m.vz = a[o + 3]; m.yaw = a[o + 4]; m.kick = a[o + 5]; m.lunge = a[o + 6]; m.dive = Math.abs(a[o + 7]); m.diveSide = Math.sign(a[o + 7]) || 1; m.down = 0; });
    b.x = a[0]; b.y = a[1]; b.z = a[2]; b.owner = null; this.seen = { x: b.x, y: b.y, z: b.z }; this.draw1(dt * 0.78, t);
    this.men.forEach((m, i) => { [m.x, m.z, m.vx, m.vz, m.yaw, m.kick, m.lunge, m.dive, m.diveSide, m.down] = keep[i]; }); [b.x, b.y, b.z, b.owner] = kb;
  }
  draw1(dt, t) {
    const b = this.ball, party = this.phase === 'goal' && !this.replay; wind.value = t; for (const h of this.humans) { h.ring.visible = h.tag.visible = h.cone.visible = !this.replay && !!h.man && !this.pens; if (this.pens) h.ring.visible = h.tag.visible = !!h.man; const c = h.f.charge > 0.02 ? h.f.charge : h.f.pass ? clamp((h.f.pass.t - 0.1) / 0.6, 0, 1) : 0, on = h.cone.visible && c > 0.02; h.bar.forEach((q) => (q.visible = on)); if (on) { const [B, F] = h.bar, m = h.man; B.position.set(m.x - 0.75, 0.14, m.z + 0.72); B.scale.set(1.5, 1.4, 1); F.position.set(m.x - 0.72, 0.14, m.z + 0.72); F.scale.set(1.44 * c, 0.85, 1); F.material.color.set(c > 0.88 ? 0xe0483a : c > 0.55 ? 0xf28a2e : 0xffc93c); } } if (this.pens) pensDraw(this, t);
    for (const m of this.men) {
      const g = m.mesh, u = g.userData, sp = hyp(m.vx, m.vz), slide = m.lunge > 0 || (m.down > 0 && !m.keeper), dive = m.dive > 0;
      g.position.set(m.x, 0, m.z); g.rotation.set(0, m.yaw + turn(m), 0); g.rotation.order = 'YXZ';
      if (u.human) { this.person(m, g, u.human, sp, dt, t, slide, dive, party); continue; }
      animateCharacter(g, sp, true, t + m.i * 0.7);
      if (slide) { g.rotation.z = 1.05; g.position.y = 0.1; u.legR.rotation.z = 0.7; u.legL.rotation.z = 0.2; }
      else if (dive) { g.rotation.y = faces(m) ? Math.PI : 0; g.rotation.x = m.diveSide * (faces(m) ? -1 : 1) * 1.25; g.position.y = 0.35; u.armL.rotation.z = u.armR.rotation.z = 3; }
      else if (m.kick > 0) { u.legR.rotation.z = Math.sin((0.3 - m.kick) / 0.3 * Math.PI) * 1.5; u.armL.rotation.z = 0.8; }
      else if (m.keeper && b.owner === m) { u.armL.rotation.z = u.armR.rotation.z = 1.3; }
      if (party && m.team !== this.conceded && !this.over) { u.armL.rotation.z = u.armR.rotation.z = 2.9; g.position.y = Math.abs(Math.sin(t * 7 + m.i)) * 0.3; }
    }
    // the net gives way where the ball strikes it, replay included
    { const sd = Math.sign(b.x) || 1, deep = Math.abs(b.x) - this.F.L; if (deep < 0.1) this.netHit = false; else if (deep > 0.95 && Math.abs(b.z) < this.F.goal && !this.netHit) { this.netHit = true; this.nets[sd].push(b.x, b.y, b.z, clamp(hyp(this.ballV || 0, 4), 5, 17)); } if (deep < 0.1) this.ballV = hyp(b.vx, b.vz) * 0.6; if (dt > 0) { this.nets[1].step(dt); this.nets['-1'].step(dt); } }
    this.ballMesh.position.set(b.x, b.y, b.z); this.ballMesh.rotation.z -= b.vx * dt * 3; this.ballMesh.rotation.x += b.vz * dt * 3;
    for (const h of this.humans) if (h.man) { h.ring.position.set(h.man.x, 0.05, h.man.z); h.tag.position.set(h.man.x, 2.72, h.man.z); h.cone.position.set(h.man.x, 2.2 + Math.sin(t * 5) * 0.05, h.man.z); h.cone.rotation.y = t * 1.6; }
    if (this.fans) { const u = this.fans.userData.u; u.uT.value = t; u.uJoy.value += ((party ? 0.5 : 0.05) - u.uJoy.value) * Math.min(1, dt * 4); }
    if (party) for (const c of this.crowd) c.position.y = Math.abs(Math.sin(t * 8)) * 0.25; else for (const c of this.crowd) c.position.y *= 0.9;
  }
  // recorded running, with the football gestures added on top of it
  person(m, g, h, sp, dt, t, slide, dive, party) {
    const b = this.ball, happy = party && m.team !== this.conceded && !this.over; g.rotation.order = 'YXZ';
    const lean = g.userData.tilt || (g.userData.tilt = { z: 0, x: 0, y: 0 }), k = Math.min(1, dt * 14), side = dive ? m.diveSide * (faces(m) ? -1 : 1) * 1.3 : 0;
    lean.z += ((slide ? 1.12 : 0) - lean.z) * k; lean.x += (side - lean.x) * k; lean.y += ((slide ? 0.16 : dive ? 0.45 + Math.sin(Math.min(1, m.dive / 0.7) * Math.PI) * 0.5 : 0) - lean.y) * k;
    g.rotation.set(lean.x, dive ? (faces(m) ? Math.PI : 0) : m.yaw + turn(m), lean.z); g.position.y = lean.y;
    h.move(slide || dive ? 0 : sp, dt, 0.97); h.update(dt);
    if (slide) { h.point('thigh_r', -0.1, -1, 0.25); h.point('calf_r', -0.1, -1, 0.1); h.point('thigh_l', 0.35, -0.55, 0.8); h.point('calf_l', 0.1, -0.8, -0.6); h.point('upperarm_l', 0.8, -0.2, -0.6); h.point('upperarm_r', -0.8, -0.4, -0.4); return; }
    if (dive) { h.point('upperarm_l', 0.25, 1, 0.25); h.point('lowerarm_l', -0.05, 1, 0.2); h.point('upperarm_r', -0.25, 1, 0.25); h.point('lowerarm_r', 0.05, 1, 0.2); h.point('thigh_l', 0.2, -1, 0.1); h.point('calf_l', 0.1, -1, -0.5); return; }
    if (m.kick > 0) { // the striking leg swings from behind to high in front
      const q = 1 - m.kick / 0.3, e = 1 - (1 - q) * (1 - q), a = -0.75 + e * 2, w = Math.min(1, m.kick / 0.08), bend = 1.5 * (1 - e) * (1 - e);
      h.lean(-0.18 * w); h.point('thigh_r', 0.02, -Math.cos(a), Math.sin(a), w); h.point('calf_r', 0, -Math.cos(a - bend), Math.sin(a - bend), w); h.point('upperarm_l', 0.55, -0.35, 0.8, w); h.point('upperarm_r', -0.7, -0.4, -0.6, w); return;
    }
    if (m.keeper && b.owner === m) { h.point('upperarm_l', 0.3, -0.75, 0.55); h.point('lowerarm_l', -0.45, 0.25, 0.9); h.point('upperarm_r', -0.3, -0.75, 0.55); h.point('lowerarm_r', 0.45, 0.25, 0.9); }
    else if (m.keeper && sp < 1.5) { h.lean(0.25); h.point('upperarm_l', 0.65, -0.7, 0.4, 0.8); h.point('lowerarm_l', 0.35, 0.1, 0.9, 0.8); h.point('upperarm_r', -0.65, -0.7, 0.4, 0.8); h.point('lowerarm_r', -0.35, 0.1, 0.9, 0.8); }
    if (happy) { h.point('upperarm_l', 0.45, 1, 0.1); h.point('lowerarm_l', 0.25, 1, 0); h.point('upperarm_r', -0.45, 1, 0.1); h.point('lowerarm_r', -0.25, 1, 0); g.position.y = Math.abs(Math.sin(t * 6 + m.i)) * 0.28; }
  }
  camera(p, cam, dt) {
    if (this.pens) { pensCamera(this, cam, dt); return; }
    const b = this.ball, { L, W } = this.F, a = cam.userData.on ? 1 - Math.exp(-dt * 3) : 1, big = this.n === 11 ? 1.18 : this.n === 7 ? 1.05 : 0.92, sea = this.court ? 1 : 0;
    if (this.replay && this.seen) { // from behind the goal line, low, following the ball
      const s = this.seen, sd = Math.sign(this.ball.x) || 1, q = cam.userData.r || (cam.userData.r = { x: s.x, z: s.z }), e = 1 - Math.exp(-dt * 4); q.x += (s.x - q.x) * e; q.z += (s.z - q.z) * e; cam.userData.on = false; cam.fov = 38; cam.position.set(clamp(q.x - sd * 9, -L, L), 2.6, clamp(q.z * 0.4 + 7.5, -W + 1, W + 3)); cam.lookAt(q.x + sd * 2, 0.9 + s.y * 0.3, q.z); followSun(this.scene, q.x, 0, q.z); return;
    }
    cam.userData.r = null; cam.userData.on = true; cam.fov = 34;
    const fx = clamp(b.x + clamp(b.vx * 0.25, -3, 3), -L * 0.78, L * 0.78), fz = clamp(b.z, -W * 0.6, W * 0.7);
    const s = cam.userData.s || (cam.userData.s = { x: fx, z: fz }); s.x += (fx - s.x) * a; s.z += (fz - s.z) * a;
    if (sea) { cam.fov = 42; cam.position.set(s.x * 0.8 - 5.5, 7.4, s.z * 0.45 + 17.4); cam.lookAt(s.x * 0.86 + 0.6, 0.7, s.z * 0.5 - 1.6); }
    else { cam.position.set(s.x * 0.97, 10.6 * big, s.z * 0.78 + 20.5 * big); cam.lookAt(s.x, 0.9, s.z * 0.82 - 0.6); }
    followSun(this.scene, s.x, 0, s.z);
  }

  hud(p) {
    const hx = (c) => '#' + c.toString(16).padStart(6, '0'), [A, B] = this.colors, now = Math.max(0, this.ctx.time()), left = this.golden ? now - this.pausedFor : Math.max(0, this.minutes * 60 + this.pausedFor - now);
    if (this.pens) { const c = pensHint(this, p), k = this.men[this.pens.k], h = k && k.human && k.human.local ? k.human : null; return `<div class="fscore"><span style="--c:${hx(A)}">${this.names[0]}</span><b>${this.score[0]}<i></i>${this.score[1]}</b><span style="--c:${hx(B)}">${this.names[1]}</span></div><div class="pdots"><span>${pensDots(this, 0)}</span><span>${pensDots(this, 1)}</span></div>` + (c ? `<div class="goal pk">${c}</div>` : '') + (h && this.pens.charge > 0.02 && this.pens.st === 'aim' ? `<div class="fpow" style="bottom:64px;--c:${hx(h.color)}"><i style="width:${Math.round(this.pens.charge * 100)}%"></i></div>` : ''); }
    const { L, W } = this.F;
    if (!this.radar || this.tick % 5 === 0) this.radar = `<svg viewBox="${-L - 2} ${-W - 2} ${2 * L + 4} ${2 * W + 4}"><rect x="${-L}" y="${-W}" width="${2 * L}" height="${2 * W}" class="fl"/><path d="M0 ${-W}V${W}" class="fl"/>${this.men.map((m) => `<circle cx="${m.x.toFixed(1)}" cy="${m.z.toFixed(1)}" r="${(L * (m.human ? 0.048 : 0.034)).toFixed(2)}" fill="${hx(this.colors[m.team])}"${m.human ? ` stroke="#fff" stroke-width="${(L * 0.014).toFixed(2)}"` : ''}/>`).join('')}<circle cx="${this.ball.x.toFixed(1)}" cy="${this.ball.z.toFixed(1)}" r="${(L * 0.022).toFixed(2)}" fill="#fff"/></svg>`;
    const charging = this.humans.filter((h) => h.local && h.f.charge > 0.02);
    const call = this.replay ? '<div class="goal">Ralenti, A pour passer</div>' : this.call && this.ctx.time() < this.call.until ? `<div class="goal">${this.call.text}</div>` : '';
    return `<div class="fscore"><span style="--c:${hx(A)}">${this.names[0]}</span><b>${this.score[0]}<i></i>${this.score[1]}</b><span style="--c:${hx(B)}">${this.names[1]}</span><time>${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}</time></div>` +
      `<div class="fradar">${this.radar}</div>` + call +
      charging.map((h, i) => `<div class="fpow" style="bottom:${64 + i * 22}px;--c:${hx(h.color)}"><i style="width:${Math.round(h.f.charge * 100)}%"></i></div>`).join('');
  }

  skill(p) { const d = (this.score[p.team] - this.score[1 - p.team]); return d === 0 ? 0 : Math.max(-1, Math.min(1, d * 0.6)); }
  results(players) {
    if (!this.over) return null;
    const [a, b] = this.score, me = players.find((q) => q.local && !q.bot) || players[0], id = (t) => (me.team === t ? me.id : 'T' + t);
    const rows = [0, 1].map((t) => ({ id: id(t), name: this.names[t] + (this.versus ? '' : t ? ' (ordi)' : ''), color: this.colors[t], value: `${this.score[t]} but${this.score[t] > 1 ? 's' : ''}` }));
    if (b > a) rows.reverse();
    const title = a === b ? `Match nul, ${a} à ${b}` : this.versus && players.length > 1 ? `${this.names[a > b ? 0 : 1]} gagnent ${Math.max(a, b)} à ${Math.min(a, b)}` : `${(a > b) === (me.team === 0) ? 'Victoire' : 'Défaite'}, ${Math.max(a, b)} à ${Math.min(a, b)}`;
    return { title, rows };
  }
  // for the player's progress
  outcome(p) { const [a, b] = p.team ? [this.score[1], this.score[0]] : this.score; return { finished: this.over, place: a > b ? 1 : 2, of: 2, draw: a === b, goals: p.goals, size: this.n }; }
  event() {}
  pack() { return []; }
  remote() {}

  /* ---------- the same match on several devices (see sync.js) ---------- */
  snap() {
    const b = this.ball, q = (v) => Math.round((v || 0) * 100) / 100, c = [b.x, b.y, b.z, b.vx, b.vz], M = [];
    this.men.forEach((m, i) => { c.push(m.x, m.z, m.vx, m.vz, m.yaw); const h = m.human ? this.humans.indexOf(m.human) + 1 : 0; if (h || m.down || m.lunge > 0 || m.kick || m.dive || m.spin > 0) M.push([i, h, q(m.down), q(Math.max(0, m.lunge)), q(m.kick), q(m.dive * (m.diveSide || 1)), q(m.spin)]); });
    const call = this.call && this.ctx.time() < this.call.until ? this.call.text : 0;
    return { c, d: { M, s: this.score, o: b.owner ? this.men.indexOf(b.owner) : -1, h: this.humans.map((h) => [q(h.f.charge), q(h.f.stam), h.goals]), g: [this.phase === 'goal' ? 1 : 0, q(this.halt), q(this.pausedFor), this.over ? 1 : 0, this.conceded || 0], call, k: this.pens ? pensPack(this) : 0 } };
  }
  jump = 4;
  angles = (i) => i >= 5 && i % 5 === 4;
  free = (i) => i > 2 && i % 5 > 1;
  put(c, d, age, dt) {
    const b = this.ball; [b.x, b.y, b.z, b.vx, b.vz] = c; b.owner = d.o >= 0 ? this.men[d.o] : null; const was = this.phase; this.tick++;
    this.men.forEach((m, i) => { const o = 5 + i * 5; m.x = c[o]; m.z = c[o + 1]; m.vx = c[o + 2]; m.vz = c[o + 3]; m.yaw = c[o + 4]; m.human = null; m.down = m.lunge = m.kick = m.dive = m.spin = 0; });
    for (const [i, h, down, lunge, kick, dive, spin] of d.M) { const m = this.men[i], less = (v) => Math.max(0, v - age); m.down = less(down); m.lunge = less(lunge); m.kick = less(kick); m.dive = less(Math.abs(dive)); m.diveSide = Math.sign(dive) || 1; m.spin = less(spin || 0); if (h && this.humans[h - 1]) { m.human = this.humans[h - 1]; m.human.man = m; } }
    this.score = d.s; d.h.forEach((q, i) => { const h = this.humans[i]; if (h) { [h.f.charge, h.f.stam, h.goals] = q; } });
    this.phase = d.g[0] ? 'goal' : 'play'; this.halt = Math.max(0, d.g[1] - age); this.pausedFor = d.g[2] + (d.g[0] ? age : 0); this.over = !!d.g[3]; this.conceded = d.g[4]; this.call = d.call ? { text: d.call, until: 1e9 } : null;
    if (d.k && this.pens) { for (const h of this.humans) if (!this.men.some((m) => m.human === h)) h.man = null; pensPut(this, d.k); return; }
    if (was === 'goal' && this.phase === 'play' && this.hist) this.hist.length = 0;
    // the goal is shown again from this device's own recording, sixty pictures a second whatever the screen
    if (this.phase === 'play' || this.halt > 4.7) { this.rec = (this.rec || 0) + dt * 60; for (let k = 0; this.rec >= 1 && k < 5; k++) { this.rec--; this.keepFrame(); } }
    // one's own footballer answers at once, and takes the ball along
    for (const h of this.humans) if (h.local && h.man) {
      const m = h.man, L = h.lead || (h.lead = new Lead()); if (h.leadOf !== m) { L.clear(); h.leadOf = m; }
      const i = h.inp || {}, len = Math.max(1, hyp(i.x || 0, i.y || 0)), ok = this.ctx.running() && this.phase === 'play' && !this.halt && !m.down && !m.lunge, sp = ok ? (this.runs(h, b.owner === m) && h.f.stam > 0.03 ? SPRINT : RUN) * (b.owner === m ? 0.93 : 1) : 0, vx = ((i.x || 0) / len) * sp, vz = ((i.y || 0) / len) * sp;
      L.push(vx, vz, dt, this.ctx.lag()); m.x += L.x; m.z += L.z; if (b.owner === m) { b.x += L.x; b.z += L.z; }
      if (ok && hyp(vx, vz) > 1 && hyp(m.vx, m.vz) < 1.5) { m.vx = vx * 0.8; m.vz = vz * 0.8; }
    }
  }
}
// the drawn stripes and lines, over a photographed lawn with its relief
function mown(m, image, w, h) {
  const a = photo().grass, n = photo().grass_n;
  m.onBeforeCompile = (s) => {
    s.uniforms.uLawn = { value: a }; s.uniforms.uSize = { value: new THREE.Vector2(w / 2.6, h / 2.6) };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLawn; uniform vec2 uSize;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 g=texture2D(uLawn,vMapUv*uSize).rgb, g2=texture2D(uLawn,vMapUv*uSize*.137+.3).rgb; float l=dot(g,vec3(.3,.59,.11)), l2=dot(g2,vec3(.3,.59,.11)), white=smoothstep(.35,.6,min(diffuseColor.r,diffuseColor.b));
  vec3 turf=g*vec3(.86,1.02,.8)*(diffuseColor.g/.19)*(.72+l2*2.2)*.62; diffuseColor.rgb=mix(turf,diffuseColor.rgb*(.75+l*1.6),white); }`);
  };
  m.customProgramCacheKey = () => 'mown'; m.color.set(0xffffff); m.normalMap = n.clone(); m.normalMap.repeat.set(w / 2.6, h / 2.6); m.normalMap.needsUpdate = true; m.normalScale = new THREE.Vector2(0.55, 0.55);
}
const faces = (m) => m.turn ?? m.team; // which way a goalkeeper looks
const turn = (m) => (m.spin > 0 ? (1 - m.spin / 0.42) * Math.PI * 2 : 0); // a full turn on the ball
const W0 = (f) => f.F.W * 0.9;
