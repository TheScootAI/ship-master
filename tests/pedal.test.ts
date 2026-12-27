import { describe, expect, it } from 'vitest';
import { PEDAL } from '../src/game/config';
import { Game } from '../src/game/game';
import { COVERS, FIRM, LASTS, OPENS, PedalRun } from '../src/game/pedal';
import { lasting, tallyOf } from '../src/ui/pedal';
import { Rider } from './rider';

const LEVELS = ['recruit', 'standard', 'veteran'] as const, TIMED = ['standard', 'veteran'] as const, SEEDS = [1, 2, 3, 4, 5, 6];
function play(run: PedalRun, bot: Rider | null = new Rider(run), most = 90): string[] {
  const seen: string[] = [];
  for (let i = 0; i < most * 60 && !run.over; i++) { bot?.step(); seen.push(...run.step()); }
  return seen;
}
/** Steps until something is true, with somebody on the bike or nobody. */
function until(run: PedalRun, what: () => boolean, bot: Rider | null = null): string[] {
  const seen: string[] = [];
  for (let i = 0; i < 60 * 60 && !what(); i++) { bot?.step(); seen.push(...run.step()); }
  expect(what()).toBe(true);
  return seen;
}
const count = (list: string[], what: string) => list.filter((e) => e === what).length;

describe('charging the shield by bicycle', () => {
  it.each(LEVELS)('%s: a steady rider fills it, stops everything, and holds the grenade', (level) => {
    for (const seed of SEEDS) {
      const run = new PedalRun(level, seed, 'Almo'), seen = play(run), r = run.result;
      expect(r).toMatchObject({ charge: LASTS, full: LASTS, pops: 0, sooty: false });
      expect(r.stopped).toBe(r.thrown);
      expect(r.score).toBeGreaterThan(0.9);
      expect(r.score).toBeLessThanOrEqual(1);
      expect(run.time).toBeLessThan(32);
      expect(count(seen, 'gear-up')).toBe(2);
      for (const e of ['shield-full', 'pin-out', 'blast-held', 'relay-away']) expect(count(seen, e)).toBe(1);
      expect(tallyOf(r).title).toBe('Shield charged');
      expect(lasting(r)).toBe('good for 40 s of shield');
    }
  });

  it.each(LEVELS)('%s: too fast, and it gets hot and pops, for a worse score', (level) => {
    for (const seed of SEEDS) {
      const run = new PedalRun(level, seed, 'Almo'), seen = play(run, new Rider(run, 1.6)), good = new PedalRun(level, seed, 'Almo');
      play(good);
      expect(run.pops).toBeGreaterThan(1);
      expect(count(seen, 'bubble-pop')).toBe(run.pops);
      expect(seen.indexOf('too-hot')).toBeLessThan(seen.indexOf('bubble-pop'));
      expect(run.result.score).toBeLessThan(good.result.score - 0.1);
    }
  });

  it.each(TIMED)('%s: too slow does not fill it in time', (level) => {
    const run = new PedalRun(level, 3, 'Almo');
    play(run, new Rider(run, -0.6));
    expect(run.over).toBe(true);
    expect(run.result.charge).toBeLessThan(LASTS * 0.6);
    expect(run.result.score).toBeLessThan(0.6);
    expect(lasting(run.result)).toMatch(/^good for only \d+ s of shield$|^with nothing in it$/);
  });

  it.each(TIMED)('%s: nobody on the bike gets everything on the head, and an empty relay', (level) => {
    const run = new PedalRun(level, 2, 'Almo'), seen = play(run, null), r = run.result;
    expect(r).toMatchObject({ charge: 0, stopped: 0, sooty: true, seconds: null, score: 0 });
    expect(count(seen, 'clonk')).toBe(PEDAL[level].throws.length);
    expect(count(seen, 'last-seconds')).toBe(1);
    expect(tallyOf(r).title).toBe('No shield');
    expect(lasting(r)).toBe('with nothing in it');
  });

  it('Recruit waits: nothing is thrown, and nothing ends, until there is a shield', () => {
    const run = new PedalRun('recruit', 2, 'Almo');
    expect(play(run, null, 240)).toEqual([]);
    expect(run).toMatchObject({ over: false, secondsLeft: Infinity, throws: [] });
    play(run);
    expect(run.result).toMatchObject({ charge: LASTS, sooty: false });
  });

  it('the feet have to take turns, and he starts with whichever you like', () => {
    for (const first of [0, 1] as const) {
      const run = new PedalRun('standard', 1, 'Almo'), other = first ? 0 : 1;
      run.push(first);
      expect(run.last).toBe(null); // not open yet
      until(run, () => run.time > OPENS);
      expect(run.next).toBe(null);
      run.push(first); run.push(first);
      expect(run.step()).toEqual(['pedal', 'foot-slip']);
      expect(run.next).toBe(other);
      for (let i = 0; i < 20; i++) run.step();
      run.push(other);
      expect(run.step()).toEqual(['pedal']);
      until(run, () => run.time > OPENS + 2);
      expect(Math.round(run.crank) % 2).toBe(other ? 0 : 1); // the pedals stop where the last foot left them: left is down on the odd ones
      expect(run.pace).toBeLessThan(0.1);
    }
  });

  it('mashing one side does nothing, and drumming both sides only pops it', () => {
    const one = new PedalRun('standard', 1, 'Almo'), both = new PedalRun('standard', 1, 'Almo');
    for (let i = 0; i < 12 * 60; i++) { one.push(0); one.step(); both.push(i % 2 ? 1 : 0); both.step(); }
    expect(one.charge).toBe(0);
    expect(both.pops).toBeGreaterThan(3);
    expect(both.charge).toBeLessThan(0.6);
  });

  it('a wrench dents the bubble if it is up, and stops his legs if it is not', () => {
    const run = new PedalRun('standard', 3, 'Almo'), bot = new Rider(run);
    until(run, () => run.throws.length > 0 && run.time > run.throws[0].landsAt - 0.03, bot);
    const before = run.bubble;
    expect(before).toBeGreaterThan(COVERS);
    expect(run.throws[0].kind).toBe('wrench');
    until(run, () => run.throws[0].held !== null, bot);
    expect(run.throws[0].held).toBe(true);
    expect(run.bubble).toBeLessThan(before - 0.2);
    const bare = new PedalRun('standard', 3, 'Almo');
    until(bare, () => bare.throws[0]?.held === false);
    expect(bare.stunned).toBe(true);
    bare.push(0);
    expect(bare.last).toBe(null);
  });

  it('the grenade takes a sprint: stop for it, and it costs shield', () => {
    const run = new PedalRun('standard', 3, 'Almo'), bot = new Rider(run);
    until(run, () => run.phase === 'final', bot);
    expect(run.green).toEqual(PEDAL.standard.sprint);
    expect(run.holds).toBe(LASTS);
    until(run, () => run.phase === 'done');
    expect(run.bubble).toBeLessThan(FIRM);
    expect(run.result).toMatchObject({ sooty: true, charge: 28 });
    expect(tallyOf(run.result)).toEqual({ title: 'Well done', line: 'And so is the rider. 28 seconds of shield left.' });
  });

  it('the same seed and the same feet give the same run', () => {
    const a = new PedalRun('veteran', 9, 'Almo'), b = new PedalRun('veteran', 9, 'Almo');
    expect(play(a)).toEqual(play(b));
    expect(a.result).toEqual(b.result);
  });

  it('in the game: the pod leaves after the ride, and the diver gets what was charged', () => {
    for (const lazy of [false, true]) {
      const g = new Game('standard', 5), seen: string[] = [];
      g.onEvent = (e) => seen.push(e);
      while (g.active.stratagemId !== 'shield') { g.miniGames = false; g.lock(g.active.stratagemId); g.advance(0.25); }
      g.miniGames = true;
      const id = g.active.id;
      g.lock('shield');
      expect(g.away).toBe(true);
      const bot = new Rider(g.pedal!);
      for (let i = 0; i < 60 * 60 && g.pedal; i++) { if (!lazy) bot.step(); g.advance(1 / 60); }
      expect(g.lastPedal).toMatchObject({ requestId: id, charge: lazy ? 0 : LASTS });
      expect(g.lastPay!.score).toBeCloseTo(g.lastPedal!.score);
      for (let i = 0; i < 60 * 20 && g.landed?.requestId !== id; i++) g.advance(1 / 60);
      expect(g.landed).toMatchObject({ requestId: id, stratagemId: 'shield', shield: { charge: lazy ? 0 : LASTS } });
      expect(seen.indexOf('relay-away')).toBeLessThan(seen.indexOf('run-done'));
    }
  });
});
