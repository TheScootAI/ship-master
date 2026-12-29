import { describe, expect, it } from 'vitest';
import { FLUID } from '../src/game/config';
import { AWAY, DROP, FluidRun, LOADS, NOSES, NOZZLE, OPENS, ORANGE, RING, THINGS } from '../src/game/fluid';
import { Game } from '../src/game/game';
import { poured, tallyOf, warping } from '../src/ui/fluid';
import { Carrier } from './carrier';
import { send } from './drive';

const LEVELS = ['recruit', 'standard', 'veteran'] as const, TIMED = ['standard', 'veteran'] as const;
const count = (seen: string[], what: string) => seen.filter((e) => e === what).length;
/** Nothing stops this one, and nothing makes it slow down. */
const wild = (run: FluidRun) => new Carrier(run, 3.4, 40, 9, 9);
function play(run: FluidRun, bot: Carrier | null = new Carrier(run), most = 150): string[] {
  const seen: string[] = [];
  for (let i = 0; i < most * 60 && !run.over; i++) { bot?.step(); seen.push(...run.step()); }
  return seen;
}
function until(run: FluidRun, what: () => boolean, each: () => void = () => {}): string[] {
  const seen: string[] = [];
  for (let i = 0; i < 200 * 60 && !what(); i++) { each(); seen.push(...run.step()); }
  expect(what()).toBe(true);
  return seen;
}
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
/** A run with a drop in the tongs, and nothing else in the room. */
function holding(level: (typeof LEVELS)[number] = 'standard'): FluidRun { const run = new FluidRun(level, 5, 'Almo'); until(run, () => !!run.drop); run.things = []; return run; }

describe('dark fluid', () => {
  it.each(LEVELS)('%s: a steady hand fills the pack, and a wild one blows things up', (level) => {
    const good: number[] = [], bad: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const calm = new FluidRun(level, seed, 'Almo'), rash = new FluidRun(level, seed, 'Almo'), seen = play(calm);
      play(rash, wild(rash));
      expect(calm.over).toBe(true); expect(calm.loads.length).toBeGreaterThanOrEqual(2);
      expect(count(seen, 'pack-full')).toBe(1); expect(count(seen, 'pack-warps')).toBe(1); expect(count(seen, 'pack-away')).toBe(1);
      good.push(calm.result.score); bad.push(rash.result.score);
      if (level !== 'veteran') expect(calm.pops).toHaveLength(0);
    }
    expect(mean(good)).toBeGreaterThan(level === 'veteran' ? 0.6 : 0.8);
    expect(mean(bad)).toBeLessThan(mean(good) - 0.15);
  });

  it.each(TIMED)('%s: it ends by itself, with nothing in the pack if nobody does anything', (level) => {
    const run = new FluidRun(level, 3, 'Almo'), seen = play(run, null);
    expect(run.over).toBe(true); expect(run.loads).toHaveLength(0); expect(run.result.score).toBe(0); expect(count(seen, 'last-seconds')).toBe(1);
    expect(run.doneAt).toBeCloseTo(OPENS + FLUID[level].seconds, 1);
  });
  it('recruit: waits for as long as you like', () => {
    const run = new FluidRun('recruit', 3, 'Almo'), seen = play(run, null, 200);
    expect(run.done).toBe(false); expect(run.secondsLeft).toBe(Infinity); expect(run.pops).toHaveLength(0); expect(count(seen, 'last-seconds')).toBe(0);
  });

  it('gets angry when it is shaken, and calm again when it is held still', () => {
    const run = holding(), start = { ...run.hand }, seen: string[] = [];
    let n = 0;
    seen.push(...until(run, () => run.color === 1, () => run.moveTo({ x: start.x + 0.3 + 0.3 * Math.sin(n++ * 0.16), y: start.y })));
    expect(seen).toContain('drop-angry');
    const peak = run.anger;
    seen.push(...until(run, () => run.anger < ORANGE * 0.5));
    expect(run.anger).toBeLessThan(peak); expect(seen).toContain('drop-calm'); expect(run.pops).toHaveLength(0);
  });
  it('blows when nobody stops, and puts the assistant somewhere else every time, but never out of the picture', () => {
    const run = new FluidRun('recruit', 4, 'Almo'), spots: number[] = [];
    let n = 0;
    for (let i = 0; i < 5; i++) {
      const seen = until(run, () => run.pops.length > i, () => run.moveTo(run.drop ? { x: 0.4 * Math.sin(n++ * 0.2), y: 2.6 } : NOZZLE));
      expect(count(seen, 'drop-pop')).toBe(1); expect(run.drop).toBeNull(); expect(run.pops[i].to).not.toBe(run.pops[i].from); expect(run.pops[i].to).toBe(run.spot);
      spots.push(run.spot);
    }
    expect(spots).toEqual([1, 2, 3, 0, 1]);
    for (const p of NOSES) { expect(Math.abs(p.x)).toBeLessThan(1); expect(p.y).toBeGreaterThan(0.5); expect(p.y).toBeLessThan(3.3); }
  });

  it('a drop goes in by itself once it is held in the ring, and comes back out if it is taken away again', () => {
    const run = holding();
    let k = 0;
    const start = { ...run.hand }, seen = until(run, () => run.pouring, () => { k = Math.min(1, k + 1 / 240); run.moveTo({ x: start.x + (RING.x - start.x) * k, y: start.y + (RING.y - start.y) * k }); run.shocks = []; });
    expect(seen).toContain('fluid-pour');
    until(run, () => run.poured > 0.3);
    until(run, () => !run.pouring, () => run.moveTo({ x: 0, y: 2.2 }));
    expect(run.loads).toHaveLength(0); expect(run.drop).not.toBeNull();
    expect(until(run, () => run.loads.length > 0, () => run.moveTo(RING))).toContain('fluid-in');
    expect(run.drop).toBeNull();
  });

  it('the next drop comes wherever near the barrel you go, and also if you do nothing', () => {
    // Scott, 2026-12-28: "I go back up there but most of the time nothing happens".
    for (const to of [NOZZLE, { x: -9, y: 9 }, { x: NOZZLE.x, y: 9 }, { x: -9, y: NOZZLE.y }, { x: -0.3, y: 3.1 }, { x: -0.8, y: 2.6 }, null]) {
      const run = holding('recruit');
      let k = 0;
      const start = { ...run.hand };
      until(run, () => run.loads.length > 0, () => { k = Math.min(1, k + 1 / 240); run.moveTo({ x: start.x + (RING.x - start.x) * k, y: start.y + (RING.y - start.y) * k }); run.shocks = []; });
      const { time } = run;
      if (to) for (let i = 0; i < 30; i++) { run.moveTo({ x: RING.x + ((to.x - RING.x) * i) / 29, y: RING.y + ((to.y - RING.y) * i) / 29 }); run.step(); }
      until(run, () => !!run.drop);
      expect(run.time - time).toBeLessThan(to ? 1.6 : 2.6);
      // A finger that was still going up does not shake it.
      for (let i = 0; i < 12; i++) { run.drag(-0.03, 0.03); run.step(); }
      expect(run.anger).toBeLessThan(0.1);
    }
  });

  it('what it touches is somewhere else from then on, and it does not like that', () => {
    const run = holding(), before = run.anger;
    run.things = [{ id: 0, kind: 'duck', x: run.drop!.x + THINGS.duck + DROP - 0.02, y: run.drop!.y, vx: 0, vy: 0, home: { x: run.drop!.x + 0.2, y: run.drop!.y }, since: 0, goneAt: null }];
    expect(run.step()).toContain('thing-gone');
    expect(run.things[0].goneAt).not.toBeNull(); expect(run.anger).toBeGreaterThan(before + 0.15); expect(run.result.lost).toBe(1);
    for (let i = 0; i < 60; i++) expect(run.step()).not.toContain('thing-gone');
  });
  it('things float where there is room to pass, and never in the way of the barrel or the ring', () => {
    for (const level of LEVELS) for (let seed = 1; seed <= 20; seed++) {
      const run = new FluidRun(level, seed, 'Almo');
      play(run);
      for (const q of run.things) { expect(Math.hypot(q.home.x - NOZZLE.x, q.home.y - NOZZLE.y)).toBeGreaterThan(0.6); expect(Math.hypot(q.home.x - RING.x, q.home.y - RING.y)).toBeGreaterThan(0.6); expect(Math.abs(q.home.x)).toBeLessThan(1.02); }
      expect(new Set(run.things.map((q) => q.kind)).size).toBe(Math.min(run.things.length, 7));
    }
  });

  it.each(LEVELS)('%s: a sneeze and the guns are announced, and holding still through them is safe', (level) => {
    for (let seed = 1; seed <= 6; seed++) {
      const run = new FluidRun(level, seed, 'Almo'), bot = new Carrier(run, 0.9, 3, 0.45, 0.1);
      let warned = -1, hits = 0;
      for (let i = 0; i < 150 * 60 && !run.over; i++) {
        bot.step();
        for (const e of run.step()) {
          if (e === 'sneeze-coming' || e === 'guns-coming') { expect(warned).toBe(-1); warned = run.time; }
          if (e === 'sneeze' || e === 'guns') { expect(run.time - warned).toBeCloseTo(FLUID[level].warns, 1); warned = -1; hits++; }
        }
      }
      if (run.full) expect(hits).toBeGreaterThanOrEqual(level === 'recruit' ? 2 : 3);
      if (level !== 'veteran') expect(run.pops).toHaveLength(0);
    }
  });
  it('is the same run for the same seed', () => {
    const [a, b] = [1, 2].map(() => { const run = new FluidRun('veteran', 11, 'Almo'); return [play(run).join(), run.result]; });
    expect(a).toEqual(b);
  });
  it('the arrow keys carry it too', () => {
    const run = holding('recruit'), { x } = run.hand;
    run.push = { x: 1, y: -1 };
    for (let i = 0; i < 60; i++) run.step();
    expect(run.hand.x).toBeGreaterThan(x + 0.6); expect(run.hand.y).toBeLessThan(2.6);
  });

  it('a call for it opens the lab, and pays by what went in', () => {
    for (const lazy of [false, true]) {
      const g = new Game('standard', 7), seen: string[] = [];
      g.onEvent = (e) => seen.push(e);
      g.practice('warppack');
      const bot = new Carrier(g.fluid!);
      for (let i = 0; i < 60 * 60 && g.fluid; i++) { if (!lazy) bot.step(); g.advance(1 / 60); }
      expect(g.fluid).toBeNull(); expect(g.away).toBe(false); expect(seen).toContain('pack-away');
      expect(g.lastFluid!.loads).toBe(lazy ? 0 : LOADS); expect(g.lastPay?.score ?? 0).toBeCloseTo(g.lastFluid!.score);
    }
  });
  it('in a shift its pod lands with what is in the pack', () => {
    const g = new Game('standard', 7);
    send(g, 'warppack');
    expect(g.fluid).not.toBeNull(); expect(g.drops).toHaveLength(0);
    const bot = new Carrier(g.fluid!);
    let landed = false;
    g.onEvent = (e) => { if (e === 'landed') landed = true; };
    for (let i = 0; i < 90 * 60 && !landed; i++) { if (g.fluid) bot.step(); g.advance(1 / 60); }
    expect(landed).toBe(true); expect(g.landed!.fluid!.loads).toBe(LOADS);
  });

  it('says what is in the pack', () => {
    const r = { diver: 'Almo', loads: 3, total: 3, pops: 0, lost: 0, calm: 0.9, score: 1 };
    expect(tallyOf(r)).toEqual({ title: 'Steady hands', line: 'Good for three warps. Nobody and nothing was lost.' });
    expect(tallyOf({ ...r, pops: 2 }).line).toBe('Good for three warps. The assistant has already had two warps.');
    expect(tallyOf({ ...r, loads: 1 })).toEqual({ title: 'Not quite full', line: 'Good for one warp. Choose well.' });
    expect(tallyOf({ ...r, loads: 0 }).title).toBe('Just a backpack');
    expect(warping({ ...r, loads: 2 })).toBe('good for only two warps'); expect(warping({ ...r, loads: 0 })).toBe('with nothing in it');
    expect(poured({ ...r, pops: 1, lost: 2 })).toEqual(['3 of 3 drops', ', 1 explosion, 2 things lost']);
    expect(AWAY).toBeGreaterThan(1);
  });
});
