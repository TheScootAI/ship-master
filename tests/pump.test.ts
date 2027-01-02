import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { Game } from '../src/game/game';
import { BRIM, FAR, OPENS, PumpRun, SECONDS, type PumpEvent } from '../src/game/pump';
import { fueled, pumped, tallyOf } from '../src/ui/pump';
import { send } from './drive';
import { Pumper } from './pumper';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const play = (level: DifficultyId, seed: number, spare = 0.15, slow = 0.2) => { const r = new PumpRun(level, seed, 'Almo'), b = new Pumper(r, spare, slow), seen: PumpEvent[] = []; for (let i = 0; i < 60 * 150 && !r.over; i++) { b.step(); seen.push(...r.step()); } return { r, seen }; };
const until = (r: PumpRun, done: () => boolean, hand: () => void = () => {}) => { const seen: PumpEvent[] = []; for (let i = 0; i < 60 * 90 && !done(); i++) { hand(); seen.push(...r.step()); } return seen; };
const count = (seen: PumpEvent[], e: PumpEvent) => seen.filter((q) => q === e).length;
const open = (level: DifficultyId, seed = 1) => { const r = new PumpRun(level, seed, 'Almo'); until(r, () => r.open); return r; };

describe('filling the Cremator before General Brasch comes by', () => {
  it.each(LEVELS)('%s: someone who lets go in time and changes tanks has both caps on before he is there', (level) => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { r, seen } = play(level, seed);
      expect(r.result).toMatchObject({ fuel: SECONDS, full: 2 }); if (level !== 'veteran') expect(r.burnt).toBe('nothing'); expect(r.late).toBe(false);
      expect(r.result.score).toBeGreaterThan(0.6); expect(r.result.score).toBeLessThanOrEqual(1);
      expect(seen.filter((e) => ['tank-capped', 'brasch-comes', 'brasch-in', 'ash-falls', 'fuel-away', 'pump-told'].includes(e))).toEqual(['tank-capped', 'tank-capped', 'brasch-comes', 'brasch-in', 'ash-falls', 'fuel-away', 'pump-told']);
    }
  });
  it('is the same run with the same seed and the same hands', () => { const a = play('veteran', 9).r, b = play('veteran', 9).r; expect(a.result).toEqual(b.result); expect(a.time).toBe(b.time); });
  it('fills only the tank that is held, for as long as it is held, and the foam goes down again', () => {
    const r = open('recruit'); r.aim(1); r.hold(true); until(r, () => r.top(1) > 0.4); expect(r.tanks[0].fuel).toBe(0); expect(r.tanks[1].foam).toBeGreaterThan(0.05);
    r.hold(false); const { fuel, foam } = r.tanks[1]; for (let i = 0; i < 60; i++) r.step(); expect(r.tanks[1].fuel).toBeLessThan(fuel + 0.02); expect(r.tanks[1].foam).toBeLessThan(foam * 0.6);
  });
  it('foams over when it is held too long, spills, and stays shut until the finger is off it', () => {
    const r = open('standard'); r.hold(true); const seen = until(r, () => r.spills > 0); expect(seen).toContain('foam-over'); expect(r.puddle).toBeGreaterThan(0.3); expect(r.top(0)).toBeLessThanOrEqual(BRIM);
    const { fuel } = r.tanks[0]; for (let i = 0; i < 120; i++) r.step(); expect(r.tanks[0].fuel).toBe(fuel); r.hold(false); r.hold(true); for (let i = 0; i < 60; i++) r.step(); expect(r.tanks[0].fuel).toBeGreaterThan(fuel); r.hold(false);
    expect(until(r, () => r.puddle === 0)).toContain('floor-dry');
  });
  it('burns an open tank when the time is up, and a wet floor when it is not dry yet', () => {
    const r = new PumpRun('standard', 1, 'Almo'), seen = until(r, () => r.over); expect(seen).toEqual(expect.arrayContaining(['pump-last', 'pump-late', 'fumes-burn'])); expect(r.result).toMatchObject({ fuel: 0, full: 0, burnt: 'tanks', score: 0 }); expect(r.doneAt).toBeCloseTo(OPENS + r.seconds, 1);
    const w = new PumpRun('standard', 1, 'Almo'), b = new Pumper(w); until(w, () => w.doneAt < Infinity, () => b.step()); w.puddle = 1; expect(until(w, () => w.over)).toContain('floor-burns'); expect(w.result).toMatchObject({ burnt: 'floor', full: 2 });
  });
  it('lets the general walk up in steps, with two stops, and on a Recruit he keeps talking until the caps are on', () => {
    const r = open('standard'); let last = r.away, still = 0; expect(last).toBeCloseTo(FAR, 1); const seen = until(r, () => r.late, () => { expect(r.away).toBeLessThanOrEqual(last + 1e-9); if (r.away === last) still++; last = r.away; });
    expect(last).toBeLessThan(0.2); expect(still / 60).toBeGreaterThan(5); expect(count(seen, 'brasch-tells')).toBe(1); expect(count(seen, 'brasch-talks')).toBe(1); expect(count(seen, 'brasch-step')).toBeGreaterThan(17);
    const q = new PumpRun('recruit', 1, 'Almo'); for (let i = 0; i < 60 * 180; i++) q.step(); expect(q.doneAt).toBe(Infinity); expect(q.away).toBeGreaterThan(5); expect(q.secondsLeft).toBe(Infinity);
  });
  it('holding on all the time does not work, and worse hands get less for it', () => {
    const h = open('standard', 3); until(h, () => h.over, () => { h.aim(+(h.tanks[0].fuel >= 1)); h.pressed = true; }); expect(h.result.score).toBeLessThan(0.3);
    for (const level of ['standard', 'veteran'] as const) expect(play(level, 5, 0, 0.45).r.result.score).toBeLessThan(play(level, 5).r.result.score - 0.1);
  });
  it('launches its pod when it is done, and can be played from the list', () => {
    let g!: Game; for (let seed = 0; ; seed++) { g = new Game('standard', seed); if (g.active.stratagemId === 'cremator') break; }
    const events: string[] = []; g.onEvent = (e) => events.push(e); send(g, 'cremator'); expect(g.pump).not.toBeNull(); expect(g.drops).toEqual([]);
    const bot = new Pumper(g.pump!); while (g.pump) { bot.step(); g.advance(1 / 60); } expect(g.lastPump?.full).toBe(2); expect(g.drops[0]).toMatchObject({ stratagemId: 'cremator' }); expect(events).toEqual(expect.arrayContaining(['fuel-away', 'run-done', 'paid']));
    const p = new Game('recruit', 1); p.practice('cremator'); expect(p.pump?.level).toBe('recruit');
  });
  it('says how it went', () => {
    const r = { diver: 'Almo', fuel: 62, total: 62, full: 2, spills: 0, burnt: 'nothing' as const, score: 1 };
    expect(tallyOf(r)).toEqual({ title: 'Both tanks full', line: '62 seconds of fire, and not a drop on the floor.', bad: false }); expect(tallyOf({ ...r, spills: 2 }).line).toBe('It foamed over twice, but the floor was dry when he got here.');
    expect(tallyOf({ ...r, burnt: 'floor', spills: 1 }).bad).toBe(false); expect(tallyOf({ ...r, burnt: 'tanks', fuel: 31, full: 1 })).toMatchObject({ bad: true, line: 'An open tank and a lit cigar. 31 of 62 seconds of fuel are left.' });
    expect(fueled(r)).toBe('with 62 seconds of fire'); expect(fueled({ ...r, fuel: 31 })).toBe('with 31 of 62 seconds of fire'); expect(pumped(r)).toEqual(['62 of 62 seconds of fire', ', nothing spilled']); expect(pumped({ ...r, spills: 3 })[1]).toBe(', foamed over 3 times');
  });
});
