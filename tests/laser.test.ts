import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { BOTS, LaserRun } from '../src/game/laser';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;

/** Plays a run to the end, steering however `hand` says. */
function play(run: LaserRun, hand: (r: LaserRun) => void = () => {}): LaserRun {
  for (let i = 0; !run.over; i++) { if (i > 60 * 60) throw new Error('never ended'); hand(run); run.step(); }
  return run;
}
/** Goes for the nearest bot, like a decent player. */
const hunt = (r: LaserRun) => {
  const next = r.bots.filter((b) => b.diedAt === null).sort((a, b) => Math.hypot(a.x - r.laser.x, a.y - r.laser.y) - Math.hypot(b.x - r.laser.x, b.y - r.laser.y))[0];
  if (next) r.aimAt(next.x, next.y);
};

describe('the orbital laser', () => {
  it('plays out the same for the same seed and steering, and differently for another seed', () => {
    const at = (seed: number) => JSON.stringify(play(new LaserRun('standard', seed, 'Almo'), hunt).bots);
    expect(at(5)).toBe(at(5));
    expect(at(5)).not.toBe(at(6));
  });
  it.each(LEVELS)('%s: good steering usually clears the field, and leaving it alone never does', (level) => {
    let hunted = 0, idle = 0;
    for (let seed = 1; seed <= 40; seed++) {
      hunted += play(new LaserRun(level, seed, 'Almo', seed % 2 === 0), hunt).result.score / 40;
      idle += play(new LaserRun(level, seed, 'Almo', seed % 2 === 0)).result.score / 40;
    }
    expect(hunted).toBeGreaterThan(0.9);
    expect(idle).toBeLessThan(0.45);
  });
  it('keeps everyone on the map and starts bots away from the diver', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const run = new LaserRun('veteran', seed, 'Almo', seed % 2 === 0);
      for (const b of run.bots) expect(Math.hypot(b.x - run.diverAt.x, b.y - run.diverAt.y)).toBeGreaterThan(5);
      play(run, (r) => r.aimAt(-99, 999));
      for (const p of [...run.bots, run.diverAt, run.laser]) {
        expect(p.x).toBeGreaterThanOrEqual(-0.5); expect(p.x).toBeLessThanOrEqual(run.width + 0.5);
        expect(p.y).toBeGreaterThanOrEqual(-0.5); expect(p.y).toBeLessThanOrEqual(run.height + 0.5);
      }
    }
  });
  it('burning the diver costs score, but does not end the run', () => {
    const run = play(new LaserRun('recruit', 3, 'Almo'), (r) => r.aimAt(r.diverAt.x, r.diverAt.y));
    expect(run.result.diverBurned).toBe(true);
    const worth = (dead: boolean) => run.bots.filter((b) => !dead || b.diedAt !== null).reduce((n, b) => n + BOTS[b.kind].worth, 0);
    expect(run.result.score).toBeCloseTo(Math.max(0, worth(true) / worth(false) - 0.25));
  });
  it('ends early once nothing is left', () => {
    const run = play(new LaserRun('recruit', 3, 'Almo'), hunt);
    expect(run.result.destroyed).toBe(run.result.total);
    expect(run.time).toBeLessThan(18);
  });
});

describe('the laser inside a shift', () => {
  const second = (g: Game, n = 1) => { for (let i = 0; i < n * 60; i++) g.advance(1 / 60); };
  it('starts when the laser is picked, holds the calls, and reports back', () => {
    const g = new Game('standard', 7), diver = g.active.diver, call = g.active.id;
    g.lock('laser');
    expect(g.run?.diver).toBe(diver);
    const waiting = g.active, before = waiting.workSeconds;
    g.lock('eat'); g.arrow('up');
    expect(g.stats.calls).toBe(1);
    expect(g.active.entered).toEqual([]);
    second(g, 25);
    expect(g.run).toBeNull();
    expect(g.lastRun).toMatchObject({ diver, requestId: call });
    expect(waiting.workSeconds - before).toBeLessThan(8); // only the time after the run ended
  });
  it('only the laser opens it, and a wrong laser still burns', () => {
    const g = new Game('standard', 7);
    g.lock('precision');
    expect(g.run).toBeNull();
    const wrong = g.active.stratagemId === 'laser' ? 'eat' : 'laser';
    second(g); g.lock(wrong);
    expect(!!g.run).toBe(wrong === 'laser');
  });
  it('practice does not count as a call, and without graphics the strike just counts', () => {
    const g = new Game('standard', 7);
    g.practiceLaser();
    expect(g.run).not.toBeNull();
    expect(g.stats.calls).toBe(0);
    const plain = new Game('standard', 7);
    plain.miniGames = false;
    plain.lock('laser');
    expect(plain.run).toBeNull();
    expect(plain.stats.calls).toBe(1);
  });
});
