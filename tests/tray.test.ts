import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { BACK, LIFTS, OPENS, PAIR, REACH, TUBES, TrayRun, VOLLEY, type TrayEvent } from '../src/game/tray';
import { Loader } from './loader';

const LEVELS: DifficultyId[] = ['recruit', 'standard', 'veteran'];
const until = (r: TrayRun, done: () => boolean, hand: () => void = () => {}) => { const seen: TrayEvent[] = []; for (let i = 0; i < 60 * 150 && !done(); i++) { hand(); seen.push(...r.step()); } expect(done()).toBe(true); return seen; };
const play = (level: DifficultyId, seed: number, careful = true) => { const r = new TrayRun(level, seed, 'Almo'), b = new Loader(r, careful), seen = until(r, () => r.over, () => b.step()); return { r, seen }; };
const count = (seen: TrayEvent[], e: TrayEvent) => seen.filter((q) => q === e).length;

describe('feeding a Rocket Sentry', () => {
  it('goes the same way with the same seed', () => { expect(play('standard', 4).r.result).toEqual(play('standard', 4).r.result); });

  it.each(LEVELS)('%s: somebody careful feeds it to the end and never flies, until it is over', (level) => {
    for (let seed = 1; seed < 7; seed++) {
      const { r, seen } = play(level, seed);
      expect(r.result).toMatchObject({ down: r.total, blasts: 0 }); expect(r.result.score).toBeGreaterThan(0.85);
      expect(seen).toContain('late-bot'); expect(count(seen, 'blasted')).toBe(1); expect(r.encore).not.toBeNull(); // the last one is a joke and costs nothing
      expect(count(seen, 'trays-told')).toBe(1); expect(count(seen, 'rockets-away')).toBe(1);
    }
  });

  it('sends somebody careless into the lockers, and that costs something', () => {
    for (const level of LEVELS) for (let seed = 1; seed < 5; seed++) { const a = play(level, seed), b = play(level, seed, false); expect(b.r.result.blasts).toBeGreaterThan(3); expect(b.r.result.score).toBeLessThan(a.r.result.score); expect(count(b.seen, 'locker-in')).toBe(b.r.result.blasts + +!!b.r.encore); }
  });

  it('fires two at a time, two volleys to a tray, and reloads itself', () => {
    expect(TUBES).toBe(2 * VOLLEY * PAIR);
    const { r, seen } = play('standard', 2); expect(count(seen, 'tray-out')).toBeGreaterThanOrEqual(r.total / 2 - 1); expect(seen.indexOf('tray-up')).toBeGreaterThan(seen.indexOf('tray-out'));
  });

  it('stops when nobody brings a tray, and waits for ever on Recruit', () => {
    const r = new TrayRun('recruit', 1, 'Almo'), seen = until(r, () => r.time > 140); expect(r.phase).toBe('dry'); expect(r.down).toBe(2); expect(count(seen, 'tray-dry')).toBe(1);
    const q = new TrayRun('standard', 1, 'Almo'), late = until(q, () => q.over); expect(late).toContain('trays-late'); expect(late).not.toContain('late-bot'); expect(q.result.score).toBeLessThan(0.2);
  });

  it('reaches exactly as far as the floor shows', () => {
    const r = new TrayRun('standard', 1, 'Almo'); until(r, () => r.phase === 'warn'); const s = Math.sin(r.aim), c = Math.cos(r.aim);
    expect(r.behind(-s * 2, -c * 2)).toBe(true); expect(r.behind(-s * (REACH + 0.1), -c * (REACH + 0.1))).toBe(false); expect(r.behind(s * 2, c * 2)).toBe(false); expect(r.behind(-s * 2 + c * 1.5, -c * 2 - s * 1.5)).toBe(false);
  });

  it('starts where nothing can happen to somebody who only looks', () => { for (const level of LEVELS) for (let seed = 1; seed < 20; seed++) { const r = new TrayRun(level, seed, 'Almo'); until(r, () => r.down === 1); expect(r.blasts).toHaveLength(0); } });

  it('warns before every blast, long enough to step out of it', () => {
    for (const level of LEVELS) for (let seed = 1; seed < 5; seed++) {
      const r = new TrayRun(level, seed, 'Almo'); until(r, () => r.phase === 'warn'); r.man.x = r.spot.x; r.man.z = r.spot.z;
      const side = Math.sign(r.aim) || 1, x = Math.cos(r.aim) * side, z = -Math.sin(r.aim) * side; r.step(); for (let i = 0; i < 12; i++) r.step(); // a fifth of a second to notice
      until(r, () => r.phase === 'turn', () => r.steer(x, z)); expect(r.blasts).toHaveLength(0);
    }
  });

  it('a tap sends them to a place, and a lift gives them a tray', () => {
    const r = new TrayRun('recruit', 1, 'Almo'); until(r, () => r.time > OPENS + 0.05); const i = r.man.x > 0 ? 1 : 0; r.go(LIFTS[i].x, LIFTS[i].z); until(r, () => !!r.holds); expect(r.holds).toBe('rockets'); expect(r.ready(i)).toBe(false);
  });

  it('a tap on the far side of the sentry leads around it, and a tap on the sentry leads behind it', () => {
    for (const [x, z] of [[2, 1.2], [1.8, 0.9], [0, 1.4], [2.08, -0.45]]) { const r = new TrayRun('recruit', 1, 'Almo'); until(r, () => r.time > OPENS + 0.05); r.man.x = -1.1; r.man.z = -0.5; r.go(x, z); const from = r.time; until(r, () => !r.goal); expect(r.time - from).toBeLessThan(1.6); expect(r.man.x).toBeGreaterThan(-0.2); }
    const r = new TrayRun('recruit', 1, 'Almo'); until(r, () => r.time > OPENS + 0.05); r.go(0, 0); expect(r.goal).toEqual(r.spot);
  });

  it('puts a tray in from behind, and only when there is room', () => {
    const r = new TrayRun('recruit', 1, 'Almo'), b = new Loader(r); until(r, () => r.loaded === 1, () => b.step()); expect(Math.hypot(r.man.x, r.man.z)).toBeLessThan(BACK + 0.6); expect(r.lap).not.toBeNull();
  });

  it('somebody in the kitchen mixes up one tray, and it is fired like any other', () => {
    let lunches = 0; for (let seed = 1; seed < 9; seed++) { const { r, seen } = play('standard', seed); lunches += +seen.includes('food-hit'); expect(r.targets.filter((t) => t.lunch).length).toBeLessThanOrEqual(2); } expect(lunches).toBeGreaterThan(0);
  });
});
