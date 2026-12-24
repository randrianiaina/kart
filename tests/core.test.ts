import { describe, expect, it } from 'vitest';
import { FixedStep, Interpolator, STEP } from '../src/core/loop';
import { pick } from '../src/core/quality';
import { stats } from '../src/core/perf';
import { nearest } from '../src/ui/focus';

describe('boucle à pas fixe', () => {
  it('fait 60 pas par seconde quel que soit l’écran', () => {
    for (const hz of [30, 60, 75, 120, 144]) { const f = new FixedStep(); let n = 0; for (let i = 0; i < hz * 2; i++) f.advance(1 / hz, () => n++); expect(Math.abs(n - 120), `${hz} Hz`).toBeLessThanOrEqual(1); }
  });
  it('n’accumule pas de retard après un gel', () => { const f = new FixedStep(); let n = 0; f.advance(5, () => n++); expect(n).toBe(4); f.advance(STEP, () => n++); expect(n).toBe(5); });
});
describe('interpolation', () => {
  it('montre l’entre-deux puis rend les vraies valeurs', () => {
    const i = new Interpolator(), b = { x: 0, z: 0, yaw: 3.1 }; i.capture([b]); b.x = 1; b.yaw = -3.1; i.apply([b], 0.5);
    expect(b.x).toBeCloseTo(0.5); expect(Math.abs(b.yaw)).toBeCloseTo(Math.PI, 1); i.restore(); expect(b).toEqual({ x: 1, z: 0, yaw: -3.1 });
  });
  it('n’étire pas une téléportation', () => { const i = new Interpolator(), b = { x: 0, z: 0 }; i.capture([b]); b.x = 50; i.apply([b], 0.5); expect(b.x).toBe(50); });
});
describe('qualité automatique', () => {
  const d = { mobile: false, cores: 8, memory: 8 };
  it.each([['ANGLE (NVIDIA GeForce RTX 3060)', d, 'high'], ['ANGLE (Intel(R) Iris(R) Xe Graphics)', d, 'medium'], ['Google SwiftShader', d, 'low'], ['Mali-G57', { ...d, mobile: true, memory: 4 }, 'low'], ['Adreno (TM) 740', { ...d, mobile: true }, 'medium']] as const)('%s', (gpu, dev, q) => { expect(pick({ gpu, ...dev })).toBe(q); });
});
it('compteur : moyenne et creux', () => { const s = stats([...Array(99).fill(10), 100]); expect(s.fps).toBeCloseTo(1000 / 10.9); expect(s.low).toBeCloseTo(10); });
describe('navigation dans les menus', () => {
  const b = (x: number, y: number, w = 100, h = 40) => ({ left: x, top: y, right: x + w, bottom: y + h });
  const grid = [b(0, 0), b(120, 0), b(240, 0), b(0, 60), b(120, 60, 220)];
  it('va au plus proche en face', () => { expect(nearest(grid[0]!, grid, 'right')).toBe(1); expect(nearest(grid[0]!, grid, 'down')).toBe(3); expect(nearest(grid[2]!, grid, 'down')).toBe(4); expect(nearest(grid[4]!, grid, 'left')).toBe(3); });
  it('s’arrête au bord', () => { expect(nearest(grid[0]!, grid, 'left')).toBe(-1); expect(nearest(grid[0]!, grid, 'up')).toBe(-1); });
  it('ne saute pas de ligne vers la droite', () => { expect(nearest(grid[2]!, grid, 'right')).toBe(-1); });
});
