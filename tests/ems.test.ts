import { describe, expect, it } from 'vitest';
import { EMS } from '../src/game/config';
import { DROP, EmsRun, GOOD } from '../src/game/ems';
import { Game } from '../src/game/game';
import { tuneIn } from './tuner';
import { send } from './drive';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const play = (run: EmsRun, hand: (r: EmsRun) => void = () => {}) => { const seen: string[] = []; for (let i = 0; i < 90 * 60 && !run.over; i++) { hand(run); seen.push(...run.step()); } return seen; };
/** Locks every wave the moment it can, without looking. */
const blind = (r: EmsRun) => r.fire();
const mean = (level: (typeof LEVELS)[number], hand: (r: EmsRun) => void) => { let sum = 0; for (let seed = 1; seed <= 40; seed++) { const run = new EmsRun(level, seed, 'Almo'); play(run, hand); expect(run.over).toBe(true); sum += run.result.score / 40; } return sum; };

describe('the Orbital EMS Strike', () => {
  it.each(LEVELS)('%s: a map with everybody on it, and one wave for each kind of bot, none of them close to right', (level) => {
    for (let seed = 1; seed <= 200; seed++) {
      const run = new EmsRun(level, seed, 'Almo');
      expect(run.divers).toHaveLength(4);
      expect(run.bands.map((b) => b.kind).sort()).toEqual(Object.keys(EMS[level].bots).sort());
      for (const b of run.bands) for (const knob of ['tall', 'long'] as const) expect(Math.abs(b.knobs[knob] - b.theirs[knob])).toBeGreaterThan(0.3);
      expect(run.match).toBe(0);
    }
  });
  it.each(LEVELS)('%s: a steady hand does well, a sloppy one worse, and a blind one gets next to nothing', (level) => {
    const good = mean(level, (r) => tuneIn(r)), sloppy = mean(level, (r) => tuneIn(r, 0.55)), none = mean(level, blind);
    expect(good).toBeGreaterThan(0.85);
    expect(sloppy).toBeLessThan(good - 0.15);
    expect(sloppy).toBeGreaterThan(0.45);
    expect(none).toBeLessThan(0.1);
  });
  it.each(['standard', 'veteran'] as const)('%s: a careful hand is done with time to spare', (level) => {
    for (let seed = 1; seed <= 40; seed++) { const run = new EmsRun(level, seed, 'Almo'); play(run, (r) => tuneIn(r, 0.85, 0.5)); expect(run.byItself).toBe(false); expect(run.secondsLeft).toBeGreaterThan(0); }
  });
  it.each(LEVELS)('%s: a wave that is about right only sways a little, and stays good enough until you lock it', (level) => {
    for (let seed = 1; seed <= 40; seed++) {
      const run = new EmsRun(level, seed, 'Almo');
      while (!run.tuning) run.step();
      const { knobs, theirs } = run.band; knobs.tall = theirs.tall + 0.05; knobs.long = theirs.long - 0.05;
      for (let i = 0; i < 30; i++) run.step();
      const swing = [1, 0], tall: number[] = []; for (let i = 0; i < 360; i++) { run.step(); tall.push(run.yours.tall); swing[0] = Math.min(swing[0], run.match); swing[1] = Math.max(swing[1], run.match); }
      expect(swing[0]).toBeGreaterThan(GOOD); expect(Math.max(...tall) - Math.min(...tall)).toBeGreaterThan(0.02); expect(swing[1] - swing[0]).toBeLessThan(0.4);
    }
  });
  it('stops the kinds that were tuned in, and only those', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const run = new EmsRun('standard', seed, 'Almo');
      while (run.time < run.landsAt + 2 || run.sentAt === null) { if (run.at === 1) run.fire(); else tuneIn(run); run.step(); }
      const loose = run.bands[1].kind;
      expect(run.bands[1].match).toBeLessThan(GOOD);
      for (const b of run.bots) if (b.diedAt === null) expect(run.stunned(b)).toBe(b.kind !== loose);
      const at = run.bots.map((b) => ({ x: b.x, y: b.y }));
      for (let i = 0; i < 60; i++) run.step();
      run.bots.forEach((b, i) => { if (b.kind !== loose && b.diedAt === null) expect(Math.hypot(b.x - at[i].x, b.y - at[i].y)).toBeLessThan(0.6); });
      play(run);
      expect(run.bots.some((b) => b.kind === loose && b.diedAt !== null)).toBe(false);
      expect(run.result.ems!.stopped).toBe(run.bots.filter((b) => b.kind !== loose).length);
    }
  });
  it('hurts nobody by itself: nothing dies before the squad has had time to shoot, and no diver ever does', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const run = new EmsRun('standard', seed, 'Almo');
      play(run, (r) => { tuneIn(r); if (r.time < r.landsAt + 0.5) expect(r.bots.every((b) => b.diedAt === null)).toBe(true); });
      expect(run.result.burned).toEqual([]);
      expect(run.result.destroyed).toBeGreaterThan(run.bots.length * 0.7);
    }
  });
  it('a wave that is nowhere near stops a diver instead, for a while', () => {
    const run = new EmsRun('standard', 3, 'Almo');
    play(run, blind);
    expect(run.result.ems!.stopped).toBe(0);
    expect(run.result.ems!.caught.length).toBeGreaterThan(0);
    expect(run.divers.some((d) => run.stunned(d))).toBe(false); // over it by the end
  });
  it('fires by itself when the time is up, with what it has', () => {
    for (const level of ['standard', 'veteran'] as const) {
      const run = new EmsRun(level, 3, 'Almo'), events = play(run, (r) => { if (r.at === 0) tuneIn(r); });
      expect(run.result.ems).toMatchObject({ byItself: true, caught: [] });
      expect(run.sentAt! - 1.5).toBeCloseTo(EMS[level].seconds, 1);
      expect(events.filter((e) => e === 'ems-hit')).toHaveLength(1);
      expect(run.result.score).toBeLessThan(0.45);
    }
  });
  it('a locked wave stays as it was, and a second press does nothing to it', () => {
    const run = new EmsRun('standard', 5, 'Almo');
    while (run.bands[0].match === null) { tuneIn(run); run.step(); }
    const { match } = run.bands[0], was = run.waveOf(run.bands[0]);
    run.fire(); run.tune(0.4, 0.4);
    for (let i = 0; i < 20; i++) run.step();
    expect(run.bands[0].match).toBe(match);
    expect(run.waveOf(run.bands[0])).toEqual(was);
  });
  it('opens on a call and pays for how well it went', () => {
    const g = new Game('standard', 7), diver = g.active.diver;
    send(g, 'ems');
    expect(g.run?.kind).toBe('ems');
    while (g.run) { tuneIn(g.run as EmsRun); g.advance(1 / 60); }
    expect(g.lastRun).toMatchObject({ strike: 'ems', diver });
    expect(DROP).toBeLessThan(1);
  });
});
