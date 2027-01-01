import { describe, expect, it } from 'vitest';
import { CigarRun, HEAD, LEARNED, LIGHTS, LONG, NOZZLE, PIVOT, TALES, type CigarEvent } from '../src/game/cigar';
import { CIGAR } from '../src/game/config';
import { Game } from '../src/game/game';
import { Lighter } from './lighter';
import { send } from './drive';

/** Plays it to the end, and returns everything that happened. */
const play = (run: CigarRun, step: () => void): CigarEvent[] => { const seen: CigarEvent[] = []; for (let n = 0; !run.over && n < 60 * 120; n++) { step(); seen.push(...run.step()); } return seen; };
const many = <R>(f: (seed: number) => R): R[] => Array.from({ length: 20 }, (_, i) => f(i + 1));
const count = (seen: CigarEvent[], e: CigarEvent) => seen.filter((x) => x === e).length;

describe('the Flame Sentry and the cigar', () => {
  it('three lights and a careful finger: nobody gets hurt, and it goes out twice', () => {
    for (const run of many((seed) => new CigarRun('standard', seed, 'Almo'))) {
      const bot = new Lighter(run), seen = play(run, () => bot.step());
      expect(run.result).toMatchObject({ lit: LIGHTS, late: false }); expect(run.singes).toBeLessThan(2); expect(run.result.score).toBeGreaterThan(0.85);
      for (const e of ['cigar-boom', 'cigar-tea', 'foam-on', 'flame-learned', 'sentry-sorry', 'sentry-sent', 'cigar-told'] as const) expect(count(seen, e), e).toBe(1);
      expect(count(seen, 'cigar-lit')).toBe(LIGHTS);
    }
  });
  it('a finger that does not heed his lungs burns him more often, and takes longer', () => {
    const of = (heeds: boolean) => many((seed) => { const r = new CigarRun('standard', seed, ''), bot = new Lighter(r, 0.2, heeds); play(r, () => bot.step()); return r; }), sum = (l: CigarRun[], f: (r: CigarRun) => number) => l.reduce((a, r) => a + f(r), 0);
    const good = of(true), bad = of(false); expect(sum(bad, (r) => r.singes)).toBeGreaterThan(sum(good, (r) => r.singes) + 10); expect(sum(bad, (r) => r.used)).toBeGreaterThan(sum(good, (r) => r.used));
  });
  it('a flame in his face lights him and not the cigar, and then the sentry needs a moment', () => {
    const run = new CigarRun('standard', 3, ''); while (!run.open) run.step();
    for (let n = 0; n < 60 * 20 && !run.singes; n++) { const h = run.head; run.aim(h.x, h.y); run.hold(true); run.step(); }
    expect(run.singes).toBe(1); run.step(); expect(run.burning).toBe(false); expect(run.heat).toBeLessThan(0.3);
  });
  it('what is lit never goes back down, not without a flame and not when he burns', () => {
    const run = new CigarRun('veteran', 4, ''), bot = new Lighter(run); while (run.heat < 0.5) { bot.step(); run.step(); }
    const had = run.heat; run.hold(false); for (let n = 0; n < 120; n++) run.step(); expect(run.heat).toBe(had);
    while (!run.singes) { const h = run.head, was = run.heat; run.aim(h.x, h.y); run.hold(true); run.step(); expect(run.heat).toBeGreaterThanOrEqual(was); if (run.round) break; }
  });
  it('he tells a story while he waves it, always to the end, and never the same one twice', () => {
    for (const seed of [1, 2, 3, 4, 5]) for (const slow of [0.1, 0.45]) {
      const run = new CigarRun('standard', seed, ''), bot = new Lighter(run, slow); let began = -1, waits = 0; const told: number[] = [];
      while (!run.over) { bot.step(); const seen = run.step(); if (seen.includes('cigar-story')) { expect(run.round).toBe(1); began = run.time; told.push(run.tale); } if (seen.includes('cigar-boom') && !run.late) expect(run.time).toBeGreaterThan(began + TALES[run.tale]); if (run.full < Infinity) waits += 1 / 60; }
      expect(told.length).toBeGreaterThan(0); expect(new Set(told).size).toBe(told.length); expect(waits).toBeLessThan(6);
    }
  });
  it('without a light in time he takes his own match, and a Recruit has all the time there is', () => {
    const late = new CigarRun('veteran', 2, ''), seen = play(late, () => {}); expect(late.result).toMatchObject({ lit: 0, late: true }); expect(late.result.score).toBeLessThan(0.5); expect(count(seen, 'match-on')).toBe(1); expect(count(seen, 'foam-on')).toBe(0); expect(late.used).toBeGreaterThanOrEqual(CIGAR.veteran.seconds - 0.02);
    const calm = new CigarRun('recruit', 2, ''); for (let n = 0; n < 60 * 90; n++) calm.step(); expect(calm.late).toBe(false); expect(calm.open).toBe(true);
  });
  it('the cigar never jumps, and it is always in reach of the flame', () => {
    for (const seed of [1, 2, 3, 4, 5]) for (const level of ['recruit', 'standard', 'veteran'] as const) {
      const run = new CigarRun(level, seed, ''), bot = new Lighter(run); let was = run.end, h = run.head;
      while (!run.over) { bot.step(); run.step(); const e = run.end, k = run.head; expect(Math.hypot(e.x - was.x, e.y - was.y), `${level} ${seed} ${run.time}`).toBeLessThan(0.06); expect(Math.hypot(k.x - h.x, k.y - h.y)).toBeLessThan(0.03); was = e; h = k; if (run.open) { const far = Math.hypot(e.x - PIVOT.x, e.y - PIVOT.y); expect(far).toBeGreaterThan(NOZZLE + 0.08); expect(far).toBeLessThan(1.4); } }
      expect(HEAD.x).toBeGreaterThan(LONG);
    }
  });
  it('in the end it does it by itself', () => {
    const run = new CigarRun('standard', 7, ''), bot = new Lighter(run); let near = 9;
    while (!run.over) { bot.step(); run.step(); if (Math.abs(run.called - LEARNED) < 0.1) near = Math.min(near, Math.hypot(run.tip.x - run.end.x, run.tip.y - run.end.y)); }
    expect(near).toBeLessThan(0.03); expect(run.result.singes).toBe(run.singes);
  });
  it('is played in a mission and from the Codes screen', () => {
    let g!: Game; for (let seed = 0; ; seed++) { g = new Game('standard', seed); if (g.active.stratagemId === 'flamesentry') break; }
    const events: string[] = []; g.onEvent = (e) => events.push(e); send(g, 'flamesentry'); expect(g.cigar).not.toBeNull(); expect(g.drops).toEqual([]);
    const bot = new Lighter(g.cigar!); while (g.cigar) { bot.step(); g.advance(1 / 60); } expect(g.lastCigar?.lit).toBe(LIGHTS); expect(g.drops[0]).toMatchObject({ stratagemId: 'flamesentry' }); expect(events).toContain('cigar-told');
    const p = new Game('recruit', 1); p.practice('flamesentry'); expect(p.cigar?.level).toBe('recruit');
  });
});
