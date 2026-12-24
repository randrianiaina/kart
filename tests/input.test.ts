import { describe, expect, it } from 'vitest';
import { radial } from '../src/input/deadzone';
import { ACTIONS, buttonFor, mapPad, rebind, type ModeId, type Pad } from '../src/input/actions';
import { buttonName, modelOf } from '../src/input/model';
import { detect, readAxis, readSpec, type Raw } from '../src/input/profile';

const pad = (o: Partial<Pad> & { on?: Record<number, number> } = {}): Pad => ({ lx: 0, ly: 0, rx: 0, ry: 0, buttons: Array.from({ length: 17 }, (_, i) => o.on?.[i] ?? 0), ...o });

describe('zone morte radiale', () => {
  it('ignore les petits mouvements, même en diagonale', () => { expect(radial(0.1, 0.1, 0.16)).toEqual([0, 0]); });
  it('repart de zéro au bord et atteint 1 au bout', () => {
    const [x] = radial(0.17, 0, 0.16); expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(0.03);
    expect(radial(1, 0, 0.16)[0]).toBeCloseTo(1);
  });
  it('garde la direction et ne dépasse jamais 1', () => {
    const [x, y] = radial(0.6, 0.3, 0.2); expect(y / x).toBeCloseTo(0.5);
    expect(Math.hypot(...radial(1, 1, 0.1))).toBeCloseTo(1);
  });
  it('accepte une zone nulle', () => { expect(radial(0, 0, 0)).toEqual([0, 0]); });
});

describe('modèles', () => {
  it.each([
    ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'xbox'], ['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', 'playstation'],
    ['DualSense Wireless Controller', 'playstation'], ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 'xbox'],
    ['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'switch'], ['USB Gamepad (Vendor: 0079 Product: 0011)', 'generic'],
  ])('%s', (id, m) => { expect(modelOf(id)).toBe(m); });
  it('nomme le bouton du bas selon la marque', () => { expect(['xbox', 'playstation', 'switch'].map((m) => buttonName(m as 'xbox', 0))).toEqual(['A', '✕', 'B']); });
});

describe('actions', () => {
  it('suit les commandes du cahier des charges pour la course', () => {
    const s = mapPad('kart', {}, pad({ on: { 7: 0.5, 6: 0.2, 0: 1, 1: 1, 2: 1, 3: 1 } }));
    expect(s).toMatchObject({ gas: 0.5, lt: 0.2, b0: true, horn: true, c: true, view: true, a0: false });
  });
  it('football : A passe, B tire, RT sprinte', () => {
    expect(mapPad('foot', {}, pad({ on: { 0: 1 } }))).toMatchObject({ a: true, c: false });
    expect(mapPad('foot', {}, pad({ on: { 1: 1, 7: 1 } }))).toMatchObject({ a: false, c: true, b: true });
  });
  it('combat : X poing, Y pied, LT garde, RT spécial', () => {
    expect(mapPad('fight', {}, pad({ on: { 2: 1 } }))).toMatchObject({ c: true, kick: false });
    expect(mapPad('fight', {}, pad({ on: { 3: 1, 6: 1, 7: 1 } }))).toMatchObject({ c: false, kick: true, b: true, special: true });
  });
  it('la croix directionnelle remplace le stick', () => { expect(mapPad('hub', {}, pad({ on: { 14: 1, 12: 1 } }))).toMatchObject({ x: -1, y: -1 }); });
  it('aucun bouton par défaut en double dans un mode', () => {
    for (const m of Object.keys(ACTIONS) as ModeId[]) { const b = ACTIONS[m].map((a) => a.button); expect(new Set(b).size).toBe(b.length); }
  });
});

describe('remappage', () => {
  it('échange les deux actions en cas de conflit', () => {
    const b = rebind({}, 'foot', 'pass', 1);
    expect(buttonFor(b, 'foot', 'pass')).toBe(1); expect(buttonFor(b, 'foot', 'shoot')).toBe(0);
    expect(mapPad('foot', b, pad({ on: { 1: 1 } }))).toMatchObject({ a: true, c: false });
  });
  it('ne touche pas aux autres modes et refuse Start', () => {
    expect(buttonFor(rebind({}, 'foot', 'pass', 1), 'hub', 'jump')).toBe(0);
    expect(rebind({}, 'foot', 'pass', 9)).toEqual({});
  });
});

describe('manette non standard', () => {
  const rest: Raw = { buttons: [0, 0, 0], axes: [0, 0, -1, 3.28] };
  it('reconnaît un bouton', () => { expect(detect(rest, { ...rest, buttons: [0, 1, 0] })).toEqual({ k: 'b', i: 1 }); });
  it('reconnaît une gâchette qui repose à -1', () => {
    const s = detect(rest, { ...rest, axes: [0, 0, 1, 3.28] })!; expect(s).toEqual({ k: 'a', i: 2, rest: -1, dir: 1 });
    expect(readSpec(s, { ...rest, axes: [0, 0, 0, 3.28] })).toBeCloseTo(0.5); expect(readSpec(s, rest)).toBe(0);
  });
  it('reconnaît une croix codée sur un axe', () => {
    const s = detect(rest, { ...rest, axes: [0, 0, -1, -1] })!; expect(s.k).toBe('h');
    expect(readSpec(s, { ...rest, axes: [0, 0, -1, -1] })).toBe(1); expect(readSpec(s, rest)).toBe(0);
  });
  it('lit un stick inversé', () => { const s = detect(rest, { ...rest, axes: [-0.9, 0, -1, 3.28] })!; expect(readAxis(s, { ...rest, axes: [0.5, 0, -1, 3.28] })).toBeCloseTo(-0.5); });
  it('ignore un léger décalage', () => { expect(detect(rest, { ...rest, axes: [0.2, 0.1, -1, 3.28] })).toBeNull(); });
});
