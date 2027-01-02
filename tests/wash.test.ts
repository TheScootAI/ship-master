import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { ARMS, GLASS, LOOSE, NOSES, OPENS, OVER, POD_X, SPOT, WashRun, loose, type WashEvent } from '../src/game/wash';
import { Washer } from './washer';

const LEVELS: DifficultyId[] = ['recruit', 'standard', 'veteran'];
function play(level: DifficultyId, seed: number, speed = 3, brave = 0.3, most = 120) {
  const run = new WashRun(level, seed, 'Almo'), bot = new Washer(run, speed, brave), heard: WashEvent[] = [];
  while (!run.over && run.time < most) { if (speed) bot.step(); heard.push(...run.step()); }
  return { run, heard, count: (e: WashEvent) => heard.filter((q) => q === e).length };
}
const mean = (level: DifficultyId, speed: number, brave = 0.3) => { let n = 0; for (let s = 1; s <= 8; s++) n += play(level, s, speed, brave).run.result.score / 8; return n; };

describe('washing the windows with a hover pack', () => {
  it('can be done without a fall, with a visit from Eagle-1, and ends with a pack that leaves by itself', () => {
    for (const level of LEVELS) for (let seed = 1; seed <= 8; seed++) {
      const { run, count } = play(level, seed);
      expect(run.over).toBe(true); expect(run.result).toMatchObject({ panes: run.total, total: 6, falls: 0 }); expect(run.result.score).toBeGreaterThan(0.9); expect(run.result.score).toBeLessThanOrEqual(1);
      for (const e of ['eagle-by', 'noses-on', 'noses-off', 'wash-done', 'wash-yell', 'wash-there', 'wash-loose', 'wash-in', 'hover-away', 'wash-told'] as const) expect(count(e)).toBe(1);
    }
  });
  it('noses leave something to wash on panes that were clean', () => {
    const run = new WashRun('standard', 3, ''), bot = new Washer(run); let before = 0;
    while (run.time < 60) { bot.step(); before = run.panes; if (run.step().includes('noses-off')) break; }
    expect(run.panes).toBe(before - 2); expect(run.prints.some((p) => p > 0)).toBe(true); expect(run.visit!.at + NOSES.off).toBeCloseTo(run.time, 1);
  });
  it('an empty tank drops them, except for a recruit, who comes down softly', () => {
    for (const level of LEVELS) {
      const run = new WashRun(level, 1, ''), heard: WashEvent[] = []; while (run.time < 14) { run.aim({ x: 0, y: 5 }); heard.push(...run.step()); }
      expect(heard).toContain('pack-empty'); expect(run.falls > 0).toBe(level !== 'recruit'); expect(heard.includes('washer-lands')).toBe(level !== 'recruit');
    }
  });
  it('the tank fills up on the floor, and the lowest panes can be washed from there', () => {
    const run = new WashRun('standard', 1, ''); while (run.time < OPENS + 3) { run.aim({ x: 1, y: 3 }); run.step(); } expect(run.fuel).toBeLessThan(0.7); run.aim(null); for (let i = 0; i < 240; i++) run.step();
    expect(run.feet).toBe(0); expect(run.fuel).toBe(1); const had = run.left(0); for (let i = 0; i < 240; i++) { run.aim({ x: -1 + 0.6 * Math.sin(i / 20), y: ARMS }); run.step(); } expect(run.feet).toBeLessThan(0.02); expect(run.left(0)).toBeLessThan(had * 0.6);
  });
  it('a slow thumb and an empty tank score less, and a veteran has it harder', () => {
    expect(mean('standard', 1.2)).toBeLessThan(0.85); expect(mean('standard', 3, 0)).toBeLessThan(mean('standard', 3) - 0.03); expect(mean('veteran', 1.2)).toBeLessThan(mean('standard', 1.2));
  });
  it('doing nothing still ends, and scores next to nothing', () => {
    for (const level of ['standard', 'veteran'] as const) { const { run } = play(level, 3, 0); expect(run.over).toBe(true); expect(run.late).toBe(true); expect(run.result.score).toBeLessThan(0.1); }
  });
  it('a recruit is waited for', () => { const { run } = play('recruit', 3, 0, 0.3, 90); expect(run.timed).toBe(false); expect(run.ended).toBe(false); expect(run.falls).toBe(0); });
  it('nobody stands where the pod comes up', () => {
    for (let seed = 1; seed <= 4; seed++) { const run = new WashRun('standard', seed, ''), bot = new Washer(run); while (run.doneAt === Infinity) { bot.step(); run.step(); } while (run.time < run.doneAt + 2.5) { run.aim({ x: POD_X, y: 1.4 }); run.step(); } expect(run.pad.x).toBeLessThan(0.6); }
  });
  it('the loose pack goes from the hands over the glass into the pod, without a jump', () => {
    let last = loose(0); expect(last.x).toBeCloseTo(SPOT.x); let top = 0;
    for (let k = 0.005; k <= 1; k += 0.005) { const p = loose(k); expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(0.2); expect(Math.abs(p.x)).toBeLessThan(GLASS.half); top = Math.max(top, p.y); last = p; }
    expect(last.x).toBeCloseTo(POD_X, 1); expect(last.y).toBeCloseTo(1, 1); expect(top).toBeGreaterThan(4); expect(top).toBeLessThan(GLASS.high);
  });
  it('the same seed and the same hand give the same run, and the arrow keys fly', () => {
    expect(play('standard', 9).run.result).toEqual(play('standard', 9).run.result);
    const run = new WashRun('standard', 1, ''); while (run.time < OPENS) run.step(); run.push({ x: 1, y: 1 }); for (let i = 0; i < 60; i++) run.step(); expect(run.pad.x).toBeGreaterThan(1); expect(run.feet).toBeGreaterThan(1); run.push({ x: 0, y: 0 }); for (let i = 0; i < 200; i++) run.step(); expect(run.feet).toBe(0);
    expect(OVER).toBeGreaterThan(LOOSE);
  });
});
