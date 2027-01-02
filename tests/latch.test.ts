import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { FLIGHT, LatchRun, OPENS, PAST, TRAVEL, type LatchEvent } from '../src/game/latch';
import { Puller } from './puller';

const LEVELS: DifficultyId[] = ['recruit', 'standard', 'veteran'];
const until = (r: LatchRun, done: () => boolean, hand: () => void = () => {}) => { const seen: LatchEvent[] = []; for (let i = 0; i < 60 * 150 && !done(); i++) { hand(); seen.push(...r.step()); } expect(done()).toBe(true); return seen; };
const play = (level: DifficultyId, seed: number, careful = true) => { const r = new LatchRun(level, seed, 'Almo'), b = new Puller(r, careful), seen = until(r, () => r.over, () => b.step()); return { r, seen }; };
const count = (seen: LatchEvent[], e: LatchEvent) => seen.filter((q) => q === e).length;
const open = (level: DifficultyId = 'recruit', seed = 1) => { const r = new LatchRun(level, seed, 'Almo'); until(r, () => r.time > OPENS + 0.05); return r; };
/** Pulls a rail this far beside the middle of its catch and holds it there. */
const to = (r: LatchRun, i: 0 | 1, beside = 0, ticks = 30) => { const a = r.rails[i]; r.grab(i, 0); const seen: LatchEvent[] = []; for (let n = 0; n < ticks; n++) { r.pull(i, -(r.catchAt(a) + beside - r.base(a)) * r.stiff(a)); seen.push(...r.step()); } return seen; };

describe('locking the rails of a Railgun', () => {
  it('goes the same way with the same seed', () => { expect(play('standard', 4).r.result).toEqual(play('standard', 4).r.result); });

  it('holds a rail that is let go inside its catch', () => {
    const r = open(); expect(count(to(r, 0), 'latch-ready')).toBe(1); r.letGo(0); expect(r.rails[0].locks).toBe(1); expect(r.misses).toBe(0);
    until(r, () => Math.abs(r.rails[0].depth - TRAVEL / r.catches) < 0.001); expect(r.rails[1].depth).toBe(0);
  });
  it('sends it flying when it is let go beside the catch, and it comes back', () => {
    const r = open(); to(r, 0); r.letGo(0); for (const beside of [-0.04, 0.04]) { to(r, 0, beside); const n = r.misses; r.letGo(0); expect(r.misses).toBe(n + 1); expect(r.last.slip).toBe(beside < 0 ? 'early' : 'far'); expect(r.grab(0, 0)).toBe(false); let top = 9; until(r, () => !r.loose(r.rails[0]), () => { top = Math.min(top, r.rails[0].depth); }); expect(top).toBeLessThan(0); expect(r.rails[0].locks).toBe(1); expect(r.rails[0].depth).toBeCloseTo(r.base(r.rails[0]), 1); }
    expect(FLIGHT).toBeLessThan(1);
  });
  it('a small pull is no mistake', () => { const r = open(); r.grab(1, 0); r.pull(1, -0.05); for (let i = 0; i < 20; i++) r.step(); r.letGo(1); expect(r.misses).toBe(0); until(r, () => Math.abs(r.rails[1].depth) < 0.001); });
  it('gets away by itself when it is pulled too far', () => { const r = open(); to(r, 0, PAST + 0.02); expect(r.misses).toBe(1); expect(r.last.slip).toBe('far'); expect(r.rails[0].thumb).toBeNull(); });
  it('gets away when it is held for too long, but never on Recruit', () => {
    for (const level of LEVELS) { const r = open(level); to(r, 0, 0, 60 * 6); expect(r.misses).toBe(level === 'recruit' ? 0 : 1); if (level !== 'recruit') expect(r.last.slip).toBe('tired'); }
  });
  it('forgives a thumb that slides while it lifts', () => { const r = open(); to(r, 0, 0.018, 30); r.pull(0, r.rails[0].thumb!.at - 0.03); r.step(); expect(r.ready(r.rails[0])).toBe(false); r.letGo(0); expect(r.rails[0].locks).toBe(1); });
  it('a thumb for each rail works too', () => { const r = open(); r.grab(0, 0); r.grab(1, 0); for (let n = 0; n < 30; n++) { for (const i of [0, 1] as const) r.pull(i, -(r.catchAt(r.rails[i]) * r.stiff(r.rails[i]))); r.step(); } r.letGo(0); r.letGo(1); expect(r.locks).toBe(2); });

  it('a catch can always be reached, and never lies over the one before it', () => {
    for (const level of LEVELS) { const r = new LatchRun(level, 1, 'Almo'), { sways, pace, room } = r.rules; expect(sways).toHaveLength(r.catches); expect(pace).toHaveLength(r.catches); for (const s of sways) { expect(r.step_ - s - room).toBeGreaterThan(r.step_ * 0.45); expect(s).toBeLessThan(PAST); } }
  });
  it('closes its clamps, hums and fires once all catches hold', () => {
    for (const level of LEVELS) { const { r, seen } = play(level, 2); expect(r.good).toBe(true); expect(r.misses).toBe(0); for (const e of ['latch-half', 'latch-last', 'latch-done', 'latch-hum', 'latch-fire', 'latch-told', 'railgun-away'] as const) expect(count(seen, e), e).toBe(1); expect(count(seen, 'latch-rib')).toBe(11); expect(r.result.score).toBeGreaterThan(0.9); }
  });
  it('goes as it is when the time is up', () => { const r = new LatchRun('standard', 1, 'Almo'), seen = until(r, () => r.over); expect(count(seen, 'latch-late')).toBe(1); expect(seen).not.toContain('latch-rib'); expect(seen).not.toContain('latch-done'); expect(r.result.score).toBe(0); });
  it('pays somebody who looks more than somebody who only pulls', () => { for (const level of LEVELS) { let a = 0, b = 0; for (let seed = 1; seed < 7; seed++) { a += play(level, seed).r.result.score; b += play(level, seed, false).r.result.score; } expect(a).toBeGreaterThan(b); } });
  it('the arrow keys pull as well', () => { const r = open(); r.side = 1; r.pulling = true; until(r, () => r.ready(r.rails[1])); r.letGo(1); r.pulling = false; expect(r.rails[1].locks).toBe(1); });
});
