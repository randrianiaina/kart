// Le hub : on se promène à Analakely et on entre dans les jeux là où ils se passent.
import * as THREE from 'three';
import type { Collider, RigidBody, World } from '@dimforge/rapier3d-compat';
import { FixedStep, Interpolator } from '../core/loop';
import { quality } from '../core/quality';
import { tr } from '../core/i18n';
import type { Input } from '../input/input';
import { Character } from '../physics/character';
import { loadRapier } from '../physics/world';
import { BOUNDS, buildAnalakely, ground, type City, type CityData } from '../cities/tana/analakely';
import { carMesh, Hero, People, RealHero, realCar, RealPeople, Traffic, type Body, type Crowd } from '../cities/tana/life';
import { Mesher } from '../render/lowpoly';
import { followSun, sceneWithSky, enableShadows } from '../render/gfx.js';
import { applyStyle, isReal, makeComposer, needsArt } from '../render/style.js';
import { loadMatieres, soilMaterial, useMatieres } from '../render/matieres';
import { loadHumans, useHumans } from '../render/human.js';
import { loadNature, natureReady, photo, plantTrees, useNature, wind } from '../render/nature.js';
import { sfx } from '../audio/sfx.js';
import { pointAt, POINTS, type Point } from './points';

export interface Look { color: number; skin: number; woman: boolean; face?: string | null; tone?: number | null }
interface Deps { renderer: THREE.WebGLRenderer; input: Input; hud: HTMLElement; enter: (p: Point) => void; pause: () => void }
const texture = (f: string) => new THREE.TextureLoader().loadAsync(`assets/cities/${f}.webp`).then((t) => { t.anisotropy = 8; return t; });
let masks: Promise<[THREE.Texture, THREE.Texture]> | null = null;
const START = { x: 7.5, z: 4.4, face: 0 };
let files: Promise<[CityData, THREE.Texture]> | null = null;
const loadFiles = () => (files ??= Promise.all([
  fetch('assets/cities/analakely.json').then((r) => { if (!r.ok) throw new Error('carte ' + r.status); return r.json() as Promise<CityData>; }),
  new THREE.TextureLoader().loadAsync('assets/cities/analakely.webp').then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }),
]).catch((e) => { files = null; throw e; }));

export class Hub {
  scene!: THREE.Scene; readonly camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900);
  private world!: World; private me!: Character; private hero!: Body; private people!: Crowd; private traffic!: Traffic; private carBodies: RigidBody[] = [];
  private fixed = new FixedStep(); private lerp = new Interpolator(); private yaw = -Math.PI / 2; private pitch = 0.3; private dist = 6.5; private near: Point | null = null; private cine = 0; private used = false;
  private rings: { p: Point; ring: THREE.Mesh; beam: THREE.Mesh }[] = []; private composer: { render: () => void; dispose?: () => void } | null = null; private camPos = new THREE.Vector3(); private camHit!: (from: THREE.Vector3, dir: THREE.Vector3, max: number) => number;
  private disc!: THREE.Mesh; private stepT = 0; private html = '';
  style = '';

  constructor(private d: Deps) {}

  async load(style: string, look: Look, at?: { x: number; z: number }) {
    const real = isReal(style), art = needsArt(style);
    const [R, [data, soil], mask] = await Promise.all([loadRapier(), loadFiles(), real ? (masks ??= Promise.all([texture('analakely-masque'), texture('analakely-ombre')])) : null, art ? Promise.all([loadMatieres(), loadNature(), loadHumans()]) : null]), Q = quality();
    useHumans(art); useNature(art); useMatieres(art);
    this.style = style;
    this.scene = sceneWithSky(this.d.renderer, 0xbfe3f2, 0.0032);
    const T = photo() as Record<string, THREE.Texture> | null, floor = mask && T ? soilMaterial({ mask: mask[0], ao: mask[1], asphalt: T.asphalt!, asphaltN: T.asphalt_n!, grass: T.grass!, earth: T.laterite! }) : soil;
    this.real = real; const city = buildAnalakely(data, floor, Q.lite, real); this.scene.add(city.group); this.dress(city, Q.lite); this.fine = []; city.group.traverse((o) => { if (o.userData.detail) this.fine.push(o); });
    this.world = new R.World({ x: 0, y: -26, z: 0 }); this.collide(R, city);
    this.me = new Character(R, this.world); this.me.onJump = () => { sfx.jump(); }; this.me.onLand = (v) => { this.hero.land(v); if (v > 13) { this.d.input.rumble('any', Math.min(0.7, v / 40), 110); sfx.step(1); } };
    this.hero = art ? new RealHero(look.color, look.skin, look.woman, look.face, look.tone) : new Hero(look.color, look.skin, look.woman); this.scene.add(this.hero.group);
    // sans ombres portées (qualité légère), un disque sombre garde le personnage posé au sol
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a1410, transparent: true, opacity: 0.32, depthWrite: false })); this.disc.visible = !Q.shadows; this.disc.renderOrder = 1; this.scene.add(this.disc);
    this.people = art ? new RealPeople(Q.people) : new People(Q.people); this.scene.add(this.people.group);
    this.traffic = new Traffic(Q.lite ? 4 : 7, art); this.scene.add(this.traffic.group);
    for (const c of this.traffic.cars) { const b = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -20, 0)); this.world.createCollider(R.ColliderDesc.cuboid(c.len / 2, 0.8, 0.85), b); this.carBodies.push(b); }
    this.places();
    const sun = this.scene.userData.sun as THREE.DirectionalLight; Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, far: 220 }); sun.shadow.camera.updateProjectionMatrix();
    enableShadows(this.scene); this.scene.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh && !o.userData.noCast) o.castShadow = true; });
    const s = at ?? START; this.me.teleport(s.x, ground(s.x, s.z) + 0.3, s.z, START.face); this.yaw = at ? Math.atan2(at.x - 100, at.z - 4) : -Math.PI / 2;
    this.world.step();
    applyStyle(this.scene, this.d.renderer, style);
    const ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    this.camHit = (o, dir, max) => { ray.origin = o; ray.dir = dir; const h = this.world.castRay(ray, max, true, undefined, undefined, undefined, undefined, (c: Collider) => c.parent() === null); return h ? h.timeOfImpact : max; };
    this.resize();
  }
  private collide(R: Awaited<ReturnType<typeof loadRapier>>, city: City) {
    const v = city.solidPos, idx = new Uint32Array(v.length / 3); for (let i = 0; i < idx.length; i++) idx[i] = i;
    this.world.createCollider(R.ColliderDesc.trimesh(v, idx));
    for (const b of city.boxes) this.world.createCollider(R.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2).setTranslation(b.x, b.y, b.z).setRotation({ x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) }));
    const { x0, x1, z0, z1 } = BOUNDS, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; // limites du quartier
    for (const [x, z, w, d] of [[x0 - 1, mz, 1, (z1 - z0) / 2], [x1 + 1, mz, 1, (z1 - z0) / 2], [mx, z0 - 1, (x1 - x0) / 2, 1], [mx, z1 + 1, (x1 - x0) / 2, 1]] as const) this.world.createCollider(R.ColliderDesc.cuboid(w, 60, d).setTranslation(x, 30, z));
  }
  private real = false; private fine: THREE.Object3D[] = [];
  /** Arbres et fruits du décor réaliste, dessinés en instances. */
  private dress(city: City, lite: boolean) {
    if (!this.real) return; const r = Math.random;
    if (natureReady() && city.trees.length) this.scene.add(plantTrees(city.trees, r, lite) as THREE.Object3D);
    const n = city.fruit.length; if (!n) return;
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.062, 7, 5), new THREE.MeshStandardMaterial({ roughness: 0.42 }), n), M = new THREE.Matrix4(), c = new THREE.Color();
    city.fruit.forEach((f, i) => { m.setMatrixAt(i, M.makeTranslation(f.x, f.y, f.z)); m.setColorAt(i, c.setHex(f.c).multiplyScalar(0.85 + ((i * 7) % 5) * 0.07)); }); m.userData.noCast = true; m.receiveShadow = true; this.scene.add(m);
  }
  /** Le décor de chaque jeu : arche de course, petit terrain, rond de sable, arrêt, plateformes. */
  private places() {
    const m = new Mesher(this.real), box = m.box.bind(m);
    for (const s of [-1, 1]) for (let y = 0; y < 8; y++) box(28, y * 0.6, 4.4 + s * 9.6, 0.5, 0.6, 0.5, y % 2 ? 0xffffff : 0xe0483a);
    for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) box(28, 4.8 + j * 0.6, 4.4 - 9.3 + i * 0.6, 0.35, 0.6, 0.6, (i + j) % 2 ? 0x1b2a49 : 0xf6f1e4);
    for (let i = 0; i < 28; i++) if (Math.abs(i * 0.6 - 8.2) > 2.8) for (let j = 0; j < 2; j++) box(28 + j * 0.6 - 0.3, 0.012, 4.4 - 8.1 + i * 0.6, 0.6, 0.012, 0.6, (i + j) % 2 ? 0x1b2a49 : 0xf6f1e4);
    m.at(-6.5, 0, 3.4); // terrain de foot de rue
    for (const s of [-1, 1]) { box(0, 0.01, s * 9, 10, 0.02, 0.12, 0xfdf6e4); box(s * 5, 0.01, 0, 0.12, 0.02, 18, 0xfdf6e4); for (const q of [-1.3, 1.3]) box(q, 0, s * 9.1, 0.1, 1.4, 0.1, 0xffffff); box(0, 1.4, s * 9.1, 2.7, 0.1, 0.1, 0xffffff); } box(0, 0.01, 0, 10, 0.02, 0.12, 0xfdf6e4); m.blob(2.2, 0.17, 2.4, 0.18, 0.18, 0.18, 0xffffff, 1, 1);
    m.at(73, 0, 15.4); m.cone(0, 0.0, 0, 3.7, 3.6, 0.05, 20, 0xe2c08a); for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283; if (Math.sin(a) > -0.9) m.blob(Math.cos(a) * 3.9, 0.12, Math.sin(a) * 3.9, 0.24, 0.2, 0.24, i % 2 ? 0xb5654a : 0xcfc3ad, i, 0); } for (const x of [-2.8, 2.8]) { m.cone(x, 0, 4.6, 0.34, 0.42, 0.9, 8, 0x7c4a2c); m.cone(x, 0.9, 4.6, 0.43, 0.43, 0.05, 8, 0xf1e6cc); }
    m.at(152, 0, 15.6); for (const x of [-1.8, 1.8]) box(x, 0, 2.6, 0.12, 2.6, 0.12, 0x2f4a55); box(0, 2.6, 2.4, 4.4, 0.12, 1.8, 0x2f7f86); box(0, 0.45, 2.7, 3.2, 0.1, 0.5, 0x8a5a38); for (const x of [-1.4, 1.4]) box(x, 0, 2.7, 0.1, 0.45, 0.4, 0x2f4a55); box(-2.6, 0, 1.2, 0.8, 0.55, 0.5, 0xb5422c); box(-2.6, 0.55, 1.2, 0.6, 0.4, 0.45, 0x3c5a8c);
    const gy = ground(214, 53); m.at(214, gy, 53); for (const [x, y, z, c] of [[3.5, 0.6, -2, 0xb08cf0], [5.2, 1.6, 0.6, 0xffc93c], [3.6, 2.7, 3.2, 0xe0483a], [0.4, 3.7, 4.4, 0x3fb6e8]] as const) { box(x, y, z, 1.7, 0.35, 1.7, c, true); box(x, y + 0.35, z, 1.7, 0.06, 1.7, 0xf6f1e4); }
    m.at(0, 0, 0); this.scene.add(m.mesh());
    const car = this.real ? realCar : carMesh, bus = car('taxibe', 0xf2e6c8); bus.position.set(146, 0, 13.6); this.scene.add(bus); const kart = car('taxi', 0xe0483a); kart.position.set(33, 0, 4.4); kart.scale.setScalar(0.9); this.scene.add(kart);
    const beamG = new THREE.CylinderGeometry(1.5, 1.9, 16, 24, 1, true).translate(0, 8, 0), ringG = new THREE.RingGeometry(1.75, 2.15, 32).rotateX(-Math.PI / 2);
    for (const p of POINTS) {
      const y = ground(p.x, p.z), mat = new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(ringG, mat); ring.position.set(p.x, y + 0.1, p.z); ring.renderOrder = 2;
      const beam = new THREE.Mesh(beamG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(p.color) } }, vertexShader: 'varying float h; void main(){h=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 c; varying float h; void main(){gl_FragColor=vec4(c,.26*pow(max(0.,1.-h),1.7)); }' }));
      beam.position.set(p.x, y, p.z); this.scene.add(ring, beam); this.rings.push({ p, ring, beam });
    }
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.d.renderer.setSize(w, h, false);
    this.composer?.dispose?.(); this.composer = quality().post ? makeComposer(this.d.renderer, this.scene, this.camera, this.style, w, h) : null;
  }
  private bodies() { return [this.me as unknown as Record<string, unknown>]; }

  /** play : le joueur se déplace ; sinon la caméra fait visiter le quartier derrière les menus. */
  frame(dt: number, play: boolean) {
    const { input } = this.d, me = this.me;
    if (play) {
      if (input.hit('any', 'start')) { this.d.pause(); play = false; }
      const s = input.read('any'), look = input.look;
      this.yaw -= ((s.cx ?? 0) * 2.6 * dt) + look.x * 0.005; this.pitch = Math.max(-0.12, Math.min(1.05, this.pitch + (s.cy ?? 0) * 1.7 * dt + look.y * 0.004)); look.x = look.y = 0;
      const use = s.c && !this.used; this.used = s.c;
      if (use && this.near && play) { this.d.enter(this.near); return this.draw(); }
      // sans stick droit, la caméra revient doucement derrière le joueur
      if (!s.cx && Math.hypot(s.x, s.y) > 0.3 && s.y < 0.35) { const want = Math.atan2(-Math.cos(me.face), Math.sin(me.face)), d = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)); this.yaw += d * Math.min(1, dt * 1.1); }
      const alpha = this.fixed.advance(dt, (h) => { this.lerp.capture(this.bodies()); me.step({ x: s.x, y: s.y, jump: s.a, run: s.b, yaw: this.yaw }, h); this.traffic.update(h, me.x, me.z); this.moveCars(); this.world.step(); });
      if (me.y < -12) me.teleport(START.x, 0.5, START.z);
      this.lerp.apply(this.bodies(), alpha);
      this.stepT += me.speed * dt; if (me.on && this.stepT > 2.1) { this.stepT = 0; sfx.step(0.4); }
    } else { this.traffic.update(dt, 1e3, 1e3); input.look.x = input.look.y = 0; }
    this.people.update(dt, me.x, me.z, this.camera.position); wind.value += dt;
    this.hero.group.position.set(me.x, me.y, me.z); this.hero.group.rotation.y = me.face; this.disc.position.set(me.x, me.on ? me.y + 0.03 : Math.min(me.y, ground(me.x, me.z) + 0.05), me.z); this.hero.update(dt, play ? me.speed : 0, me.on);
    const t = performance.now() / 1000; for (const { p, ring, beam } of this.rings) { ring.scale.setScalar(1 + Math.sin(t * 2.4 + p.x) * 0.05); beam.visible = Math.hypot(p.x - me.x, p.z - me.z) > 4.5; }
    if (play) this.follow(dt); else this.visit(dt);
    if (play) { this.near = pointAt(me.x, me.z); this.drawHud(); } else if (this.html) { this.d.hud.innerHTML = this.html = ''; }
    { this.camera.getWorldDirection(this.dir); const f = play ? 20 : 26, o = play ? me : this.camera.position; followSun(this.scene, o.x + this.dir.x * f, play ? me.y : 0, o.z + this.dir.z * f); } // l'ombre couvre ce qui est devant la caméra
    this.lerp.restore(); for (const o of this.fine) o.visible = Math.abs(o.userData.zone * 42 + 7 - this.camera.position.x) < 78; // encadrements et volets : seulement de près
    this.draw();
  }
  private moveCars() { this.traffic.cars.forEach((c, i) => { const b = this.carBodies[i]!; b.setNextKinematicTranslation({ x: c.x, y: 0.8, z: c.z }); b.setNextKinematicRotation({ x: 0, y: Math.sin(c.yaw / 2), z: 0, w: Math.cos(c.yaw / 2) }); }); }
  private tmp = new THREE.Vector3(); private dir = new THREE.Vector3();
  private follow(dt: number) {
    const me = this.me, eye = this.tmp.set(me.x, me.y + 1.55, me.z), c = Math.cos(this.pitch); this.dir.set(Math.sin(this.yaw) * c, Math.sin(this.pitch), Math.cos(this.yaw) * c);
    const free = this.camHit(eye, this.dir, 7) - 0.3, want = Math.max(1.2, Math.min(6.5, free)); this.dist += (want - this.dist) * (want < this.dist ? 1 : 1 - Math.exp(-dt * 4)); // mur derrière : la caméra se rapproche aussitôt
    this.camera.position.copy(eye).addScaledVector(this.dir, this.dist); this.camera.lookAt(eye); this.camPos.copy(this.camera.position); this.cine = 0;
  }
  private visit(dt: number) {
    this.cine += dt; const t = this.cine * 0.05, x = 30 + Math.sin(t) * 26, k = 1 - Math.exp(-dt * 1.6), p = this.tmp.set(x, 7.5 + Math.sin(t * 1.7) * 1.5, 10 + Math.sin(t * 0.8) * 3);
    if (this.camPos.lengthSq() === 0 || this.cine < dt * 1.5) this.camPos.copy(p); this.camPos.lerp(p, k); this.camera.position.copy(this.camPos); this.camera.lookAt(x + 46, 3.2, 3.5);
  }
  private drawHud() {
    const { input } = this.d, me = this.me, n = this.near, W = BOUNDS.x1 - BOUNDS.x0, H = BOUNDS.z1 - BOUNDS.z0, X = (x: number) => (((x - BOUNDS.x0) / W) * 200).toFixed(1), Y = (z: number) => (((z - BOUNDS.z0) / H) * 80).toFixed(1);
    const map = `<div class="hubmap"><svg viewBox="-6 -6 212 92"><path class="mm-road" d="M${X(4)} ${Y(4.4)}H${X(170)}L${X(206)} ${Y(5)}H${X(258)}M${X(208)} ${Y(5)}L${X(236)} ${Y(57)}L${X(214)} ${Y(53)}"/>${POINTS.map((p) => `<circle cx="${X(p.x)}" cy="${Y(p.z)}" r="6" fill="#${p.color.toString(16).padStart(6, '0')}"/>`).join('')}<g transform="translate(${X(me.x)} ${Y(me.z)}) rotate(${Math.round((-me.face * 180) / Math.PI)})"><path d="M9 0L-6 6L-3 0L-6 -6Z" fill="#fff" stroke="#14213d" stroke-width="1.5"/></g></svg></div>`;
    const html = `<div class="view" style="inset:0">${map}${n ? `<div class="prompt" style="--c:#${n.color.toString(16).padStart(6, '0')}"><svg><use href="#${n.icon}"/></svg><div><b>${tr(n.name)}</b><span>${tr(n.where)}</span></div><p>${input.icon('any', 'use', 'hub')} ${tr('Jouer')}</p></div>` : ''}</div>`;
    if (html !== this.html) this.d.hud.innerHTML = this.html = html;
  }
  private draw() { if (this.composer) { this.d.renderer.setScissorTest(false); this.d.renderer.setViewport(0, 0, innerWidth, innerHeight); this.composer.render(); } else { this.d.renderer.setScissorTest(false); this.d.renderer.setViewport(0, 0, innerWidth, innerHeight); this.d.renderer.render(this.scene, this.camera); } }
  goTo(p: Point) { const back = p.mode === 'platform' ? [218, 53] : p.mode === 'kart' ? [23, 4.4] : [p.x, p.z - 5]; this.me.teleport(back[0]!, ground(back[0]!, back[1]!) + 0.3, back[1]!); this.dist = 6.5; }
  get where() { return { x: this.me.x, y: this.me.y, z: this.me.z, on: this.me.on, near: this.near?.mode ?? null, yaw: this.yaw }; }
  debugTeleport(x: number, z: number) { this.me.teleport(x, ground(x, z) + 0.6, z); }
  dispose() {
    this.composer?.dispose?.(); this.composer = null; this.d.hud.innerHTML = this.html = '';
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const l = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []; for (const x of l) { const t = (x as THREE.MeshStandardMaterial).map; if (t && !t.userData?.keep && !/analakely|nature|batiments/.test(String(t.source.data?.src ?? ''))) t.dispose(); x.dispose(); } });
    this.world.free();
  }
}
