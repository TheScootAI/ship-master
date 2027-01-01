import { describe, expect, it } from 'vitest';
import { BellRun, CHARGES, HAMMER, OPENS, POINTS, TRIES, type BellEvent } from '../src/game/bell';
import type { DifficultyId } from '../src/game/config';
import { Game } from '../src/game/game';
import { belled, hammered, tallyOf } from '../src/ui/bell';
import { send } from './drive';
import { Ringer } from './ringer';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const until = (r: BellRun, done: () => boolean, hand: () => void = () => {}) => { const seen: BellEvent[] = []; for (let i = 0; i < 60 * 120 && !done(); i++) { hand(); seen.push(...r.step()); } expect(done()).toBe(true); return seen; };
const play = (level: DifficultyId, seed: number, every = 0.16, off = 0.02) => { const r = new BellRun(level, seed, 'Almo'), b = new Ringer(r, every, off), seen = until(r, () => r.over, () => b.step()); return { r, seen }; };
/** Up to a place in the run, with good hands. */
const at = (level: DifficultyId, done: (r: BellRun) => boolean, seed = 1) => { const r = new BellRun(level, seed, 'Almo'), b = new Ringer(r); until(r, () => done(r), () => b.step()); return r; };

describe('testing the Breaching Hammer at the fair', () => {
  it.each(LEVELS)('%s: good hands break the bell and pack everything', (level) => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { r, seen } = play(level, seed);
      expect(r.result).toMatchObject({ rang: true, charges: CHARGES }); expect(r.late).toBe(false); expect(r.result.score).toBeGreaterThan(0.8); expect(r.result.score).toBeLessThanOrEqual(1);
      expect(seen.filter((e) => ['bell-hit', 'barrel-comes', 'charge-on', 'bell-bang', 'bell-pod', 'hammer-in', 'hammer-away', 'bell-told'].includes(e))).toEqual(['bell-hit', 'bell-hit', 'bell-hit', 'barrel-comes', 'charge-on', 'bell-bang', 'bell-pod', 'hammer-in', 'hammer-away', 'bell-told']);
    }
  });
  it('never rings by hand, not even for the best swing there is', () => {
    for (const level of LEVELS) for (let seed = 0; seed < 12; seed++) {
      const r = new BellRun(level, seed, 'Almo'), b = new Ringer(r, 0.05, 0); let top = 0;
      const seen = until(r, () => r.phase === 'fit', () => { b.step(); top = Math.max(top, r.puck); });
      expect(top).toBeGreaterThan(0.9); expect(top).toBeLessThan(1); expect(r.best).toBeLessThan(POINTS); expect(seen).not.toContain('bell-bang'); expect(r.result.rang).toBe(false);
    }
  });
  it('comes closer every time', () => { const h = at('standard', (r) => r.phase === 'barrel').swings.map((s) => s.height); expect(h).toHaveLength(TRIES); expect(h[1]).toBeGreaterThan(h[0]); expect(h[2]).toBeGreaterThan(h[1]); });
  it('loses what is charged when nobody taps', () => { const r = new BellRun('standard', 1, 'Almo'); until(r, () => r.time > OPENS + 0.1); r.tap(); r.tap(); r.tap(); const p = r.power; expect(p).toBeGreaterThan(0.2); for (let i = 0; i < 60; i++) r.step(); expect(r.power).toBeLessThan(p); });
  it('does not swing for somebody who is still tapping when the needle starts', () => {
    const r = at('standard', (q) => q.phase === 'aim'); for (let i = 0; i < 40; i++) { if (i % 8 === 0) r.tap(); r.step(); } expect(r.phase).toBe('aim');
    for (let i = 0; i < 15; i++) r.step(); r.tap(); expect(r.phase).toBe('swing');
  });
  it('counts a bad swing too, and a very bad one is a foot', () => {
    const r = at('veteran', (q) => q.phase === 'aim'); until(r, () => r.ready && Math.abs(r.needle - r.green.at) > 0.3); r.tap(); expect(r.swing!.clean).toBe(false); expect(r.swing!.height).toBeLessThan(0.4);
    const seen = until(r, () => r.phase !== 'swing'); expect(seen).toContain(r.swing!.good < 0.2 ? 'bell-foot' : 'bell-hit'); expect(r.round).toBe(1);
    expect(play('standard', 3, 0.16, 0.3).seen).toContain('bell-foot'); expect(play('standard', 3, 0.16, 0.3).r.result.score).toBeLessThan(play('standard', 3).r.result.score - 0.1);
  });
  it('stops the clock while there is nothing to do', () => {
    const r = at('standard', (q) => q.phase === 'barrel'), left = r.secondsLeft; until(r, () => r.phase === 'fit'); expect(r.secondsLeft).toBeCloseTo(left, 1); for (let i = 0; i < 30; i++) r.step(); expect(r.secondsLeft).toBeCloseTo(left - 0.5, 1);
    const b = at('standard', (q) => q.bangAt < Infinity), was = b.secondsLeft; until(b, () => b.open); expect(b.secondsLeft).toBeCloseTo(was, 1);
  });
  it('sends the pod as it is when the time is up, and never on a Recruit', () => {
    const r = new BellRun('standard', 1, 'Almo'), seen = until(r, () => r.over); expect(seen).toEqual(expect.arrayContaining(['bell-last', 'bell-late', 'hammer-away'])); expect(r.result).toMatchObject({ rang: false, charges: 0, score: 0 });
    const h = at('veteran', (q) => q.charges === 4); until(h, () => h.over); expect(h.late).toBe(true); expect(h.result).toMatchObject({ rang: true, charges: 4 });
    const q = new BellRun('recruit', 1, 'Almo'); for (let i = 0; i < 60 * 180; i++) q.step(); expect(q.phase).toBe('charge');
  });
  it('takes one charge for the hammer, and everything in the pod only once', () => {
    const r = at('standard', (q) => q.phase === 'fit'); expect(r.put(0)).toBe(false); expect(r.grab()).toBe(true); r.fit(); expect(r.grab()).toBe(false); until(r, () => r.loaded);
    const p = at('standard', (q) => q.open); expect(p.put(2)).toBe(true); expect(p.put(2)).toBe(false); expect(p.put(-1)).toBe(false); expect(p.put(HAMMER)).toBe(true); expect(p.charges).toBe(1);
  });
  it('is the same run with the same seed and the same hands', () => { const a = play('veteran', 9).r, b = play('veteran', 9).r; expect(a.result).toEqual(b.result); expect(a.time).toBe(b.time); });
  it('launches its pod when it is done, and can be played from the list', () => {
    let g!: Game; for (let seed = 0; ; seed++) { g = new Game('standard', seed); if (g.active.stratagemId === 'breachinghammer') break; }
    const events: string[] = []; g.onEvent = (e) => events.push(e); send(g, 'breachinghammer'); expect(g.bell).not.toBeNull(); expect(g.drops).toEqual([]);
    const bot = new Ringer(g.bell!); while (g.bell) { bot.step(); g.advance(1 / 60); } expect(g.lastBell?.charges).toBe(CHARGES); expect(g.drops[0]).toMatchObject({ stratagemId: 'breachinghammer' }); expect(events).toEqual(expect.arrayContaining(['hammer-away']));
    const p = new Game('recruit', 1); p.practice('breachinghammer'); expect(p.bell?.level).toBe('recruit');
  });
  it('says how it went', () => {
    const r = { diver: 'Almo', best: 498, rang: true, charges: 10, total: 10, score: 1 };
    expect(tallyOf(r)).toEqual({ title: 'It works', line: '498 by hand. With a charge on, right through the bell. All 10 charges packed.', bad: false }); expect(tallyOf({ ...r, charges: 4 })).toMatchObject({ bad: true }); expect(tallyOf({ ...r, rang: false, charges: 0 })).toMatchObject({ title: 'Sent as it is', bad: true });
    expect(hammered(r)).toBe('with 10 charges'); expect(hammered({ ...r, charges: 4 })).toBe('with 4 of 10 charges'); expect(hammered({ ...r, charges: 0 })).toBe('without a single charge'); expect(belled(r)).toEqual(['498 of 500 by hand', ', 10 of 10 charges packed']);
  });
});
