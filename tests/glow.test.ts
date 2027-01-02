import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { BIG, FIELD, GlowRun, GULP, MOUTH, OPENS, SMALL, type GlowEvent } from '../src/game/glow';
import { Holder } from './holder';

const LEVELS: DifficultyId[] = ['recruit', 'standard', 'veteran'];
const until = (r: GlowRun, done: () => boolean, hand: () => void = () => {}) => { const seen: GlowEvent[] = []; for (let i = 0; i < 60 * 150 && !done(); i++) { hand(); seen.push(...r.step()); } expect(done()).toBe(true); return seen; };
const play = (level: DifficultyId, seed: number, careful = true) => { const r = new GlowRun(level, seed, 'Almo'), b = new Holder(r, careful), seen = until(r, () => r.over || r.time > 60, () => b.step()); return { r, seen }; };
const count = (seen: GlowEvent[], e: GlowEvent) => seen.filter((q) => q === e).length;
const open = (level: DifficultyId = 'recruit', seed = 1) => { const r = new GlowRun(level, seed, 'Almo'); until(r, () => r.time > OPENS + 0.05); return r; };
const hold = (r: GlowRun) => () => r.pull(MOUTH.x, MOUTH.y);

describe('getting the light into a Quasar Cannon', () => {
  it('goes the same way with the same seed', () => { expect(play('standard', 4).r.result).toEqual(play('standard', 4).r.result); });

  it.each(LEVELS)('%s: whoever lets go when it turns red gets all of it in, and it never gets away', (level) => {
    for (let seed = 1; seed < 9; seed++) {
      const { r, seen } = play(level, seed);
      expect(r.result).toMatchObject({ gulps: r.total, snaps: 0 }); expect(r.result.score).toBeGreaterThan(0.8); expect(r.late).toBe(false);
      for (const e of ['glow-done', 'glow-in', 'glow-dark', 'glow-told', 'quasar-away'] as const) expect(count(seen, e)).toBe(1);
      expect(count(seen, 'glow-gulp')).toBe(r.total - 1); expect(count(seen, 'glow-spit')).toBe(r.total - 1); expect(count(seen, 'glow-rage')).toBeGreaterThan(r.total - 1);
    }
  });
  it('whoever never lets go keeps landing on the floor', () => { for (const level of LEVELS) for (let seed = 1; seed < 5; seed++) { const a = play(level, seed), b = play(level, seed, false); expect(b.r.snaps).toBeGreaterThan(3); expect(b.r.result.score).toBeLessThan(a.r.result.score); } });

  it('goes where the finger is, and not without one', () => {
    for (const x of [-0.6, 0.6]) { const r = open(), from = { ...r.at }; until(r, () => r.time > OPENS + 0.8, () => r.pull(x, 2.4)); expect(Math.abs(r.at.x - x)).toBeLessThan(Math.abs(from.x - x)); }
    const r = open(); until(r, () => r.time > 60); expect(r.gulps).toBe(0); expect(r.rage).toBeNull(); expect(r.at.y).toBeGreaterThan(2.3);
  });
  it('a gulp makes it smaller, and the rest comes out at the top', () => {
    const r = open(), b = new Holder(r); expect(r.size).toBe(BIG); until(r, () => r.gulping, () => b.step()); const low = r.at.y, seen = until(r, () => !r.gulping, () => b.step());
    expect(seen).toContain('glow-gulp'); expect(r.size).toBeLessThan(BIG); until(r, () => r.time > r.spitAt + GULP); expect(r.at.y).toBeGreaterThan(low + 0.5);
    until(r, () => r.gulps === r.total - 1, () => b.step()); expect(r.size).toBeCloseTo(SMALL);
  });
  it('is seen coming before it fights, and the beam holds for a moment', () => {
    for (const level of LEVELS) { const r = open(level); until(r, () => !!r.rage, hold(r)); const warned = r.time; until(r, () => r.raging, hold(r)); expect(r.time - warned).toBeGreaterThan(0.35); until(r, () => r.down, hold(r)); expect(r.time - warned).toBeGreaterThan(0.75); expect(r.snaps).toBe(1); expect(r.pulling).toBe(false); }
  });
  it('letting go in time costs nothing but the way back up', () => { const r = open('veteran'); until(r, () => r.raging && r.strain > 0.4, hold(r)); r.lift(); until(r, () => !r.rage); expect(r.snaps).toBe(0); expect(r.strain).toBe(0); });
  it('goes in when the time is up, as big as it is', () => { const r = new GlowRun('standard', 1, 'Almo'), seen = until(r, () => r.over); expect(count(seen, 'glow-late')).toBe(1); expect(seen).not.toContain('glow-done'); expect(count(seen, 'glow-in')).toBe(1); expect(r.result.score).toBe(0); });
  it('waits for ever on Recruit', () => { const r = open(); until(r, () => r.time > 140); expect(r.doneAt).toBe(Infinity); });
  it('stays in the picture', () => { for (const level of LEVELS) for (let seed = 1; seed < 6; seed++) { const r = new GlowRun(level, seed, 'Almo'), b = new Holder(r, seed % 2 > 0); until(r, () => r.doneAt < Infinity || r.time > 50, () => { b.step(); expect(Math.abs(r.at.x) + r.size).toBeLessThan(FIELD.right + 0.001); expect(r.at.y + r.size).toBeLessThan(FIELD.high + 0.001); }); } });
  it('the arrow keys pull as well', () => { const r = open(); r.push = { x: 1, y: 0 }; const from = r.at.x; until(r, () => r.time > OPENS + 0.7); expect(r.at.x).toBeGreaterThan(from + 0.1); r.push = { x: 0, y: 0 }; r.step(); expect(r.pulling).toBe(false); });
});
