import { describe, expect, it } from 'vitest';
import { AGAIN, CramRun, LOAD_OF, MISSILES, OPENS, PLACES, REACH, SLIPS, type CramEvent } from '../src/game/cram';
import { Game } from '../src/game/game';
import type { DifficultyId } from '../src/game/config';
import { crammed, poured, tallyOf } from '../src/ui/cram';
import { Crammer } from './crammer';
import { send } from './drive';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const play = (level: DifficultyId, seed: number, more = 2, slow = 0.7, off = 0.04) => { const r = new CramRun(level, seed, 'Almo'), b = new Crammer(r, more, slow, off), seen: CramEvent[] = []; for (let i = 0; i < 60 * 150 && !r.over; i++) { b.step(); seen.push(...r.step()); } return { r, seen }; };
const until = (r: CramRun, done: () => boolean, hand: () => void = () => {}) => { const seen: CramEvent[] = []; for (let i = 0; i < 60 * 90 && !done(); i++) { hand(); seen.push(...r.step()); } return seen; };
const count = (seen: CramEvent[], e: CramEvent) => seen.filter((q) => q === e).length;

describe('filling missiles with grenades', () => {
  it.each(LEVELS)('%s: someone who lets go in time and throws the live ones out fills all six', (level) => {
    for (const seed of [1, 2, 3, 4]) {
      const { r, seen } = play(level, seed);
      expect(r.result).toMatchObject({ full: MISSILES, packed: MISSILES * LOAD_OF, early: 0 });
      expect(r.result.score).toBeGreaterThan(0.75); expect(r.result.score).toBeLessThanOrEqual(1);
      expect(count(seen, 'cone-on')).toBe(6); expect(count(seen, 'pin-gone')).toBe(r.rules.live); expect(count(seen, 'live-binned')).toBe(r.rules.live);
      expect(seen.filter((e) => ['rack-down', 'rack-up', 'missiles-away', 'cram-told'].includes(e))).toEqual(['rack-down', 'rack-up', 'missiles-away', 'cram-told']);
    }
  });
  it('is the same run with the same seed and the same hands', () => { const a = play('veteran', 9).r, b = play('veteran', 9).r; expect(a.result).toEqual(b.result); expect(a.time).toBe(b.time); });
  it('pours only while it is held, and what is in the air still comes down', () => {
    const r = new CramRun('recruit', 1, 'Almo'); until(r, () => r.open); const i = r.tubes.findIndex((q) => !q.held); r.aim(PLACES[i]); until(r, () => r.under === i); expect(r.balls).toHaveLength(0);
    r.hold(true); until(r, () => r.inside(i) >= 5); r.hold(false); const then = r.inside(i); until(r, () => !r.balls.some((b) => b.at === 'air')); expect(r.inside(i)).toBeGreaterThan(then);
    const now = r.balls.length; for (let k = 0; k < 120; k++) r.step(); expect(r.balls).toHaveLength(now); expect(r.inside(i)).toBeLessThan(LOAD_OF);
  });
  it('spills what does not fit, and too many on the floor make somebody slip and lose a missile', () => {
    const r = new CramRun('recruit', 2, 'Almo'), i = r.tubes.findIndex((q) => q.held); until(r, () => r.open);
    const seen = until(r, () => r.inside(i) >= 10, () => { r.aim(r.mouth(i).x); r.hold(true); });
    r.aim(PLACES[1] + (i === 1 ? 0.37 : i ? -0.37 : 0.37)); seen.push(...until(r, () => r.slipping)); r.hold(false);
    expect(seen).toContain('crew-slips'); expect(r.slipped).toBe(i); until(r, () => r.time > r.slipAt + 0.6); expect(r.inside(i)).toBe(0);
    const after = until(r, () => r.time > r.slipAt + SLIPS + 1.5); expect(after).toContain('floor-swept'); expect(r.onFloor).toBeLessThan(4); expect(r.ready(i)).toBe(true); expect(r.spilled).toBeGreaterThanOrEqual(12);
  });
  it('one without a pin goes off if nobody throws it out, but never on a Recruit', () => {
    const r = new CramRun('veteran', 3, 'Almo'), i = r.tubes.findIndex((q) => !q.held), pour = () => { r.aim(r.mouth(i).x); r.hold(r.inside(i) < 18); }; until(r, () => r.open);
    const seen = until(r, () => r.early > 0, pour); expect(seen).toContain('missile-early'); expect(r.stunned).toBe(true); expect(r.ready(i)).toBe(false); r.hold(false);
    until(r, () => r.time > r.tubes[i].lostAt + AGAIN + 0.05); expect(r.ready(i)).toBe(true); expect(r.inside(i)).toBe(0); expect(r.result.early).toBe(1);
    const q = new CramRun('recruit', 3, 'Almo'), k = () => q.tubes.findIndex((p, n) => !p.held && q.inside(n) < 20); until(q, () => q.liveOnes.length > 0, () => { q.aim(q.mouth(Math.max(0, k())).x); q.hold(k() >= 0); }); q.hold(false); for (let n = 0; n < 60 * 60; n++) q.step(); expect(q.early).toBe(0); expect(q.liveOnes).toHaveLength(1);
    const [b] = q.liveOnes; expect(q.tap(b.x + 1, b.y)).toBe(false); expect(q.tap(b.x + 0.1, b.y - 0.1)).toBe(true); expect(until(q, () => q.binned > 0)).toEqual(['live-out', 'live-binned']); expect(q.stunned).toBe(false);
  });
  it('waits for a Recruit, and for nobody else', () => {
    const r = new CramRun('recruit', 1, 'Almo'); for (let i = 0; i < 60 * 180; i++) r.step(); expect(r.phase).toBe('pour'); expect(r.secondsLeft).toBe(Infinity);
    const s = new CramRun('standard', 1, 'Almo'), seen = until(s, () => s.over); expect(seen).toContain('cram-late'); expect(s.doneAt).toBeLessThan(OPENS + s.seconds + 3); expect(s.result).toMatchObject({ full: 0, packed: 0, score: 0 });
  });
  it('worse hands get less for it', () => { const good = play('veteran', 5).r.result.score, bad = play('veteran', 5, 2, 3, 0.1).r.result.score; expect(bad).toBeLessThan(good - 0.2); });
  it('stays on its rail, also with the arrow keys', () => { const r = new CramRun('recruit', 4, 'Almo'); r.aim(-9); expect(r.target).toBe(-REACH); r.push = 1; for (let i = 0; i < 180; i++) r.step(); expect(r.target).toBe(REACH); expect(r.x).toBeGreaterThan(0.7); });
  it('launches its pod when it is done, and can be played from the list', () => {
    let g!: Game; for (let seed = 0; ; seed++) { g = new Game('standard', seed); if (g.active.stratagemId === 'airburstlauncher') break; }
    const events: string[] = []; g.onEvent = (e) => events.push(e); send(g, 'airburstlauncher'); expect(g.cram).not.toBeNull(); expect(g.drops).toEqual([]);
    const bot = new Crammer(g.cram!); while (g.cram) { bot.step(); g.advance(1 / 60); } expect(g.lastCram?.full).toBe(MISSILES); expect(g.drops[0]).toMatchObject({ stratagemId: 'airburstlauncher' }); expect(events).toEqual(expect.arrayContaining(['missiles-away', 'run-done', 'paid']));
    const p = new Game('recruit', 1); p.practice('airburstlauncher'); expect(p.cram?.level).toBe('recruit');
  });
  it('says how it went', () => {
    const r = { diver: 'Almo', full: 6, missiles: 6, packed: 150, total: 150, spilled: 0, binned: 3, early: 0, score: 1 };
    expect(tallyOf(r)).toMatchObject({ title: 'Not one spilled', bad: false }); expect(tallyOf({ ...r, spilled: 1 }).line).toBe('1 is on the floor.'); expect(tallyOf({ ...r, full: 4, packed: 110, early: 1 })).toEqual({ title: '4 of 6 missiles full', line: '110 of 150 grenades got in. One missile left through the ceiling.', bad: false });
    expect(tallyOf({ ...r, full: 0, packed: 0 }).bad).toBe(true); expect(crammed(r)).toBe('with 150 grenades'); expect(poured({ ...r, spilled: 4 })).toEqual(['6 of 6 missiles', ', 4 spilled']);
  });
});
