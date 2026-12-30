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
const arm = (run: HaulRun) => (run as unknown as { arm(): void }).arm();
/** Straight on, into whatever comes. */
const crash = (run: HaulRun) => { while (!run.armed && run.phase === 'roll') { const b = run.blocks.find((q) => q.hitAt === null && q.y > run.y - 0.5 && q.kind !== 'door'); if (b) run.steer((b.from + b.to) / 2); run.step(); } };

describe('the Portable Hellbomb on its cart', () => {
  it.each(LEVELS)('%s: a clean trip never arms it, and a friendly pat puts it back to sleep', (level) => {
    let clean = 0;
    for (let seed = 0; seed < 40; seed++) {
      const run = new HaulRun(level, seed, 'Almo'), seen = play(run, 1.1, 4);
      if (run.armed) continue;
      clean++;
      expect(seen.filter((e) => e === 'bomb-pat')).toHaveLength(2);
      expect(seen.indexOf('bomb-calm')).toBeGreaterThan(seen.lastIndexOf('bomb-pat'));
      for (const e of ['bomb-armed', 'bomb-beep', 'bomb-flee']) expect(seen).not.toContain(e);
      expect(run.end).toBe('sent'); expect(run.asked).toBe(HAUL[level].boxes);
      expect(run.result).toMatchObject({ missing: [], late: false, haul: { armed: false } });
      if (!run.bumps) expect(run.result.score).toBeGreaterThan(0.7);
    }
    expect(clean).toBeGreaterThan(36);
  });
  it('a bump or two on the way is forgiven at the end of it', () => {
    const run = new HaulRun('standard', 3, 'Almo');
    while (run.phase === 'roll' && run.y < run.length - 2) { drive(run, 4); run.step(); }
    (run as unknown as { shake(much: number): void }).shake(0.7);
    expect(run.shock).toBeGreaterThan(0.5); expect(run.armed).toBe(false);
    play(run, 1.1);
    expect(run.shock).toBe(0); expect(run.calmed).toBe(true); expect(run.result.haul!.armed).toBe(false);
  });
  it.each(LEVELS)('%s: knocks set it off, and then it is a race', (level) => {
    const run = new HaulRun(level, 4, 'Almo'), boxes = run.questions.length;
    expect(run.top).toBe(HAUL[level].speed);
    crash(run);
    expect(run.armed).toBe(true); expect(run.top).toBe(HAUL[level].sprint);
    expect(boxes).toBe(HAUL[level].boxes); expect(run.questions).toHaveLength(1);
  });
  it.each(LEVELS)('%s: whoever waits at the pod runs away when it comes in beeping, and nobody pats it', (level) => {
    const run = new HaulRun(level, 4, 'Almo');
    while (run.y < 30) { drive(run); run.step(); }
    arm(run);
    const seen = play(run, 1.1);
    expect(seen.filter((e) => e === 'bomb-flee')).toHaveLength(1); expect(run.fledFrom).toBeGreaterThan(14);
    for (const e of ['bomb-pat', 'bomb-calm']) expect(seen).not.toContain(e);
    expect(run.end).toBe('sent'); expect(run.result.haul!.armed).toBe(true); expect(run.result.score).toBeLessThan(0.7);
  });
  it('stops for nothing once it counts, and it can be won from anywhere in the hall', () => {
    for (const level of ['standard', 'veteran'] as const) for (const from of [12, 45, 75]) for (let seed = 0; seed < 25; seed++) {
      const run = new HaulRun(level, seed, 'Almo');
      while (run.y < from) { drive(run, 4); run.step(); }
      arm(run);
      expect(run.count).toBeGreaterThanOrEqual(HAUL[level].fuse - 0.1); expect(run.count).toBeLessThan(15);
      play(run, 1.1, 4);
      expect(run.end, `${level}, ${from} m, seed ${seed}`).toBe('sent');
      expect(run.left).toBeGreaterThan(SKY);
    }
  });
  it('the pod leaves without it when you take too long, and does not wait for an answer either', () => {
    const slow = new HaulRun('standard', 2, 'Almo'), seen: string[] = [];
    while (!slow.over) { if (slow.phase === 'roll') { drive(slow, 4); slow.speed = Math.min(slow.speed, 2); } seen.push(...slow.step()); }
    expect(slow.armed).toBe(false); expect(seen).toContain('last-seconds');
    expect(slow.result).toMatchObject({ missing: ['bomb'], late: true, score: 0 });
    const shy = new HaulRun('standard', 2, 'Almo');
    play(shy, null);
    expect(shy.result).toMatchObject({ missing: [], late: true, haul: { end: 'sent', armed: false } }); expect(shy.result.score).toBeLessThan(0.75);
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
    const run = new HaulRun('standard', 2, 'Almo');
    while (run.y < 60) { drive(run); run.step(); }
    arm(run);
    const seen = play(run, null);
    expect(run.end).toBe('boom');
    expect(run.doneAt - run.armedAt).toBeCloseTo(10, 1);
    for (const e of ['bomb-zero', 'bomb-gone', 'ship-gone', 'ship-new', 'bomb-told']) expect(seen.filter((q) => q === e)).toHaveLength(1);
    expect(seen).not.toContain('pod-away');
    expect(run.result.score).toBe(0);
  });
  it('goes off above the clouds when it leaves at the last moment', () => {
    const run = new HaulRun('standard', 2, 'Almo'), seen: string[] = [];
    while (run.y < 60) { drive(run); run.step(); }
    arm(run);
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
    expect(HAUL.veteran.seconds).toBeLessThan(HAUL.standard.seconds); for (const level of LEVELS) expect(HAUL[level].length).toBe(CART[level].length);
  });
});

describe('in a mission', () => {
  const through = (g: Game, thinks: number | null) => { for (let i = 0; i < 60 * 90 && g.cart; i++) { const run = g.cart as HaulRun; if (run.phase === 'roll') drive(run, 4); if (thinks !== null && run.question && run.time > run.askedAt + thinks) run.answer(true); g.advance(1 / 60); } };
  it.each([false, true])('lands a bomb for whoever called, and it knows whether it beeps: %s', (beeps) => {
    const g = new Game('standard', 5), id = g.active.id;
    send(g, 'portablehellbomb'); g.advance(1 / 60);
    expect(g.cart).toBeInstanceOf(HaulRun);
    if (beeps) arm(g.cart as HaulRun);
    through(g, 1);
    expect(g.lastLoad).toMatchObject({ requestId: id, cargo: 'portablehellbomb', missing: [], haul: { end: 'sent', armed: beeps, timed: true } });
    expect(g.drops.at(-1)).toMatchObject({ requestId: id, stratagemId: 'portablehellbomb', beeping: beeps });
  });
  it('or costs you the ship', () => {
    const g = new Game('standard', 5), was = g.ships;
    send(g, 'portablehellbomb'); g.advance(1 / 60);
    arm(g.cart as HaulRun);
    through(g, null);
    expect(g.lastLoad!.haul!.end).toBe('boom'); expect(g.ships).toBe(was + 1); expect(g.drops).toEqual([]);
  });
});
