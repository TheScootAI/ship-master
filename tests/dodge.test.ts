import { describe, expect, it } from 'vitest';
import { DODGE, type DifficultyId } from '../src/game/config';
import { DodgeRun, near, REACH, SPOTS, START, SWITCHES } from '../src/game/dodge';
import { Game } from '../src/game/game';
import { Dodger } from './dodger';
import { send } from './drive';

const levels: DifficultyId[] = ['recruit', 'standard', 'veteran'], seeds = Array.from({ length: 30 }, (_, i) => i + 1);
/** Plays one round, and gives up after three minutes. */
function play(run: DodgeRun, before: () => void = () => {}): string[] { const seen: string[] = []; for (let n = 0; n < 60 * 180 && !run.over; n++) { before(); seen.push(...run.step()); } return seen; }

describe('the Autocannon Sentry that will not stop turning', () => {
  it.each(levels)('%s: who ducks in time gets to the last switch without a scratch, and it takes several ducks', (level) => {
    for (const seed of seeds) for (const early of [0.18, 0.4]) {
      const run = new DodgeRun(level, seed, 'Almo'), bot = new Dodger(run, early), seen = play(run, () => bot.step());
      expect(run.result).toMatchObject({ switches: SWITCHES, hits: 0 }); expect(run.passes).toBeGreaterThan(3); expect(run.result.score).toBeGreaterThan(0.85);
      expect(seen.filter((e) => ['dodge-lights', 'dodge-reverse', 'dodge-off', 'dodge-stop', 'dodge-bonk', 'dodge-raise', 'autocannon-away', 'dodge-told'].includes(e))).toEqual(['dodge-lights', 'dodge-reverse', 'dodge-off', 'dodge-stop', 'dodge-bonk', 'dodge-raise', 'autocannon-away', 'dodge-told']);
    }
  });
  it('whoever never ducks is taken along and set down further back, and the clock stands still meanwhile', () => {
    const run = new DodgeRun('standard', 1, 'Almo'); let at = 0, used = 0;
    for (; run.phase !== 'ride'; run.step()) { at = run.far; used = run.used; }
    for (; run.phase === 'ride'; run.step()) expect(run.used).toBeCloseTo(used, 1);
    expect(run.hits).toBe(1); expect(run.far).toBeGreaterThan(at); expect(run.far).toBeLessThan(START);
    play(run); expect(run.late).toBe(true); expect(run.result.score).toBeLessThan(0.3);
  });
  it('whoever stays down is never hit, and gets nowhere', () => {
    const run = new DodgeRun('standard', 3, 'Almo'); run.hold(true); play(run);
    expect(run.result).toMatchObject({ hits: 0, switches: 0 }); expect(run.far).toBe(START); expect(run.late).toBe(true);
  });
  it('nobody gets up into the barrel: it waits for him to be out from under it', () => {
    const run = new DodgeRun('veteran', 2, 'Almo'), bot = new Dodger(run, 0.4);
    while (!run.above) { bot.step(); run.step(); }
    run.hold(false); while (run.above) { run.step(); expect(run.phase).toBe('go'); } expect(run.hits).toBe(0);
  });
  it('a hit costs about a tenth, and a switch that is off stays off', () => {
    const run = new DodgeRun('standard', 5, 'Almo'), bot = new Dodger(run); play(run, () => (run.switches === 1 && !run.hits ? run.hold(false) : bot.step()));
    expect(run.result).toMatchObject({ switches: SWITCHES, hits: 1 }); expect(run.result.score).toBeGreaterThan(0.7); expect(run.result.score).toBeLessThan(0.95);
  });
  it('a recruit has all the time in the world', () => { const run = new DodgeRun('recruit', 1, 'Almo'); run.hold(true); for (let i = 0; i < 60 * 120; i++) run.step(); expect(run.late).toBe(false); expect(run.timed).toBe(false); });
  it('it fires only at the far wall, and stops short or comes back only where the rules say so', () => {
    for (const level of levels) for (const seed of seeds) {
      const run = new DodgeRun(level, seed, 'Almo'), bot = new Dodger(run); let groans = 0;
      while (!run.over) { bot.step(); for (const e of run.step()) { if (e === 'dodge-fire') expect(Math.abs(near(run.angle))).toBeGreaterThan(2.2); if (e === 'dodge-groan') { groans++; expect(DODGE[level].tricks[run.switches]).toBeGreaterThan(0); } } }
      if (level === 'veteran') expect(groans).toBeGreaterThan(0);
    }
  });
  it('the barrel never jumps, and gives at least half a second of warning after every trick and switch', () => {
    for (const seed of seeds) {
      const run = new DodgeRun('veteran', seed, 'Almo'), bot = new Dodger(run, 0.3); let was = run.angle;
      while (!run.over) { bot.step(); run.step(); expect(Math.abs(near(run.angle - was))).toBeLessThan(0.14); was = run.angle; }
    }
    expect(SPOTS.every((r) => r < REACH)).toBe(true);
  });
  it('the game starts it, sends the pod and pays by the score', () => {
    let g!: Game; for (let seed = 0; ; seed++) { g = new Game('standard', seed); if (g.active.stratagemId === 'autocannonsentry') break; }
    const events: string[] = []; g.onEvent = (e) => events.push(e); send(g, 'autocannonsentry'); expect(g.dodge).not.toBeNull(); expect(g.drops).toEqual([]);
    const bot = new Dodger(g.dodge!); while (g.dodge) { bot.step(); g.advance(1 / 60); }
    expect(g.lastDodge?.switches).toBe(SWITCHES); expect(g.drops[0]).toMatchObject({ stratagemId: 'autocannonsentry' }); expect(events).toContain('autocannon-away');
    const p = new Game('recruit', 1); p.practice('autocannonsentry'); expect(p.dodge?.level).toBe('recruit');
  });
});
