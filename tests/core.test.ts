import { describe, expect, it, vi } from 'vitest';
import { CORE } from '../src/game/config';
import { BALL, CoreRun, FLASK, METAL, OPENS, RINGS } from '../src/game/core';
import { Game } from '../src/game/game';
import { comment, hush, onCaption } from '../src/ui/voice';
import { sentWith, survived, tallyOf } from '../src/ui/core';
import { Tongs } from './tongs';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
type Level = typeof LEVELS[number];
const count = (seen: string[], what: string) => seen.filter((e) => e === what).length;
function until(run: CoreRun, what: () => boolean, hand: Tongs | null = new Tongs(run), most = 120): string[] {
  const seen: string[] = [];
  for (let i = 0; i < most * 60 && !what(); i++) { hand?.step(); seen.push(...run.step()); }
  expect(what()).toBe(true);
  return seen;
}
const rest = (run: CoreRun, seconds: number) => { const seen: string[] = []; for (let i = 0; i < seconds * 60; i++) seen.push(...run.step()); return seen; };
/** Straight up into the metal, over and over. */
function ram(run: CoreRun): string[] {
  const seen: string[] = [];
  for (let i = 0; i < 60 * 60 && !run.end; i++) { if (run.open) run.drag(0, 0.08); seen.push(...run.step()); }
  return seen;
}
const armed = (level: Level, seed: number, hand?: (r: CoreRun) => Tongs) => { const r = new CoreRun(level, seed, 'Almo'); return [r, until(r, () => r.over, hand?.(r) ?? new Tongs(r))] as const; };

describe('the star in the hellbomb', () => {
  it.each(LEVELS)('%s: a steady hand gets it in, for a good score', (level) => {
    let score = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const [run, seen] = armed(level, seed);
      expect(run.end, `seed ${seed}`).toBe('armed');
      expect(run.result).toMatchObject({ rings: 3, notches: run.needed, of: run.needed });
      for (const e of ['core-seated', 'core-lit', 'bomb-shut', 'bomb-away']) expect(count(seen, e)).toBe(1);
      expect(count(seen, 'gate-shut')).toBe(3);
      expect(count(seen, 'rod-in') + count(seen, 'rod-full')).toBe(run.needed);
      score += run.result.score / 40;
    }
    expect(score).toBeGreaterThan(0.65);
    expect(score).toBeLessThan(0.95);
  });

  it.each(LEVELS)('%s: nothing moves the star until the flask is open, and metal stops it', (level) => {
    const run = new CoreRun(level, 2, 'Almo');
    run.drag(0, 3); run.step();
    expect(run.ball.y).toBeCloseTo(FLASK.y, 1);
    rest(run, OPENS + 0.2);
    for (let i = 0; i < 200 && !run.touches.length; i++) { run.drag(0, 0.05); run.step(); expect(Math.hypot(run.ball.x, run.ball.y)).toBeGreaterThan(RINGS[0]); }
    expect(run.touches[0].by).toBeDefined();
  });

  it.each(LEVELS)('%s: it takes so many touches, and then the ship is gone', (level) => {
    const run = new CoreRun(level, 5, 'Almo'), seen = ram(run);
    expect(run.end).toBe('boom');
    expect(run.touches).toHaveLength(CORE[level].nerves);
    expect(count(seen, 'core-touch')).toBe(CORE[level].nerves);
    expect(count(seen, 'core-last')).toBe(1);
    const after = until(run, () => run.over, null);
    expect(after).toContain('ship-gone'); expect(after).toContain('ship-new'); expect(after).not.toContain('bomb-away');
    expect(run.result.score).toBeLessThan(0.1);
  });

  it('one touch is one touch, however hard you push', () => {
    const run = new CoreRun('standard', 3, 'Almo');
    rest(run, OPENS + 0.2);
    for (let i = 0; i < 300 && !run.touches.length; i++) { run.drag(0, 0.1); run.step(); }
    for (let i = 0; i < 12; i++) { run.drag(0, 0.5); run.step(); }
    expect(run.touches).toHaveLength(1);
  });

  it('a gate falls in behind the star, and it does not go out again', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const run = new CoreRun('standard', seed, 'Almo');
      until(run, () => run.zone === 1);
      rest(run, 0.6);
      for (let i = 0; i < 90 && !run.end; i++) { run.drag(run.ball.x * 0.1, run.ball.y * 0.1); run.step(); expect(Math.hypot(run.ball.x, run.ball.y)).toBeLessThan(RINGS[0] - METAL - BALL + 0.06); }
    }
  });

  it('the rods: the right one pushes it back, a wrong one only lets it lean on, and nothing at all is a touch', () => {
    const run = new CoreRun('standard', 4, 'Almo');
    until(run, () => !!run.lean);
    const at = run.leaning!;
    run.pushAt(at + Math.PI); expect(run.step()).toContain('rod-wrong');
    expect(run.notches).toBe(0);
    run.pushAt(at); expect(run.step()).toContain('rod-in');
    expect(run.notches).toBe(1);
    const had = run.touches.length;
    until(run, () => run.touches.length > had, null);
    expect(run.touches.at(-1)!.by).toBe('rod');
  });

  it.each(['standard', 'veteran'] as const)('%s: without a hand the bomb goes down without its star', (level) => {
    const run = new CoreRun(level, 3, 'Almo'), seen = until(run, () => run.over, null);
    expect(run.end).toBe('dud');
    expect(run.doneAt).toBeCloseTo(OPENS + CORE[level].seconds, 1);
    expect(seen).toContain('core-late'); expect(seen).toContain('bomb-away'); expect(seen).toContain('last-seconds');
    expect(run.result.score).toBeLessThan(0.05);
  });

  it('a clean and quick hand is worth more than a clumsy one', () => {
    let clean = 0, clumsy = 0;
    for (let seed = 1; seed <= 30; seed++) { clean += armed('standard', seed, (r) => new Tongs(r, 0.25, 4, 0.02))[0].result.score; clumsy += armed('standard', seed, (r) => new Tongs(r, 0.7, 1.7, 0.2))[0].result.score; }
    expect(clean).toBeGreaterThan(clumsy + 2);
  });

  it('is the same every time for the same seed', () => expect(armed('veteran', 9)[0].result).toEqual(armed('veteran', 9)[0].result));
});

describe('the hellbomb in a shift', () => {
  const start = (level: Level) => { const g = new Game(level, 6); g.lock('hellbomb'); expect(g.core).not.toBeNull(); return g; };
  const go = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 60; i++) g.advance(1 / 60); };

  it('goes down as a pod once the star is in', () => {
    const g = start('standard'), hand = new Tongs(g.core!);
    for (let i = 0; i < 60 * 60 && g.core; i++) { hand.step(); g.advance(1 / 60); }
    expect(g.lastCore!.end).toBe('armed');
    for (let i = 0; i < 600 && !g.landed; i++) g.advance(1 / 60);
    expect(g.landed).toMatchObject({ stratagemId: 'hellbomb', dud: false });
    expect(g.ships).toBe(1);
  });
  it('lands as a dud when time ran out', () => {
    const g = start('standard');
    for (let i = 0; i < 60 * 60 && !g.landed; i++) g.advance(1 / 60);
    expect(g.landed).toMatchObject({ stratagemId: 'hellbomb', dud: true });
  });
  it.each([true, false])('is cheered on its way down when it was the right one (%s), and not again when it lands', (right) => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    try {
      const g = new Game('standard', 6), heard: { name: string; landed: boolean }[] = [], seen: string[] = [];
      if (right) g.active.stratagemId = 'hellbomb'; else if (g.active.stratagemId === 'hellbomb') g.active.stratagemId = 'tesla';
      const { diver } = g.active, off = onCaption((c) => { if (c) heard.push({ name: c.name, landed: !!g.landed }); });
      g.onEvent = (e) => { seen.push(e); if (e === 'core-seated') heard.length = 0; comment(e, g); };
      g.lock('hellbomb');
      const hand = new Tongs(g.core!);
      for (let i = 0; i < 60 * 70 && !g.landed; i++) { if (g.core) hand.step(); g.advance(1 / 60); vi.advanceTimersByTime(1000 / 60); }
      off(); hush(true);
      expect(seen).toEqual(expect.arrayContaining(['bomb-away', 'landed']));
      expect(heard.filter((h) => h.name === diver && h.landed)).toHaveLength(0);
      expect(heard.filter((h) => h.name === diver).length).toBe(right ? 1 : 0);
    } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
  it('sends nothing at all when the ship blows up, and the shift goes on aboard the next one', () => {
    const g = start('standard');
    for (let i = 0; i < 60 * 60 && !g.core!.end; i++) { if (g.core!.open) g.core!.drag(0, 0.08); g.advance(1 / 60); }
    go(g, 20);
    expect(g.lastCore!.end).toBe('boom');
    expect(g).toMatchObject({ core: null, landed: null, ships: 2, away: false });
    const id = g.active.id;
    g.lock(g.active.stratagemId);
    expect(g.lastPick).toMatchObject({ requestId: id });
  });
});

it('has something to say about every ending', () => {
  const base = { diver: 'Almo', rings: 3, notches: 8, of: 8, touches: 0, left: 5, score: 0.9 };
  expect(tallyOf({ ...base, end: 'armed' }, 1).title).toBe('Perfectly calm');
  expect(tallyOf({ ...base, end: 'armed', touches: 1 }, 1).line).toContain('once');
  expect(tallyOf({ ...base, end: 'dud' }, 1).title).toBe('Out of time');
  expect(tallyOf({ ...base, end: 'boom', rings: 1, notches: 0 }, 2).title).toBe('Welcome aboard, Ship Master No. 2');
  for (const end of ['armed', 'dud', 'boom'] as const) { expect(sentWith({ ...base, end })).toBeTruthy(); expect(survived({ ...base, end })[0]).toBeTruthy(); }
});
