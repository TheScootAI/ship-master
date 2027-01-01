import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { Game } from '../src/game/game';
import { FLAG, GRAB, LOOSE, NEAT, OPENS, PIECES, SNAPPED, STITCHES, SewRun, WILD, ZOOM, lengthOf, worth, type SewEvent } from '../src/game/sew';
import { sewn, stitched, tallyOf } from '../src/ui/sew';

import { Sewer } from './sewer';

const LEVELS = ['recruit', 'standard', 'veteran'] as const, SEEDS = [1, 2, 3, 4];
const play = (level: DifficultyId, seed: number, ...how: number[]) => { const r = new SewRun(level, seed, 'Almo'), b = new Sewer(r, ...how), seen: SewEvent[] = []; for (let i = 0; i < 60 * 150 && !r.over; i++) { b.step(); seen.push(...r.step()); } return { r, seen }; };
const until = (r: SewRun, done: () => boolean, hand: () => void = () => {}) => { const seen: SewEvent[] = []; for (let i = 0; i < 60 * 90 && !done(); i++) { hand(); seen.push(...r.step()); } expect(done()).toBe(true); return seen; };
const count = (seen: SewEvent[], e: SewEvent) => seen.filter((q) => q === e).length;

describe('sewing the One True Flag', () => {
  /** Every spot of the chalk line of a piece. */
  const line = (r: SewRun, i: number) => Array.from({ length: Math.floor(lengthOf(i) / 0.005) }, (_, k) => r.spot(i, k * 0.005, r.way(k * 0.005, i)));
  it('has four lines on the cloth, each on the flag and without a jump', () => {
    for (const level of LEVELS) for (const seed of SEEDS) { const r = new SewRun(level, seed, 'Almo'); PIECES.forEach((_, i) => line(r, i).forEach((p, k, all) => {
      expect(p.x).toBeGreaterThan(0.02); expect(p.x).toBeLessThan(FLAG.long - 0.03); expect(Math.abs(p.y)).toBeLessThan(FLAG.high / 2 - 0.012); if (k) expect(Math.hypot(p.x - all[k - 1].x, p.y - all[k - 1].y) * ZOOM[i]).toBeLessThan(0.009);
    })); }
  });
  it('sews around the big star, between the yellow lines, and all the way around the globe', () => {
    for (const seed of SEEDS) {
      const r = new SewRun('standard', seed, 'Almo'), far = (i: number, x: number, y: number) => line(r, i).map((p) => Math.hypot(p.x - x, p.y - y)), angles = (i: number, x: number, y: number) => new Set(line(r, i).map((p) => Math.floor((Math.atan2(p.y - y, p.x - x) + Math.PI) / (Math.PI / 6)))).size;
      for (const q of far(3, 1.26, 0.03)) expect(q).toBeCloseTo(0.415, 3); expect(angles(3, 1.26, 0.03)).toBe(12);
      for (const q of far(2, 1.26, 0.042)) expect(q).toBeCloseTo(0.504, 3);
      const tips = far(1, 1.283, -0.6396); expect(Math.max(...tips)).toBeCloseTo(0.052, 2); expect(Math.min(...tips)).toBeCloseTo(0.0275, 2); expect(angles(1, 1.283, -0.6396)).toBe(12);
      for (const i of [1, 3]) { const a = r.spot(i, 0, 0), b = r.spot(i, lengthOf(i), 0); expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-6); } // it ends where it began
    }
  });
  it('nothing but the hand turns the cloth: without one it sews straight on, off the line and up to the edge of the flag', () => {
    for (const level of LEVELS) { const r = new SewRun(level, 2, 'Almo'); let a = r.at.a, seam = 0; until(r, () => r.time > 40, () => { if (r.seam !== seam) { seam = r.seam; a = r.at.a; } expect(r.at.a).toBe(a); r.hold(true); r.pull(r.nextPin); }); expect(r.each.length).toBe(1); expect(r.stitches.length).toBeLessThan(STITCHES / 2); } // the sleeve is nearly straight, but nobody gets around the star like that
  });
  it('slows down by itself in a tight turn, and runs on for a moment when the finger grabs again', () => {
    const r = new SewRun('standard', 1, 'Almo'); until(r, () => r.time > OPENS + 1, () => r.hold(true)); const v = r.v; for (let i = 0; i < 20; i++) { r.slide(0.08); r.step(); } expect(r.v).toBeLessThan(v * 0.35);
    for (let i = 0; i < 60; i++) r.step(); const fast = r.v; r.hold(false); for (let i = 0; i < GRAB * 60 - 2; i++) r.step(); expect(r.v).toBeGreaterThan(fast * 0.95);
  });
  it('the star can be done by a slow thumb: the machine waits for the turn at its points', () => {
    for (const level of ['standard', 'veteran'] as const) for (const seed of [1, 2, 3]) {
      const r = new SewRun(level, seed, 'Almo'), b = new Sewer(r, 0.35, 0.2, 0.22, 0.07), slide = r.slide.bind(r); r.slide = (by) => slide(Math.max(-0.035, Math.min(0.035, by))); // two radians a second
      until(r, () => r.each.length > 1 || r.time > 60, () => b.step()); expect(r.each[1]).toBeGreaterThan(0.75);
    }
  });
  it('a corner counts only when somebody sews there: cutting across the star does not finish it', () => {
    const r = new SewRun('recruit', 1, 'Almo'), b = new Sewer(r); until(r, () => r.seam === 1 && r.phase === 'sew', () => b.step()); until(r, () => r.time > r.startAt + 12, () => r.hold(true)); expect(r.each).toHaveLength(1);
  });
  it('leaves room to take out one pin after the other', () => {
    for (const level of LEVELS) for (const seed of SEEDS) { const { pins } = new SewRun(level, seed, 'Almo'); pins.forEach((p, i) => { const q = pins[i + 1]; if (q?.seam === p.seam) expect(q.at - p.at).toBeGreaterThan(0.15); }); }
  });
  it.each(LEVELS)('%s: someone who steers and takes the pins out sews on all four, neatly', (level) => {
    for (const seed of SEEDS) {
      const { r, seen } = play(level, seed);
      expect(r.result).toMatchObject({ pieces: 4, total: 4, snapped: 0 }); expect(r.late).toBe(false);
      expect(r.result.straight).toBeGreaterThan(0.8); expect(r.result.score).toBeGreaterThan(0.75); expect(r.result.score).toBeLessThanOrEqual(1);
      expect(count(seen, 'seam-done')).toBe(4); expect(count(seen, 'patch-on')).toBe(3); expect(count(seen, 'sew-pin')).toBe(r.rules.pins); expect(count(seen, 'sew-stitch')).toBe(r.stitches.length); expect(r.stitches.length).toBeLessThan(STITCHES);
      expect(seen.filter((e) => ['flag-up', 'flag-ready', 'flag-salute', 'sew-told', 'flag-away'].includes(e))).toEqual(['flag-up', 'flag-ready', 'flag-salute', 'sew-told', 'flag-away']);
    }
  });
  it.each(LEVELS)('%s: careful is worth more than rough, and rough more than not steering at all', (level) => {
    const mean = (...how: number[]) => SEEDS.reduce((n, s) => n + play(level, s, ...how).r.result.score, 0) / SEEDS.length, straight = () => { let n = 0; for (const s of SEEDS) { const r = new SewRun(level, s, 'Almo'); until(r, () => r.over || r.time > 80, () => { r.hold(true); r.pull(r.nextPin); r.salute(); }); n += r.result.score; } return n / SEEDS.length; };
    const good = mean(), rough = mean(0.2, 0.4, 0.22, 0.06), none = straight(); expect(good).toBeGreaterThan(rough); expect(rough).toBeGreaterThan(none); expect(rough).toBeGreaterThan(0.4); expect(none).toBeLessThan(0.35);
  });
  it('is the same run with the same seed and the same hands', () => { const a = play('veteran', 9).r, b = play('veteran', 9).r; expect(a.result).toEqual(b.result); expect(a.time).toBe(b.time); });
  it('runs only while it is held, faster and faster, and brakes when it is let go', () => {
    const r = new SewRun('standard', 1, 'Almo'); r.hold(true); until(r, () => r.time > OPENS - 0.1); expect(r.s).toBe(0);
    until(r, () => r.time > OPENS + 0.6, () => r.pull(r.nextPin)); const slow = r.v; expect(slow).toBeGreaterThan(0.1); until(r, () => r.time > OPENS + 2, () => r.pull(r.nextPin)); expect(r.v).toBeGreaterThan(slow);
    r.hold(false); for (let i = 0; i < 40; i++) r.step(); const at = r.s; for (let i = 0; i < 60; i++) r.step(); expect(r.s).toBe(at);
  });
  it('the cloth turns the way the finger goes: to the right, and the needle heads further left on it', () => {
    const r = new SewRun('standard', 1, 'Almo'), { a } = r.at; until(r, () => r.open); r.slide(0.5); for (let i = 0; i < 40; i++) r.step(); expect(r.at.a - a).toBeCloseTo(0.5, 3); r.slide(-1); for (let i = 0; i < 40; i++) r.step(); expect(r.at.a - a).toBeCloseTo(-0.5, 3);
  });
  it('the line winds a long way on every piece, and never faster than a thumb can follow', () => {
    for (const level of LEVELS) for (let seed = 1; seed < 40; seed++) for (let seam = 0; seam < 4; seam++) { const r = new SewRun(level, seed, 'Almo'), ways = Array.from({ length: Math.floor(lengthOf(seam) / 0.01) }, (_, i) => r.way(i * 0.01, seam)); expect(Math.max(...ways) - Math.min(...ways)).toBeGreaterThan(NEAT * 2); ways.forEach((w, i) => { if (i) expect(Math.abs(w - ways[i - 1]) / 0.01).toBeLessThan(0.75); }); expect(r.way(0)).toBeCloseTo(0, 6); }
  });
  it('the sleeve has another line than in the game before, to the other side first', () => {
    const g = new Game('recruit', 5); let last = -1, side = 0; for (let i = 0; i < 40; i++) { g.practice('trueflag'); const { hand, opens } = g.sew!; expect(opens).not.toBe(side); expect(Math.sign(g.sew!.way(0.1))).toBe(opens); side = opens; expect(hand).not.toBe(last); last = hand; g.sew = null; }
  });
  it('the flag hangs there until somebody salutes it, and only then it leaves', () => {
    const r = new SewRun('veteran', 1, 'Almo'); until(r, () => r.doneAt < Infinity, () => r.salute()); expect(r.salutedAt).toBe(Infinity); // not while it is sewn
    until(r, () => r.ready); for (let i = 0; i < 60 * 60; i++) r.step(); expect(r.ready).toBe(true); expect(r.ended).toBe(false); expect(r.over).toBe(false); const score = r.result.score;
    r.salute(); r.salute(); expect(r.ready).toBe(false); const seen = until(r, () => r.over); expect(count(seen, 'flag-salute')).toBe(1); expect(r.result.score).toBe(score);
  });
  it('never sews beside the flag, however hard it is pulled', () => {
    for (const way of [1, -1]) { const r = new SewRun('standard', 3, 'Almo'); until(r, () => r.over, () => { r.hold(true); r.slide(way * 0.002); r.pull(r.nextPin); r.salute(); }); for (const p of r.stitches) { expect(p.x).toBeGreaterThan(0); expect(Math.abs(p.y)).toBeLessThan(FLAG.high / 2 + 0.001); } expect(r.result.score).toBeLessThan(0.3); }
  });
  it('a pin that is still in breaks the needle, and the machine stands still until there is a new one', () => {
    const r = new SewRun('veteran', 2, 'Almo'), seen = until(r, () => r.snapped > 0, () => r.hold(true)); expect(seen).toContain('sew-snap'); expect(r.open).toBe(false); const at = r.s;
    expect(until(r, () => r.time > r.snapAt + SNAPPED - 0.05)).not.toContain('sew-needle'); expect(r.s).toBe(at); until(r, () => r.s > at + 0.05); expect(r.snapped).toBe(1); // the same pin does not count twice
  });
  it('on a Recruit it stops before a pin instead, and there is no clock', () => {
    const r = new SewRun('recruit', 2, 'Almo'); expect(r.timed).toBe(false); until(r, () => r.time > 12, () => r.hold(true)); expect(r.snapped).toBe(0); expect(r.s).toBeLessThan(r.nextPin!.at); expect(r.pull(r.nextPin)).toBe(true); const at = r.s; for (let i = 0; i < 60; i++) r.step(); expect(r.s).toBeGreaterThan(at);
  });
  it('a pin comes out once, and only from the piece that is being sewn', () => { const r = new SewRun('veteran', 1, 'Almo'), p = r.pins[0]; until(r, () => r.open); expect(r.pull(p)).toBe(true); expect(r.pull(p)).toBe(false); expect(r.pull(r.pins.find((q) => q.seam > 0))).toBe(false); expect(r.pull(undefined)).toBe(false); });
  it('when the time is up the rest goes on with tape, and nothing at all is worth nothing', () => {
    const r = new SewRun('veteran', 1, 'Almo'), seen = until(r, () => r.over, () => r.salute()); expect(seen).toContain('sew-late'); expect(r.result).toMatchObject({ pieces: 0, score: 0 }); expect(tallyOf(r.result)).toMatchObject({ title: 'Held together with tape', bad: true });
    const half = new SewRun('standard', 1, 'Almo'), bot = new Sewer(half); until(half, () => half.over, () => { if (half.each.length < 2 || half.ready) bot.step(); else half.hold(false); }); expect(half.result.pieces).toBe(2); expect(half.result.score).toBeGreaterThan(0.15); expect(half.result.score).toBeLessThan(0.6); expect(sewn(half.result)).toBe('held together with some tape');
  });
  it('says what became of it', () => {
    const r = { diver: 'Almo', pieces: 4, total: 4, straight: 0.95, each: [1, 0.9, 0.9, 1], snapped: 0, score: 0.95 };
    expect(tallyOf(r)).toMatchObject({ title: 'One true flag', bad: false }); expect(tallyOf({ ...r, straight: 0.7, each: [1, LOOSE - 0.1, 0.9, 0.8], snapped: 1 }).line).toBe('The big star hangs a bit loose. One needle lost to pins.'); expect(stitched(r)).toEqual(['4 of 4 pieces', ', 95% straight']); expect(sewn(r)).toBe('with 95% straight stitches');
    expect(worth(0)).toBe(1); expect(worth(NEAT)).toBe(1); expect(worth(-WILD)).toBe(0);
  });
  it('is played from the ship: from the list, all the way to the end', () => {
    const g = new Game('recruit', 5); g.practice('trueflag'); expect(g.sew).not.toBeNull(); const b = new Sewer(g.sew!); let n = 0;
    while (g.sew && n++ < 60 * 120) { b.step(); g.advance(1 / 60); } expect(g.lastSew!.pieces).toBe(4);
  });
});
