import { describe, expect, it } from 'vitest';
import { STACK, type DifficultyId } from '../src/game/config';
import { COURSES, CREW, StackRun, WALL, type StackEvent } from '../src/game/stack';
import { Mason } from './mason';

const play = (level: DifficultyId, seed: number, off: number | null) => { const r = new StackRun(level, seed, 'Almo'), b = off === null ? null : new Mason(r, off), seen: StackEvent[] = []; for (let i = 0; i < 60 * 120 && !r.over; i++) { b?.step(); seen.push(...r.step()); } return { r, seen }; };
/** Lets go as soon as the crane is this far from the middle of the wall. */
const at = (r: StackRun, off: number) => { const n = r.courses.length + r.misses + +!!r.launcher; for (let i = 0; i < 900 && r.courses.length + r.misses + +!!r.launcher === n; i++) { if (r.loaded && Math.abs(r.x - (r.under.from + r.under.to) / 2 - off) < 0.03) r.drop(); r.step(); } };
const levels: DifficultyId[] = ['recruit', 'standard', 'veteran'];

describe('laying the wall', () => {
  it.each(levels)('%s: steady hands build all of it, and keep everybody clean', (level) => {
    for (let s = 1; s <= 12; s++) { const { r } = play(level, s, 0.03); expect(r.over).toBe(true); expect(r.result.courses).toBe(COURSES); expect(r.result.launcher).toBe(true); expect(r.result.saved).toBe(CREW.length); expect(r.result.score).toBeGreaterThan(0.8); }
  });
  it('breaks off what hangs over, and the next course is that much shorter', () => {
    const r = new StackRun('standard', 1, 'Almo'); at(r, 0.5);
    expect(r.courses.length).toBe(1); expect(r.courses[0].to).toBeCloseTo(WALL / 2, 5); expect(r.width).toBeCloseTo(WALL - 0.5, 1); expect(r.rubble[0].side).toBe(1);
  });
  it('gives half a brick back for two perfect ones in a row', () => {
    const r = new StackRun('standard', 1, 'Almo'); at(r, 0.6); const was = r.width;
    at(r, 0); expect(r.width).toBeCloseTo(was, 5); at(r, 0); expect(r.width).toBeCloseTo(was + 0.1875, 5); expect(r.perfect).toBe(2);
  });
  it('only blackens whoever has no wall in front', () => {
    const r = new StackRun('veteran', 1, 'Almo'); at(r, 0.9); while (r.phase === 'bricks') at(r, 0.09);
    const { cover } = r.result; expect(cover[0]).toBeLessThan(0.3); expect(cover.at(-1)).toBeGreaterThan(0.95); expect([...cover].sort((a, b) => a - b)).toEqual(cover);
  });
  it('tests whatever is there when the time is up, even nothing', () => {
    const { r, seen } = play('standard', 1, null);
    expect(r.testAt).toBeCloseTo(1.2 + STACK.standard.seconds, 1); expect(r.result).toMatchObject({ courses: 0, saved: 0, launcher: false, score: 0 }); expect(seen).toEqual(['wall-test', 'wall-bang', 'wall-down', 'wall-away']);
  });
  it('waits for a Recruit', () => { const r = new StackRun('recruit', 1, 'Almo'); for (let i = 0; i < 60 * 180; i++) r.step(); expect(r.phase).toBe('bricks'); });
  it('pays less for sloppy work, and plays the same twice', () => {
    expect(play('veteran', 3, 0.35).r.result.score).toBeLessThan(play('veteran', 3, 0.02).r.result.score - 0.05);
    expect(play('veteran', 7, 0.1).seen).toEqual(play('veteran', 7, 0.1).seen);
  });
});
