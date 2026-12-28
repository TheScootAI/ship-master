import { describe, expect, it } from 'vitest';
import { AMMO, BREAK_GAP, EAGLES, EXTRACT_AFTER, HOME_AFTER, LOADED_FOR, REARM, type AmmoId, type DifficultyId } from '../src/game/config';
import { Game } from '../src/game/game';
import { RearmRun } from '../src/game/rearm';
import { STRATAGEMS, byId } from '../src/game/stratagems';

const LEVELS = Object.keys(REARM) as DifficultyId[];
const go = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 60; i++) g.advance(1 / 60); };
/** Answers with this stratagem, and its mini-game is over at once: this is about what comes between the calls. */
function call(g: Game, id: string): void {
  g.lock(id);
  Object.assign(g, { run: null, load: null, cart: null, drill: null, wire: null, mines: null, clone: null, pack: null, pedal: null, stink: null, race: null, confetti: null, stash: null, flyby: null, core: null, fluid: null, spin: null, fold: null, fling: null, sheet: null, waiting: null, unpaid: null, errorLeft: 0 });
}
/** What comes now, and it is over at once too. */
function next(g: Game): 'frank' | 'rearm' | null {
  go(g, 0.5);
  const what = g.frank ? 'frank' : g.rearm ? 'rearm' : null;
  g.frank = g.rearm = null;
  return what;
}

it('knows what every Eagle in the game drops', () => { // which at the Fly-By is nothing
  expect(STRATAGEMS.filter((s) => s.name.startsWith('Eagle') && s.id !== 'flyby').map((s) => s.id).sort()).toEqual(Object.keys(EAGLES).sort());
});

describe('the Eagle comes home', () => {
  it('one call after her flight, for what she dropped, and only once', () => {
    const g = new Game('standard', 3);
    call(g, 'laser'); expect(next(g)).toBeNull();
    call(g, 'bomb500'); expect(next(g)).toBeNull(); // she has only just gone
    call(g, 'laser'); go(g, 0.1);
    expect(g.rearm!.order[0].kind).toBe('heavy');
    expect(g.lastBreak).toBe('rearm');
    expect(next(g)).toBe('rearm');
    for (let i = 0; i < 4; i++) { call(g, 'laser'); expect(next(g)).toBeNull(); }
  });
  it('for everything she dropped, if she flew twice in a row', () => {
    const g = new Game('standard', 3);
    call(g, 'airstrike'); expect(next(g)).toBeNull();
    call(g, 'bomb500'); expect(next(g)).toBeNull(); // still out there
    call(g, 'laser'); go(g, 0.1);
    expect(g.rearm!.order.slice(0, 2).map((w) => w.kind)).toEqual(['airstrike', 'heavy']);
  });
  it('not again for a while, however often she flies, but then for all of it', () => {
    const g = new Game('standard', 3), at: number[] = [];
    for (let n = 1; n <= 40; n++) { call(g, n % 3 ? 'laser' : n % 2 ? 'airstrike' : 'bomb500'); if (next(g) === 'rearm') at.push(n); }
    expect(at.length).toBeGreaterThan(2);
    at.slice(1).forEach((n, i) => expect(n - at[i]).toBeGreaterThanOrEqual(LOADED_FOR));
  });
  it('waits for a call that is already being worked on, and the arrows work afterwards', () => {
    const g = new Game('standard', 3);
    call(g, 'airstrike'); go(g, 0.1);
    call(g, 'laser');
    g.arrow(byId.get(g.active.stratagemId)!.code[0]);
    go(g, 20);
    expect(g.rearm).toBeNull();
    call(g, 'laser'); go(g, 0.1);
    expect(g.rearm).not.toBeNull();
    while (g.rearm) g.advance(1 / 60);
    g.arrow(byId.get(g.active.stratagemId)!.code[0]);
    expect(g.active.entered).toHaveLength(1);
  });
  it('waits for the last pod to land, and for the computer', () => {
    const g = new Game('standard', 3);
    call(g, 'airstrike'); go(g, 0.1);
    g.lock('laser'); Object.assign(g, { run: null, unpaid: null, errorLeft: 2 });
    go(g, 1.8); expect(g.rearm).toBeNull();
    go(g, 0.4); expect(g.rearm).not.toBeNull();
  });
  it('and it pays like a job, not like practice', () => {
    const g = new Game('standard', 3), said: string[] = [];
    call(g, 'airstrike'); go(g, 0.1); call(g, 'laser'); go(g, 0.1);
    g.onEvent = (e) => said.push(e);
    for (const w of g.rearm!.order) w.in = w.loads;
    while (g.rearm) g.advance(1 / 60);
    expect(said).toContain('run-done');
    expect(g.lastPay).toMatchObject({ practice: false, requestId: 0 });
    g.practiceRearm();
    while (g.rearm) g.advance(1 / 60);
    expect(g.lastPay!.practice).toBe(true);
  });
  it('not where there is nothing to show her on', () => {
    const g = new Game('standard', 3);
    g.miniGames = false;
    for (let i = 0; i < 30; i++) { call(g, g.active.stratagemId); expect(next(g)).toBeNull(); }
    expect(g.spent).toEqual([]);
  });
  it('also when the page had to start over', () => {
    const g = new Game('standard', 3);
    call(g, 'airstrike'); expect(next(g)).toBeNull();
    const back = Game.resume(JSON.parse(JSON.stringify(g.keep())), 99);
    call(back, 'laser'); go(back, 0.1);
    expect(back.rearm!.order[0].kind).toBe('airstrike');
    const { spent, homeAt, breakAt, ...old } = g.keep(); // kept by the version before this
    expect([spent, homeAt, breakAt]).toEqual([['airstrike'], 1 + HOME_AFTER, -BREAK_GAP]);
    const older = Game.resume(old, 99);
    call(older, 'laser'); expect(next(older)).toBeNull();
  });
});

it('extractions and reloads take turns in a long shift: both keep coming, never right after each other', () => {
  let first = 0;
  for (let seed = 0; seed < 60; seed++) {
    const g = new Game('standard', seed), at: Record<string, number[]> = { frank: [], rearm: [] };
    let last = -9;
    for (let n = 1; n <= 110; n++) {
      call(g, g.active.stratagemId);
      const what = next(g);
      if (!what) continue;
      expect(n - last).toBeGreaterThanOrEqual(BREAK_GAP);
      last = n;
      at[what].push(n);
    }
    first += at.rearm[0] / 60;
    expect(at.rearm.length).toBeGreaterThanOrEqual(4); expect(at.rearm.length).toBeLessThanOrEqual(Math.ceil(110 / LOADED_FOR));
    expect(at.frank.length).toBe(Math.floor(110 / EXTRACT_AFTER));
    at.frank.forEach((n, i) => expect(n - (i + 1) * EXTRACT_AFTER).toBeLessThan(BREAK_GAP));
  }
  expect(first).toBeLessThan(11);
});

describe('the order of an Eagle that has flown', () => {
  it.each(LEVELS)('%s: whatever she has dropped there is an order, with the last thing in it', (level) => {
    const all = Object.keys(AMMO) as AmmoId[], { loads } = REARM[level];
    for (const a of all) for (const b of all) for (const c of all) {
      const { order } = new RearmRun(level, 5, false, [...new Set([a, b, c])]), total = order.reduce((n, w) => n + w.loads, 0);
      expect(order.map((w) => w.kind)).toContain(c === a && c !== b ? b : c);
      expect(total).toBeGreaterThanOrEqual(loads[0]); expect(total).toBeLessThanOrEqual(loads[1]);
    }
    expect(new RearmRun(level, 5, false, all).order.length).toBeGreaterThan(0);
  });
  const flown: AmmoId[][] = [['airstrike'], ['heavy'], ['airstrike', 'heavy']];
  for (const level of LEVELS) it.each(flown)(`${level}: what she used first, within the same limits (%s %s)`, (...spent) => {
    const { loads, kinds } = REARM[level], others = new Set<string>();
    for (let seed = 0; seed < 100; seed++) {
      const { order } = new RearmRun(level, seed, false, spent.filter(Boolean)), total = order.reduce((n, w) => n + w.loads, 0), used = spent.filter(Boolean);
      expect(order.slice(0, used.length).map((w) => w.kind)).toEqual(used);
      expect(new Set(order.map((w) => w.kind)).size).toBe(order.length);
      expect(order.length).toBeLessThanOrEqual(kinds[1]);
      expect(total).toBeGreaterThanOrEqual(loads[0]); expect(total).toBeLessThanOrEqual(loads[1]);
      for (const w of order.slice(used.length)) others.add(w.kind);
    }
    if (level !== 'recruit') expect(others.size).toBeGreaterThan(1); // not the same load every time
  });
});
