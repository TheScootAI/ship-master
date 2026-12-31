import { describe, expect, it } from 'vitest';
import { DOGS, RACE, type DifficultyId, type DogId } from '../src/game/config';
import { FINISH, room } from '../src/game/decks';
import { Game } from '../src/game/game';
import { BODY, GO, RaceRun, type RaceEvent, type RaceResult } from '../src/game/race';
import { rosette, trainedAs } from '../src/ui/race';
import { Flyer } from './flyer';

const LEVELS = Object.keys(RACE) as DifficultyId[], TIMED = ['standard', 'veteran'] as const, PACK = Object.keys(DOGS) as DogId[];
const fly = (run: RaceRun, hand: (() => void) | null = null) => { const seen: RaceEvent[] = []; for (let i = 0; i < 90 * 60 && !run.over; i++) { hand?.(); seen.push(...run.step()); } return seen; };
const good = (run: RaceRun) => { const f = new Flyer(run); return fly(run, () => f.step()); };
const mean = (runs: RaceResult[], of: (r: RaceResult) => number) => runs.reduce((a, r) => a + of(r), 0) / runs.length;

describe('the course', () => {
  it.each(LEVELS)('%s: every hoop can be reached, and stands clear of whatever is next to it', (level) => {
    for (let seed = 1; seed <= 40; seed++) {
      const run = new RaceRun(level, seed, 'Almo');
      expect(run.hoops.length).toBeGreaterThan(12);
      for (const h of run.hoops) {
        const r = room(h.s);
        expect(Math.abs(h.x)).toBeLessThanOrEqual(r.x + 1e-6);
        expect(h.y).toBeGreaterThanOrEqual(r.low - 1e-6); expect(h.y).toBeLessThanOrEqual(r.high + 1e-6);
        for (const o of run.hazards) expect(Math.abs(o.s - h.s) - o.deep, `seed ${seed}: hoop ${h.id} in a ${o.kind}`).toBeGreaterThan(1.5);
      }
    }
  });
  it.each(LEVELS)('%s: there is plenty of room around everything, and the hoop behind a wall is in line with the way past it', (level) => {
    for (let seed = 1; seed <= 60; seed++) {
      const run = new RaceRun(level, seed, 'Almo');
      for (const h of run.hazards) {
        if (h.kind === 'fan' || h.kind === 'crew') continue;
        const r = room(h.s), b = h.box, up = h.kind === 'shutter' || h.kind === 'stack', right = h.x > (b.x0 + b.x1) / 2, free = { x0: -r.x, x1: r.x, y0: r.low, y1: r.high }; // where the middle of the drone can be
        if (h.kind === 'shutter') free.y1 = b.y0 - BODY.y; else if (h.kind === 'stack') free.y0 = b.y1 + BODY.y; else if (right) free.x0 = b.x1 + h.swing + BODY.x; else free.x1 = b.x0 - h.swing - BODY.x;
        const wide = up ? free.y1 - free.y0 : free.x1 - free.x0, all = up ? r.high - r.low : 2 * r.x, what = `seed ${seed}: ${h.kind} in the ${h.deck}`;
        expect(wide, what).toBeGreaterThanOrEqual(Math.min(2, all * 0.6)); // four drones side by side, or most of a small room
        const next = run.hoops.find((o) => o.s > h.s)!, off = Math.hypot(Math.max(0, free.x0 - next.x, next.x - free.x1), Math.max(0, free.y0 - next.y, next.y - free.y1));
        expect(off, `${what}, and the hoop after it`).toBeLessThan(RACE[level].hoop * 0.9); // straight on from the very edge of the gap still goes through it
      }
    }
  });
  it.each(LEVELS)('%s: somebody who is any good gets through with hardly a scratch', (level) => {
    const runs = Array.from({ length: 40 }, (_, i) => { const run = new RaceRun(level, i + 1, 'Almo'); good(run); return run.result; });
    expect(runs.every((r) => !r.late && r.good)).toBe(true);
    expect(mean(runs, (r) => r.bumps)).toBeLessThan(1.5);
    expect(mean(runs, (r) => r.hoops / r.total)).toBeGreaterThan(0.75);
    expect(mean(runs, (r) => r.score)).toBeGreaterThan(0.7);
  });
});

describe('the race', () => {
  it('starts with three lamps, then a green one, and nobody moves before that', () => {
    const run = new RaceRun('standard', 3, 'Almo'), seen: RaceEvent[] = [];
    while (run.time < GO - 0.05) seen.push(...run.step());
    expect(seen).toEqual(['race-lamp', 'race-lamp', 'race-lamp']);
    expect(new Set([run.s, ...run.rivals.map((r) => r.s)]).size).toBe(1);
    while (run.time < GO + 0.1) seen.push(...run.step());
    expect(seen.at(-1)).toBe('race-go');
  });
  it('follows the thumb at once, and does not swing past it', () => {
    const run = new RaceRun('standard', 3, 'almo'); while (!run.flying) run.step();
    Object.assign(run, { hazards: [] }); run.x = run.hand.x = -1.5; run.vx = 0; run.steer(1.5, run.y);
    let most = 0; for (let i = 0; i < 33; i++) { run.step(); most = Math.max(most, run.x); }
    expect(run.x).toBeGreaterThan(1.1);
    expect(most).toBeLessThan(1.6);
  });

  it('nobody at the controls: it comes last or too late, and the diver gets a bad dog', () => {
    for (const level of TIMED) for (let seed = 1; seed <= 12; seed++) {
      const run = new RaceRun(level, seed, 'Almo');
      fly(run);
      expect(run.result.good).toBe(false);
      expect(run.result.score).toBeLessThan(0.5);
    }
  });
  it('hoops make it faster, and a perfect one more than a clean one', () => {
    const rush = (off: number) => { const run = new RaceRun('standard', 3, 'Almo'), h = run.hoops[0]; while (h.took === null) { run.steer(h.x + off, h.y); if (run.s > h.s - 1.2) Object.assign(run, { x: h.x + off, y: h.y, vx: 0, vy: 0 }); run.step(); } return [h.took, run.rush, run.streak] as const; };
    const side = RACE.standard.hoop * 0.7 * -Math.sign(new RaceRun('standard', 3, 'Almo').hoops[0].x || 1);
    const [a, fast, one] = rush(0), [b, less] = rush(side), [c, none, zero] = rush(side * 2.2);
    expect([a, b, c]).toEqual(['perfect', 'clean', 'missed']);
    expect(fast).toBeGreaterThan(less); expect(less).toBeGreaterThan(none);
    expect([one, zero]).toEqual([1, 0]);
  });
  it.each(PACK)('%s shoots cardboard bots by itself, once it is lined up', (dog) => {
    const runs = Array.from({ length: 12 }, (_, i) => { const run = new RaceRun('standard', i + 1, 'Almo', false, dog), seen = good(run); expect(seen.filter((e) => e === 'dog-fire').length).toBe(run.shots.length); return run.result; });
    expect(mean(runs, (r) => r.shot / r.dummies)).toBeGreaterThan(0.35);
    expect(mean(runs, (r) => r.score)).toBeGreaterThan(0.6);
  });
  it('no drone is much better than another', () => {
    const by = PACK.map((dog) => mean(Array.from({ length: 30 }, (_, i) => { const run = new RaceRun('standard', i + 1, 'Almo', false, dog); good(run); return run.result; }), (r) => r.score));
    expect(Math.max(...by) - Math.min(...by)).toBeLessThan(0.15);
  });
  it('the K-9 gets more than one at a time', () => {
    const best = Array.from({ length: 12 }, (_, i) => { const run = new RaceRun('veteran', i + 1, 'Almo', false, 'k9'); good(run); return Math.max(0, ...run.shots.map((s) => s.to.length)); });
    expect(Math.max(...best)).toBeGreaterThan(1);
  });
  it('flying into a wall of any kind costs speed but never stops it for good', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const run = new RaceRun('recruit', seed, 'Almo');
      let stuck = 0, s = run.s;
      fly(run, () => { const h = run.hazards.find((q) => q.s > run.s); if (h) { const b = run.boxOf(h); run.steer((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2); } stuck = run.flying && run.s <= s + 1e-6 ? stuck + 1 : 0; s = run.s; expect(stuck, `seed ${seed} stuck at ${run.s}`).toBeLessThan(120); });
      expect(run.s).toBeGreaterThan(FINISH);
      expect(run.bumps).toBeGreaterThan(2);
    }
  });
  it('laundry is worn for a while, and mentioned', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const run = new RaceRun('standard', seed, 'Almo'), h = run.hazards.find((q) => q.kind === 'laundry');
      if (!h) continue;
      const seen = fly(run, () => { if (run.flying) { const b = run.boxOf(h); run.steer((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2); if (Math.abs(run.s - h.s) < 3 && h.hitAt === null) Object.assign(run, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }); } });
      expect(seen).toContain('laundry');
      expect(run.result.dressed).toBe(true);
      if (!run.result.late) expect(rosette(run.result).line).toContain('underpants');
      return;
    }
    throw new Error('no laundry in 60 races');
  });
  it('counts places right', () => {
    for (let seed = 1; seed <= 20; seed++) { const run = new RaceRun('standard', seed, 'Almo'); good(run); const ahead = run.rivals.filter((r) => r.doneAt !== null && r.doneAt < run.finishedAt!).length; expect(run.result.place).toBe(ahead + 1); }
  });
  it('the same seed and the same thumb give the same race', () => {
    const a = new RaceRun('veteran', 9, 'Almo', false, 'rover'), b = new RaceRun('veteran', 9, 'Almo', false, 'rover');
    expect(good(a)).toEqual(good(b));
    expect(a.result).toEqual(b.result);
  });
  it('out of time: the pods leave, with the dog half trained', () => {
    const run = new RaceRun('standard', 4, 'Almo'), seen = fly(run, () => { if (run.flying) run.speed = Math.min(run.speed, 7); });
    expect(seen).toContain('last-seconds'); expect(seen).toContain('race-late'); expect(seen).toContain('dog-packed');
    expect(run.result).toMatchObject({ late: true, seconds: null, good: false });
    expect(rosette(run.result).title).toBe('Off the leash');
    expect(trainedAs(run.result)).toBe('half trained');
  });
});

describe('in the game', () => {
  it.each(PACK)('%s: the race comes first, then the pod', (dog) => {
    const g = new Game('standard', 5), seen: string[] = [];
    g.practice(dog);
    expect(g.race).toMatchObject({ dog });
    g.onEvent = (e) => seen.push(e);
    const bot = new Flyer(g.race!);
    for (let i = 0; i < 60 * 90 && g.race; i++) { bot.step(); g.advance(1 / 60); }
    expect(g.lastRace).toMatchObject({ dog, late: false });
    expect(g.lastPay!.score).toBeCloseTo(g.lastRace!.score);
    expect(seen.indexOf('dog-packed')).toBeGreaterThan(seen.indexOf('race-done'));
    expect(seen.indexOf('dog-packed')).toBeLessThan(seen.indexOf('run-done'));
  });
});
