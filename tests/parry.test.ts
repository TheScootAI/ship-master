import { describe, expect, it } from 'vitest';
import type { DifficultyId, ShieldKind } from '../src/game/config';
import { COVERS, GUNS, OVER, ParryRun, SHEET, SPOTS, around, wayTo, type ParryEvent } from '../src/game/parry';
import { Turner } from './turner';

const LEVELS: DifficultyId[] = ['recruit', 'standard', 'veteran'], SHIELDS: ShieldKind[] = ['ballistic', 'directional'];
function play(level: DifficultyId, seed: number, shield: ShieldKind, slow = 0.35, hasty = false, most = 120) {
  const run = new ParryRun(level, seed, 'Almo', shield), bot = new Turner(run, slow, hasty), heard: ParryEvent[] = [];
  while (!run.over && run.time < most) { if (slow < Infinity) bot.step(); heard.push(...run.step()); }
  return { run, heard };
}
const mean = (level: DifficultyId, shield: ShieldKind, slow: number, hasty = false) => { let n = 0; for (let s = 1; s <= 12; s++) n += play(level, s, shield, slow, hasty).run.result.score / 12; return n; };

describe('testing a shield', () => {
  it('can be done without a scratch, except for the rocket', () => {
    for (const level of LEVELS) for (const shield of SHIELDS) for (let seed = 1; seed <= 12; seed++) {
      const { run, heard } = play(level, seed, shield);
      expect(run.over).toBe(true); expect(run.result).toMatchObject({ shield, stopped: run.total, past: [] }); expect(run.result.score).toBeGreaterThan(0.9); expect(run.result.score).toBeLessThanOrEqual(1);
      expect(run.time).toBeLessThan(level === 'recruit' ? 45 : 55); expect(heard.filter((e) => e === 'parry-boom')).toHaveLength(1);
    }
  });
  it('meets every kind of sentry, by itself at first, and the rocket one last', () => {
    for (const shield of SHIELDS) for (let seed = 1; seed <= 12; seed++) {
      const { run } = play('standard', seed, shield);
      expect(new Set(run.volleys.slice(0, 4).map((v) => v.guns[0])).size).toBe(4); expect(run.places[GUNS.indexOf('rocket')]).toBe(SHEET);
      run.volleys.forEach((v, i) => { if (i) expect(v.guns.some((g) => run.volleys[i - 1].guns.includes(g))).toBe(false); });
      expect(run.boomAt).toBeGreaterThan(run.volley!.endAt);
    }
  });
  it('only the one made of light ever gets two at once, and it can stop both', () => {
    let pairs = 0;
    for (let seed = 1; seed <= 12; seed++) for (const shield of SHIELDS) for (const v of play('veteran', seed, shield).run.volleys) if (v.guns.length > 1) { pairs++; expect(shield).toBe('directional'); }
    expect(pairs).toBeGreaterThan(10);
  });
  it('covers the one he faces and not the others', () => {
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (a !== b) expect(Math.abs(around(wayTo(a), wayTo(b)))).toBeGreaterThan(COVERS.ballistic + 0.3);
    for (let a = 0; a < 4; a++) expect(SPOTS.slice(0, 4).filter((_, b) => b !== a && Math.abs(around(wayTo(a), wayTo(b))) < COVERS.directional)).toHaveLength(1);
  });
  it('turning away before a shot is over lets the rest of it in', () => {
    expect(mean('standard', 'ballistic', 0.1, true)).toBeLessThan(mean('standard', 'ballistic', 0.35) - 0.4);
  });
  it('a slow thumb scores less, and a veteran has less time', () => {
    for (const shield of SHIELDS) { expect(mean('standard', shield, 0.9)).toBeLessThan(0.85); expect(mean('standard', shield, 0.9)).toBeGreaterThan(0.5); expect(mean('veteran', shield, 0.9)).toBeLessThan(mean('standard', shield, 0.9)); }
  });
  it('doing nothing still ends, and scores next to nothing', () => {
    for (const level of ['standard', 'veteran'] as const) { const { run, heard } = play(level, 3, 'ballistic', Infinity); expect(run.over).toBe(true); expect(run.result.score).toBeLessThan(0.1); expect(run.result.past.length).toBe(4); expect(heard.filter((e) => e === 'parry-ow')).toHaveLength(run.total); }
  });
  it('a recruit is waited for', () => {
    const { run } = play('recruit', 3, 'ballistic', Infinity, false, 90); expect(run.timed).toBe(false); expect(run.volleys).toHaveLength(1); expect(run.hurtAt).toBe(-9); expect(run.ended).toBe(false);
  });
  it('the same seed and the same hand give the same test, and the arrow keys go all the way around', () => {
    expect(play('standard', 9, 'directional').run.result).toEqual(play('standard', 9, 'directional').run.result);
    const run = new ParryRun('standard', 1, '', 'ballistic'), seen = new Set<number>(); while (run.time < 0.5) run.step(); for (let i = 0; i < 5; i++) { run.next(1); seen.add(run.facing); } expect(seen.size).toBe(5);
    expect(OVER).toBeGreaterThan(8);
  });
});
