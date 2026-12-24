import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import type { World } from '@dimforge/rapier3d-compat';
import { BOUNDS, buildAnalakely, ground, STAIRS } from '../src/cities/tana/analakely';
import { Character } from '../src/physics/character';
import { loadRapier, type Rapier } from '../src/physics/world';
import { pointAt, POINTS } from '../src/hub/points';
import { MODES } from '../src/modes/registry';

let R: Rapier, world: World;
beforeAll(async () => {
  const c = { fillRect() {}, strokeRect() {}, fillText() {}, measureText: () => ({ width: 10 }) }; HTMLCanvasElement.prototype.getContext = (() => c) as never;
  R = await loadRapier(); world = new R.World({ x: 0, y: -26, z: 0 });
  const city = buildAnalakely(JSON.parse(readFileSync('public/assets/cities/analakely.json', 'utf8')), new THREE.Texture(), true), idx = Uint32Array.from({ length: city.solidPos.length / 3 }, (_, i) => i);
  world.createCollider(R.ColliderDesc.trimesh(city.solidPos, idx));
  for (const b of city.boxes) world.createCollider(R.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2).setTranslation(b.x, b.y, b.z).setRotation({ x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) }));
  world.step();
});
// yaw de caméra tel que « haut » avance vers (dx, dz)
const go = (c: Character, dx: number, dz: number, s: number, run = true, jump = false) => { const yaw = Math.atan2(-dx, -dz); for (let i = 0; i < s * 60; i++) { c.step({ x: 0, y: -1, jump, run, yaw }, 1 / 60); world.step(); } };

describe('quartier d’Analakely', () => {
  it('chaque jeu jouable a sa place, dans le quartier', () => { expect(POINTS.map((p) => p.mode).sort()).toEqual(Object.keys(MODES).sort()); for (const p of POINTS) { expect(p.x).toBeGreaterThan(BOUNDS.x0); expect(p.x).toBeLessThan(BOUNDS.x1); expect(p.z).toBeLessThan(BOUNDS.z1); } });
  it('ne propose un jeu que si on est à côté', () => { expect(pointAt(28, 5)?.mode).toBe('kart'); expect(pointAt(50, 5)).toBeNull(); });
  it('tous les points sont accessibles : on y tient debout, sans être dans un mur', () => { for (const p of POINTS) { const c = new Character(R, world); c.teleport(p.x, ground(p.x, p.z) + 0.5, p.z); go(c, 0, 0.001, 0.6, false); expect(c.on, p.name).toBe(true); expect(Math.abs(c.y - ground(p.x, p.z)), p.name).toBeLessThan(0.6); } });
});
it('les murs regardent dehors : on ne voit jamais l’intérieur d’un bâtiment depuis la rue', () => {
  // depuis l'avenue, un rayon vers les façades doit toucher une face tournée vers nous
  let seen = 0; for (let x = 10; x < 165; x += 5) for (const dz of [-1, 1]) { const ray = new R.Ray({ x, y: 5, z: 4.4 }, { x: 0, y: 0, z: dz }), h = world.castRayAndGetNormal(ray, 60, true); if (!h || Math.abs(h.normal.y) > 0.5) continue; seen++; expect(h.normal.z * dz, `x=${x}`).toBeLessThan(0.05); }
  expect(seen).toBeGreaterThan(30);
  const city = buildAnalakely(JSON.parse(readFileSync('public/assets/cities/analakely.json', 'utf8')), new THREE.Texture(), true); let facing = 0, away = 0;
  const v = city.solidPos; for (let i = 0; i < v.length; i += 9) { const nz = (v[i + 3]! - v[i]!) * (v[i + 7]! - v[i + 1]!) - (v[i + 4]! - v[i + 1]!) * (v[i + 6]! - v[i]!), up = Math.abs(v[i + 1]! - v[i + 7]!); if (up < 3 || v[i]! < 10 || v[i]! > 165) continue; const z = v[i + 2]!; if (z > -12 && z < -5.6) { if (nz > 0) facing++; else if (nz < 0) away++; } }
  expect(facing).toBeGreaterThan(away);
});
describe('personnage', () => {
  it('monte les escaliers jusqu’en haut', () => { const c = new Character(R, world); c.teleport(STAIRS.x0 - 1.2, 0.3, STAIRS.z0 - 3); go(c, STAIRS.x1 - STAIRS.x0, STAIRS.z1 - STAIRS.z0, 6.4); expect(c.y).toBeGreaterThan(11); });
  it('court à environ 9 m/s et marche à moins de 5', () => { const c = new Character(R, world); c.teleport(20, 0.2, 10.3); go(c, 1, 0, 2); expect(c.speed).toBeGreaterThan(8.5); expect(c.speed).toBeLessThan(9.6); go(c, 1, 0, 1, false); expect(c.speed).toBeLessThan(5); });
  it('ne traverse pas les murs', () => { const c = new Character(R, world); c.teleport(100, 0.2, 13); go(c, 0, 1, 4); expect(c.z).toBeLessThan(24); });
  it('saute, retombe, et un appui gardé ne resaute pas', () => { const c = new Character(R, world); c.teleport(20, 0.2, 10.3); go(c, 0, 0.001, 0.4, false); let top = 0; for (let i = 0; i < 90; i++) { c.step({ x: 0, y: 0, jump: true, run: false, yaw: 0 }, 1 / 60); world.step(); top = Math.max(top, c.y); } expect(top).toBeGreaterThan(1.3); expect(top).toBeLessThan(2); expect(c.on).toBe(true); });
});
