import { endless } from './endless';
import { describe, expect, it } from 'vitest';
import { GREEN, PACK, TOP_LEVEL } from '../src/game/config';
import { paceOf } from '../src/game/shop';
import { Game } from '../src/game/game';
import { BOXES, ORDERS, PackRun, SPOTS, THINGS } from '../src/game/pack';
import { contents, tallyOf } from '../src/ui/pack';
import { Packer } from './packer';

const LEVELS = ['recruit', 'standard', 'veteran'] as const, TIMED = ['standard', 'veteran'] as const;
/** Steps until something is true. */
function until(run: PackRun, what: () => boolean, most = 60): string[] {
  const seen: string[] = [];
  for (let i = 0; i < most * 60 && !what(); i++) seen.push(...run.step());
  expect(what()).toBe(true);
  return seen;
}
function play(run: PackRun, bot = new Packer(run)): string[] {
  const seen: string[] = [];
  for (let i = 0; i < 150 * 60 && !run.over; i++) { bot.step(); seen.push(...run.step()); }
  return seen;
}
const count = (list: string[], what: string) => list.filter((e) => e === what).length;
/** One jump with the crouch let go at this point. */
function jump(run: PackRun, power: number): string[] {
  until(run, () => run.pose === 'stand' && run.open);
  run.press();
  until(run, () => run.charge >= power);
  run.release();
  return until(run, () => run.pose !== 'air');
}
const middle = (run: PackRun) => (run.zone[0] + run.zone[1]) / 2;

describe('packing a resupply', () => {
  it('there is far too much for four small boxes, and more every time', () => {
    expect(ORDERS).toHaveLength(BOXES);
    expect(THINGS).toBeGreaterThan(300);
    for (let i = 0; i < BOXES; i++) { expect(ORDERS[i].full).toBeGreaterThan(300); if (i) expect(ORDERS[i].full).toBeGreaterThan(ORDERS[i - 1].full); expect(ORDERS[i].stuff).toMatchObject({ mag: expect.any(Number), stim: expect.any(Number), grenade: expect.any(Number), shell: expect.any(Number) }); }
    expect(contents(1)).toBe('28 magazines, 14 stims, 14 grenades, 18 shells, 1 ammo belt and 1 cup of tea.');
  });

  it.each(LEVELS)('%s: a good packer gets everything in, for a good score', (level) => {
    for (let seed = 0; seed < 20; seed++) {
      const run = new PackRun(level, seed, 'Almo'), seen = play(run);
      expect(run.result).toMatchObject({ boxes: 4, things: THINGS, total: THINGS, stowaway: false });
      expect(run.result.score).toBeGreaterThan(0.75);
      expect(count(seen, 'box-shut')).toBe(4);
      expect(count(seen, 'big-thud')).toBe(PACK[level].jumps.reduce((a, b) => a + b, 0));
      expect(seen.filter((e) => e === 'supplies-away' || e === 'rammed')).toEqual(['rammed', 'supplies-away']);
      expect(tallyOf(run.result).title).toBe('How?!?');
    }
  });

  it('Recruit has no clock, however long it takes; the others have, and Veteran is shorter', () => {
    const run = new PackRun('recruit', 1, 'Almo'), seen: string[] = [];
    for (let i = 0; i < 300 * 60; i++) seen.push(...run.step());
    expect(run.over).toBe(false);
    expect(run.timed).toBe(false);
    expect(seen).not.toContain('last-seconds');
    play(run);
    expect(run.result.boxes).toBe(4);
    expect(run.result.score).toBeCloseTo(0.925);
    expect(PACK.veteran.seconds).toBeLessThan(PACK.standard.seconds);
    expect(PACK.standard.seconds).toBeLessThan(60);
  });

  it.each(TIMED)('%s: when the clock runs out the pod leaves with what is in it', (level) => {
    const run = new PackRun(level, 3, 'Almo'), bot = new Packer(run);
    while (run.done < 2) { bot.step(); run.step(); }
    const seen = until(run, () => run.over);
    expect(run.result).toMatchObject({ boxes: 2, seconds: null, stowaway: false });
    expect(seen.filter((e) => e === 'last-seconds' || e === 'supplies-away')).toEqual(['last-seconds', 'supplies-away']);
    expect(run.result.score).toBeGreaterThan(0);
    expect(run.result.score).toBeLessThan(0.5);
    const none = new PackRun(level, 3, 'Almo');
    until(none, () => none.over);
    expect(none.result.score).toBe(0);
  });

  it.each(TIMED)('%s: someone who stands on the pod until the time is up goes down with it', (level) => {
    const run = new PackRun(level, 3, 'Almo'), bot = new Packer(run);
    until(run, () => { if (run.phase !== 'pod') bot.step(); return run.over; }, 60);
    expect(run.result).toMatchObject({ boxes: 4, stowaway: true, seconds: null }); expect(run.pose).toBe('gone');
  });

  it.each(['leap', 'air'] as const)('time that runs out while the packer is in the air over the pod (%s) waits for the landing', (pose) => {
    const run = new PackRun('standard', 3, 'Almo'), bot = new Packer(run);
    until(run, () => { bot.step(); return run.phase === 'pod' && run.pose === pose; }, 60);
    (run as { seconds: number }).seconds = run.time + 0.05;
    until(run, () => run.pose !== pose, 2);
    expect(run.late).toBe(false);
    until(run, () => run.over, 6);
    expect(run.result).toMatchObject({ boxes: 4, stowaway: pose === 'leap' }); expect(run.pose).toBe(pose === 'leap' ? 'gone' : 'stand');
  });

  it('a small hop does less than a good jump, and too much hits the bar and throws things out', () => {
    const small = new PackRun('standard', 5, 'Almo'), good = new PackRun('standard', 5, 'Almo'), much = new PackRun('standard', 5, 'Almo');
    expect(jump(small, 0.2)).toContain('thud');
    expect(jump(good, middle(good))).toContain('big-thud');
    const seen = jump(much, 0.95);
    expect(good.heap).toBeLessThan(small.heap);
    expect(small.heap).toBeLessThan(1);
    expect(seen).toEqual(expect.arrayContaining(['bonk', 'pop-out']));
    expect(much.strays).toHaveLength(PACK.standard.spills);
    expect(good.strays).toHaveLength(0);
  });

  it.each(LEVELS)('%s: the good part of the crouch gets a little smaller with every box', (level) => {
    const run = new PackRun(level, 5, 'Almo'), bot = new Packer(run), zones: [number, number][] = [];
    while (run.phase !== 'pod') { if (zones.length === run.box) zones.push(run.zone); bot.step(); run.step(); }
    const wide = zones.map(([low, high]) => high - low);
    expect(wide).toHaveLength(BOXES);
    for (let i = 1; i < BOXES; i++) { expect(wide[i]).toBeLessThan(wide[i - 1]); expect(wide[i]).toBeGreaterThan(wide[i - 1] * 0.8); }
    expect(run.zone[1] - run.zone[0]).toBeCloseTo(wide[BOXES - 1]);
  });

  it.each(LEVELS)('%s: it stays where it is in the first box, and then drifts up and down, further with every box', (level) => {
    const far = Array.from({ length: BOXES }, (_, box) => {
      const run = new PackRun(level, 5, 'Almo'), bot = new Packer(run), at: number[] = [];
      until(run, () => { if (run.box < box || run.phase !== 'jump') bot.step(); return run.box === box && run.phase === 'jump'; }, 60);
      for (let i = 0; i < 60 * 9; i++) { run.step(); at.push((run.zone[0] + run.zone[1]) / 2); expect(run.zone[0]).toBeGreaterThan(0.4); expect(run.zone[1]).toBeLessThan(0.9); }
      return Math.max(...at) - Math.min(...at);
    });
    expect(far[0]).toBe(0);
    for (let i = 1; i < BOXES; i++) expect(far[i]).toBeGreaterThan(far[i - 1] + 0.05);
  });

  it('gets harder with every level of the mission, but the green can always be hit', () => {
    const levels = Array.from({ length: TOP_LEVEL }, (_, i) => {
      const run = new PackRun(paceOf(i + 1), 5, 'Almo', false, i + 1), { crouch } = run.rules, bot = new Packer(run), wide = (run.zone[1] - run.zone[0]) * crouch;
      until(run, () => { if (run.box < 3 || run.phase !== 'jump') bot.step(); return run.box === 3 && run.phase === 'jump'; }, 60);
      const last = (run.zone[1] - run.zone[0]) * crouch, at: number[] = [];
      for (let t = 0; t < 60 * 9; t++) { run.step(); at.push(run.zone[0]); }
      expect(Math.max(...at.slice(1).map((z, t) => Math.abs(z - at[t]) * 60)), 'the green runs away from the needle').toBeLessThan(1 / crouch);
      expect(last).toBeGreaterThan(0.05); // seconds
      return { wide, last, far: Math.max(...at) - Math.min(...at) };
    });
    for (let i = 1; i < TOP_LEVEL; i++) for (const k of ['wide', 'last'] as const) expect(levels[i][k], `level ${i + 1}`).toBeLessThan(levels[i - 1][k]);
    expect(levels[TOP_LEVEL - 1].far).toBeGreaterThan(levels[0].far * 1.3);
    expect(levels[2].last).toBeLessThan(0.11); // Scott never missed it with 0.16 seconds
  });

  it('it has no rhythm: every box moves in its own way', () => {
    const paths = [1, 2, 3].map((box) => {
      const run = new PackRun('standard', 5, 'Almo'), bot = new Packer(run);
      until(run, () => { if (run.box < box || run.phase !== 'jump') bot.step(); return run.box === box && run.phase === 'jump'; }, 60);
      return Array.from({ length: 180 }, () => { run.step(); return ((run.zone[0] + run.zone[1]) / 2 - GREEN.middle) / GREEN.far[1][box]; });
    });
    for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) expect(Math.max(...paths[a].map((v, i) => Math.abs(v - paths[b][i])))).toBeGreaterThan(0.4);
  });

  it('it holds still in the air, so a jump in the green is a good one when it lands', () => {
    const run = new PackRun('standard', 5, 'Almo'), bot = new Packer(run);
    until(run, () => { if (run.box < 3) bot.step(); return run.box === 3 && run.phase === 'jump'; }, 60);
    for (let i = 0; i < 7; i++) {
      run.press();
      until(run, () => run.charge > run.zone[0] + 0.004, 2);
      run.release();
      const { zone } = run, seen = until(run, () => run.pose !== 'air', 2);
      expect(seen).toContain('big-thud'); expect(run.zone).toEqual(zone);
      if (run.phase !== 'jump') break;
    }
  });

  it('what fell out stays on the deck until the end, and only the box it came from is short of it', () => {
    const run = new PackRun('standard', 5, 'Almo'), bot = new Packer(run, 0.14, (i) => (i === 0 ? 0.95 : middle(run))), all = (box: number) => Object.values(ORDERS[box].stuff).reduce((x, y) => x + y, 0);
    until(run, () => { bot.step(); return run.done === 1; }, 60);
    expect(run.things).toBe(all(0) - PACK.standard.spills);
    until(run, () => { bot.step(); return run.done === 2; }, 60);
    expect(run.things).toBe(all(0) + all(1) - PACK.standard.spills);
    until(run, () => { bot.step(); return run.over; }, 60);
    expect(run.strays).toHaveLength(PACK.standard.spills);
    expect(tallyOf(run.result)).toEqual({ title: 'Mostly in', line: `${THINGS - 2} things in four boxes. 2 things left on the floor.` });
  });

  it.each(LEVELS)('%s: a lid nobody latches comes up again', (level) => {
    const run = new PackRun(level, 5, 'Almo');
    while (run.phase !== 'latch') jump(run, middle(run));
    run.latch(0);
    const seen = until(run, () => run.phase !== 'latch', PACK[level].holds + 0.1);
    expect(seen).toContain('lid-pop');
    expect(run.latches).toEqual([null, null]);
    expect(run.above).toBeGreaterThan(0);
    jump(run, middle(run));
    run.latch(0); run.latch(1);
    expect(until(run, () => run.done === 1, 1)).toContain('box-shut');
  });

  it('too much of a jump on the pod, and the packer goes with it', () => {
    const run = new PackRun('recruit', 5, 'Almo'), bot = new Packer(run);
    while (run.phase !== 'pod') { bot.step(); run.step(); }
    jump(run, 0.97);
    until(run, () => run.over);
    expect(run.pose).toBe('gone');
    expect(run.result).toMatchObject({ boxes: 4, stowaway: true });
    expect(tallyOf(run.result).title).toBe('Man overboard');
  });

  it.each(LEVELS)('%s: someone who always jumps too hard still gets there or runs out of time', (level) => {
    for (let seed = 0; seed < 10; seed++) {
      const run = new PackRun(level, seed, 'Almo');
      play(run, new Packer(run, 0.14, () => 0.99));
      expect(run.over).toBe(true);
      expect(new Set(run.strays.map((s) => s.spot)).size).toBe(run.strays.length);
      expect(run.strays.length).toBeLessThanOrEqual(SPOTS);
    }
  });

  it('a finger held down, a pause, and taps at the wrong moment do no harm', () => {
    const run = new PackRun('standard', 2, 'Almo');
    run.press(); run.latch(0); // before it opens
    until(run, () => run.pose === 'crouch', 3);
    until(run, () => run.charge > 0.3);
    run.ease();
    expect(run.pose).toBe('stand');
    run.release();
    until(run, () => run.time > 3);
    expect(run.hop).toBeNull();
    expect(run.above).toBe(PACK.standard.jumps[0]);
    expect(run.latches).toEqual([null, null]);
  });

  it('same seed and same hands, same run', () => {
    const once = () => { const run = new PackRun('veteran', 11, 'Almo'); const seen = play(run, new Packer(run, 0.2, (i) => (i % 3 ? 0.7 : 0.95))); return JSON.stringify([run.result, seen]); };
    expect(once()).toBe(once());
  });
});

describe('a resupply on the bridge', () => {
  it('opens the packing line, and then the pod lands with what went into it', () => {
    const g = endless('standard', 7), events: string[] = [];
    g.miniGames = false;
    while (g.active.stratagemId !== 'resupply') { g.lock(g.active.stratagemId); g.advance(0.25); g.advance(0.25); }
    g.miniGames = true;
    while (g.drops.length) g.advance(0.1);
    g.onEvent = (e) => events.push(e);
    g.lock('resupply');
    expect(g.pack).not.toBeNull();
    expect(g.drops).toHaveLength(0);
    for (const bot = new Packer(g.pack!); g.pack;) { bot.step(); g.advance(1 / 60); }
    expect(g.drops).toHaveLength(1);
    expect(g.lastPack).toMatchObject({ boxes: 4, things: THINGS });
    expect(events.filter((e) => e === 'paid')).toHaveLength(1);
    expect(g.lastPay!.score).toBeCloseTo(g.lastPack!.score);
    let packing: unknown = null;
    g.onEvent = (e) => { if (e === 'landed') packing = g.landed!.packing; };
    for (let i = 0; i < 60; i++) g.advance(0.1);
    expect(packing).toMatchObject({ boxes: 4 });
  });
  it('practice goes back to the menu without a pod', () => {
    const g = new Game('recruit', 7);
    g.practice('resupply');
    for (const bot = new Packer(g.pack!); g.pack;) { bot.step(); g.advance(1 / 60); }
    expect(g.drops).toHaveLength(0);
    expect(g.lastPay!.practice).toBe(true);
  });
});
