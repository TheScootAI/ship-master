import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { GRENADES, HushRun, OPENS, REACH, type HushEvent } from '../src/game/hush';
import { Breather } from './breather';

const LEVELS: DifficultyId[] = ['recruit', 'standard', 'veteran'];
const until = (r: HushRun, done: () => boolean, hand: () => void = () => {}) => { const seen: HushEvent[] = []; for (let i = 0; i < 60 * 150 && !done(); i++) { hand(); seen.push(...r.step()); } expect(done()).toBe(true); return seen; };
const play = (level: DifficultyId, seed: number, careful = true) => { const r = new HushRun(level, seed, 'Almo'), b = new Breather(r, careful), seen = until(r, () => r.over, () => b.step()); return { r, seen }; };
const count = (seen: HushEvent[], e: HushEvent) => seen.filter((q) => q === e).length;
const at = (stage: 'out' | 'in', level: DifficultyId = 'recruit') => { const r = new HushRun(level, 1, 'Almo'), b = new Breather(r); until(r, () => r.stage === stage && r.time > OPENS, () => b.step()); r.letGo(); return r; };
const hold = (r: HushRun) => { if (!r.held) r.grab(300); r.pull(300 - r.way * REACH); };

describe('a peaceful circle for the De-Escalator', () => {
  it('goes the same way with the same seed', () => { expect(play('standard', 4).r.result).toEqual(play('standard', 4).r.result); });
  it('turns all six for somebody who breathes along, without one going off', () => {
    for (const level of LEVELS) for (let seed = 1; seed < 9; seed++) { const { r, seen } = play(level, seed); expect(r.peace, `${level} ${seed}`).toBe(GRENADES); expect(r.upsets).toBe(0); expect(r.late).toBe(false); for (const e of ['hush-half', 'hush-last', 'hush-done', 'hush-stun', 'hush-told', 'deescalator-away'] as const) expect(count(seen, e), e).toBe(1); expect(r.result.score).toBeGreaterThan(0.8); if (r.timed) expect(r.secondsLeft).toBeGreaterThan(3); }
  });
  it('moves only while they breathe out', () => {
    const r = at('out'); until(r, () => !r.out); for (let i = 0; i < 12; i++) r.step(); const was = r.moved; for (let i = 0; i < 12; i++) { hold(r); r.step(); } expect(r.moved).toBe(was); expect(r.upset).toBeGreaterThan(0);
    r.letGo(); until(r, () => r.out); for (let i = 0; i < 20; i++) { hold(r); r.step(); } expect(r.moved).toBeGreaterThan(was);
  });
  it('the first moment of a breath is free', () => { for (const level of LEVELS) { const r = at('out', level); until(r, () => !r.out, () => hold(r)); for (let i = 0; i < 6; i++) { hold(r); r.step(); } expect(r.upset).toBe(0); } });
  it('the death goes bang and a new grenade comes, the peace only gives a shock', () => {
    for (const [stage, kind, back] of [['out', 'bang', 'pass'], ['in', 'zap', 'in']] as const) { const r = at(stage), seen: HushEvent[] = []; seen.push(...until(r, () => r.upsets === 1, () => { if (!r.out) hold(r); else r.letGo(); })); expect(r.last.kind).toBe(kind); expect(count(seen, `hush-${kind}`)).toBe(1); expect(r.peace).toBe(0); until(r, () => r.stage !== 'shock'); expect(r.stage).toBe(back); expect(r.moved).toBe(0); }
  });
  it('the wrong way does nothing, and a tap does not either', () => { const r = at('out'); until(r, () => r.out); r.grab(300); r.pull(300 + REACH); for (let i = 0; i < 20; i++) r.step(); expect(r.moved).toBe(0); r.pull(300 + REACH - 4); for (let i = 0; i < 20; i++) r.step(); expect(r.moved).toBe(0); });
  it('a thumb that turns around pulls at once', () => { const r = at('out'); r.grab(300); r.pull(100); r.pull(100 + REACH); expect(r.effort).toBe(0); r.pull(100); expect(r.effort).toBe(1); });
  it('warns before everybody gasps, and it is always long enough to let go', () => {
    for (const level of LEVELS) for (let seed = 1; seed < 6; seed++) {
      const r = new HushRun(level, seed, 'Almo'), b = new Breather(r); let warned = -1, gasps = 0;
      until(r, () => r.over, () => { b.step(); }); const q = new HushRun(level, seed, 'Almo'), c = new Breather(q); for (let i = 0; i < 9000 && !q.over; i++) { c.step(); for (const e of q.step()) { if (e === 'hush-tickle' || e === 'hush-alarm') warned = q.time; if (e === 'hush-sneeze' || e === 'hush-guns') { expect(q.time - warned).toBeGreaterThan(0.5); gasps++; } } } expect(gasps).toBeGreaterThan(0); expect(b).toBeTruthy();
    }
  });
  it('calm people breathe out for longer', () => { const r = at('out'); const first = r.breathFor; r.calm = 1; until(r, () => !r.out); until(r, () => r.out); expect(r.breathFor).toBeGreaterThan(first * 0.99); r.calm = 0; until(r, () => !r.out); until(r, () => r.out); expect(r.breathFor).toBeCloseTo(r.rules.out[0], 1); });
  it('goes as it is when the time is up', () => { const r = new HushRun('standard', 1, 'Almo'), seen = until(r, () => r.over); expect(count(seen, 'hush-late')).toBe(1); expect(seen).not.toContain('hush-done'); expect(r.result.score).toBe(0); });
  it('pays somebody who breathes along more than somebody who just pulls', () => { for (const level of LEVELS) { let a = 0, b = 0; for (let seed = 1; seed < 7; seed++) { a += play(level, seed).r.result.score; b += play(level, seed, false).r.result.score; } expect(a).toBeGreaterThan(b); } });
  it('the arrow keys work as well', () => { const r = at('out'); until(r, () => r.stage === 'in' && r.upsets === 0, () => { r.push = r.out ? r.way : 0; }); r.push = 1; for (let i = 0; i < 9; i++) r.step(); expect(r.effort).toBe(0); });
});
