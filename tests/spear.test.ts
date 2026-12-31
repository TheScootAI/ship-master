import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { CASE, OPENS, READY, REACH, RIM, SpearRun, type SpearEvent } from '../src/game/spear';
import type { DifficultyId } from '../src/game/config';
import { dipped, gassed, tallyOf } from '../src/ui/spear';
import { Dipper } from './dipper';
import { send } from './drive';

const LEVELS = ['recruit', 'standard', 'veteran'] as const, seeds = [1, 2, 3, 4, 5, 6];
const play = (level: DifficultyId, seed: number, ...how: [number?, boolean?, number?]) => { const r = new SpearRun(level, seed, 'Fibi'), b = new Dipper(r, ...how), seen: SpearEvent[] = []; for (let i = 0; i < 60 * 150 && !r.over; i++) { b.step(); seen.push(...r.step()); } return { r, seen }; };
const until = (r: SpearRun, done: () => boolean, hand: () => void = () => {}) => { const seen: SpearEvent[] = []; for (let i = 0; i < 60 * 90 && !done(); i++) { hand(); seen.push(...r.step()); } expect(done(), 'it never came to that').toBe(true); return seen; };
const count = (seen: SpearEvent[], e: SpearEvent) => seen.filter((q) => q === e).length;

describe('gas for the spears', () => {
  it.each(LEVELS)('%s: someone who pulls out in time fills all twelve', (level) => {
    for (const seed of seeds) {
      const { r, seen } = play(level, seed, 0.25, true, 6);
      expect(r.result).toMatchObject({ spears: CASE, full: CASE, kicks: 0 }); expect(r.result.score).toBeGreaterThan(0.9); expect(r.result.score).toBeLessThanOrEqual(1);
      expect(count(seen, 'spear-in')).toBe(r.rules.spears); expect(count(seen, 'spear-full')).toBeGreaterThanOrEqual(r.rules.spears);
      expect(seen.filter((e) => ['case-lid', 'case-shut', 'stinky-blows', 'spears-told', 'spears-away'].includes(e))).toEqual(['case-lid', 'case-shut', 'stinky-blows', 'spears-told', 'spears-away']);
    }
  });
  it('slower hands still fill the case on Standard, and nearly all of it on Veteran', () => {
    for (const seed of seeds) { expect(play('standard', seed, 0.6, true, 3.5).r.result.spears).toBe(CASE); expect(play('veteran', seed, 0.6, true, 3.5).r.result.spears).toBeGreaterThanOrEqual(CASE - 2); }
  });
  it('is the same run with the same seed and the same hands', () => { const a = play('veteran', 9).r, b = play('veteran', 9).r; expect(a.result).toEqual(b.result); expect(a.time).toBe(b.time); expect(a.looks).toEqual(b.looks); });
  it('takes a tap instead of a finger: into Stinky, and into the case', () => {
    const r = new SpearRun('recruit', 1, 'Fibi'), had = r.laid.length; r.send('rear'); expect(until(r, () => r.time > OPENS + 0.1)).not.toContain('spear-stuck'); // not before it is open
    r.send('rear'); const seen = until(r, () => r.gas >= 1); expect(seen).toContain('spear-stuck'); expect(seen).toContain('spear-half'); r.send('case'); until(r, () => r.laid.length > had); expect(r.laid.at(-1)!.gas).toBe(1); expect(r.gas).toBe(0);
  });
  it('does not take a dry one, but half full will do', () => {
    const r = new SpearRun('recruit', 1, 'Fibi'), had = r.laid.length; until(r, () => r.free); r.send('case'); const seen = until(r, () => r.dry < 0.1); expect(seen).toContain('spear-dry'); for (let i = 0; i < 60; i++) r.step(); expect(r.laid).toHaveLength(had); expect(r.tip.y).toBeGreaterThan(RIM - 0.1);
    r.send('rear'); until(r, () => r.gas > 0.6); r.send('case'); until(r, () => r.laid.length > had); expect(r.laid.at(-1)!.gas).toBeLessThan(0.75); expect(r.result.full).toBe(had);
  });
  it('sleeps through the first one, and kicks out what is in him when he looks', () => {
    for (const seed of seeds) {
      const r = new SpearRun('veteran', seed, 'Fibi'); until(r, () => r.free); r.send('rear'); until(r, () => r.time > 8); expect(r.looks).toHaveLength(0); expect(r.gas).toBe(1);
      r.send('case'); until(r, () => r.along > 0 && r.free); r.send('rear'); const seen = until(r, () => r.kicks > 0); expect(seen.indexOf('stinky-feels')).toBeGreaterThanOrEqual(0); expect(seen.indexOf('stinky-looks')).toBeGreaterThan(seen.indexOf('stinky-feels'));
      expect(r.gas).toBe(0); expect(r.stuck).toBe(false); expect(r.dazed).toBe(true); const l = r.looks[0]; expect(l.from - l.warnsAt).toBeCloseTo(r.rules.warns, 1); until(r, () => r.free); expect(r.tip.x).toBeCloseTo(READY.x, 1);
    }
  });
  it('leaves an empty hand alone when he looks', () => { const r = new SpearRun('standard', 2, 'Fibi'), had = r.laid.length; until(r, () => r.free); r.send('rear'); until(r, () => r.gas >= 1); r.send('case'); until(r, () => r.laid.length > had); const seen = until(r, () => r.looks.length > 1); expect(seen).toContain('stinky-calm'); expect(r.kicks).toBe(0); });
  it('waits for a Recruit, and for nobody else', () => {
    const r = new SpearRun('recruit', 1, 'Fibi'); for (let i = 0; i < 60 * 180; i++) r.step(); expect(r.done).toBe(false); expect(r.secondsLeft).toBe(Infinity);
    const s = new SpearRun('standard', 1, 'Fibi'), seen = until(s, () => s.over); expect(seen).toContain('spear-late'); expect(s.result).toMatchObject({ spears: CASE - s.rules.spears, score: 0 });
  });
  it('worse hands get less for it', () => { const mean = (...how: [number, boolean, number]) => seeds.reduce((a, s) => a + play('standard', s, ...how).r.result.score, 0) / seeds.length; expect(mean(0.4, false, 5)).toBeLessThan(mean(0.3, true, 5) - 0.08); });
  it('stays where the hand can reach, also with the arrow keys', () => { const r = new SpearRun('recruit', 4, 'Fibi'); until(r, () => r.free); r.drag(-9, 9); expect(r.goal).toEqual({ x: REACH.left, y: REACH.high }); r.push = { x: 1, y: 0 }; for (let i = 0; i < 120; i++) r.step(); expect(r.goal.x).toBe(REACH.right); });
  it('launches its pod when it is done, and can be played from the list', () => {
    let g!: Game; for (let seed = 0; ; seed++) { g = new Game('standard', seed); if (g.active.stratagemId === 'speargun') break; }
    const events: string[] = []; g.onEvent = (e) => events.push(e); send(g, 'speargun'); expect(g.spear).not.toBeNull(); expect(g.drops).toEqual([]);
    const bot = new Dipper(g.spear!); while (g.spear) { bot.step(); g.advance(1 / 60); } expect(g.lastSpear?.spears).toBe(CASE); expect(g.drops[0]).toMatchObject({ stratagemId: 'speargun', spears: { spears: CASE } }); expect(events).toEqual(expect.arrayContaining(['spears-away', 'run-done', 'paid']));
    const p = new Game('recruit', 1); p.practice('speargun'); expect(p.spear?.level).toBe('recruit');
  });
  it('says how it went', () => {
    const r = { diver: 'Fibi', spears: 12, full: 12, total: 12, kicks: 0, score: 1 };
    expect(tallyOf(r)).toEqual({ title: 'Twelve full spears', line: 'And Stinky never found out.', bad: false }); expect(tallyOf({ ...r, kicks: 2 }).line).toBe('He kicked 2 times.'); expect(tallyOf({ ...r, full: 10, kicks: 1 }).line).toBe('2 of them could have used more gas. He kicked once.');
    expect(tallyOf({ ...r, spears: 7 })).toMatchObject({ title: '7 of 12 spears', bad: true }); expect(gassed(r)).toBe('with 12 spears full of Stinky'); expect(dipped({ ...r, kicks: 1 })).toEqual(['12 of 12 spears', ', kicked once']);
  });
});
