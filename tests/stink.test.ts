import { describe, expect, it } from 'vitest';
import { CANISTERS, STINK } from '../src/game/config';
import { Game } from '../src/game/game';
import { CANS, FLOOR, HANGS, LASTS, OPENS, SACS, SPRAYS, StinkRun, type SacId } from '../src/game/stink';
import { smelling, tallyOf } from '../src/ui/stink';
import { Nose } from './nose';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const count = (seen: string[], what: string) => seen.filter((e) => e === what).length;
function play(run: StinkRun, bot: Nose | null = new Nose(run), most = 150): string[] {
  const seen: string[] = [];
  for (let i = 0; i < most * 60 && !run.over; i++) { bot?.step(); seen.push(...run.step()); }
  return seen;
}
function until(run: StinkRun, what: () => boolean, bot: Nose | null = null): string[] {
  const seen: string[] = [];
  for (let i = 0; i < 200 * 60 && !what(); i++) { bot?.step(); seen.push(...run.step()); }
  expect(what()).toBe(true);
  return seen;
}

describe('the stinky charger', () => {
  it.each(LEVELS)('%s: steady hands nearly fill the shell, slow ones do not', (level) => {
    for (let seed = 1; seed <= 12; seed++) {
      const good = new StinkRun(level, seed, 'Almo'), seen = play(good), slow = new StinkRun(level, seed, 'Almo');
      play(slow, new Nose(slow, 0.65, 2.2, 0.5));
      expect(good.over).toBe(true);
      expect(good.fill).toBeGreaterThan(0.82);
      expect(good.knocks).toBe(0);
      expect(count(seen, 'big-blows')).toBe(1); expect(count(seen, 'cap-shut')).toBe(1); expect(count(seen, 'gas-away')).toBe(1);
      expect(count(seen, 'ram-bars')).toBe(STINK[level].rams.length);
      if (level !== 'recruit') expect(slow.result.score).toBeLessThan(good.result.score - 0.1);
    }
  });

  it.each(['standard', 'veteran'] as const)('%s: it ends by itself, with nothing in it if nobody does anything', (level) => {
    const run = new StinkRun(level, 3, 'Almo'), seen = play(run, null);
    expect(run.over).toBe(true);
    expect(run.result.lasts).toBe(0);
    expect(run.result.score).toBeLessThan(0.05);
    expect(count(seen, 'fans-on')).toBeGreaterThan(0);
    expect(run.doneAt).toBeCloseTo(OPENS + STINK[level].seconds, 1);
    expect(tallyOf(run.result).title).toBe('Fresh air');
  });

  it('on Recruit he waits for the shell to fill before he does the big one', () => {
    const run = new StinkRun('recruit', 3, 'Almo');
    play(run, null, 120);
    expect(run.phase).toBe('catch');
    until(run, () => run.phase === 'big', new Nose(run));
    expect(run.fill).toBeGreaterThan(0.6);
  });

  it('what goes up the hose is in the shell, and the rest is in the room', () => {
    const run = new StinkRun('standard', 2, 'Almo');
    until(run, () => run.live.length > 0);
    const [p] = run.puffs;
    until(run, () => { run.moveTo(run.place(p.sac)); return run.time > p.endsAt; });
    expect(p.caught).toBeGreaterThan(0.97);
    expect(run.fill).toBeCloseTo(p.caught * p.size / STINK.standard.takes, 5);
    expect(run.haze).toBeLessThan(0.02);
    const other = new StinkRun('standard', 2, 'Almo');
    until(other, () => { other.moveTo({ x: 2.2, y: 2.4 }); return other.puffs[0] && other.time > other.puffs[0].endsAt; });
    expect(other.fill).toBe(0);
    expect(other.haze).toBeGreaterThan(0.1);
  });

  it('he gets the hood if it is in front of the cage, and nothing of it if it is under the floor', () => {
    for (const low of [true, false]) {
      const run = new StinkRun('standard', 2, 'Almo');
      until(run, () => run.rams.length > 0, new Nose(run));
      const seen = until(run, () => { run.moveTo({ x: 0, y: low ? FLOOR - 0.5 : FLOOR + 1 }); return run.rams[0].hit !== null; });
      expect(run.rams[0].hit).toBe(!low);
      expect(seen).toContain(low ? 'hood-safe' : 'hood-hit');
      expect(run.dazed).toBe(!low); expect(run.free).toBe(low);
      expect(run.puffs.at(-1)).toMatchObject({ sac: 'rump' }); // and that shakes something loose
      expect(run.puffs.at(-1)!.size).toBeGreaterThan(1);
    }
  });

  it('never blows while he rams, and never twice from the same place', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const run = new StinkRun('veteran', seed, 'Almo');
      play(run);
      for (const r of run.rams) for (const p of run.puffs) expect(p.blowsAt < r.hitsAt && p.endsAt > r.warnsAt + 0.05).toBe(false);
      run.puffs.slice(1).forEach((p, i) => { if (p.size === 1) expect(p.sac).not.toBe(run.puffs[i].sac); });
    }
  });

  it('the big one swings, and has to be followed', () => {
    const run = new StinkRun('standard', 4, 'Almo'), seen: number[] = [];
    until(run, () => run.phase === 'big', new Nose(run));
    const big = run.big!, spots: { x: number; y: number }[] = [];
    until(run, () => { run.moveTo(run.place('rump')); if (run.time > big.blowsAt) { spots.push(run.place('rump')); seen.push(run.near('rump')); } return run.time >= big.endsAt; });
    expect(Math.max(...spots.map((s) => s.y)) - Math.min(...spots.map((s) => s.y))).toBeGreaterThan(0.6);
    expect(Math.max(...spots.map((s) => s.x)) - Math.min(...spots.map((s) => s.x))).toBeGreaterThan(0.4);
    for (const s of spots) expect(s.y - 0.4).toBeGreaterThan(FLOOR); // his rear stays in the cage
    expect(Math.min(...seen)).toBeGreaterThan(0.9);
  });

  it.each(LEVELS)('%s: the lid takes its turns, and until then the gas gets out', (level) => {
    const run = new StinkRun(level, 5, 'Almo');
    until(run, () => run.lidOn, new Nose(run));
    const had = run.fill;
    for (let i = 0; i < 30; i++) run.step();
    expect(run.fill).toBeLessThan(had);
    for (let i = 0; i < STINK[level].turns; i++) { expect(run.phase).toBe('seal'); run.twist(); run.twist(); for (let k = 0; k < 7; k++) run.step(); } // twice at once is one turn
    expect(run.phase).toBe('done');
    const shut = run.fill;
    for (let i = 0; i < 60; i++) run.step();
    expect(run.fill).toBe(shut);
  });

  it('on Recruit most of it stays in, however long the lid takes', () => {
    const run = new StinkRun('recruit', 5, 'Almo');
    until(run, () => run.lidOn, new Nose(run));
    const had = run.fill;
    for (let i = 0; i < 60 * 120; i++) run.step();
    expect(run.fill).toBeGreaterThan(had * 0.89);
    expect(run.over).toBe(false);
  });

  it('the hood stays in reach, and starts in the middle', () => {
    const run = new StinkRun('standard', 1, 'Almo');
    expect(run.hood).toEqual(HANGS);
    run.drag(1, 1); expect(run.hood).toEqual(HANGS); // not before the camera is there
    until(run, () => run.open);
    for (let i = 0; i < 40; i++) { run.drag(9, 9); run.step(); }
    expect(run.hood.x).toBeLessThan(2.4); expect(run.hood.y).toBeLessThan(6.1);
    run.push = { x: -1, y: 0 };
    const { x } = run.hood; for (let i = 0; i < 20; i++) run.step();
    expect(run.hood.x).toBeLessThan(x - 0.8);
    for (const s of Object.keys(SACS) as SacId[]) { expect(Math.abs(SACS[s].x)).toBeLessThan(2.3); expect(SACS[s].y).toBeGreaterThan(FLOOR + 0.6); }
  });

  it('same seed and same hands, same run', () => {
    const a = new StinkRun('veteran', 9, 'Almo'), b = new StinkRun('veteran', 9, 'Almo');
    expect(play(a)).toEqual(play(b)); expect(a.result).toEqual(b.result);
  });

  it('a call for it opens the gas room, and pays by how full the shell is', () => {
    for (const lazy of [false, true]) {
      const g = new Game('standard', 7);
      g.practice('orbitalgas');
      const bot = new Nose(g.stink!);
      for (let i = 0; i < 60 * 60 && g.stink; i++) { if (!lazy) bot.step(); g.advance(1 / 60); }
      expect(g.stink).toBeNull(); expect(g.away).toBe(false);
      if (lazy) expect(g.lastStink!.lasts).toBe(0); else expect(g.lastStink!.lasts).toBeGreaterThan(LASTS * 0.8);
      expect(g.lastPay?.score ?? 0).toBeCloseTo(g.lastStink!.score);
      expect(smelling(g.lastStink!)).toMatch(lazy ? /nothing but air/ : /s of gas/);
    }
  });
});

describe('the canisters of the Sterilizer', () => {
  const cans = (level: (typeof LEVELS)[number], seed: number) => new StinkRun(level, seed, 'Fibi', 'canisters');
  it.each(LEVELS)('%s: steady hands fill nearly all of them, slow ones fewer', (level) => {
    for (let seed = 1; seed <= 12; seed++) {
      const good = cans(level, seed), seen = play(good), slow = cans(level, seed); play(slow, new Nose(slow, 0.65, 2.2, 0.5));
      expect(good.fill).toBeGreaterThan(0.82); expect(good.result.packed).toBeGreaterThanOrEqual(CANS - 1);
      expect(count(seen, 'can-next')).toBe(CANS - 1); expect(count(seen, 'can-full')).toBe(CANS - 1); expect(count(seen, 'cap-shut')).toBe(1);
      expect(slow.result.score).toBeLessThan(good.result.score); expect(slow.fill).toBeGreaterThan(0.4);
    }
  });

  it('a full one takes no more until the next one is there, and only a full one goes', () => {
    const run = cans('standard', 2), bot = new Nose(run);
    until(run, () => run.open); run.swap(); expect(run.can).toBe(0);
    until(run, () => { if (!run.brim) bot.step(); return run.brim; });
    const { haze } = run; // nobody swaps it
    until(run, () => { const [p] = run.live; if (p) run.moveTo(run.place(p.sac)); return run.haze > haze + 0.1; });
    expect(run.cans).toEqual([1, 0, 0, 0]);
    run.swap(); run.swap(); expect(run.can).toBe(1); expect(run.step()).toContain('can-next');
    until(run, () => run.cans[1] > 0.1, bot); expect(run.cans[0]).toBe(1);
  });

  it('nothing in them if nobody does anything, and Recruit waits', () => {
    const lazy = cans('standard', 3); play(lazy, null); expect(lazy.over).toBe(true); expect(lazy.result).toMatchObject({ lasts: 0, packed: 0, full: CANS * SPRAYS }); expect(tallyOf(lazy.result).title).toBe('Fresh air');
    const slow = cans('recruit', 3); play(slow, null, 120); expect(slow.phase).toBe('catch'); expect(CANISTERS.recruit.seconds).toBe(Infinity);
  });

  it('a call for it opens the room, and the pod goes when they are full', () => {
    const g = new Game('standard', 7), heard: string[] = []; g.onEvent = (e) => heard.push(e);
    g.practice('sterilizer'); expect(g.stink!.into).toBe('canisters');
    const bot = new Nose(g.stink!); while (g.stink) { bot.step(); g.advance(1 / 60); }
    expect(g.lastStink!.packed).toBeGreaterThanOrEqual(3); expect(smelling(g.lastStink!)).toMatch(/of 4 canisters full/); expect(heard).toContain('can-next');
  });
});
