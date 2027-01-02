import { describe, expect, it } from 'vitest';
import { CURL, type DifficultyId } from '../src/game/config';
import { CurlRun, DAZED, OVER_AT, SWAP, type CurlEvent } from '../src/game/curl';
import { Lifter } from './lifter';

const play = (level: DifficultyId, seed: number, good = true, off = 0, most = 120) => { const r = new CurlRun(level, seed, 'Almo'), bot = new Lifter(r, good, off), seen: CurlEvent[] = []; for (let n = 0; n < most * 60 && !r.over; n++) { bot.step(); seen.push(...r.step()); } return { r, seen }; };
const until = (r: CurlRun, ok: (r: CurlRun) => boolean) => { const seen: CurlEvent[] = []; for (let n = 0; n < 1200 && !ok(r); n++) seen.push(...r.step()); expect(ok(r)).toBe(true); return seen; };

describe('pumping up for the Commando', () => {
  it('can be done with time to spare on every level', () => {
    for (const level of Object.keys(CURL) as DifficultyId[]) for (let seed = 1; seed < 30; seed++) {
      const { r, seen } = play(level, seed);
      expect(r.over).toBe(true); expect(r.good).toBe(true); expect(r.slips).toBe(0); expect(r.result.score).toBeGreaterThan(0.9);
      expect(seen.filter((e) => e === 'curl-rep')).toHaveLength(r.total); expect(seen.filter((e) => e === 'commando-away')).toHaveLength(1);
      if (r.timed) expect(r.used).toBeLessThan(r.seconds * 0.8);
    }
  });
  it('makes the arms grow, one set after the other', () => {
    const { r, seen } = play('standard', 3); expect(r.pump(0)).toBe(1); expect(r.pump(1)).toBe(1); expect(r.arms).toBeGreaterThan(50);
    expect(seen.indexOf('curl-swap')).toBeLessThan(seen.indexOf('curl-ready')); expect(seen.indexOf('curl-pose')).toBeLessThan(seen.indexOf('curl-photo')); expect(seen.indexOf('curl-photo')).toBeLessThan(seen.indexOf('curl-yell')); expect(seen.indexOf('curl-yell')).toBeLessThan(seen.indexOf('curl-lie'));
  });
  it('hits a chin when nobody lets go, and that costs a moment', () => {
    const r = new CurlRun('standard', 5, 'Almo'); until(r, (q) => q.open); r.press(); const seen = until(r, (q) => q.bonkAt > 0);
    expect(seen).toContain('curl-bonk'); expect(r.count).toBe(0); expect(r.held).toBe(false); r.press(); expect(r.held).toBe(false);
    const at = r.time; until(r, (q) => q.time > at + DAZED + 0.05); r.press(); expect(r.held).toBe(true);
  });
  it('does not count what is let go too early or too late, or a half rep', () => {
    const r = new CurlRun('recruit', 5, 'Almo'); until(r, (q) => q.open); r.press(); until(r, (q) => q.p > 0.4); r.release(); expect(r.count).toBe(0); expect(r.last.what).toBe('short');
    r.press(); until(r, (q) => q.p > q.top.at + q.top.half + 0.01); r.release(); expect(r.count).toBe(0); expect(r.last.what).toBe('over');
    until(r, (q) => q.p < q.top.at - q.top.half && !q.held); r.press(); until(r, (q) => q.inside(q.top)); r.release(); expect(r.count).toBe(1);
    until(r, (q) => q.p < 0.5); r.press(); expect(r.last.what).toBe('cheat'); until(r, (q) => q.inside(q.top)); r.release(); expect(r.count).toBe(1);
  });
  it('gives a bonus for a push on the way back', () => {
    const r = new CurlRun('standard', 9, 'Almo'); until(r, (q) => q.open); r.press(); until(r, (q) => q.inside(q.top)); r.release(); until(r, (q) => q.inside(q.low)); r.press(); expect(r.turned[0]).toBe(1); expect(r.last.what).toBe('turn');
  });
  it('ends by itself, also when nobody does anything', () => {
    const r = new CurlRun('veteran', 2, 'Almo'); for (let n = 0; n < 60 * 60 && !r.over; n++) r.step(); expect(r.over).toBe(true); expect(r.late).toBe(true); expect(r.result.score).toBe(0); expect(r.arms).toBeLessThan(25);
    expect(new CurlRun('recruit', 2, 'Almo').secondsLeft).toBe(Infinity);
  });
  it('tells a good one from a poor one', () => { for (let seed = 1; seed < 12; seed++) { const a = play('standard', seed).r.result.score, b = play('standard', seed, false).r.result.score; expect(b).toBeLessThan(a - 0.1); } });
  it('has a break between the sets that the clock does not count', () => { const { r } = play('veteran', 7); expect(r.time - r.used).toBeGreaterThan(OVER_AT + SWAP); });
});
