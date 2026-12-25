// Co-op adventure on an island near Tana: find the 12 fragments together, then open the temple.
// The host decides who picked what and runs the bugs; everyone else just sends requests.
import { waterMaterial, mirrorSurface } from '../light.js';
import { natureReady, plantTrees, islandGround, wind } from '../nature.js';
import { THREE, MOBILE, makeTag, sceneWithSky, followSun, enableShadows, tex, makeCharacter, animateCharacter, makeHouse, makeLabel, makeCrystal, makeBug, blobGeo, rng, glow, COLORS, RoundedBoxGeometry } from '../gfx.js';
import { newBody, stepBody } from '../char.js';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const BUMPS = [[0, -50, 14, 30], [62, 28, 8, 22], [-58, 34, 9, 24], [-44, -76, 7, 18], [72, -52, 7, 20], [20, 70, 3, 26]];
function H(x, z) {
  const r = Math.hypot(x, z);
  let h = 2.4; for (const [bx, bz, bh, bs] of BUMPS) h += bh * Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / (bs * bs));
  const f = Math.max(0, Math.min(1, (118 - r) / 22));
  return h * f - (1 - f) * 5;
}
const CAMP = [0, 74];
const TEMPLE = { x: 0, z: -50 };
const TIME_LIMIT = 15 * 60;

export default class Adventure {
  static title = 'Aventure en coopération'; static icon = '🗺';
  static goal = 'Suivez la boussole vers les 12 fragments. X donne un élan qui assomme les bestioles.';

  constructor(ctx) {
    this.ctx = ctx; this.r = rng(ctx.seed);
    this.scene = sceneWithSky(ctx.renderer, 0xbcd8ea, 0.006);
    this.solids = []; this.frags = []; this.bugs = []; this.won = null; this.enT = 0;
    this.rules = ctx.variant || 'coop'; this.counts = {}; this.build();
    enableShadows(this.scene);
  }

  // the depth of the sea comes from the shape of the island, so that the bed shows near the beaches
  seaMaterial() {
    const S = 160, d = new Uint8Array(S * S * 4); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = (j * S + i) * 4; d[k] = Math.max(0, Math.min(255, (0.4 - H((i / (S - 1) - 0.5) * 300, (j / (S - 1) - 0.5) * 300)) * 40)); d[k + 3] = 255; }
    const t = new THREE.DataTexture(d, S, S); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return waterMaterial({ key: 'isle', bed: 0xe0c795, deep: 0x0d4c5c, ripple: 1.1, clear: 0.7, uniforms: { uDep: { value: t } }, pars: 'uniform sampler2D uDep;', depth: 'mix(texture2D(uDep,clamp(w.xz/300.+.5,0.,1.)).r*6.4,7.,smoothstep(146.,150.,max(abs(w.x),abs(w.z))))' });
  }
  build() {
    const sc = this.scene, r = this.r;
    // terrain with sand, grass and red laterite
    const g = new THREE.PlaneGeometry(300, 300, 220, 220).rotateX(-Math.PI / 2), p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), h = H(x, z); p.setY(i, h);
      c.setHex(h < 1.3 ? 0xd9c48f : h > 10 ? 0x9b5a3c : 0x5d8a45); col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    const st = tex.stone(); st.repeat.set(60, 60);
    const land = new THREE.Mesh(g, natureReady() ? islandGround() : new THREE.MeshStandardMaterial({ vertexColors: true, map: st, roughness: 0.95 })); land.userData.noCast = true; sc.add(land);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), this.seaMaterial()); mirrorSurface(sc, sea, 0.4); sea.userData.noCast = true;
    sea.position.y = 0.4; sc.add(sea);
    const solid = (x, z, w, d, h, mat, y0) => {
      const y = y0 ?? Math.min(H(x - w / 2, z - d / 2), H(x + w / 2, z + d / 2), H(x, z)) - 0.3;
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.08), mat); m.position.set(x, y + h / 2, z); sc.add(m);
      const s = { x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2 }; this.solids.push(s); return s;
    };
    // village houses: some with flat roofs you can climb on (crates beside them)
    const wall = tex.wall(21), WALLC = [0xa05c3d, 0xc9b48f, 0xd8cdb5, 0x8e4f37, 0xb9875c, 0xe4d6a7], ROOF = [0x6b2f25, 0x7a3a2c, 0x5d6366];
    const crate = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.9 });
    this.roofs = [];
    const village = (cx, cz, n) => {
      for (let i = 0, k = 0; i < 60 && k < n; i++) {
        const x = cx + (r() - 0.5) * 46, z = cz + (r() - 0.5) * 40, w = 4 + r() * 3, d = 4 + r() * 3, h = 3 + r() * 2.2;
        if (this.solids.some((s) => x + w / 2 + 2 > s.x0 && x - w / 2 - 2 < s.x1 && z + d / 2 + 2 > s.z0 && z - d / 2 - 2 < s.z1)) continue;
        if (Math.hypot(x - CAMP[0], z - CAMP[1]) < 14 || H(x, z) < 1.6) continue;
        const y = Math.min(H(x - w / 2, z - d / 2), H(x + w / 2, z + d / 2), H(x - w / 2, z + d / 2), H(x + w / 2, z - d / 2)) - 0.3;
        const flat = k % 3 === 0;
        const house = makeHouse(w, h, d, WALLC[k % 6], ROOF[k % 3], wall, flat);
        house.position.set(x, y, z); sc.add(house);
        this.solids.push({ x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2 });
        if (flat) { solid(x + w / 2 + 0.9, z, 1.5, 1.5, Math.min(2, h - 1), crate, y); this.roofs.push([x, y + h + 1, z]); }
        k++;
      }
    };
    village(52, 16, 9); village(-48, 28, 9); village(30, 64, 5);
    // the temple on the hill: platform, columns, door that opens when all fragments are found
    const ty = H(TEMPLE.x, TEMPLE.z), stone = new THREE.MeshStandardMaterial({ color: 0xd6cfbd, map: tex.stone(), roughness: 0.85 });
    solid(TEMPLE.x, TEMPLE.z - 4, 22, 14, 1.2, stone, ty - 0.6);
    for (const sx of [-9, -5, 5, 9]) { const c2 = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 9, 24), stone); c2.position.set(TEMPLE.x + sx, ty + 5, TEMPLE.z + 2); sc.add(c2); this.solids.push({ x0: TEMPLE.x + sx - 0.8, x1: TEMPLE.x + sx + 0.8, y0: ty, y1: ty + 9.6, z0: TEMPLE.z + 1.2, z1: TEMPLE.z + 2.8 }); }
    solid(TEMPLE.x, TEMPLE.z - 6, 16, 8, 9, stone, ty + 0.6);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(13, 4, 4), new THREE.MeshStandardMaterial({ color: 0x7a3a2c, roughness: 0.8, flatShading: true })); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 0.75); roof.position.set(TEMPLE.x, ty + 11.6, TEMPLE.z - 2); sc.add(roof);
    this.door = new THREE.Mesh(new RoundedBoxGeometry(4, 6, 0.6, 2, 0.1), new THREE.MeshStandardMaterial({ color: 0x3a2a20, emissive: COLORS.sky, emissiveIntensity: 0.2, roughness: 0.6 }));
    this.door.position.set(TEMPLE.x, ty + 3.6, TEMPLE.z - 1.7); sc.add(this.door);
    this.doorSolid = { x0: TEMPLE.x - 2, x1: TEMPLE.x + 2, y0: ty, y1: ty + 6.6, z0: TEMPLE.z - 2.1, z1: TEMPLE.z - 1.3 }; this.solids.push(this.doorSolid);
    const sign = makeLabel('TEMPLE · 0/12', 8); sign.position.set(TEMPLE.x, ty + 10, TEMPLE.z + 3); sc.add(sign); this.sign = sign;
    // floating rock stairs to a high fragment
    const rock = new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.95 });
    const steps = []; { let y = H(-20, -10) + 1.2; for (let i = 0; i < 6; i++) { const x = -20 - i * 3.2, z = -10 - i * 2.6; y += 1.25; steps.push(solid(x, z, 2.6, 2.6, 0.7, rock, y - 0.7)); } }
    // trees and rocks
    const trees = [];
    for (let i = 0; i < 700 && trees.length < 170; i++) {
      const x = (r() - 0.5) * 220, z = (r() - 0.5) * 220, h = H(x, z);
      if (h < 1.6 || Math.hypot(x - TEMPLE.x, z - TEMPLE.z) < 16 || Math.hypot(x - CAMP[0], z - CAMP[1]) < 12) continue;
      if (this.solids.some((s) => x > s.x0 - 2 && x < s.x1 + 2 && z > s.z0 - 2 && z < s.z1 + 2)) continue;
      trees.push([x, h, z, 0.8 + r() * 0.7, r() < 0.3]);
      this.solids.push({ x0: x - 0.35, x1: x + 0.35, y0: h - 0.5, y1: h + 3, z0: z - 0.35, z1: z + 0.35 });
    }
    this.crowns = trees.map(([x, y, z, q]) => [x, y + 4.4 * q, z, (2.5 * q) ** 2]);
    if (natureReady()) sc.add(plantTrees(trees.map(([x, y, z, sz, jac]) => [x, y - 0.1, z, sz * 0.9, jac, !jac && r() < 0.15]), r, MOBILE));
    else {
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.3, 1, 12), new THREE.MeshStandardMaterial({ color: 0x4a3b30, roughness: 0.95 }), trees.length);
    const crown = new THREE.InstancedMesh(blobGeo(3, 0.4, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }), trees.length * 2);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    trees.forEach(([x, y, z, s, jac], i) => {
      m.compose(new THREE.Vector3(x, y + 1.2 * s, z), q, new THREE.Vector3(s, 2.4 * s, s)); trunk.setMatrixAt(i, m);
      for (let k = 0; k < 2; k++) { m.compose(new THREE.Vector3(x + (k - 0.5) * s, y + (2.8 + k * 0.5) * s, z), q, new THREE.Vector3(1.4 * s, 1.2 * s, 1.4 * s)); crown.setMatrixAt(i * 2 + k, m); crown.setColorAt(i * 2 + k, c.setHex(jac ? 0x8f7ad8 : 0x3d6b3a)); }
    });
    sc.add(trunk, crown);
    }
    // camp fire at the spawn
    const fire = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.5, 20), glow(0xff5a1f, 2.4)); fire.position.set(CAMP[0] + 7, H(CAMP[0] + 7, CAMP[1] - 3) + 0.8, CAMP[1] - 3); sc.add(fire); this.fire = fire; if (this.ctx.ultra) { fire.material = new THREE.MeshBasicMaterial({ color: 0xff6a1e, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }); const core = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 16), new THREE.MeshBasicMaterial({ color: 0xffc45a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })); core.position.y = -0.22; fire.add(core); }
    // 12 fragments: rooftops, hilltops, the rock stairs, the beach, behind the temple…
    const spots = [
      ...this.roofs.slice(0, 4),
      [steps[5].x0 + 1.3, steps[5].y1 + 1, steps[5].z0 + 1.3],
      [62, H(62, 28) + 1.2, 28], [-58, H(-58, 34) + 1.2, 34], [-44, H(-44, -76) + 1.2, -76], [72, H(72, -52) + 1.2, -52],
      [96, H(96, 20) + 1.2, 20], [-92, H(-92, -12) + 1.2, -12], [0, ty + 1.8, -66], [-6, H(-6, 100) + 1.2, 100], [40, H(40, -90) + 1.2, -90],
    ];
    for (let i = 0; i < 12; i++) {
      const [x, y, z] = spots[i % spots.length];
      const cr = makeCrystal(i % 2 ? COLORS.sky : COLORS.gold); cr.position.set(x, y, z); sc.add(cr);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 50, 8).translate(0, 25, 0), new THREE.MeshBasicMaterial({ color: i % 2 ? COLORS.sky : COLORS.gold, transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false }));
      beam.position.set(x, y, z); sc.add(beam);
      this.frags.push({ x, y, z, mesh: cr, beam, by: null });
    }
    // bugs (simulated by the host)
    for (let i = 0; i < 12; i++) {
      let x, z; do { x = (r() - 0.5) * 180; z = (r() - 0.5) * 180; } while (H(x, z) < 1.8 || Math.hypot(x - CAMP[0], z - CAMP[1]) < 25);
      const mesh = makeBug(); sc.add(mesh);
      this.bugs.push({ x, z, hx: x, hz: z, dx: 1, dz: 0, t: 0, face: 0, alive: true, mesh, sq: 0 });
    }
    // mangoes, out of the way
    this.mangoes = []; { const skin = new THREE.MeshStandardMaterial({ color: 0xf0962e, roughness: 0.45, emissive: 0x7a2f08, emissiveIntensity: 0.35 }), leaf = new THREE.MeshStandardMaterial({ color: 0x4f8a3a, roughness: 0.7, side: THREE.DoubleSide }); for (let i = 0; i < 400 && this.mangoes.length < 7; i++) { const x = (r() - 0.5) * 210, z = (r() - 0.5) * 210, y = H(x, z); if (y < 2 || Math.hypot(x - CAMP[0], z - CAMP[1]) < 18 || this.mangoes.some((g) => Math.hypot(g.x - x, g.z - z) < 28) || this.solids.some((s) => x > s.x0 - 1 && x < s.x1 + 1 && z > s.z0 - 1 && z < s.z1 + 1)) continue; const mesh = new THREE.Group(), f = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 16).scale(0.85, 1.15, 0.85), skin), l = new THREE.Mesh(new THREE.CircleGeometry(0.22, 10).scale(1, 0.4, 1), leaf); l.position.set(0.16, 0.44, 0); l.rotation.set(0.4, 0, 0.5); mesh.add(f, l); mesh.position.set(x, y + 0.75, z); sc.add(mesh); this.mangoes.push({ x, y, z, mesh, back: 0 }); } }
  }

  spawn(p, i) {
    p.b = newBody(CAMP[0] + (i % 3 - 1) * 2.5, H(...CAMP) + 0.2, CAMP[1] + Math.floor(i / 3) * 2.5); p.b.face = Math.PI / 2;
    p.camYaw = 0; p.hearts = 3; p.found = 0; p.dragT = 0;
    p.mesh = makeCharacter(p.color, { face: p.face, tone: p.tone ?? undefined, sex: p.sex, skin: p.skin }); this.scene.add(p.mesh); enableShadows(p.mesh);
    const tag = makeTag(p.name, p.color); tag.position.y = 1.85; p.mesh.add(tag); p.tag = tag;
  }
  remove(p) { if (p.mesh) this.scene.remove(p.mesh); }
  groundH = (x, z) => Math.max(H(x, z), -3);

  local(p, inp, dt) {
    if (!inp || this.won) return;
    const b = p.b;
    // camera: right stick / J-L turns it, otherwise it drifts behind the player when walking forward
    if (inp.cx) p.camYaw -= inp.cx * 2.4 * dt;
    else if (Math.hypot(inp.x, inp.y) > 0.2 && inp.y < 0.3) p.camYaw = lerpA(p.camYaw, Math.atan2(-Math.cos(b.face), Math.sin(b.face)), dt * 1.2);
    stepBody(b, inp, dt, this.solids, this.groundH, { yaw: p.camYaw, speed: 8, jump: 11.5, dash: true, onDash: () => { this.ctx.rumble(p, 0.35, 80); this.ctx.sfx.swing(); }, onJump: () => { this.ctx.rumble(p, 0.2, 50); this.ctx.sfx.jump(); } });
    // sea: swim back to camp
    if (b.y < -0.8) this.respawn(p, 'Tombé à l’eau, retour au camp');
    // fragments
    for (let i = 0; i < this.frags.length; i++) {
      const f = this.frags[i];
      if (f.by || f.req) continue;
      if (Math.hypot(b.x - f.x, b.z - f.z) < 1.5 && Math.abs(b.y + 0.9 - f.y) < 1.8) { f.req = true; this.ctx.emit({ k: 'pick', i, by: p.id, name: p.name, req: true }); this.ctx.rumble(p, 0.4, 120); }
    }
    // bugs: stomp from above, otherwise they hurt
    for (let i = 0; i < this.bugs.length; i++) {
      const e = this.bugs[i]; if (!e.alive) continue;
      const ey = H(e.x, e.z), d = Math.hypot(b.x - e.x, b.z - e.z);
      if (d < 1.3) {
        if (b.dash > 0 && Math.abs(b.y - ey) < 1.6) { if (!e.hitReq) { e.hitReq = true; b.inv = Math.max(b.inv, 0.35); this.ctx.emit({ k: 'stomp', i, req: true }); this.ctx.rumble(p, 0.5, 120); this.ctx.sfx.punch(0.5); } }
        else if (b.vy < 0 && b.y > ey + 0.5) { b.vy = 9; b.spring = true; this.ctx.emit({ k: 'stomp', i, req: true }); this.ctx.rumble(p, 0.4, 100); this.ctx.sfx.stomp(); }
        else if (b.inv <= 0 && Math.abs(b.y - ey) < 1.2) {
          p.hearts--; b.inv = 1.5; this.ctx.sfx.hit(); b.vx = (b.x - e.x) / (d || 1) * 10; b.vz = (b.z - e.z) / (d || 1) * 10; b.vy = 6; b.on = false; this.ctx.rumble(p, 0.9, 300);
          if (p.hearts <= 0) this.respawn(p, 'Plus de cœurs, retour au camp');
        }
      }
    }
    // mangoes give a heart back
    for (const g of this.mangoes) if (g.back <= 0 && p.hearts < 3 && Math.hypot(b.x - g.x, b.z - g.z) < 1.3 && Math.abs(b.y - g.y) < 2) { g.back = 45; p.hearts++; this.ctx.toast('Mangue', 'Un cœur de plus', 1400); this.ctx.sfx.pick(); this.ctx.rumble(p, 0.3, 90); }
    // duel: a dash into a rival takes one of the fragments they carry
    if (this.rules === 'duel' && b.dash > 0) for (const q of this.all || []) if (q !== p && q.b && Math.hypot(q.b.x - b.x, q.b.z - b.z) < 1.7 && Math.abs(q.b.y - b.y) < 1.8 && !(p.stole > this.ctx.time())) { p.stole = this.ctx.time() + 1.2; this.ctx.emit({ k: 'steal', by: p.id, from: q.id, name: p.name, req: true }); this.ctx.sfx.punch(0.6); this.ctx.rumble(p, 0.5, 120); }
    // the temple door
    if (this.rules === 'coop' && this.allFound() && Math.hypot(b.x - TEMPLE.x, b.z - (TEMPLE.z - 1)) < 3.5 && !this.winReq) { this.winReq = true; this.ctx.emit({ k: 'win', req: true, by: p.name }); }
  }
  respawn(p, msg) { const b = p.b; b.x = CAMP[0]; b.z = CAMP[1]; b.y = H(...CAMP) + 0.3; b.vx = b.vy = b.vz = 0; p.hearts = 3; this.ctx.toast(p.name, msg, 1800); }
  allFound() { return this.frags.every((f) => f.by); }

  // host only: bugs wander and chase the nearest player
  hostTick(dt, players) {
    for (const e of this.bugs) {
      if (!e.alive) continue;
      let near = null, nd = 12;
      for (const p of players) { if (!p.b) continue; const d = Math.hypot(p.b.x - e.x, p.b.z - e.z); if (d < nd) { nd = d; near = p; } }
      let tx, tz, v;
      if (near) { tx = (near.b.x - e.x) / (nd || 1); tz = (near.b.z - e.z) / (nd || 1); v = 3.4; }
      else { e.t -= dt; if (e.t <= 0) { e.t = 2 + Math.random() * 2; const a = Math.random() * 6.283; e.dx = Math.cos(a); e.dz = Math.sin(a); const hx = e.hx - e.x, hz = e.hz - e.z, hd = Math.hypot(hx, hz); if (hd > 12) { e.dx = hx / hd; e.dz = hz / hd; } } tx = e.dx; tz = e.dz; v = 1.5; }
      const nx = e.x + tx * v * dt, nz = e.z + tz * v * dt;
      if (H(nx, nz) > 1.4 && !this.solids.some((s) => nx > s.x0 - 0.5 && nx < s.x1 + 0.5 && nz > s.z0 - 0.5 && nz < s.z1 + 0.5 && s.y1 > H(nx, nz) + 0.5)) { e.x = nx; e.z = nz; } else e.t = 0;
      e.face = Math.atan2(-tz, tx);
    }
    if (this.ctx.online) { this.enT += dt; if (this.enT > 0.1) { this.enT = 0; this.ctx.emit({ k: 'en', d: this.bugs.map((e) => [+e.x.toFixed(2), +e.z.toFixed(2), +e.face.toFixed(2), e.alive ? 1 : 0]) }); } }
  }

  limit() { return this.rules === 'chrono' ? 75 + 12 * this.frags.filter((f) => f.by).length : this.rules === 'duel' ? 8 * 60 : TIME_LIMIT; }
  event(ev) {
    if (ev.k === 'steal') { const t = this.ctx.time(); this.shield ||= {}; if (this.won || !(this.counts[ev.from] > 0) || this.shield[ev.from] > t) return; this.shield[ev.from] = t + 3; this.ctx.emit({ k: 'stolen', by: ev.by, from: ev.from, name: ev.name }); return; }
    if (ev.k === 'stolen') {
      this.counts[ev.from]--; this.counts[ev.by] = (this.counts[ev.by] || 0) + 1; const v = (this.all || []).find((q) => q.id === ev.from), w = (this.all || []).find((q) => q.id === ev.by); this.ctx.toast('Fragment volé', `${ev.name} le prend à ${v ? v.name : 'un rival'}`, 2000); this.ctx.sfx.gem();
      if (v && v.local && w && w.b) { const b = v.b, d = Math.hypot(b.x - w.b.x, b.z - w.b.z) || 1; b.vx = ((b.x - w.b.x) / d) * 12; b.vz = ((b.z - w.b.z) / d) * 12; b.vy = 6; b.on = false; b.inv = 2; this.ctx.rumble(v, 0.9, 300); } return;
    }
    if (ev.k === 'pick') { // host decides
      const f = this.frags[ev.i]; if (!f || f.by) return;
      this.ctx.emit({ k: 'got', i: ev.i, by: ev.by, name: ev.name });
    } else if (ev.k === 'got') {
      const f = this.frags[ev.i]; if (!f || f.by) return;
      f.by = ev.by; f.mesh.visible = false; f.beam.visible = false;
      const n = this.frags.filter((q) => q.by).length;
      this.found = n; this.counts[ev.by] = (this.counts[ev.by] || 0) + 1;
      this.sign.material.map = tex.label(n === 12 ? 'TEMPLE OUVERT' : `TEMPLE · ${n}/12`); this.sign.material.needsUpdate = true;
      if (this.rules !== 'coop') { this.ctx.toast(`Fragment ${n} sur 12`, this.rules === 'chrono' ? '12 secondes de plus' : `Pour ${ev.name}`, 2000); this.ctx.sfx.gem(); if (n === 12) { this.won = { t: this.ctx.time(), by: ev.name }; this.ctx.sfx.finish(); } return; }
      this.ctx.toast(`Fragment ${n} sur 12`, n === 12 ? 'Tous trouvés. Entrez dans le temple sur la colline.' : `Trouvé par ${ev.name}`, 2600); this.ctx.sfx.gem();
      if (n === 12) { this.door.visible = false; this.solids.splice(this.solids.indexOf(this.doorSolid), 1); }
    } else if (ev.k === 'stomp') {
      const e = this.bugs[ev.i]; if (!e || !e.alive) return; this.ctx.emit({ k: 'dead', i: ev.i });
    } else if (ev.k === 'dead') { const e = this.bugs[ev.i]; if (e) e.alive = false; }
    else if (ev.k === 'en' && !this.ctx.isHost) { ev.d.forEach(([x, z, f, a], i) => { const e = this.bugs[i]; if (!e) return; e.tx = x; e.tz = z; e.face = f; if (!a) e.alive = false; }); }
    else if (ev.k === 'win') { if (this.ctx.isHost && !this.won) this.ctx.emit({ k: 'won', t: this.ctx.time(), by: ev.by }); }
    else if (ev.k === 'won') { if (!this.won) { this.won = { t: ev.t, by: ev.by }; this.ctx.toast('Temple ouvert', `${ev.by} est entré, en ${fmt(ev.t)}`, 3500); this.ctx.sfx.finish(); } }
  }

  pack(p) { const b = p.b; return [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2), +b.face.toFixed(2), +Math.hypot(b.vx, b.vz).toFixed(1), b.on ? 1 : 0]; }
  remote(p, d) { const b = p.b; [b.tx, b.ty, b.tz, b.tface, b.tspd, b.ton] = d; if (!b.seen) { b.x = b.tx; b.y = b.ty; b.z = b.tz; b.seen = 1; } }

  frame(dt, t, players) {
    wind.value = t; this.all = players;
    for (const f of this.frags) if (!f.by) { f.mesh.rotation.y += dt * 1.5; f.mesh.position.y = f.y + Math.sin(t * 2 + f.x) * 0.2; }
    for (const g of this.mangoes) { g.back -= dt; g.mesh.visible = g.back <= 0; g.mesh.rotation.y = t; g.mesh.position.y = g.y + 0.75 + Math.sin(t * 2 + g.x) * 0.1; }
    this.fire.scale.set(1 + Math.sin(t * 9) * 0.08, 1 + Math.sin(t * 13) * 0.12, 1);
    for (const e of this.bugs) {
      if (!e.alive) { e.sq += dt; e.mesh.scale.y = Math.max(0.05, 1.3 - e.sq * 4); e.mesh.visible = e.sq < 0.6; continue; }
      if (!this.ctx.isHost && e.tx != null) { const a = 1 - Math.exp(-dt * 10); e.x += (e.tx - e.x) * a; e.z += (e.tz - e.z) * a; }
      e.mesh.position.set(e.x, H(e.x, e.z) + Math.abs(Math.sin(t * 10)) * 0.06, e.z); e.mesh.rotation.y = e.face;
    }
    for (const p of players) {
      const b = p.b; if (!b) continue;
      let spd = Math.hypot(b.vx, b.vz), on = b.on;
      if (!p.local && b.tx != null) { const a = 1 - Math.exp(-dt * 14); b.x += (b.tx - b.x) * a; b.y += (b.ty - b.y) * a; b.z += (b.tz - b.z) * a; let d = b.tface - b.face; d = Math.atan2(Math.sin(d), Math.cos(d)); b.face += d * a; spd = b.tspd; on = !!b.ton; b.walk += spd * dt; }
      p.mesh.position.set(b.x, b.y, b.z); p.mesh.rotation.order = 'YXZ'; p.mesh.rotation.y = b.face; p.mesh.rotation.z += ((b.dash > 0 ? -0.5 : 0) - p.mesh.rotation.z) * Math.min(1, dt * 16);
      p.mesh.visible = !(p.local && b.inv > 0 && Math.floor(t * 12) % 2);
      animateCharacter(p.mesh, spd, on, b.walk * 1.6);
    }
  }

  // is the straight line from the player's head to the camera free of walls, trunks and leaves?
  sees(b, x, y, z) {
    const hx = b.x, hy = b.y + 1.5, hz = b.z; for (let i = 2; i <= 8; i++) { const k = i / 8, X = hx + (x - hx) * k, Y = hy + (y - hy) * k, Z = hz + (z - hz) * k; if (Y < H(X, Z) + 0.3) return false;
      for (const s of this.solids) if (X > s.x0 - 0.25 && X < s.x1 + 0.25 && Z > s.z0 - 0.25 && Z < s.z1 + 0.25 && Y > s.y0 && Y < s.y1 + 0.3) return false;
      for (const c of this.crowns) { const dx = X - c[0], dy = (Y - c[1]) * 1.25, dz = Z - c[2]; if (dx * dx + dy * dy + dz * dz < c[3]) return false; } } return true;
  }
  camera(p, cam, dt) {
    const b = p.b, g = cam.userData, sin = Math.sin(p.camYaw), cos = Math.cos(p.camYaw); let dist = 8.5, pitch = 0.42;
    // under the trees it comes closer and lower instead of going through the leaves
    for (const [d, q] of [[8.5, 0.42], [7.5, 0.24], [6, 0.18], [4.8, 0.14], [3.6, 0.12]]) { dist = d; pitch = q; const l = Math.cos(q) * d; if (this.sees(b, b.x + sin * l, Math.max(b.y + 1.6 + Math.sin(q) * d, H(b.x + sin * l, b.z + cos * l) + 1), b.z + cos * l)) break; }
    if (g.d == null) { g.d = dist; g.q = pitch; } g.d += (dist - g.d) * (1 - Math.exp(-dt * (dist < g.d ? 9 : 2.2))); g.q += (pitch - g.q) * (1 - Math.exp(-dt * (dist < g.d ? 9 : 2.2)));
    const l = Math.cos(g.q) * g.d, a = 1 - Math.exp(-dt * 8), tx = b.x + sin * l, tz = b.z + cos * l, ty = Math.max(b.y + 1.6 + Math.sin(g.q) * g.d, H(tx, tz) + 1); if (Math.hypot(cam.position.x - tx, cam.position.z - tz) > 25) cam.position.set(tx, ty, tz);
    cam.position.x += (tx - cam.position.x) * a; cam.position.y += (ty - cam.position.y) * a; cam.position.z += (tz - cam.position.z) * a;
    cam.lookAt(b.x, b.y + 1.5, b.z);
    if (cam.fov !== 62) { cam.fov = 62; cam.updateProjectionMatrix(); }
    this.lastCamQ = cam.quaternion;
    followSun(this.scene, b.x, b.y, b.z);
  }

  // the closest fragment, or the temple: angle on screen and distance
  compass(p) {
    const b = p.b; let best = null, bd = 1e9; for (const f of this.frags) if (!f.by) { const d = Math.hypot(f.x - b.x, f.z - b.z); if (d < bd) { bd = d; best = f; } }
    const g = best || { x: TEMPLE.x, z: TEMPLE.z }, dx = g.x - b.x, dz = g.z - b.z, s = Math.sin(p.camYaw), c = Math.cos(p.camYaw);
    return { deg: Math.round((Math.atan2(dx * c - dz * s, -(dx * s + dz * c)) * 180) / Math.PI / 5) * 5, dist: Math.round(Math.hypot(dx, dz)), temple: !best };
  }

  hud(p) {
    const cp = this.compass(p);
    const n = this.frags.filter((f) => f.by).length, t = Math.max(0, this.ctx.time());
    const L = Math.max(0, this.limit() - t), duel = this.rules === 'duel', me = this.counts[p.id] || 0, rival = duel ? (this.all || []).filter((q) => q !== p).map((q) => [q.name, this.counts[q.id] || 0]).sort((a, b) => b[1] - a[1])[0] : null;
    const goal = n === 12 ? 'Entrez dans le temple sur la colline' : 'Fragment le plus proche';
    const gems = this.frags.map((f) => `<i class="${f.by ? 'on' : ''}"></i>`).join('');
    const hearts = [0, 1, 2].map((i) => `<svg fill="${i < p.hearts ? '#e0483a' : 'rgba(255,255,255,.25)'}"><use href="#i-heart"/></svg>`).join('');
    return `<div class="tower"><div class="pos">${duel ? me : n}</div><div class="info"><b>${duel ? (rival ? `${esc(rival[0])} : ${rival[1]}` : 'Duel') : 'Fragments sur 12'}</b><div class="gems">${gems}</div></div></div>` +
      `<div class="hearts">${hearts}</div><div class="clock" style="top:66px">${fmt(this.won ? this.won.t : this.rules === 'coop' ? t : L)}</div><div class="goal"><i class="needle" style="transform:rotate(${cp.deg}deg)"></i>${goal} : ${cp.dist} m</div>`;
  }

  scoreOf() { return this.rules === 'chrono' ? { score: this.frags.filter((f) => f.by).length, unit: 'fragments', worth: 8 } : {}; }
  results(players) {
    const t = this.ctx.time();
    if (!this.won && t < this.limit()) return null; this.ended = this.rules !== 'coop';
    const rows = players.map((p) => ({ id: p.id, name: p.name, color: p.color, value: (this.counts[p.id] || 0) + ((this.counts[p.id] || 0) > 1 ? ' fragments' : ' fragment') })).sort((a, b) => parseInt(b.value) - parseInt(a.value));
    if (this.rules === 'duel') return { title: rows.length > 1 && rows[0].value === rows[1].value ? 'Égalité' : `${rows[0].name} gagne le duel`, rows };
    if (this.rules === 'chrono') return { title: this.won ? `Tous les fragments en ${fmt(this.won.t)}` : `Temps écoulé, ${this.frags.filter((f) => f.by).length} sur 12`, rows };
    return { title: this.won ? `Temple ouvert en ${fmt(this.won.t)}` : 'Temps écoulé', rows };
  }
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function lerpA(a, b, t) { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * Math.min(1, t); }
