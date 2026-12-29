import { describe, expect, it } from 'vitest';
import { DRILL, SQUAD } from '../src/game/config';
import { DrillRun, RANGE, type Target } from '../src/game/drill';
import { Game } from '../src/game/game';
import { INTRO } from '../src/game/skirmish';
import { send } from './drive';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const EACH = LEVELS.flatMap((level) => [false, true].map((wide) => [level, wide] as const));

/** Plays a whole run. `taps` says which plates to tap, and how long after they come up. */
function play(run: DrillRun, taps: (t: Target) => boolean, after = 0.3): string[] {
  const seen: string[] = [];
  for (let i = 0; i < 60 * 90 && !run.over; i++) {
    if (run.teaching) { const t = run.up.find((q) => run.time >= q.upAt + after && taps(q)); if (t) run.shoot(t); }
    seen.push(...run.step());
  }
  expect(run.over).toBe(true);
  return seen;
}
const bots = (t: Target) => !t.diver;
const lineUp = (run: DrillRun) => run.targets.filter((t) => t.alone);
const taught = (run: DrillRun) => run.targets.filter((t) => !t.alone);

describe('teaching the sentry', () => {
  it.each(LEVELS)('%s: the lots and the bots in them add up', (level) => {
    const { lots, bots: all, show } = DRILL[level];
    expect(lots.reduce((n, [b]) => n + b, 0)).toBe(all.length);
    expect(show[1]).toBeLessThan(show[0]);
  });

  it.each(EACH)('%s, wide %s: every plate gets a slot of its own and is up long enough to tap', (level, wide) => {
    for (let seed = 0; seed < 60; seed++) {
      const run = new DrillRun(level, seed, 'Almo', wide);
      play(run, run.waits ? bots : () => false);
      const plates = taught(run);
      expect(plates.filter(bots)).toHaveLength(run.total);
      expect(plates[0]).toMatchObject({ figure: 'trooper', upAt: expect.any(Number) });
      for (const t of plates) {
        expect(t.downAt - t.upAt).toBeGreaterThanOrEqual((run.waits ? 0 : DRILL[level].show[1]) - 1e-9);
        for (const q of plates) if (q !== t && q.upAt < t.downAt && t.upAt < q.downAt) {
          expect(q.spot).not.toBe(t.spot);
          if (q.diver) expect(q.diver, 'nobody is in two places').not.toBe(t.diver);
        }
      }
    }
  });

  it.each(EACH)('%s, wide %s: point out every bot and it shoots every bot, and no diver', (level, wide) => {
    for (let seed = 0; seed < 40; seed++) {
      const run = new DrillRun(level, seed, 'UncleBob', wide), seen = play(run, bots);
      expect(run.result).toMatchObject({ taught: run.total, total: run.total, grudges: [], unknown: [] });
      expect(lineUp(run).map((t) => !!t.shotAt)).toEqual(lineUp(run).map(bots));
      expect(seen).not.toContain('drill-missed');
      expect(seen.at(-1)).toBe('sentry-packed');
      expect(seen.filter((e) => e === 'solo' || e === 'trained')).toEqual(['solo', 'trained']);
    }
  });

  it.each(EACH)('%s, wide %s: the line-up fills the range, with every diver in it once', (level, wide) => {
    const run = new DrillRun(level, 5, 'Firo-Argent', wide);
    play(run, bots);
    const all = lineUp(run), spots = wide ? RANGE.wide : RANGE.tall;
    expect(new Set(all.map((t) => t.spot)).size).toBe(spots.length);
    expect(all.filter((t) => t.diver).map((t) => t.diver).sort()).toEqual([...run.squad].sort());
    expect(new Set(all.filter(bots).map((t) => t.figure))).toEqual(new Set(DRILL[level].bots));
  });

  it('keeps the Hulk off the sides of an upright phone, where it does not fit', () => {
    for (let seed = 0; seed < 60; seed++) {
      const run = new DrillRun('veteran', seed, 'Almo');
      play(run, bots);
      const hulks = run.targets.filter((t) => t.figure === 'hulk');
      expect(hulks).toHaveLength(3);
      for (const t of hulks) expect(run.spots[t.spot].x, `${seed}`).toBe(0);
    }
  });

  it('puts the diver who called in the squad', () => {
    expect(new DrillRun('standard', 1, 'Firo-Argent').squad).toEqual([...SQUAD.slice(0, 3), 'Firo-Argent']);
    expect(new DrillRun('standard', 1, 'Almo').squad).toEqual(SQUAD.slice(0, 4));
  });

  it('shoots a diver you shot, and only that one', () => {
    const run = new DrillRun('standard', 3, 'Almo'), seen = play(run, (t) => bots(t) || t.diver === 'Axeboy');
    expect(run.result.grudges).toEqual(['Axeboy']);
    expect(lineUp(run).filter((t) => t.diver && t.shotAt !== null).map((t) => t.diver)).toEqual(['Axeboy']);
    expect(seen).toContain('drill-friend');
    expect(seen.filter((e) => e === 'solo-friend')).toHaveLength(1);
  });

  it('does not know a kind of bot you let go', () => {
    const run = new DrillRun('standard', 3, 'Almo'), seen = play(run, (t) => bots(t) && t.figure !== 'hulk');
    expect(run.result).toMatchObject({ unknown: ['hulk'], taught: run.total - 2 });
    for (const t of lineUp(run).filter(bots)) expect(t.shotAt !== null).toBe(t.figure !== 'hulk');
    expect(seen).toContain('solo-unknown');
    expect(seen).toContain('drill-missed');
  });

  it('learns nothing when nobody teaches it', () => {
    const run = new DrillRun('standard', 8, 'Almo');
    play(run, () => false);
    expect(run.result).toMatchObject({ taught: 0, grudges: [], unknown: expect.arrayContaining(['trooper', 'devastator', 'berserker']) });
    expect(lineUp(run).every((t) => t.shotAt === null)).toBe(true);
  });

  it('lets only you shoot while you teach, and only itself after that', () => {
    const run = new DrillRun('standard', 2, 'Almo');
    run.shoot(null);
    expect(run.last, 'not before the view is there').toBeNull();
    while (run.time < INTRO + 0.1) run.step();
    run.shoot(null);
    expect(run.step()).toContain('drill-stray');
    while (!run.up.length || run.time < run.up[0].upAt + 0.2) run.step();
    const [t] = run.up;
    run.shoot(t); run.shoot(t);
    expect(run.step().filter((e) => e === 'drill-hit')).toHaveLength(1);
    while (run.teaching) run.step();
    while (run.time < run.soloAt) run.step();
    const diver = lineUp(run).find((q) => q.diver)!;
    run.shoot(diver);
    expect(diver.shotAt).toBeNull();
  });

  it.each(LEVELS)('%s: never refuses a tap on a plate that is up, however fast the finger is', (level) => {
    for (let seed = 0; seed < 40; seed++) {
      const run = new DrillRun(level, seed, 'Almo');
      while (run.teaching) {
        run.step();
        for (const t of run.up.filter(bots)) { // right after a miss, and right after each other
          run.shoot(null);
          run.shoot(t);
          expect(t.shotAt, `${seed} ${t.figure}`).toBe(run.time);
        }
      }
      expect(run.result.taught).toBe(run.total);
    }
  });

  it('counts a bot for as long as it is on its way down, and never a double tap', () => {
    const run = new DrillRun('veteran', 3, 'Almo');
    while (!run.up.length) run.step();
    const [t] = run.up;
    while (run.time < t.downAt + 0.17) run.step();
    run.shoot(t);
    expect(run.step()).toContain('drill-hit');
    run.shoot(t);
    expect(run.step()).not.toContain('drill-stray');
    expect(run.step()).not.toContain('drill-missed');
  });

  it('goes on at once when the last bot of a lot is down', () => {
    const quick = new DrillRun('standard', 4, 'Almo'), slow = new DrillRun('standard', 4, 'Almo');
    play(quick, bots, 0.2); play(slow, bots, 1.2);
    expect(quick.endAt).toBeLessThan(slow.endAt - 4);
  });

  it('can be played from plate to plate with the arrow keys', () => {
    for (const wide of [false, true]) {
      const run = new DrillRun('veteran', 6, 'Almo', wide);
      while (run.up.length < 3) run.step();
      run.look(0, 0);
      const seen = new Set([run.eye]);
      for (let i = 0; i < 12; i++) { const [x, y] = [[1, 0], [0, 1], [-1, 0], [0, -1]][i % 4]; run.look(x, y); seen.add(run.eye); }
      expect(seen.size).toBeGreaterThan(1);
    }
  });

  it('is the same run for the same seed', () => {
    const a = new DrillRun('veteran', 11, 'Almo', true), b = new DrillRun('veteran', 11, 'Almo', true);
    expect(play(a, bots)).toEqual(play(b, bots));
    expect(a.targets).toEqual(b.targets);
  });
});

describe('a sentry in the game', () => {
  it('launches its pod once it has been taught, with a note of who it hates', () => {
    const g = new Game('standard', 1, { goal: 'flag', squad: ['Axeboy', 'Almo', 'UncleBob', 'Ballgame68'] }), { id } = g.active, events: string[] = [];
    g.onEvent = (e) => events.push(e);
    send(g, 'sentry');
    expect(g.drill).not.toBeNull();
    expect(g.drops).toEqual([]);
    g.lock('shield'); // the console is not listening
    expect(g.stats.calls).toBe(1);
    while (g.drill) { const t = g.drill.teaching && g.drill.up.find((q) => q.diver === 'Almo'); if (t) g.drill.shoot(t); g.advance(0.05); }
    expect(g.lastDrill).toMatchObject({ requestId: id, grudges: ['Almo'] });
    expect(g.drops).toHaveLength(1);
    expect(g.drops[0]).toMatchObject({ requestId: id, stratagemId: 'sentry', grudges: ['Almo'] });
    expect(events).toContain('run-done');
    for (let i = 0; i < 45; i++) g.advance(0.1);
    expect(g.landed).toMatchObject({ stratagemId: 'sentry', grudges: ['Almo'] });
  });
  it('is practiced without a pod, and launches at once where there is nothing to show it on', () => {
    const g = new Game('standard', 2);
    g.practice('sentry');
    while (g.drill) g.advance(0.25);
    expect(g.drops).toEqual([]);
    expect(g.lastDrill).toMatchObject({ taught: 0 });
    g.miniGames = false;
    send(g, 'sentry');
    expect(g.drill).toBeNull();
    expect(g.drops).toHaveLength(1);
  });
});
