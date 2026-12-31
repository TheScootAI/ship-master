import { describe, expect, it } from 'vitest';
import { STOW, type DifficultyId } from '../src/game/config';
import { Game } from '../src/game/game';
import { CANS, GUNS, NEXT, OPENS, StowRun, type StowEvent, type StowGun } from '../src/game/stow';
import { byId } from '../src/game/stratagems';
import { Stower } from './stower';

const LEVELS = Object.keys(STOW) as DifficultyId[], KINDS = Object.keys(GUNS) as StowGun[];
const until = (r: StowRun, done: () => boolean, hand: () => void = () => {}) => { const seen: StowEvent[] = []; for (let i = 0; i < 60 * 120 && !done(); i++) { hand(); seen.push(...r.step()); } expect(done(), 'never got there').toBe(true); return seen; };
const start = (level: DifficultyId = 'standard', gun: StowGun = 'machinegun', seed = 1) => { const r = new StowRun(level, seed, 'Almo', gun); until(r, () => r.open); return r; };
/** To where a hand is wanted for something else than folding. */
const fold = (r: StowRun, stop: () => boolean = () => r.phase !== 'fold') => until(r, stop, () => r.drag(r.way * 0.2, 0));
const free = (r: StowRun) => { let up = false; while (r.phase === 'twist') { r.press(up = !up); r.step(); } };
const fill = (r: StowRun) => { while (r.phase === 'fold' || r.phase === 'twist') { fold(r); free(r); } expect(r.phase).toBe('cut'); };

describe('folding a belt into a can', () => {
  it.each(KINDS)('%s: every trip from wall to wall is a layer, and three cans hold all of it', (gun) => {
    const r = start('standard', gun), bot = new Stower(r), seen = until(r, () => r.over, () => bot.step());
    expect(r.result).toMatchObject({ loaded: GUNS[gun].rounds * 3, total: GUNS[gun].rounds * 3, cans: CANS, short: 0, long: 0, gun });
    expect(seen.filter((e) => e === 'stow-full')).toHaveLength(3); expect(seen.filter((e) => e === 'stow-cut')).toHaveLength(3); expect(seen.filter((e) => e === 'guns-away')).toHaveLength(1);
    expect(seen.filter((e) => e === 'stow-twist').length).toBe(STOW.standard.twists.reduce((a, b) => a + b)); expect(r.result.score).toBeGreaterThan(0.7);
  });
  it('does nothing before the first can is there, and nothing by itself', () => { const r = new StowRun('standard', 1, 'Almo'); r.drag(2, 0); expect(r.laid).toBe(0); until(r, () => r.time > OPENS + 3); expect(r.laid).toBe(0); });
  it('only goes on toward the wall whose turn it is, and keeps what is in', () => {
    const r = start(); r.drag(1, 0); until(r, () => r.time > OPENS + 0.6); const { laid } = r; expect(laid).toBeGreaterThan(4);
    r.drag(-2, 0); until(r, () => r.time > OPENS + 1.4); expect(r.laid).toBeCloseTo(laid, 0); expect(r.layer).toBe(0);
  });
  it('counts a layer for a hand that turned around before the belt was there', () => {
    const r = start('standard', 'heavygun'); r.drag(2, 0); r.step(); r.drag(-2, 0); until(r, () => r.time > OPENS + 1.5 || r.phase === 'twist'); expect(r.layer + r.front).toBeGreaterThan(1.2);
  });
});

describe('a twist', () => {
  it('stops the belt until it is flicked up and down', () => {
    const r = start(); fold(r); expect(r.phase).toBe('twist'); const { laid, turns } = r; expect(turns).toBe(STOW.standard.turns);
    for (let i = 0; i < 20; i++) { r.drag(0.02, 0); r.step(); } expect(r.laid).toBe(laid);
    let up = 1, seen: StowEvent[] = []; for (let i = 0; i < 90 && r.phase === 'twist'; i++) { if (i % 8 === 0) up = -up; r.drag(0, up * 0.1); seen = [...seen, ...r.step()]; }
    expect(r.phase).toBe('fold'); expect(seen.filter((e) => e === 'stow-flick')).toHaveLength(turns - 1); expect(seen).toContain('stow-free');
    fold(r, () => r.laid > laid + 3);
  });
  it('is not impressed by a finger that trembles', () => { const r = start(); fold(r); const { turns } = r; for (let i = 0; i < 90; i++) { r.drag(0, i % 2 ? 0.1 : -0.1); r.step(); } expect(r.turns).toBe(turns); });
  it('gets worse when it is pulled, but never hopeless, and on Recruit not at all', () => {
    for (const level of LEVELS) { const r = start(level); fold(r); const { turns } = r; for (let i = 0; i < 400; i++) { r.drag(i % 40 < 20 ? 0.12 : -0.12, 0); r.step(); if (!r.open) break; } if (level === 'recruit') { expect(r.turns).toBe(turns); expect(r.tight).toBe(0); } else { expect(r.tight).toBeGreaterThan(0); expect(r.turns).toBe(turns + 2); } }
  });
});

describe('the cut', () => {
  const cut = (by: number) => { const r = start('recruit'); fill(r); r.snip(r.mark + by); return r; };
  it('is clean on the mark and up to two links beside it', () => { for (const by of [-2, -1, 0, 1, 2]) expect(cut(by).now.cut!.off).toBe(0); });
  it('leaves rounds out when it is short, and hangs out when it is long', () => {
    const short = cut(-4), long = cut(4); expect(short.now.cut!.off).toBe(-4); expect(short.loaded).toBeLessThan(175); expect(long.now.cut!.off).toBe(4); expect(long.loaded).toBe(175); expect(long.result).toMatchObject({ long: 1, short: 0 });
  });
  it('only works when the can is full, and then the next can comes', () => {
    const r = start('recruit'); r.snip(r.mark); expect(r.now.cut).toBeNull(); fill(r); const { x } = r; r.snip(r.mark); until(r, () => r.time > r.since + NEXT && r.can === 1); expect(r.phase).toBe('fold'); expect(r.x).toBeCloseTo(x); expect(r.way).toBe(-Math.sign(x)); // the hand does not have to go anywhere first
  });
});

describe('the clock', () => {
  it('ends it with what is in the cans', () => {
    for (const level of ['standard', 'veteran'] as const) { const r = start(level); fill(r); r.snip(r.mark); const seen = until(r, () => r.over); expect(seen).toContain('stow-late'); expect(r.result).toMatchObject({ cans: 1, loaded: 175 }); expect(r.result.score).toBeLessThan(0.4); expect(r.time).toBeLessThan(OPENS + STOW[level].seconds + 6); }
  });
  it('leaves just enough room for steady hands, and rewards quick and clean ones', () => { // Scott: "The timer need to be about 60% of what it is", which was 40 and 33 seconds
    for (const gun of KINDS) for (let seed = 1; seed <= 4; seed++) {
      const play = (level: DifficultyId, ...how: [number, number, number]) => { const r = start(level, gun, seed), bot = new Stower(r, ...how); until(r, () => r.over, () => bot.step()); return r.result; };
      const slow = play('standard', 4.6, 0.35, 0), quick = play('standard', 6, 0.25, 0), crooked = play('standard', 6, 0.25, 4);
      expect(slow.cans, `${gun} ${seed}`).toBe(3); expect(quick.score).toBeGreaterThanOrEqual(slow.score); expect(crooked.score).toBeLessThan(quick.score); expect(play('veteran', 7, 0.2, 0).cans).toBe(3);
    }
  });
});

describe('in the game', () => {
  it.each(KINDS)('%s: is called for, folded, and lands with its cans', (gun) => {
    expect(byId.get(gun)).toMatchObject({ minigame: 'stow', pod: 'blue' });
    const g = new Game('standard', 3); g.practice(gun); expect(g.stow!.gun).toBe(gun); const bot = new Stower(g.stow!); while (g.stow) { bot.step(); g.advance(1 / 60); } expect(g.lastStow).toMatchObject({ gun, cans: 3 });
  });
  it('is the same run for the same seed', () => { const end = () => { const r = start('veteran', 'stalwart', 9), bot = new Stower(r, 5, 0.3, 2); until(r, () => r.over, () => bot.step()); return [r.time, r.result]; }; expect(end()).toEqual(end()); });
});
