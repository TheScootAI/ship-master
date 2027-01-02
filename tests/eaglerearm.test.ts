import { describe, expect, it } from 'vitest';
import { AMMO, EAGLES, REARM, REARM_SKIPS, type AmmoId, type DifficultyId } from '../src/game/config';
import { Game } from '../src/game/game';
import { COMES, RearmRun } from '../src/game/rearm';
import { SHOP, WITH_EAGLE, bringsRearm, kitOf, offer } from '../src/game/shop';
import { STRATAGEMS, byId, colorOf } from '../src/game/stratagems';
import { endless } from './endless';
import { send } from './drive';

const LEVELS = Object.keys(REARM) as DifficultyId[], FLIERS = STRATAGEMS.filter((s) => /^Eagle (?!Rearm)/.test(s.name)).map((s) => s.id);
const go = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 60; i++) g.advance(1 / 60); };
/** Answers with this stratagem, and its mini-game is over at once: this is about what is called for. */
function call(g: Game, id: string): void {
  send(g, id);
  Object.assign(g, { run: null, load: null, cart: null, drill: null, rearm: null, wire: null, mines: null, clone: null, pack: null, pedal: null, stink: null, race: null, confetti: null, stash: null, flyby: null, core: null, fluid: null, dodge: null, spin: null, fold: null, fling: null, sheet: null, cram: null, parry: null, wash: null, sew: null, spear: null, pump: null, cigar: null, bell: null, tray: null, glow: null, jet: null, latch: null, hush: null, curl: null, feed: null, seek: null, zero: null, prism: null, stow: null, waiting: null, unpaid: null, errorLeft: 0 });
}
const asking = (id: string) => { const g = endless('standard', 3); g.active.stratagemId = id; return g; };

it('knows what every Eagle in the game drops', () => { // which at the Fly-By is nothing
  expect(FLIERS.filter((id) => id !== 'flyby').sort()).toEqual(Object.keys(EAGLES).sort());
});

describe('Eagle Rearm', () => {
  it('is a call like the others, with the code of the real thing, in yellow', () => {
    const s = byId.get('rearm')!, g = asking('rearm'), said: string[] = [];
    expect(s.code).toEqual(['up', 'up', 'left', 'up', 'right']);
    expect(colorOf(s)).toBe('yellow');
    s.code.forEach((a) => g.arrow(a));
    expect(g.active.decodedId).toBe('rearm');
    const { id } = g.active;
    send(g, 'rearm');
    expect(g.rearm).not.toBeNull();
    g.onEvent = (e) => said.push(e);
    for (const w of g.rearm!.order) w.in = w.loads;
    while (g.rearm) g.advance(1 / 60);
    expect(said).toContain('run-done');
    expect(g.lastRearm!.requestId).toBe(id);
    expect(g.lastPay).toMatchObject({ practice: false, requestId: id });
    expect(g.lastPay!.lines.map((l) => l.for)).toContain('pick');
    expect(g.drops).toEqual([]); // nothing goes down
    g.arrow(byId.get(g.active.stratagemId)!.code[0]);
    expect(g.active.entered).toHaveLength(1);
  });
  it('moves the mission, but hardly if she leaves with nothing', () => {
    for (const well of [true, false]) {
      const g = new Game('standard', 3);
      g.mission.down = null;
      g.active.stratagemId = 'rearm';
      send(g, 'rearm');
      if (well) { for (const p of g.rearm!.pylons) p.ammo = g.rearm!.ammo[0]; Object.assign(g.rearm!, { doneAt: COMES + 5 }); }
      while (g.rearm) g.advance(1 / 60);
      expect(g.mission.move.poor).toBe(!well);
      if (well) expect(g.mission.progress).toBeGreaterThan(0.2); else { expect(g.mission.progress).toBeGreaterThan(0); expect(g.mission.progress).toBeLessThan(0.12); }
    }
  });
  it('on its own it is practice, and she does not mind what she had', () => {
    const g = endless('standard', 3);
    g.spent = ['heavy'];
    g.practice('rearm');
    expect(g.rearm!.spent).toEqual([]);
    while (g.rearm) g.advance(1 / 60);
    expect(g.lastPay!.practice).toBe(true);
    expect(g.spent).toEqual(['heavy']);
  });
  it('asks for what she dropped since the last time, and nobody has to send for her', () => {
    const g = endless('standard', 3);
    for (const id of ['airstrike', 'laser', 'bomb500', 'laser', 'laser']) { call(g, id); go(g, 6); expect(g.rearm).toBeNull(); }
    send(g, 'rearm');
    expect(g.rearm!.order.slice(0, 2).map((w) => w.kind)).toEqual(['airstrike', 'heavy']);
    call(g, 'laser'); g.rearm = null;
    expect(g.spent).toEqual([]);
  });
  it('remembers that when the page had to start over', () => {
    const g = endless('standard', 3);
    call(g, 'airstrike');
    const back = Game.resume(JSON.parse(JSON.stringify(g.keep())), 99);
    send(back, 'rearm');
    expect(back.rearm!.order[0].kind).toBe('airstrike');
  });
});

describe('who gets it', () => {
  it('any Eagle brings it, for free, and nothing else does', () => {
    expect(FLIERS.length).toBe(8);
    for (const id of Object.keys(SHOP)) {
      expect(kitOf([id]).includes(WITH_EAGLE), id).toBe(FLIERS.includes(id));
      expect(offer(WITH_EAGLE, [id], 1, 0)).toBe(FLIERS.includes(id) ? 'owned' : 'locked');
      expect(bringsRearm(id, [id])).toBe(FLIERS.includes(id));
    }
    expect(kitOf([])).not.toContain(WITH_EAGLE);
    expect(offer(WITH_EAGLE, [], 10, 99999)).toBe('locked');
    expect(bringsRearm('gas', ['airstrike', 'gas'])).toBe(false);
  });
  const squad = ['Axeboy', 'Almo', 'UncleBob', 'Ballgame68'];
  /** How often each thing is asked for in many missions of five calls. */
  const asked = (owned: string[]) => {
    const n: Record<string, number> = {};
    for (let seed = 0; seed < 300; seed++) {
      const g = new Game('recruit', seed, { goal: 'flag', squad, level: 3, kit: kitOf(owned) });
      g.mission.report = () => ({ n: 0, from: 0, to: 0, step: null, light: false, poor: false, down: null, why: null, back: null });
      for (let i = 0; i < 5; i++) { n[g.active.stratagemId] = (n[g.active.stratagemId] ?? 0) + 1; call(g, g.active.stratagemId); }
    }
    return n;
  };
  it.each([[['strafing', 'gatling']], [['strafing', 'airstrike', 'gatling', 'eat', 'supplypack', 'cluster']]])('is asked for a bit less than the others: %s', (owned) => {
    const { rearm, ...others } = asked(owned), most = Object.values(others), usual = most.reduce((a, b) => a + b) / most.length;
    expect(rearm / usual).toBeGreaterThan(0.45); expect(rearm / usual).toBeLessThan(0.85);
    for (const n of most) expect(n).toBeGreaterThan(rearm);
  });
  it('is as usual as the rest where a mission would repeat something without it', () => { // Scott, December 30, 2026: nothing twice while there is enough
    const g = new Game('recruit', 1, { goal: 'flag', squad, level: 3, kit: kitOf(['strafing']) }), all = new Set<string>(); // six things, six calls
    for (let i = 0; i < 6; i++) { all.add(g.active.stratagemId); call(g, g.active.stratagemId); g.mission.progress = Math.min(g.mission.progress, 0.9); }
    expect([...all].sort()).toEqual(['machinegun', 'precision', 'rearm', 'reinforce', 'resupply', 'strafing']);
  });
  it('is never asked for on a ship without an Eagle', () => {
    expect(asked(['gatling', 'eat']).rearm).toBeUndefined();
  });
  it('sits out one round in every few', () => {
    const g = endless('standard', 1); let n = 0; const calls = STRATAGEMS.length * REARM_SKIPS * 4; // twelve rounds, however many there are on the ship
    for (let i = 0; i < calls; i++) { if (g.active.stratagemId === 'rearm') n++; call(g, g.active.stratagemId); }
    expect(n).toBeGreaterThanOrEqual(6); expect(n).toBeLessThanOrEqual(9);
  });
});

describe('the order of an Eagle that has flown', () => {
  it.each(LEVELS)('%s: whatever she has dropped there is an order, with the last thing in it', (level) => {
    const all = Object.keys(AMMO) as AmmoId[], { loads } = REARM[level];
    for (const a of all) for (const b of all) for (const c of all) {
      const { order } = new RearmRun(level, 5, false, [...new Set([a, b, c])]), total = order.reduce((n, w) => n + w.loads, 0);
      expect(order.map((w) => w.kind)).toContain(c === a && c !== b ? b : c);
      expect(total).toBeGreaterThanOrEqual(loads[0]); expect(total).toBeLessThanOrEqual(loads[1]);
    }
    expect(new RearmRun(level, 5, false, all).order.length).toBeGreaterThan(0);
  });
  const flown: AmmoId[][] = [['airstrike'], ['heavy'], ['airstrike', 'heavy']];
  for (const level of LEVELS) it.each(flown)(`${level}: what she used first, within the same limits (%s %s)`, (...spent) => {
    const { loads, kinds } = REARM[level], others = new Set<string>();
    for (let seed = 0; seed < 100; seed++) {
      const { order } = new RearmRun(level, seed, false, spent.filter(Boolean)), total = order.reduce((n, w) => n + w.loads, 0), used = spent.filter(Boolean);
      expect(order.slice(0, used.length).map((w) => w.kind)).toEqual(used);
      expect(new Set(order.map((w) => w.kind)).size).toBe(order.length);
      expect(order.length).toBeLessThanOrEqual(kinds[1]);
      expect(total).toBeGreaterThanOrEqual(loads[0]); expect(total).toBeLessThanOrEqual(loads[1]);
      for (const w of order.slice(used.length)) others.add(w.kind);
    }
    if (level !== 'recruit') expect(others.size).toBeGreaterThan(1); // not the same load every time
  });
});
