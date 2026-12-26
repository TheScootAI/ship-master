import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { LaserRun } from '../src/game/laser';
import { RailRun, sizeOf } from '../src/game/rail';
import { SalvoRun } from '../src/game/salvo';
import { INTRO, type Bot, type RunEvent, type Skirmish } from '../src/game/skirmish';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const live = (r: Skirmish) => r.bots.filter((b) => b.diedAt === null);
/** Plays a run to the end and returns everything that happened. */
function play<R extends Skirmish>(run: R, hand: (r: R) => void = () => {}): RunEvent[] {
  const all: RunEvent[] = [];
  for (let i = 0; !run.over; i++) { if (i > 60 * 60) throw new Error('never ended'); hand(run); all.push(...run.step()); }
  return all;
}
/** Shells the thickest crowd that is not next to a diver, like a decent player. */
const shell = (r: SalvoRun) => {
  if (r.loaded < 1) return;
  const near = (b: Bot) => live(r).filter((q) => Math.hypot(q.x - b.x, q.y - b.y) < r.radius).length;
  const clear = live(r).filter((b) => r.divers.every((d) => d.burnedAt !== null || Math.hypot(b.x - d.x, b.y - d.y) > r.radius + 1));
  const best = clear.sort((a, b) => near(b) - near(a))[0];
  if (best) { r.aimAt(best.x, best.y); r.fire(); }
};

describe('the 380', () => {
  it('waits 1.5 seconds between shells, however fast you tap', () => {
    const run = new SalvoRun('veteran', 3, 'Almo');
    const events = play(run, (r) => { r.aimAt(1, 1); r.fire(); }); // tapping every tick, into an empty corner
    expect(run.landed).toHaveLength(10);
    for (let i = 1; i < run.landed.length; i++) expect(run.landed[i].firedAt - run.landed[i - 1].firedAt).toBeGreaterThan(1.49);
    expect(events).toContain('not-ready');
    expect(events.filter((e) => e === 'shell-hit')).toHaveLength(10);
    expect(events.slice(-1)).toEqual(['verdict']); // the screen only redraws on events
  });
  it('lands each shell where it was tapped, even if the next tap comes first', () => {
    const run = new SalvoRun('recruit', 3, 'Almo');
    while (run.time < INTRO + 0.1) run.step();
    run.aimAt(12, 9); run.fire(); run.aimAt(30, 30);
    while (!run.landed.length) run.step();
    expect(run.landed[0]).toMatchObject({ x: 12, y: 9 });
  });
  it.each(LEVELS)('%s: good shooting clears most of it, and doing nothing clears none', (level) => {
    let score = 0;
    for (let seed = 1; seed <= 40; seed++) { const run = new SalvoRun(level, seed, 'Almo', seed % 2 === 0); play(run, shell); score += run.result.score / 40; }
    expect(score).toBeGreaterThan(0.7);
    const idle = new SalvoRun(level, 1, 'Almo');
    play(idle);
    expect(idle.result.score).toBe(0);
  });
  it('a shell on the squad costs score', () => {
    const run = new SalvoRun('standard', 4, 'Almo');
    play(run, (r) => { const d = r.divers.find((q) => q.burnedAt === null); if (d) { r.aimAt(d.x, d.y); r.fire(); } });
    expect(run.result.burned.length).toBeGreaterThan(0);
    expect(run.result.score).toBeLessThan(0.5);
  });
});

describe('the railcannon', () => {
  const pick = (run: RailRun, choose: (r: RailRun) => Bot, wait = 0.5) => play(run, (r) => {
    if (r.picked || r.time < INTRO + wait) return;
    const b = choose(r); r.aimAt(b.x, b.y); r.fire();
  });
  it.each(LEVELS)('%s: there is always one clear largest, and tapping it wins', (level) => {
    for (let seed = 1; seed <= 60; seed++) {
      const run = new RailRun(level, seed, 'Almo', seed % 2 === 0), [a, b] = run.bots.map(sizeOf).sort((p, q) => q - p);
      expect(b / a).toBeLessThan(0.87);
      expect(sizeOf(run.largest)).toBe(a);
      pick(run, (r) => r.largest);
      expect(run.result.rail).toMatchObject({ right: true });
      expect(run.result.destroyed).toBe(1);
      expect(run.result.score).toBeGreaterThan(0.85);
    }
  });
  it('pays more for being quick, and little for the wrong one', () => {
    const score = (choose: (r: RailRun) => Bot, wait: number) => { const run = new RailRun('standard', 9, 'Almo'); pick(run, choose, wait); return run.result.score; };
    const small = (r: RailRun) => [...r.bots].sort((a, b) => sizeOf(a) - sizeOf(b))[0];
    expect(score((r) => r.largest, 0.4)).toBeGreaterThan(score((r) => r.largest, 1.7));
    expect(score(small, 0.4)).toBeLessThan(0.2);
  });
  it('fires by itself at the smallest target after two seconds, and a tap on bare ground does not waste the shot', () => {
    const run = new RailRun('veteran', 2, 'Almo');
    play(run, (r) => { r.aimAt(-9, -9); if (Math.min(...r.bots.map((b) => Math.hypot(b.x, b.y))) > 9) r.fire(); });
    expect(run.result.rail).toMatchObject({ right: false, seconds: null });
    expect(run.firedAt - INTRO).toBeCloseTo(2, 1);
    expect(sizeOf(run.picked!)).toBe(Math.min(...run.bots.map(sizeOf)));
    expect(run.result.destroyed).toBe(1);
    expect(run.result.score).toBeLessThan(0.1);
  });
  it('is over within seconds', () => { const run = new RailRun('recruit', 5, 'Almo'); play(run); expect(run.time).toBeLessThan(12); });
});

describe('strikes inside a shift', () => {
  it.each([['barrage380', 'salvo'], ['railcannon', 'rail'], ['laser', 'laser']] as const)('%s opens its own mini-game', (id, kind) => {
    const g = new Game('standard', 7), diver = g.active.diver;
    g.lock(id);
    expect(g.run?.kind).toBe(kind);
    while (g.run) g.advance(0.25);
    expect(g.lastRun).toMatchObject({ strike: kind, diver });
  });
});

describe('the squad', () => {
  it('is spread over the whole map in every strike, one diver to a quarter, and they keep to their corners', () => {
    for (const Run of [LaserRun, SalvoRun, RailRun]) for (let seed = 1; seed <= 20; seed++) {
      const run = new Run('standard', seed, 'Almo', seed % 2 === 0);
      const quarters = () => new Set(run.divers.map((d) => `${d.x > run.width / 2}${d.y > run.height / 2}`)).size;
      expect(quarters()).toBe(4);
      for (const b of run.bots) for (const d of run.divers) expect(Math.hypot(b.x - d.x, b.y - d.y)).toBeGreaterThan(2);
      while (!run.over) run.step();
      for (const d of run.divers) expect(Math.hypot(d.x - d.home.x, d.y - d.home.y)).toBeLessThan(13);
    }
  });
});
