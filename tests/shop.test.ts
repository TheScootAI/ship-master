import { describe, expect, it } from 'vitest';
import { GEAR, LIGHT, MISSION_LEVELS, MISSION_PAY, PAY, TOP_LEVEL } from '../src/game/config';
import { Game } from '../src/game/game';
import { BONUS, FREE_FROM, LOANS, bonusFor, lentFor, SHELVES, SHOP, loanFor, loansUpTo, STARTERS, WITH_EAGLE, asOwned, firstUnbought, kitOf, offer, paceOf } from '../src/game/shop';
import { STRATAGEMS } from '../src/game/stratagems';
import { PITCH } from '../src/ui/shop';

const squad = ['Axeboy', 'Almo', 'UncleBob', 'Ballgame68'], ids = STRATAGEMS.map((s) => s.id);
const orders = (owned: string[], level = 1, fresh: string[] = []) => ({ goal: 'flag' as const, squad, level, kit: kitOf(owned, level), fresh });

describe('the shop', () => {
  it('knows the first thing that is not bought, from the top down', () => {
    const all = SHELVES.flatMap((s) => s.ids);
    expect(firstUnbought([])).toBe(all[0]); expect(firstUnbought([all[0], all[2]])).toBe(all[1]); expect(firstUnbought(all)).toBeUndefined();
  });
  it('sells everything that a ship does not have from the start, once, with something to say about it', () => {
    expect([...STARTERS, WITH_EAGLE, ...Object.keys(FREE_FROM), ...Object.keys(SHOP)].sort()).toEqual([...ids].sort());
    expect(SHELVES.flatMap((s) => s.ids).sort()).toEqual(Object.keys(SHOP).sort());
    for (const id of ids) expect(PITCH[id]?.length, id).toBeGreaterThan(20);
  });
  it('has something new on every level, and nothing that is too light by the time you can have it', () => {
    for (const { level, ids: on } of SHELVES) {
      expect(on.length).toBeGreaterThan(0);
      for (const id of on) expect((GEAR[id] ?? LIGHT)[1], id).toBeGreaterThanOrEqual(Math.min(TOP_LEVEL, level + 1));
    }
  });
  it('sells what you can pay for on the levels that are open', () => {
    expect(offer('machinegun', [], 1, 0)).toBe('owned');
    expect(offer('laser', [], 5, 99999)).toBe('locked');
    expect(offer('laser', [], 6, SHOP.laser[1] - 1)).toBe('dear');
    expect(offer('laser', [], 6, SHOP.laser[1])).toBe('yours-to-buy');
    expect(offer('laser', ['laser'], 1, 0)).toBe('owned');
  });
  it('costs one mission for one thing at the start, and more missions the higher the level', () => {
    // About what five decent calls and the way home pay on a level.
    const mission = (level: number) => MISSION_PAY + 6 * (PAY.pick + PAY.quick / 2 + PAY.job * 0.75) * PAY.level[paceOf(level)] * (1 + MISSION_LEVELS[level - 1].bonus);
    const first = SHELVES[0].ids.map((id) => SHOP[id][1]);
    expect(first[0]).toBeLessThan(mission(1) * 0.8); expect(first[0] + first[1]).toBeGreaterThan(mission(1)); // something new right away, but not two
    const missions = SHELVES.map(({ level, ids: on }) => on.reduce((sum, id) => sum + SHOP[id][1], 0) / on.length / mission(level));
    expect(missions[0]).toBeGreaterThan(1); expect(missions[0]).toBeLessThan(2);
    const mean = (a: number[]) => a.reduce((x, y) => x + y) / a.length;
    expect(mean(missions.slice(1, 4))).toBeGreaterThan(missions[0]); expect(mean(missions.slice(4, 7))).toBeGreaterThan(mean(missions.slice(1, 4))); expect(mean(missions.slice(7))).toBeGreaterThan(mean(missions.slice(4, 7)));
    expect(Math.max(...missions)).toBeLessThan(8.5); // the last level sells one thing, the biggest tank, at the price it always had
  });
  it('believes only what makes sense out of a browser', () => {
    expect(asOwned(['laser', 'laser', 'machinegun', 'x', 3])).toEqual(['laser']);
    expect(asOwned('laser')).toEqual([]); expect(asOwned(undefined)).toEqual([]);
  });
  it('gives the first levels no time limits, and the last ones short ones', () => {
    expect(Array.from({ length: TOP_LEVEL }, (_, i) => paceOf(i + 1))).toEqual([...Array(3).fill('recruit'), ...Array(4).fill('standard'), ...Array(3).fill('veteran')]);
  });
});

describe('a ship with only some of them', () => {
  const asked = (g: Game, calls: number) => { const all: string[] = []; g.miniGames = false; for (let i = 0; i < calls && !g.homeward; i++) { all.push(g.active.stratagemId); g.lock(g.active.stratagemId); for (let k = 0; k < 40; k++) g.advance(0.25); } return all; };
  it('is asked for nothing else, and somebody is gone when they ask for a new diver, and only then', () => {
    for (let seed = 0; seed < 30; seed++) {
      const g = new Game('recruit', seed, orders(['laser']));
      expect(g.active.stratagemId).not.toBe('reinforce');
      g.miniGames = false;
      for (let i = 0; i < 20 && !g.homeward; i++) {
        const { stratagemId: id } = g.active;
        expect(g.mission.kit).toContain(id);
        expect(id === 'reinforce').toBe(!!g.mission.down);
        g.lock(id); for (let k = 0; k < 40; k++) g.advance(0.25);
      }
      expect(g.homeward).toBe(true);
    }
  });
  it('is asked for what is new before anything else', () => {
    for (let seed = 0; seed < 10; seed++) {
      expect(asked(new Game('recruit', seed, orders(['laser', 'eat'], 1, ['eat', 'laser'])), 2)).toEqual(['eat', 'laser']);
      const g = new Game('recruit', seed, orders([]));
      g.deploy(orders(['laser'], 8, ['laser']), 'veteran');
      expect(g.active.stratagemId).toBe('laser');
      expect(g.difficulty).toBe('veteran'); expect(g.rules.drift).toBe('fast');
    }
  });
  it('lends an FRV on the second and third mission and the laser on the fourth, unless you have it', () => {
    expect([1, 2, 3, 4, 5, 50].map((n) => loanFor(n, ['eat'], loansUpTo(n - 1)))).toEqual([undefined, 'frv', 'incinerator', 'laser', undefined, undefined]);
    expect(loanFor(4, ['laser'], ['frv', 'incinerator'])).toBeUndefined();
    expect([3, 4, 5, 6].map((n) => loanFor(n, [], loansUpTo(n - 2)))).toEqual(['frv', 'incinerator', 'laser', undefined]); // the page started over during the first one
    for (const id of Object.values(LOANS)) expect(SHOP[id][0], id).toBeGreaterThan(4); // nobody can have it by then
  });
  it('has the Hellbomb for nothing on every mission from level 2 on, also for whoever bought it once', () => {
    expect([1, 2, 3, 10].map((level) => kitOf([], level).includes('hellbomb'))).toEqual([false, true, true, true]);
    expect([1, 2].map((open) => offer('hellbomb', [], open, 1e6))).toEqual(['locked', 'owned']); expect(SHOP.hellbomb).toBeUndefined();
    let calls = 0; for (let seed = 0; seed < 40; seed++) { expect(asked(new Game('recruit', seed, orders(['eat', 'gas'], 1)), 20)).not.toContain('hellbomb'); calls += +asked(new Game('recruit', seed, orders(['eat', 'gas'], 2)), 20).includes('hellbomb'); }
    expect(calls).toBeGreaterThan(10);
    expect(asOwned(['eat', 'hellbomb'])).toEqual(['eat']);
  });
  it('gets something that it has not bought on half of the missions from level 3 on', () => {
    const owned = ['laser', 'eat', 'gas'], lucks = Array.from({ length: 2000 }, (_, i) => (i + 0.5) / 2000), got = lucks.map((luck) => bonusFor(BONUS.level, owned, luck));
    expect(got.filter(Boolean)).toHaveLength(1000); expect(new Set(got.filter(Boolean))).toEqual(new Set(Object.keys(SHOP).filter((id) => !owned.includes(id))));
    for (const luck of lucks) expect(bonusFor(2, owned, luck)).toBeUndefined();
    const gift = bonusFor(5, owned, 0.2)!, other = Object.keys(SHOP).find((id) => id !== gift && !owned.includes(id))!;
    expect(bonusFor(9, [...owned, other], 0.2)).toBe(gift); expect([undefined, gift]).not.toContain(bonusFor(5, [...owned, gift], 0.2)); // it stays, unless you buy that very one
    expect(bonusFor(5, Object.keys(SHOP), 0.2)).toBeUndefined();
    const s = { mission: 3, done: 2, owned, tried: ['frv'], luck: 0.2 }; expect(lentFor(s)).toBe('incinerator'); expect(lentFor({ ...s, done: 9, tried: ['frv', 'incinerator'] })).toBe(gift); // never two at once
    expect(kitOf([], 3, 'gas')).toContain('gas'); expect(kitOf([], 3, 'gas')).not.toContain(WITH_EAGLE); // one thing, not two
  });
  it('hears of what is lent once in a mission, early, and also when the page starts over', () => {
    for (let seed = 0; seed < 40; seed++) for (const owned of [[], ['eat'], ['eat', 'gatling', 'strafing', 'gas']]) for (const again of [false, true]) {
      let g = new Game('recruit', seed, { ...orders([...owned, 'frv'], 2, owned), loan: 'frv' }); const calls: string[] = []; g.miniGames = false;
      for (let i = 0; i < 60 && !g.homeward; i++) {
        if (again && i === 1) g = Game.resume(JSON.parse(JSON.stringify(g.keep())), seed + 500); g.miniGames = false;
        const id = g.active.stratagemId; calls.push(id); g.lock(id); for (let k = 0; k < 40; k++) g.advance(0.25);
      }
      expect(calls.filter((id) => id === 'frv'), `${calls}`).toHaveLength(1); expect(calls.indexOf('frv')).toBeLessThanOrEqual(again ? 2 : 1);
      if (owned.length) expect(calls[0]).toBe(owned[0]);
    }
  });
  it('keeps its kit when the page starts over', () => {
    const g = new Game('standard', 4, orders(['laser'], 5)), back = Game.resume(JSON.parse(JSON.stringify(g.keep())), 9);
    expect(back.mission.kit).toEqual(kitOf(['laser'], 5)); expect(back.difficulty).toBe('standard');
  });
});
