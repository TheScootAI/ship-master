import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { BIG, FIELD, GlowRun, OPENS, REACH, SMALL, type GlowEvent } from '../src/game/glow';
import { Holder } from './holder';

const LEVELS: DifficultyId[] = ['recruit', 'standard', 'veteran'];
const until = (r: GlowRun, done: () => boolean, hand: () => void = () => {}) => { const seen: GlowEvent[] = []; for (let i = 0; i < 60 * 150 && !done(); i++) { hand(); seen.push(...r.step()); } expect(done()).toBe(true); return seen; };
const play = (level: DifficultyId, seed: number, careful = true, fast = 5) => { const r = new GlowRun(level, seed, 'Almo'), b = new Holder(r, careful, fast), seen = until(r, () => r.over, () => b.step()); return { r, seen }; };
const count = (seen: GlowEvent[], e: GlowEvent) => seen.filter((q) => q === e).length;
/** Goes around the light, `turns` times, at this distance from its edge. Nothing else happens meanwhile. */
const circle = (r: GlowRun, turns: number, gap = 0.17, from = 0) => { for (let i = 0; i <= 60 * Math.abs(turns); i++) { const a = from + (i / 60) * 6.283 * Math.sign(turns); r.draw(r.at.x + Math.cos(a) * (r.size + gap), r.at.y + Math.sin(a) * (r.size + gap)); } };
const open = (level: DifficultyId = 'recruit', seed = 1) => { const r = new GlowRun(level, seed, 'Almo'); until(r, () => r.time > OPENS + 0.05); return r; };

describe('getting the light into a Quasar Cannon', () => {
  it('goes the same way with the same seed', () => { expect(play('standard', 4).r.result).toEqual(play('standard', 4).r.result); });

  it('a ring around it holds it tighter, whichever way around', () => {
    for (const way of [1, -1]) { const r = open(); expect(r.size).toBe(BIG); circle(r, way); expect(r.rings).toBe(1); expect(r.size).toBeLessThan(BIG); expect(r.closed[0].way).toBe(way); }
  });
  it('a ring that is not closed is not a ring', () => { const r = open(); circle(r, 0.8); expect(r.rings).toBe(0); expect(r.round).toBeGreaterThan(0.8); r.lift(); expect(r.round).toBe(0); circle(r, 0.5); expect(r.rings).toBe(0); });
  it('a ring beside it is not a ring', () => { const r = open(); for (let i = 0; i <= 120; i++) r.draw(r.at.x + 0.9 + Math.cos(i / 20) * 0.15, r.at.y + Math.sin(i / 20) * 0.15); expect(r.rings).toBe(0); });
  it('burns through a line that goes through it', () => { const r = open(); for (let x = -0.8; x < 0.8; x += 0.05) r.draw(r.at.x + x, r.at.y); expect(r.snaps).toBe(1); expect(r.rings).toBe(0); });

  it('is small enough once all the rings are on, and goes in', () => {
    for (const level of LEVELS) { const r = open(level); for (let i = 0; i < r.total; i++) circle(r, 1); expect(r.size).toBeCloseTo(SMALL); const seen = until(r, () => r.over); for (const e of ['glow-done', 'glow-in', 'glow-dark', 'glow-told', 'quasar-away'] as const) expect(count(seen, e)).toBe(1); expect(r.result.score).toBeGreaterThan(0.95); }
  });

  it('warns before every tongue, and a tongue reaches only so far', () => {
    for (const level of LEVELS) { const r = open(level); until(r, () => r.flares.length > 0); const f = r.flares[0]; expect(r.out(f)).toBe(0); expect(f.outAt - r.time).toBeGreaterThan(0.45); until(r, () => r.out(f) === 1); r.lift(); circle(r, 1, REACH + 0.13); expect(r.snaps).toBe(0); expect(r.rings).toBe(1); }
  });
  it('a tongue takes only the part of the line behind it', () => {
    const r = open(); until(r, () => r.flares.length > 0); const f = r.flares[0]; circle(r, 0.7, 0.17, f.angle - 1.6); const long = r.line.length;
    until(r, () => r.snaps > 0); expect(r.line.length).toBeGreaterThan(long * 0.3); expect(r.line.length).toBeLessThan(long); expect(r.round).toBeGreaterThan(0);
  });

  it('shakes a ring off when nobody draws, but never the last of a third, and never on Recruit', () => {
    const r = open('standard'); circle(r, 1); circle(r, 1); const seen = until(r, () => r.doneAt < Infinity); expect(count(seen, 'glow-loose')).toBe(2); expect(r.rings).toBe(0);
    const q = open('standard'); for (let i = 0; i < 5; i++) circle(q, 1); until(q, () => q.doneAt < Infinity); expect(q.rings).toBe(4);
    const s = open(); circle(s, 1); until(s, () => s.time > 100); expect(s.rings).toBe(1); expect(s.doneAt).toBe(Infinity);
  });
  it('goes in when the time is up, as big as it is', () => { const r = new GlowRun('standard', 1, 'Almo'), seen = until(r, () => r.over); expect(count(seen, 'glow-late')).toBe(1); expect(seen).not.toContain('glow-done'); expect(count(seen, 'glow-in')).toBe(1); expect(r.result.score).toBe(0); });

  it('stays where a thumb can get around it', () => {
    for (const level of LEVELS) for (let seed = 1; seed < 6; seed++) { const r = new GlowRun(level, seed, 'Almo'), b = new Holder(r); until(r, () => r.doneAt < Infinity, () => { b.step(); const room = r.size + 0.2; expect(r.at.x - room).toBeGreaterThan(FIELD.left); expect(r.at.x + room).toBeLessThan(FIELD.right); expect(r.at.y + room).toBeLessThan(FIELD.high); expect(r.at.y - room).toBeGreaterThan(FIELD.low); }); }
  });

  it('pays somebody who looks out more than somebody who only goes around', () => {
    for (const level of LEVELS) { let a = 0, b = 0; for (let seed = 1; seed < 7; seed++) { a += play(level, seed).r.result.score; b += play(level, seed, false).r.result.score; } expect(a).toBeGreaterThan(b); }
  });
  it('the arrow keys draw as well', () => { const r = open(); r.turn = 1; until(r, () => r.rings === 2); r.turn = -1; until(r, () => r.rings === 3); expect(r.closed.at(-1)!.way).not.toBe(r.closed[0].way); });
});
