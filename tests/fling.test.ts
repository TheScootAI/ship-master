import { describe, expect, it } from 'vitest';
import { type DifficultyId } from '../src/game/config';
import { FlingRun, OPENS, reachOf, REACH, TURN, VOLUNTEERS, type FlingEvent } from '../src/game/fling';
import { Flinger } from './flinger';

const play = (level: DifficultyId, seed: number, off: number | null) => { const r = new FlingRun(level, seed, 'Almo'), b = off === null ? null : new Flinger(r, off), seen: FlingEvent[] = []; for (let i = 0; i < 60 * 120 && !r.over; i++) { b?.step(); seen.push(...r.step()); } return { r, seen }; };
const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length, seeds = Array.from({ length: 16 }, (_, i) => i + 1), levels: DifficultyId[] = ['recruit', 'standard', 'veteran'];
const ready = (level: DifficultyId = 'standard') => { const r = new FlingRun(level, 1, 'Almo'); while (!r.standing.length) r.step(); return r; };

describe('playing with the gun', () => {
  it.each(levels)('%s: a good aim gets all the tanks', (level) => {
    const runs = seeds.map((s) => play(level, s, 0.3).r);
    expect(runs.every((r) => r.over && r.down === r.total)).toBe(true); expect(mean(runs.map((r) => r.result.score))).toBeGreaterThan(0.85);
  });
  it('flies further the further it is pulled, and to the side it points', () => {
    expect(reachOf(0)).toBe(REACH[0]); expect(reachOf(1)).toBe(REACH[1]);
    const r = ready(); r.draw(0.5, 1); expect(r.spot.x).toBeGreaterThan(2); expect(r.turn).toBeCloseTo(TURN); r.draw(3, -9); expect(r.pull).toBe(1); expect(r.turn).toBeCloseTo(-TURN);
  });
  it('flings nobody for a touch, for a pull that is taken back, or before the next one is on', () => {
    const r = ready(); r.draw(0.03, 0); r.release(); r.draw(0.6, 0); r.cancel(); r.release(); expect(r.flights.length).toBe(0);
    r.draw(0.6, 0); r.release(); r.draw(0.6, 0); r.release(); expect(r.flights.length).toBe(1);
    for (let i = 0; i < 60; i++) r.step(); r.draw(0.6, 0); r.release(); expect(r.flights.length).toBe(2); expect(r.flights[1].who).toBe(1); expect(r.next).toBe(2 % VOLUNTEERS);
  });
  it('leaves a hole where they went through', () => {
    const { r } = play('standard', 2, 0.6), hit = r.flights.filter((f) => f.tank);
    expect(hit.length).toBe(r.total); for (const f of hit) { expect(f.tank!.downAt).toBeGreaterThanOrEqual(f.lands); expect(Math.abs(f.tank!.hole)).toBeLessThanOrEqual(0.75); }
  });
  it('is over when the time is, but only once everybody has landed', () => {
    const { r } = play('veteran', 1, null); expect(r.doneAt).toBeCloseTo(OPENS + r.seconds, 1); expect(r.result.score).toBe(0);
    const q = new FlingRun('veteran', 1, 'Almo'); while (q.time < OPENS + q.seconds - 0.2) q.step(); q.draw(1, 0); q.release(); while (q.phase !== 'done') q.step(); expect(q.doneAt).toBeGreaterThanOrEqual(q.flights[0].lands);
  });
  it('has somebody in the air before anybody touches it, and does not count that', () => {
    const r = new FlingRun('standard', 1, 'Almo'), seen: FlingEvent[] = []; while (r.time < r.before.lands + 0.1) seen.push(...r.step()); expect(seen.filter((e) => e === 'fling' || e === 'fling-miss')).toEqual(['fling', 'fling-miss']); expect(r.result.flung).toBe(0); expect(r.loaded).toBe(true);
  });
  it('goes on until the call comes in, once, and then the gun leaves', () => {
    const { r, seen } = play('standard', 3, 0.3); expect(seen.filter((e) => e === 'call-in' || e === 'gun-away')).toEqual(['call-in', 'gun-away']);
    expect(r.doneAt).toBeGreaterThan(Math.max(...r.tanks.map((q) => q.downAt!)) + 0.7); expect(r.flights.every((f) => f.lands <= r.doneAt)).toBe(true);
    const n = r.flights.length; r.draw(1, 0); r.release(); expect(r.flights.length).toBe(n);
  });
  it('waits for a Recruit', () => { const r = new FlingRun('recruit', 1, 'Almo'); for (let i = 0; i < 60 * 180; i++) r.step(); expect(r.phase).toBe('fling'); });
  it('can be played with keys', () => { const r = ready(); r.keys = { x: 1, y: 1 }; for (let i = 0; i < 45; i++) r.step(); r.keys = { x: 0, y: 0 }; expect(r.pull).toBeGreaterThan(0.4); expect(r.turn).toBeGreaterThan(0.1); r.release(); expect(r.flights.length).toBe(1); });
  it('pays less for bad aim, and plays the same twice', () => {
    expect(mean(seeds.map((s) => play('standard', s, 2.6).r.result.score))).toBeLessThan(0.8); expect(play('veteran', 7, 1).seen).toEqual(play('veteran', 7, 1).seen);
  });
});
