import { beforeEach, describe, expect, it } from 'vitest';
import * as P from '../src/core/progress.js';
describe('progression', () => {
  beforeEach(() => { Object.assign(P.P, { xp: 0, stars: {}, badges: {}, tracks: {}, vehs: {}, medals: {}, best: {}, cups: {}, cup: null }); });
  it('monte de niveau aux bons paliers', () => { expect(P.levelOf(0).level).toBe(1); expect(P.levelOf(149).level).toBe(1); expect(P.levelOf(150).level).toBe(2); expect(P.levelOf(450).level).toBe(3); });
  it('une victoire en difficile vaut 3 étoiles, jamais comptées deux fois', () => {
    const r = { mode: 'kart', kind: 'race', track: 'anosy', drive: 'arcade', veh: 'kart', diff: 'hard', place: 1, of: 4, finished: true, time: 70, st: { walls: 1 } };
    P.record({ ...r }); expect((P.P.stars as Record<string, number>).anosy).toBe(3); P.record({ ...r, diff: 'easy' }); expect((P.P.stars as Record<string, number>).anosy).toBe(3);
  });
  it('un championnat additionne les points et se termine', () => {
    P.startCup('centre', 'normal', 'arcade', 'kart'); let c = P.cupRace(['L0', 'B0', 'B1', 'B2']); expect(c.over).toBe(false); expect(c.table[0]).toEqual(['L0', 10]); P.cupRace(['B0', 'L0', 'B1', 'B2']); c = P.cupRace(['L0', 'B0', 'B1', 'B2']); expect(c.over).toBe(true); expect(c.table[0]).toEqual(['L0', 27]);
  });
});
