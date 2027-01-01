import { describe, expect, it } from 'vitest';
import { PRISM, type DifficultyId } from '../src/game/config';
import { COLS, fewest, FAR, MID, OPENS, PrismRun, ROUNDS, ROWS, shine, type Crystal, type PrismEvent } from '../src/game/prism';
import { Aligner } from './aligner';

const levels: DifficultyId[] = ['recruit', 'standard', 'veteran'], seeds = Array.from({ length: 60 }, (_, i) => i + 1);
const until = (r: PrismRun, done: () => boolean, each?: () => void) => { const seen: PrismEvent[] = []; for (let i = 0; i < 60 * 150 && !done(); i++) { each?.(); seen.push(...r.step()); } return seen; };
const opened = (level: DifficultyId, seed: number) => { const r = new PrismRun(level, seed, 'Almo'); until(r, () => r.open); return r; };
const one = (x: number, y: number, turn: number): Crystal => ({ x, y, turn, angle: turn, held: false });

describe('the crystals of the Laser Cannon', () => {
  it('bends light around the open corner of a crystal, and never through its gold back', () => {
    const ends = [0, 1, 2, 3].map((k) => shine([one(MID, 2, k)], [], () => null)); // comes from below
    expect(ends.map((e) => e.through.length)).toEqual([0, 0, 1, 1]); expect(ends[2].dir.x).toBeCloseTo(-1); expect(ends[3].dir.x).toBeCloseTo(1); expect(ends[0].end).toBe('back');
    expect(shine([], [], () => null).end).toBe('barrel');
    expect(shine([one(MID, 2, 3)], [], (side, row) => (side === 1 && row === 2 ? 'mug' : null)).end).toBe('mug');
  });
  it.each(levels.flatMap((l) => [[l, 'lasercannon'], [l, 'lasersentry']] as const))('%s, %s: there is always a way through, it takes work, and a careful hand is done in time', (level, what) => {
    let left = 0;
    for (const seed of seeds) {
      const r = new PrismRun(level, seed, 'Almo', what), bot = new Aligner(r); let round = -1;
      const seen = until(r, () => r.over, () => { if (r.round !== round && r.phase !== 'done') { round = r.round; const { crystals, posts, par, out } = r.layout; expect(out).toBe(r.outs[round]); expect(fewest(crystals, posts, out)).toBeGreaterThanOrEqual(4); expect(par).toBeGreaterThan(2); expect(new Set([...crystals, ...posts].map((c) => c.x + c.y * COLS)).size).toBe(crystals.length + posts.length); expect(crystals.every((c) => c.x >= 0 && c.x < COLS && c.y >= 0 && c.y < ROWS)).toBe(true); } bot.step(); });
      expect(r.result.aligned).toBe(ROUNDS); expect(r.result.score).toBeGreaterThan(0.7); expect(r.result.score).toBeLessThanOrEqual(1);
      expect(seen.filter((e) => ['prism-in', 'prism-fire', 'prism-next', 'cannon-away', 'prism-told', 'prism-late'].includes(e))).toEqual([...FAR.flatMap((_, i) => ['prism-in', 'prism-fire', ...(i < ROUNDS - 1 ? ['prism-next'] : [])]), 'cannon-away', 'prism-told']);
      left += r.used;
    }
    console.log(level, what, 'seconds used on average', (left / seeds.length).toFixed(1));
  });
  it('turns with a tap and with a finger that goes around, and only counts light that stays', () => {
    const r = opened('standard', 3), c = r.crystals[0], was = c.turn; r.tap(0); until(r, () => r.still); expect(c.angle).toBe(was - 1);
    r.twist(0, 0.7); expect(r.still).toBe(false); r.drop(0); until(r, () => r.still); expect(c.turn).toBe(was); expect(r.at({ x: c.x + 0.4, y: c.y - 0.3 })).toBe(0); expect(r.at({ x: -3, y: 0 })).toBeNull();
    for (const { crystal, turn } of r.layout.way) { r.twist(crystal, turn - r.crystals[crystal].turn); } r.step(); expect(r.ray.end).toBe('barrel'); until(r, () => false || r.time > 6); expect(r.phase).toBe('turn');
    r.crystals.forEach((_, i) => r.drop(i)); expect(until(r, () => r.phase === 'fire')).toContain('prism-in');
  });
  it('burns what stands beside it, once', () => {
    const kinds = new Set<string>();
    for (const seed of seeds) { const r = new PrismRun('recruit', seed, 'Almo'), bot = new Aligner(r, 0.9); until(r, () => r.over, () => bot.step()); r.burns.forEach((b) => kinds.add(b.kind)); expect(new Set(r.burns.map((b) => b.kind + b.round)).size).toBe(r.burns.length); }
    expect([...kinds].sort()).toEqual(['cake', 'crew', 'mug', 'plant', 'toaster']);
  });
  it('stops when the time is up, and never for a Recruit', () => {
    const r = new PrismRun('standard', 1, 'Almo'), seen = until(r, () => r.over); expect(seen).toContain('prism-late'); expect(r.doneAt).toBeLessThan(OPENS + PRISM.standard.seconds + 1.2); expect(r.result).toMatchObject({ aligned: 0, score: 0 });
    const s = new PrismRun('recruit', 1, 'Almo'); until(s, () => s.time > 100); expect(s.open).toBe(true);
  });
  it('has the barrel of a sentry over another column for every tray, and light into the old one counts for nothing', () => {
    for (const seed of seeds) { const r = new PrismRun('standard', seed, 'Almo', 'lasersentry'); expect(new Set(r.outs).size).toBe(ROUNDS); expect(r.outs).not.toContain(MID); expect(new PrismRun('standard', seed, 'Almo').outs).toEqual([MID, MID, MID]); }
    expect(shine([], [], () => null, 1).end).toBe('wall'); expect(shine([one(MID, 2, 2), one(1, 2, 0)], [], () => null, 1).end).toBe('barrel');
  });
  it('a sentry gets up and finds the engineer before it goes, whether its light is straight or not', () => {
    for (const plays of [true, false]) { const r = new PrismRun('standard', 2, 'Almo', 'lasersentry'), bot = new Aligner(r), seen = until(r, () => r.over, () => plays && bot.step()); expect(seen.filter((e) => ['cannon-shut', 'sentry-up', 'sentry-looks', 'cannon-away', 'prism-told'].includes(e))).toEqual(['cannon-shut', 'sentry-up', 'sentry-looks', 'cannon-away', 'prism-told']); }
  });
  it('can be played with the arrow keys', () => { const r = opened('recruit', 2); r.pick(0, 1); expect(r.picked).toBe(r.ray.through[0] ?? r.crystals.findIndex((c) => c.x === MID && c.y === Math.min(...r.crystals.filter((q) => q.x === MID).map((q) => q.y)))); });
});
