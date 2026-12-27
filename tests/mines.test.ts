import { describe, expect, it } from 'vitest';
import { MINE_PODS, SHARED, type MineKind } from '../src/game/config';
import { Game } from '../src/game/game';
import { MinesRun, PANELS, REACH } from '../src/game/mines';
import { Rng } from '../src/game/rng';

const TIMED = ['standard', 'veteran'] as const; // on Recruit nothing ends by itself: tests/levels.test.ts
const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const KINDS = Object.keys(MINE_PODS) as MineKind[];
const COUNTS: Record<MineKind, number> = { mines: 48, incendiary: 48, gasmines: 48, tankmines: 18 }; // as in Helldivers 2

/** Plays a whole run, one tap every `pace` seconds. One in `slips` hits the steel. */
function play(run: MinesRun, pace: number, slips = Infinity): string[] {
  const seen: string[] = [], rng = new Rng(run.seed + 1);
  let next = Math.max(1.5, pace); // never, if the pace is
  for (let i = 0; i < 60 * 60 && !run.over; i++) {
    if (run.open && run.time >= next) {
      next = run.time + pace * (0.7 + 0.6 * rng.next());
      const h = run.reachable.sort((a, b) => Math.abs(run.faces(a.panel)) - Math.abs(run.faces(b.panel)))[0];
      if (rng.next() < 1 / slips) run.fumble(null); else if (h) run.place(h);
    }
    seen.push(...run.step());
  }
  expect(run.over).toBe(true);
  return seen;
}
const count = (list: string[], what: string) => list.filter((e) => e === what).length;

describe.each(KINDS)('filling a pod of %s', (what) => {
  const ALL = COUNTS[what], rules = MINE_PODS[what].rules, start = (level: (typeof LEVELS)[number], seed: number, diver = 'Almo') => new MinesRun(level, seed, diver, false, what);

  it.each(LEVELS)('%s: as many holes as the real one, and every panel short of the same number', (level) => {
    for (let seed = 0; seed < 40; seed++) {
      const run = start(level, seed);
      expect(run.holes).toHaveLength(ALL);
      for (let p = 0; p < PANELS; p++) expect(run.holes.filter((h) => h.panel === p && h.sentAt === null)).toHaveLength(rules[level].empty);
      expect(run.toFill).toBe(rules[level].empty * PANELS);
    }
  });

  it.each(TIMED)('%s: a quick pair of thumbs fills it in time, and a slow one does not', (level) => {
    let quick = 0, slow = 0;
    for (let seed = 0; seed < 60; seed++) {
      const good = start(level, seed), bad = start(level, seed);
      play(good, 0.38, 15); play(bad, 1.3);
      quick += +(good.result.seconds !== null); slow += +(bad.result.seconds !== null);
    }
    expect(quick).toBeGreaterThan(55);
    expect(slow).toBe(0);
  });

  it.each(LEVELS)('%s: every panel folds shut once it is full, and then the pod leaves', (level) => {
    for (let seed = 0; seed < 30; seed++) {
      const run = start(level, seed, 'Fibi'), seen = play(run, 0.2);
      expect(run.result).toMatchObject({ placed: ALL, total: ALL, dropped: 0, diver: 'Fibi', what });
      expect(count(seen, 'panel-full')).toBe(PANELS);
      expect(count(seen, 'mine-in')).toBe(run.toFill);
      expect(seen.filter((e) => e === 'mines-shut' || e === 'pod-away')).toEqual(['mines-shut', 'pod-away']);
      expect(seen).not.toContain('last-seconds');
      expect(count(seen, 'spin-back')).toBeLessThanOrEqual(rules[level].backs);
    }
  });

  it.each(TIMED)('%s: left alone it closes on time, with what was in it', (level) => {
    const run = start(level, 3, 'Axeboy'), seen = play(run, Infinity);
    expect(run.result).toMatchObject({ placed: ALL - run.toFill, seconds: null });
    expect(run.secondsLeft).toBe(0);
    expect(count(seen, 'last-seconds')).toBe(1);
    expect(count(seen, 'spin-back')).toBe(rules[level].backs);
  });

  it('never makes you wait long for a hole', () => {
    for (const level of LEVELS) for (let seed = 0; seed < 40; seed++) {
      const run = start(level, seed);
      let idle = 0, most = 0;
      for (let next = 1.5; !run.ended; run.step()) {
        const h = run.reachable[0];
        if (run.open && !h && run.holes.some((q) => q.sentAt === null)) { idle += SHARED.tickSeconds; most = Math.max(most, idle); } else idle = 0;
        if (h && run.time > next) { run.place(h); next = run.time + 0.25; }
      }
      expect(most).toBeLessThan(1.6);
    }
  });

  it('a hole takes one mine, and a drop holds up the belt for a moment', () => {
    const run = start('standard', 1);
    while (!run.open || !run.reachable.length) run.step();
    const [a, b] = run.reachable;
    run.place(a); run.place(a);
    expect(run.used).toBe(1);
    run.fumble({ x: 1 }); run.fumble({ x: 1 }); run.place(b);
    expect(run.result).toMatchObject({ dropped: 1 });
    expect(b.sentAt).toBeNull();
    for (let i = 0; i < 30; i++) run.step();
    run.place(b);
    expect(b.sentAt).not.toBeNull();
  });

  it('the keyboard only finds empty holes in front of you', () => {
    const run = start('veteran', 9);
    while (!run.over) {
      if (run.open && Math.round(run.time * 60) % 15 === 0) { run.look(Math.round(run.time) % 3 - 1); if (run.eye) { expect(run.eye.sentAt).toBeNull(); expect(Math.abs(run.faces(run.eye.panel))).toBeLessThan(REACH); } run.press(); }
      run.step();
    }
    expect(run.result.placed).toBe(ALL);
  });

  it('same seed and same taps, same run', () => {
    const [a, b] = [0, 1].map(() => { const run = start('veteran', 12); play(run, 0.4, 6); return { ...run.result, angle: run.angle }; });
    expect(a).toEqual(b);
  });

  it('a call for mines opens the mine room, and its pod launches afterwards', () => {
    const game = new Game('standard', 5), seen: string[] = [];
    game.onEvent = (e) => seen.push(e);
    for (let i = 0; i < 600 && game.active.stratagemId !== what; i++) { game.miniGames = false; game.lock(game.active.stratagemId); game.advance(0.25); game.advance(0.25); }
    expect(game.active.stratagemId).toBe(what);
    const { diver, id } = game.active;
    game.miniGames = true;
    game.lock(what);
    expect(game.away).toBe(true);
    expect(game.mines).toMatchObject({ diver, what });
    for (let i = 0; i < 400 && game.mines; i++) game.advance(0.1);
    expect(game.lastMines).toMatchObject({ requestId: id, seconds: null });
    expect(game.drops.find((d) => d.requestId === id)).toMatchObject({ stratagemId: what, gaps: rules.standard.empty * PANELS });
    expect(seen).toContain('pod-away');
  });

  it('is worth more the fuller and faster it goes, and less for every drop', () => {
    const worth = (pace: number, slips?: number) => { let sum = 0; for (let seed = 0; seed < 12; seed++) { const run = start('standard', seed, 'Fibi'); play(run, pace, slips); sum += run.result.score; } return sum / 12; };
    const quick = worth(0.24), good = worth(0.34), clumsy = worth(0.34, 8), slow = worth(1), idle = worth(Infinity);
    expect(quick).toBeGreaterThan(good);
    expect(good).toBeGreaterThan(clumsy);
    expect(clumsy).toBeGreaterThan(slow);
    expect(quick).toBeLessThanOrEqual(1);
    expect(idle).toBe(0);
  });
});
