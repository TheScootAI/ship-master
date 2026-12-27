import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { LaserRun } from '../src/game/laser';
import { BOTS } from '../src/game/skirmish';

const TIMED = ['standard', 'veteran'] as const; // on Recruit nothing ends by itself: tests/levels.test.ts
const LEVELS = ['recruit', 'standard', 'veteran'] as const;

/** Plays a run to the end, steering however `hand` says. */
function play(run: LaserRun, hand: (r: LaserRun) => void = () => {}): LaserRun {
  for (let i = 0; !run.over; i++) { if (i > 60 * 60) throw new Error('never ended'); hand(run); run.step(); }
  return run;
}
/** Goes for the nearest bot that is not right beside a diver, like a decent player. */
const hunt = (r: LaserRun) => {
  const next = r.bots.filter((b) => b.diedAt === null && r.divers.every((d) => d.burnedAt !== null || Math.hypot(b.x - d.x, b.y - d.y) > r.radius + 2)).sort((a, b) => Math.hypot(a.x - r.laser.x, a.y - r.laser.y) - Math.hypot(b.x - r.laser.x, b.y - r.laser.y))[0];
  if (next) r.aimAt(next.x, next.y);
};

describe('the orbital laser', () => {
  it('plays out the same for the same seed and steering, and differently for another seed', () => {
    const at = (seed: number) => JSON.stringify(play(new LaserRun('standard', seed, 'Almo'), hunt).bots);
    expect(at(5)).toBe(at(5));
    expect(at(5)).not.toBe(at(6));
  });
  it.each(LEVELS)('%s: good steering usually clears the field', (level) => {
    let hunted = 0;
    for (let seed = 1; seed <= 40; seed++) {
      hunted += play(new LaserRun(level, seed, 'Almo', seed % 2 === 0), hunt).result.score / 40;
    }
    expect(hunted).toBeGreaterThan(0.85);
  });
  it.each(TIMED)('%s: leaving it alone never clears the field', (level) => {
    let idle = 0;
    for (let seed = 1; seed <= 40; seed++) idle += play(new LaserRun(level, seed, 'Almo', seed % 2 === 0)).result.score / 40;
    expect(idle).toBeLessThan(0.45);
  });
  it('keeps everyone on the map and starts bots away from the squad', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const run = new LaserRun('veteran', seed, 'Almo', seed % 2 === 0);
      for (const b of run.bots) for (const d of run.divers) expect(Math.hypot(b.x - d.x, b.y - d.y)).toBeGreaterThan(3);
      play(run, (r) => r.aimAt(-99, 999));
      for (const p of [...run.bots, ...run.divers, run.laser]) {
        expect(p.x).toBeGreaterThanOrEqual(-0.5); expect(p.x).toBeLessThanOrEqual(run.width + 0.5);
        expect(p.y).toBeGreaterThanOrEqual(-0.5); expect(p.y).toBeLessThanOrEqual(run.height + 0.5);
      }
    }
  });
  it('burning divers costs score for each one, but does not end the run', () => {
    const run = play(new LaserRun('standard', 3, 'Almo'), (r) => { const d = r.divers.find((q) => q.burnedAt === null); if (d) r.aimAt(d.x, d.y); });
    expect(run.result.burned.length).toBeGreaterThan(0);
    const worth = (dead: boolean) => run.bots.filter((b) => !dead || b.diedAt !== null).reduce((n, b) => n + BOTS[b.kind].worth, 0);
    expect(run.result.score).toBeCloseTo(Math.max(0, worth(true) / worth(false) - 0.2 * run.result.burned.length));
  });
  it('puts the squad down as A1, A2, U3 and B4, and a caller from outside it takes the last place', () => {
    const tags = (caller: string) => new LaserRun('standard', 1, caller).divers.map((d) => d.tag);
    expect(tags('UncleBob')).toEqual(['A1', 'A2', 'U3', 'B4']);
    expect(tags('Firo-Argent')).toEqual(['A1', 'A2', 'U3', 'F4']);
  });
  it('keeps the divers running, and apart enough to tell their boxes from each other', () => {
    let close = 0, looks = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const run = play(new LaserRun('standard', seed, 'Almo', seed % 2 === 0), (r) => {
        for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { looks++; if (Math.hypot(r.divers[i].x - r.divers[j].x, r.divers[i].y - r.divers[j].y) < 3) close++; }
      });
      for (const d of run.divers) if (d.burnedAt === null) expect(d.walked).toBeGreaterThan(25);
    }
    expect(close / looks).toBeLessThan(0.08);
  });
  it('ends early once nothing is left', () => {
    const run = play(new LaserRun('standard', 3, 'Almo'), hunt);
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
  it('a pod does not open it, and a wrong laser still burns', () => {
    const g = new Game('standard', 7);
    g.miniGames = false; g.lock('shield'); g.miniGames = true;
    expect(g.run).toBeNull();
    const wrong = g.active.stratagemId === 'laser' ? 'eat' : 'laser';
    second(g, 3); g.lock(wrong); // long enough for a crashed computer to come back
    expect(!!g.run).toBe(wrong === 'laser');
  });
  it('practice does not count as a call, and without graphics the strike just counts', () => {
    const g = new Game('standard', 7);
    g.practice('laser');
    expect(g.run).not.toBeNull();
    expect(g.stats.calls).toBe(0);
    const plain = new Game('standard', 7);
    plain.miniGames = false;
    plain.lock('laser');
    expect(plain.run).toBeNull();
    expect(plain.stats.calls).toBe(1);
  });
});
