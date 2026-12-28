import { describe, expect, it } from 'vitest';
import { type DifficultyId } from '../src/game/config';
import { SpinRun, type SpinEvent } from '../src/game/spin';
import { Pusher } from './pusher';

const play = (level: DifficultyId, seed: number, bot: (r: SpinRun) => { step(): void } | null) => { const r = new SpinRun(level, seed, 'Almo'), b = bot(r), seen: SpinEvent[] = []; for (let i = 0; i < 60 * 120 && !r.over; i++) { b?.step(); seen.push(...r.step()); } return { r, seen }; };
const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
const seeds = Array.from({ length: 20 }, (_, i) => i + 1), levels: DifficultyId[] = ['recruit', 'standard', 'veteran'];

describe('breaking in the gun', () => {
  it('turns slowly at first, and twice as fast once it is broken in', () => {
    const { r } = play('standard', 3, (q) => new Pusher(q));
    expect(r.result.was).toBeGreaterThan(5); expect(r.result.turn).toBeLessThan(r.result.was * 0.7);
  });
  it.each(levels)('%s: a careful player gets nearly all of them', (level) => {
    const runs = seeds.map((s) => play(level, s, (r) => new Pusher(r)).r);
    expect(runs.every((r) => r.over)).toBe(true);
    expect(mean(runs.map((r) => r.result.down / r.result.total))).toBeGreaterThan(0.88);
    expect(mean(runs.map((r) => r.result.score))).toBeGreaterThan(0.72);
  });
  it('makes whoever pushes dizzy when it always goes the same way around, and turning back helps', () => {
    const r = new SpinRun('standard', 1, 'Almo'); while (r.time < 1.3) r.step();
    while (!r.falls && r.time < 20) { r.push(0.5); r.step(); }
    expect(r.falls).toBe(1); expect(r.fallen).toBe(true);
    r.push(1); expect(r.lead).toBe(0); // nobody is there to push
    const q = new SpinRun('standard', 1, 'Almo'); while (q.time < 1.3) q.step();
    while (q.spun < 0.7) { q.push(0.5); q.step(); }
    const was = q.spun; for (let i = 0; i < 90; i++) { q.push(-0.5); q.step(); } expect(q.spun).toBeLessThan(was - 0.2);
  });
  it('does nothing by itself: they arrive and paint it pink', () => {
    const { r } = play('veteran', 5, () => null);
    expect(r.painted).toBeGreaterThan(6); expect(r.result.score).toBeLessThan(0.15);
  });
  it('waits for a Recruit, however long it takes', () => {
    const r = new SpinRun('recruit', 2, 'Almo'); for (let i = 0; i < 60 * 180; i++) r.step();
    expect(r.phase).toBe('spin'); expect(r.painted).toBe(0); expect(r.standing.length).toBe(1);
  });
  it('can be played with two keys', () => {
    const r = new SpinRun('standard', 4, 'Almo'); while (r.time < 1.3) r.step();
    r.turning = 1; for (let i = 0; i < 60; i++) r.step(); expect(r.aim).toBeGreaterThan(0.5);
    r.turning = -1; for (let i = 0; i < 120; i++) r.step(); expect(r.aim).toBeLessThan(0.2);
  });
  it('plays the same twice, and leaves once', () => {
    const a = play('veteran', 9, (r) => new Pusher(r)), b = play('veteran', 9, (r) => new Pusher(r));
    expect(a.seen).toEqual(b.seen); expect(a.r.result).toEqual(b.r.result); expect(a.seen.filter((e) => e === 'gun-away').length).toBe(1);
  });
});
