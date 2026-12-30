import { describe, expect, it } from 'vitest';
import { CART, HAUL, type DifficultyId } from '../src/game/config';
import { Game } from '../src/game/game';
import { HaulRun, SKY } from '../src/game/haul';
import { drive, send } from './drive';

const LEVELS: DifficultyId[] = ['recruit', 'standard', 'veteran'];
/** Drives, and answers every box after `thinks` seconds. Without it, nobody ever answers. */
function play(run: HaulRun, thinks: number | null = 1.3, hurry = 2.6, limit = 90): string[] {
  const seen: string[] = [];
  for (let i = 0; i < limit * 60 && !run.over; i++) {
    if (run.phase === 'roll') drive(run, run.armed ? hurry * 1.6 : hurry);
    if (thinks !== null && run.question && run.time > run.askedAt + thinks) run.answer(true);
    seen.push(...run.step());
  }
  return seen;
}
/** Straight on, into whatever comes. */
const crash = (run: HaulRun) => { while (!run.armed && run.phase === 'roll') { const b = run.blocks.find((q) => q.hitAt === null && q.y > run.y - 0.5 && q.kind !== 'door'); if (b) run.steer((b.from + b.to) / 2); run.step(); } };

describe('the Portable Hellbomb on its cart', () => {
  it.each(LEVELS)('%s: a clean trip is not armed on the way, but it is after a friendly pat', (level) => {
    for (let seed = 0; seed < 40; seed++) {
      const run = new HaulRun(level, seed, 'Almo'), seen = play(run, 1.1, 4);
      if (run.bumps) continue;
      expect(run.by).toBe('pat');
      expect(seen.filter((e) => e === 'bomb-pat')).toHaveLength(2);
      expect(seen.indexOf('bomb-armed')).toBeGreaterThan(seen.lastIndexOf('bomb-pat'));
      expect(run.end).toBe('sent');
      expect(run.result.score).toBeGreaterThan(0.7);
    }
  });
  it.each(LEVELS)('%s: knocks set it off, and then it is a race', (level) => {
    const run = new HaulRun(level, 4, 'Almo'), boxes = run.questions.length;
    expect(run.top).toBe(HAUL[level].speed);
    crash(run);
    expect(run.armed).toBe(true); expect(run.by).toBe('knock'); expect(run.top).toBe(HAUL[level].sprint);
    expect(boxes).toBe(HAUL[level].boxes); expect(run.questions).toHaveLength(HAUL[level].rush);
  });
  it('stops for nothing once it counts: ten seconds, and it can be won from the very first knock', () => {
    for (let seed = 0; seed < 60; seed++) {
      const run = new HaulRun('standard', seed, 'Almo');
      while (run.y < 12) { drive(run); run.step(); }
      (run as unknown as { arm(by: string): void }).arm('knock');
      expect(run.count).toBeCloseTo(10, 1);
      play(run, 1.1);
      expect(run.end, `seed ${seed}`).toBe('sent');
      expect(run.left).toBeGreaterThan(SKY);
    }
  });
  it('people and doors get out of its way once it beeps, and crates do not', () => {
    const run = new HaulRun('standard', 4, 'Almo');
    crash(run);
    const before = run.bumps;
    for (let i = 0; i < 60 * 12 && run.phase === 'roll'; i++) { drive(run, 5); run.step(); }
    expect(run.blocks.filter((b) => (b.kind === 'crew' || b.kind === 'door') && b.hitAt !== null && b.hitAt > run.armedAt)).toEqual([]);
    expect(run.bumps - before).toBeLessThan(3);
    const again = new HaulRun('standard', 4, 'Almo');
    crash(again);
    for (let i = 0; i < 60 * 12 && again.phase === 'roll'; i++) { const b = again.blocks.find((q) => q.y > again.y && (q.kind === 'crates' || q.kind === 'tools')); if (b) again.steer((b.from + b.to) / 2); again.step(); }
    expect(again.bumps).toBeGreaterThan(run.bumps);
  });
  it('blows up the ship if nobody answers the computer', () => {
    const run = new HaulRun('standard', 2, 'Almo'), seen = play(run, null);
    expect(run.end).toBe('boom');
    expect(run.doneAt - run.armedAt).toBeCloseTo(10, 1);
    for (const e of ['bomb-zero', 'bomb-gone', 'ship-gone', 'ship-new', 'bomb-told']) expect(seen.filter((q) => q === e)).toHaveLength(1);
    expect(seen).not.toContain('pod-away');
    expect(run.result.score).toBe(0);
  });
  it('goes off above the clouds when it leaves at the last moment', () => {
    const run = new HaulRun('standard', 2, 'Almo'), seen: string[] = [];
    for (let i = 0; i < 60 * 60 && !run.over; i++) { drive(run); if (run.question && run.count < 0.9) run.answer(true); else if (run.question && run.asked < run.questions.length - 1) run.answer(true); seen.push(...run.step()); }
    expect(run.end).toBe('sky'); expect(seen).toContain('bomb-sky'); expect(seen).toContain('bomb-told'); expect(seen).toContain('pod-away');
    expect(run.result.score).toBeLessThan(0.3);
  });
  it('Recruit: time never sets it off, however long you take, but four more knocks do', () => {
    const idle = new HaulRun('recruit', 3, 'Almo');
    play(idle, null, 2.6, 400);
    expect(idle.phase).toBe('ask'); expect(idle.count).toBe(10);
    const run = new HaulRun('recruit', 3, 'Almo');
    crash(run);
    const counts = [run.count];
    for (let i = 0; i < 4; i++) { (run as unknown as { bump(b: unknown, side: number): void }).bump(run.blocks[0], 1); counts.push(run.count); }
    expect(counts).toEqual([10, 7, 4, 1, 0]); expect(run.end).toBe('boom');
  });
  it('is the same every time, and gets harder', () => {
    const a = new HaulRun('veteran', 9, 'Almo'), b = new HaulRun('veteran', 9, 'Almo');
    play(a); play(b);
    expect(a.result).toEqual(b.result); expect(a.time).toBe(b.time);
    expect(HAUL.veteran.seconds).toBeLessThan(HAUL.standard.seconds); expect(HAUL.standard.length).toBeLessThan(CART.standard.length);
  });
});

describe('in a mission', () => {
  const through = (g: Game, thinks: number | null) => { for (let i = 0; i < 60 * 90 && g.cart; i++) { const run = g.cart as HaulRun; if (run.phase === 'roll') drive(run, 4); if (thinks !== null && run.question && run.time > run.askedAt + thinks) run.answer(true); g.advance(1 / 60); } };
  it('lands a bomb that beeps, for whoever called', () => {
    const g = new Game('standard', 5), id = g.active.id;
    send(g, 'portablehellbomb'); g.advance(1 / 60);
    expect(g.cart).toBeInstanceOf(HaulRun);
    through(g, 1);
    expect(g.lastLoad).toMatchObject({ requestId: id, cargo: 'portablehellbomb', missing: [], haul: { end: 'sent', by: 'pat', timed: true } });
    expect(g.drops.at(-1)).toMatchObject({ requestId: id, stratagemId: 'portablehellbomb' });
  });
  it('or costs you the ship', () => {
    const g = new Game('standard', 5), was = g.ships;
    send(g, 'portablehellbomb'); g.advance(1 / 60);
    through(g, null);
    expect(g.lastLoad!.haul!.end).toBe('boom'); expect(g.ships).toBe(was + 1); expect(g.drops).toEqual([]);
  });
});
