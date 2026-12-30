import { describe, expect, it } from 'vitest';
import { FAVORITES, GEAR, LIGHT, MISSION, MISSION_LEVELS, MISSION_PAY, SHARED, SQUAD, TOP_LEVEL, type DifficultyId } from '../src/game/config';
import { FLEETS, Game, type GameEvent } from '../src/game/game';
import { LIFT, LiftRun } from '../src/game/lift';
import { GOALS, GOAL_IDS, Mission, asLevel, match, type Orders } from '../src/game/mission';
import { SHOP, kitOf } from '../src/game/shop';
import { STRATAGEMS, byId } from '../src/game/stratagems';
import { Rng } from '../src/game/rng';
import { muster } from '../src/game/squad';
import { pickUp } from './drive';

const ROUND = STRATAGEMS.length - FLEETS.flat().length + FLEETS.length - 1; // all that can come up once, without Eagle Rearm, which is not in every round
const FOUR = ['Fibi', 'Axeboy', 'Firo-Argent', 'UncleBob'];
const orders: Orders = { goal: 'factory', squad: FOUR };
const call = (m: Mission, score: number | null, diver = FOUR[0], hit: string[] = []) => m.report({ diver, sent: 'airstrike', score }, hit);
const go = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 60; i++) g.advance(1 / 60); };
/** Answers without a mini-game, with this score. */
function answer(g: Game, score: number, pick = g.active.stratagemId): void {
  const { report } = g.mission; // the score is not known where there is nothing to play, so say it here
  g.mission.report = (deed, hit) => report.call(g.mission, { ...deed, score }, hit);
  g.miniGames = false; g.lock(pick); g.miniGames = true;
  g.mission.report = report; g.errorLeft = 0;
}
/** A shift up to where Frank has to go. */
function won(level: DifficultyId = 'standard', seed = 5): Game {
  const g = new Game(level, seed, orders);
  for (let i = 0; i < 40 && !g.homeward; i++) { go(g, 4.2); if (g.rearm) g.rearm = null; answer(g, 0.9); }
  expect(g.homeward).toBe(true);
  return g;
}

describe('a mission', () => {
  it('takes four perfect calls, about five good ones, and many poor ones', () => {
    const calls = (score: number) => { let n = 0; for (const m = new Mission(orders, 1); !m.reached; n++) call(m, score); return n; };
    const spread = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => { let n = 0; for (const m = new Mission(orders, seed); !m.reached; n++) call(m, 0.75); return n; });
    expect(calls(1)).toBe(4);
    expect(Math.min(...spread)).toBeGreaterThanOrEqual(4); expect(Math.max(...spread)).toBeLessThanOrEqual(6);
    expect(calls(0.25)).toBeGreaterThanOrEqual(7); expect(calls(0.05)).toBeGreaterThan(9);
  });
  it('gets further the better the work, and never back', () => {
    const [poor, fine, best] = [0.3, 0.6, 1].map((s) => { const m = new Mission(orders, 1); call(m, s); return m.progress; });
    expect(poor).toBeLessThan(fine); expect(fine).toBeLessThan(best);
    const m = new Mission(orders, 1); let was = 0;
    for (let i = 0; i < 60; i++) { call(m, (i % 5) / 4, FOUR[i % 4]); expect(m.progress).toBeGreaterThanOrEqual(was); was = m.progress; }
  });
  it('gets further with a Hellbomb than with confetti', () => {
    const [bomb, strike, paper] = ['hellbomb', 'airstrike', 'confetti'].map((id) => { const m = new Mission(orders, 1); m.report({ diver: FOUR[0], sent: id, score: 0.9 }); return m.progress; });
    expect(bomb).toBeGreaterThan(strike); expect(strike).toBeGreaterThan(paper);
    for (const id of Object.keys(GEAR)) expect(byId.has(id)).toBe(true);
    const all = STRATAGEMS.map((q) => (GEAR[q.id] ?? LIGHT)[0]); expect(Math.abs(all.reduce((a, b) => a + b) / all.length - 1)).toBeLessThan(0.1); // or a mission gets shorter
  });
  it('only asks for what is in the kit, when there is one', () => {
    const kit = ['laser', 'eat', 'machinegun', 'reinforce', 'airstrike', 'mech', 'mines'], g = new Game('standard', 3, { ...orders, kit }), asked = new Set<string>();
    for (let i = 0; i < 40; i++) { asked.add(g.active.stratagemId); answer(g, 0.9); g.mission.progress = Math.min(g.mission.progress, 0.5); g.drops = []; }
    expect([...asked].sort()).toEqual([...kit].sort());
    expect(Mission.resume(g.mission.keep(), 1).kit).toEqual(kit);
  });
  it('says which step was finished, each of them once and in order', () => {
    const m = new Mission(orders, 1), steps: number[] = [];
    while (!m.reached) { const { step } = call(m, 0.9); if (step !== null) steps.push(step); }
    expect(steps).toEqual([0, 1, 2]);
  });
  it('loses nobody for poor work, or for your own strike on their heads: it says so, and a spare drops in', () => {
    const m = new Mission({ ...orders, level: 9 }, 1);
    expect(call(m, 0.05)).toMatchObject({ down: null, poor: true }); expect(call(m, 0.7)).toMatchObject({ poor: false, spare: undefined });
    expect(call(m, 0.7, FOUR[1], [FOUR[2], FOUR[3]])).toMatchObject({ down: null, spare: FOUR[2] }); expect(m.down).toBeNull();
    expect(m.deeds.map((d) => d.down)).toEqual([null, null, FOUR[2]]);
  });
  it('a Reinforce brings back whoever is down, and gets them further like any other call', () => {
    const m = new Mission(orders, 1); call(m, 0.7); m.lose(FOUR[0]); const { down, progress } = m; expect(down).not.toBe(FOUR[0]); expect(m.move).toMatchObject({ down, why: 'ambush' });
    expect(m.report({ diver: FOUR[0], sent: 'reinforce', score: 0.9 })).toMatchObject({ back: down }); expect(m).toMatchObject({ down: null, sent: 1 }); expect(m.progress).toBeGreaterThan(progress);
  });
  it('whoever you just hit is the one who is down, if a Reinforce happens to be next', () => {
    const m = new Mission(orders, 1); call(m, 0.7, FOUR[1], [FOUR[2]]); m.lose(FOUR[0]);
    expect(m.move).toMatchObject({ down: FOUR[2], why: 'hit', spare: undefined }); expect(m.deeds.at(-1)!.down).toBeNull();
  });
  it('has words for every goal, short enough for the bar', () => {
    for (const id of GOAL_IDS) { const { order, steps, done } = GOALS[id]; for (const text of [order, done]) expect(text.length, text).toBeLessThanOrEqual(26); for (const text of steps) expect(text.length, text).toBeLessThanOrEqual(24); }
  });
});

describe('a mission in a shift', () => {
  it('only the four who went call, and nobody who is down', () => {
    for (let seed = 0; seed < 30; seed++) {
      const g = new Game('standard', seed, orders);
      for (let i = 0; i < 30 && !g.homeward; i++) {
        expect(FOUR).toContain(g.active.diver); expect(g.active.diver).not.toBe(g.mission.down);
        expect(g.active.stratagemId === 'reinforce').toBe(!!g.mission.down); // a replacement is only ever asked for when somebody is missing
        answer(g, i % 4 ? 0.8 : 0.05); go(g, 0.1); g.rearm = null;
      }
    }
  });
  it('a wrong pick sends nothing and costs nobody: the same call is still there', () => {
    const g = new Game('standard', 2, orders), { active } = g, wrong = active.stratagemId === 'laser' ? 'eat' : 'laser', said: GameEvent[] = [];
    g.onEvent = (e) => said.push(e);
    g.arrow(byId.get(active.stratagemId)!.code[0]); g.lock(wrong); go(g, 3);
    expect(said).toEqual(['arrow', 'locked-wrong', 'computer-back']); expect(g.away).toBe(false); expect(g.drops).toEqual([]); expect(g.lastPay).toBeNull();
    expect(g.active).toBe(active); expect(active.entered).toHaveLength(1);
    expect(g.mission).toMatchObject({ progress: 0, down: null, deeds: [], wrong: 1 });
    expect(Mission.resume(g.mission.keep(), 1).wrong).toBe(1);
  });
  it('a poor job or a hit does not bring up a Reinforce', () => {
    for (let seed = 0; seed < 40; seed++) for (const score of [0.05, 0.9]) {
      const g = new Game('standard', seed, orders), next = () => { answer(g, score); return g.active.stratagemId; };
      expect(next()).toBe((() => { const same = new Game('standard', seed, orders); answer(same, 0.5); return same.active.stratagemId; })());
    }
  });
  it('a Reinforce wakes whoever is down, and never the one who calls', () => {
    for (let seed = 0; seed < 40; seed++) {
      const g = new Game('standard', seed, orders); answer(g, 0.9); g.active.stratagemId = 'reinforce'; g.mission.down = null; g.mission.move = { ...g.mission.move, spare: g.active.diver };
      (g as unknown as { missing(): void }).missing(); const { down } = g.mission; expect(g.mission.move.why).toBe('hit'); expect(g.active.diver).not.toBe(down); g.lock('reinforce'); expect(g.clone!.fallen).toBe(down);
    }
  });
  it('knows what comes next as soon as a mini-game is decided, whatever that means for the squad', () => {
    const came = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const g = new Game((['recruit', 'standard', 'veteran'] as const)[seed % 3], seed, { ...orders, level: 1 + (seed % 10) }), inside = g as unknown as Record<string, unknown> & { settle(score: number): void };
      expect(g.upNext).toBe(byId.get(g.active.stratagemId)!.minigame);
      for (let i = 0; i < 60 && !g.homeward; i++) {
        const name = g.active.stratagemId, score = ((seed * 7 + i * 13) % 11) / 10; g.lock(name); g.errorLeft = 0;
        const [key, job] = Object.entries(inside).find(([k, v]) => v && typeof v === 'object' && 'over' in v && 'step' in v && !['mission', 'pickup'].includes(k))!;
        expect(g.upNext).toBeNull(); // it can still go either way
        inside[key] = { ended: true, result: { score } };
        const said = g.upNext;
        inside[key] = null; expect(job).toBeTruthy(); inside.settle(score); g.drops = [];
        const next = g.homeward ? 'frank' : byId.get(g.active.stratagemId)!.minigame;
        expect(said).toBe(next); came.add(g.homeward ? 'home' : g.mission.down ? 'down' : 'on');
      }
    }
    expect([...came].sort()).toEqual(['down', 'home', 'on']);
  });
  it('knows it for every mini-game there is, and not for practice', () => {
    for (const s of STRATAGEMS.filter((s) => Game.playable(s))) {
      const g = new Game('standard', 3, orders); g.active.stratagemId = s.id; g.lock(s.id);
      const job = (g as unknown as { job: object }).job; expect('ended' in job || 'told' in job, s.id).toBe(true); expect('result' in job, s.id).toBe(true);
    }
    const g = new Game('standard', 3, orders); g.practice('laser'); while (g.run && !g.run.ended) g.advance(0.25);
    expect(g.upNext).toBeNull();
  });
  it('works through everything there is before anything comes again', () => {
    const g = new Game('standard', 11, orders), asked: string[] = [];
    for (let i = 0; i < 90; i++) { asked.push(g.active.stratagemId); answer(g, i % 5 ? 0.8 : 0.05); g.mission.progress = Math.min(g.mission.progress, 0.5); g.drops = []; }
    const round = asked.filter((id) => id !== 'rearm').slice(0, ROUND - 3); // Almo and Ballgame68 stayed at home, so nobody asks for the 380, the belt-fed launcher or an FRV
    expect(new Set(round).size).toBe(ROUND - 3); for (const id of ['barrage380', 'beltlauncher', 'frv', 'supplyfrv', 'incinerator']) expect(asked).not.toContain(id);
  });
  it('then nobody asks for anything, the last pod lands, they send a code, and Frank goes when you call', () => {
    const g = new Game('standard', 5, orders), said: GameEvent[] = [];
    g.mission.progress = 0.95; g.onEvent = (e) => said.push(e);
    answer(g, 1, g.active.stratagemId);
    expect(said).toContain('goal');
    const { calls } = g.stats;
    g.arrow(byId.get(g.active.stratagemId)!.code[0]); g.lock('laser'); g.work(99);
    expect(g.active.entered).toEqual([]); expect(g.stats.calls).toBe(calls);
    go(g, MISSION.beat - 0.3); expect(g.pickup).toBeNull();
    go(g, 30); expect(g.pickup).not.toBeNull(); expect(g.frank).toBeNull(); expect(FOUR).toContain(g.pickup!.diver);
    pickUp(g); expect(g.frank).not.toBeNull(); expect(FOUR).toContain(g.frank!.diver);
  });
  it('then they come home, and the next mission goes on with the same purse', () => {
    const g = won(), said: GameEvent[] = [];
    pickUp(g); expect(g.frank).not.toBeNull();
    g.onEvent = (e) => said.push(e);
    while (g.frank) { g.frank.step(); g.advance(1 / 60); }
    expect(g.lastPay).toMatchObject({ practice: false, requestId: 0 });
    go(g, 0.1); expect(g.lift).not.toBeNull(); expect(g.away).toBe(true); expect(g.debrief).toBe(false);
    while (g.lift) { g.lift.salute(); g.advance(1 / 60); }
    expect(g.debrief).toBe(true); expect(said).toContain('lift-top');
    go(g, 5); expect(g.away).toBe(false);
    const { earned, calls } = g.stats;
    expect(g.mission.earned + g.mission.reward).toBe(earned); expect(g.mission.reward).toBe(MISSION_PAY);
    g.deploy({ goal: 'flag', squad: ['Almo', 'Ballgame68', 'Fibi', 'Axeboy'] });
    expect(g).toMatchObject({ debrief: false, homeward: false }); expect(g.stats).toMatchObject({ earned, calls });
    expect(['Almo', 'Ballgame68', 'Fibi', 'Axeboy']).toContain(g.active.diver);
    answer(g, 0.9); expect(g.mission.progress).toBeGreaterThan(0); expect(g.stats.calls).toBe(calls + 1);
  });
  it('where there is no 3D, they are home at once', () => {
    const g = won(); g.miniGames = false; pickUp(g);
    expect(g.frank).toBeNull(); expect(g.lift).toBeNull(); expect(g.debrief).toBe(true);
  });
  it('survives the page starting over, at every point', () => {
    const g = new Game('standard', 5, orders), copy = () => Game.resume(JSON.parse(JSON.stringify(g.keep())), 77);
    answer(g, 0.9); g.active.stratagemId = 'reinforce'; g.mission.lose(g.active.diver);
    const back = copy();
    expect(back.mission.keep()).toEqual(g.mission.keep()); expect(back.active.stratagemId).toBe('reinforce'); expect(back.mission.down).toBe(g.mission.down);
    const done = won(), at = (o: object) => { const c = Game.resume(JSON.parse(JSON.stringify({ ...done.keep(), mission: { ...done.mission.keep(), ...o } })), 7); go(c, 6); return c; };
    expect(at({}).pickup).not.toBeNull();
    const c = at({}); pickUp(c); expect(c.frank).not.toBeNull();
    expect(at({ flown: true }).lift).not.toBeNull();
    expect(at({ flown: true, home: true })).toMatchObject({ frank: null, lift: null, debrief: true });
    const { mission, ...old } = g.keep(); expect(mission).toBeTruthy(); // kept before there were missions
    const older = Game.resume({ ...old, call: { diver: 'Fibi', stratagemId: 'reinforce' } }, 3);
    expect(older.mission.down).toBeTruthy(); expect(older.active.diver).not.toBe(older.mission.down);
  });
  it('does not count practice', () => {
    const g = new Game('standard', 5, orders);
    g.practice('laser'); while (g.run) g.advance(0.25);
    expect(g.mission.deeds).toEqual([]); expect(g.mission.progress).toBe(0);
    g.practiceLift(); expect(g.lift!.fresh).toHaveLength(1); while (g.lift) { g.lift.salute(); g.advance(1 / 60); }
    go(g, 1); expect(g.debrief).toBe(false); expect(g.lift).toBeNull();
  });
});

describe('mission levels', () => {
  const at = (level: number, sent: string, score = 0.9) => { const m = new Mission({ ...orders, level }, 1); return { m, move: m.report({ diver: FOUR[0], sent, score }) }; };
  /** Calls until it is done, with this in their hands. */
  const whole = (level: number, kit: string[], score = 0.8) => {
    let calls = 0;
    const r = new Rng(level);
    for (let seed = 0; seed < 600; seed++) for (const m = new Mission({ ...orders, level }, seed); !m.reached; calls++) m.report({ diver: FOUR[calls % 4], sent: kit[r.int(kit.length)], score });
    return { calls: calls / 600 };
  };
  const light = ['machinegun', 'strafing', 'precision', 'sentry'], heavy = ['bomb500', 'laser', 'barrage380', 'mech'];
  it('a machine gun and a strafing run are fine at first, and not going to cut it further up', () => {
    const [one, three, six, ten] = [1, 3, 6, 10].map((l) => whole(l, light));
    expect(one.calls).toBeLessThan(9); expect(three.calls).toBeLessThan(10);
    expect(six.calls).toBeGreaterThan(three.calls * 1.3); expect(ten.calls).toBeGreaterThan(one.calls * 2.5);
  });
  it('takes about five calls on every level, with what is a match for it', () => {
    for (let level = 1; level <= TOP_LEVEL; level++) {
      const kit = [...STRATAGEMS.map((q) => q.id).filter((id) => (GEAR[id] ?? LIGHT)[1] >= level)];
      const { calls } = whole(level, kit); expect(calls, `level ${level}`).toBeGreaterThan(4.3); expect(calls, `level ${level}`).toBeLessThan(5.7);
    }
  });
  it('the heavy things still get them there at the top', () => {
    const top = whole(10, heavy); expect(top.calls).toBeLessThan(10);
  });
  it('gets harder with every level, whatever they have', () => {
    const everything = STRATAGEMS.map((q) => q.id), took = [...MISSION_LEVELS.keys()].map((i) => whole(i + 1, everything).calls);
    for (let i = 3; i < took.length; i++) expect(took[i]).toBeGreaterThan(took[i - 3]);
  });
  it('says so when something is too light, and when it was not enough', () => {
    expect(at(3, 'machinegun').move).toMatchObject({ light: false, poor: false });
    expect(at(7, 'machinegun').move).toMatchObject({ light: true, poor: false });
    expect(at(10, 'laser', 0.7).move).toMatchObject({ light: false, poor: false });
    expect(at(10, 'laser', 0.05).move).toMatchObject({ light: false, poor: true, down: null });
  });
  it('pays little at the bottom and a lot at the top, on top of what the work earned', () => {
    const paid = [...MISSION_LEVELS.keys()].map((i) => { const m = new Mission({ ...orders, level: i + 1 }, 1); m.earned = 1000; return m.finish(); });
    expect(paid[0]).toBe(MISSION_PAY); expect(paid[2]).toBe(MISSION_PAY + 250); expect(paid[9]).toBe(MISSION_PAY + 3000);
    for (let i = 1; i < paid.length; i++) expect(paid[i]).toBeGreaterThanOrEqual(paid[i - 1]);
  });
  it('keeps to the levels there are', () => {
    expect([undefined, NaN, 0, -3, 4.4, 99].map(asLevel)).toEqual([1, 1, 1, 1, 4, TOP_LEVEL]);
    expect(Mission.resume(new Mission({ ...orders, level: 6 }, 2).keep(), 9).level).toBe(6);
  });
  it('up there, they ask less for what is too light, but a small kit is all they have', () => {
    const asked = (kit?: string[]) => { const g = new Game('standard', 4, { ...orders, level: 9, kit }), out: string[] = []; for (let i = 0; i < 120; i++) { out.push(g.active.stratagemId); answer(g, 1); g.mission.progress = Math.min(g.mission.progress, 0.3); g.mission.down = null; g.drops = []; } return out; };
    const all = asked(), weak = all.filter((id) => match(id, 9) <= 0.5).length / all.length; expect(weak).toBeGreaterThan(0.02); expect(weak).toBeLessThan(0.3);
    expect(new Set(asked(['machinegun', 'strafing', 'precision']))).toEqual(new Set(['machinegun', 'strafing', 'precision']));
  });
});

describe('the calls of one mission', () => {
  /** Plays it to the end, and says what they asked for. `trouble` is how often something goes wrong: a poor job, a wrong pick, or a page that starts over, also in the middle of a mini-game. */
  const play = (seed: number, level: number, owned: string[], trouble: number, loan?: string, fresh = owned.slice(0, 2)) => {
    const r = new Rng(seed + 1), kit = kitOf(loan ? [...owned, loan] : owned), squad = muster(FOUR, [loan ?? ''], kit), calls: string[] = [];
    let g = new Game('standard', seed, { ...orders, squad, level, kit, loan, fresh });
    const beat = () => { for (let i = 0; i < 4; i++) g.advance(0.25); }, over = () => { g = Game.resume(JSON.parse(JSON.stringify(g.keep())), r.int(1e6)); };
    for (let i = 0; i < 80 && !g.homeward; i++) {
      g.miniGames = false; if (r.next() < trouble) over();
      const id = g.active.stratagemId; beat(); calls.push(id);
      if (r.next() < trouble) { answer(g, 0, STRATAGEMS.find((s) => s.id !== id)!.id); expect(g.active.stratagemId).toBe(id); beat(); }
      if (r.next() < trouble) { g.miniGames = true; g.lock(id); expect(g.away).toBe(true); over(); } else answer(g, r.next() < trouble ? 0.02 : 0.8);
    }
    expect(g.homeward, `${seed}: it never ends: ${calls}`).toBe(true);
    return { calls, g };
  };
  const racks: [string, number, string[]][] = [['a new ship', 1, []], ['a new ship that never buys anything', 10, []], ['a first Eagle', 2, ['strafing']], ['a few things', 7, ['gatling', 'strafing', 'eat', 'mines', 'gas', 'cluster', 'barrage380']], ['everything', 9, Object.keys(SHOP)]];
  it.each(racks)('are never the same twice, whatever happens: %s', (_, level, owned) => {
    let replaced = 0;
    for (let seed = 0; seed < 120; seed++) for (const trouble of [0, 0.25, 0.6]) for (const loan of owned.length < 9 ? [undefined, 'frv'] : [undefined]) {
      const { calls } = play(seed, level, owned, trouble, loan);
      expect(new Set(calls).size, `${seed}: ${calls}`).toBe(calls.length); if (calls.includes('reinforce')) replaced++;
    }
    expect(replaced).toBeGreaterThan(20); // it still comes
  });
  it('a new ship has a short first mission, which pays like a whole one', () => {
    for (let seed = 0; seed < 30; seed++) {
      const { calls, g } = play(seed, 1, [], 0); expect(calls.sort()).toEqual(['machinegun', 'precision', 'reinforce', 'resupply']);
      g.mission.earned = 300; const whole = new Mission({ ...orders, kit: kitOf(['eat']) }, 1); whole.earned = 300;
      expect(whole.finish()).toBe(MISSION_PAY); expect(g.mission.finish()).toBe(MISSION_PAY + 75); // 5 calls instead of 4
    }
  });
  it('a Reinforce is asked for as often as everything else, however the work goes, and never first', () => {
    for (const [level, owned] of [[1, ['gatling', 'strafing', 'eat', 'mines', 'gas', 'airstrike', 'supplypack']], [9, ['laser', 'bomb500', 'mech', 'railcannon', 'napalm', 'hellbomb', 'shield', 'bastion', 'rocketpods', 'mortar', 'hmg', 'antitank']]] as const) for (const trouble of [0, 0.6]) {
      const n: Record<string, number> = {}; for (let seed = 0; seed < 1500; seed++) { const { calls } = play(seed, level, [...owned], trouble, undefined, []); expect(calls[0]).not.toBe('reinforce'); for (const id of calls) n[id] = (n[id] ?? 0) + 1; }
      const { reinforce, ...rest } = n, all = Object.entries(rest).filter(([id]) => id !== 'rearm' && id !== 'bastion' && match(id, level) === 1).map(([, k]) => k), usual = all.reduce((a, b) => a + b) / all.length;
      expect(reinforce / usual, JSON.stringify(n)).toBeGreaterThan(0.93); expect(reinforce / usual, JSON.stringify(n)).toBeLessThan(1.07);
    }
  });
  it('a page that starts over while a replacement is woken: they came down, and it goes on', () => {
    const g = new Game('standard', 3, { ...orders, level: 5, kit: kitOf(['eat', 'gas', 'gatling']) }); answer(g, 0.02); g.active.stratagemId = 'reinforce'; g.mission.lose(g.active.diver);
    g.advance(0.25); g.advance(0.25); g.advance(0.25); g.miniGames = true; g.lock('reinforce'); expect(g.clone).toBeTruthy();
    const back = Game.resume(JSON.parse(JSON.stringify(g.keep())), 8); expect(back.mission).toMatchObject({ down: null, sent: 1 }); expect(back.active.stratagemId).not.toBe('reinforce');
  });
  it('a mission from before this, kept while they wait for their second replacement, goes on without it', () => {
    const g = new Game('standard', 3, { ...orders, level: 5, kit: kitOf(['eat', 'gas', 'gatling']) }), kept = JSON.parse(JSON.stringify(g.keep()));
    delete kept.mission.asked; kept.mission.deeds = ['eat', 'reinforce', 'gas'].map((sent) => ({ diver: FOUR[0], sent, score: 0.5, down: null, why: null })); Object.assign(kept.mission, { sent: 1, down: FOUR[1] }); kept.call.stratagemId = 'reinforce';
    const back = Game.resume(kept, 8); expect(back.mission.down).toBeNull(); expect(['eat', 'reinforce', 'gas']).not.toContain(back.active.stratagemId);
  });
  it('at the top, what is too light is asked for less than its share of the rack', () => {
    let early = 0; const kit = kitOf(Object.keys(SHOP)), light = (id: string) => match(id, 9) <= 0.5;
    for (let seed = 0; seed < 300; seed++) {
      const g = new Game('standard', seed, { ...orders, level: 9, kit });
      for (let i = 0; i < 6; i++) { if (light(g.active.stratagemId)) early++; answer(g, 1); g.mission.progress = Math.min(g.mission.progress, 0.3); g.drops = []; }
    }
    const usual = kit.filter(light).length / kit.length, share = early / 1800; expect(share).toBeGreaterThan(0.02); expect(share, `${share} of the calls, ${usual} of the rack`).toBeLessThan(usual * 0.7);
  });
  it('Eagle Rearm comes along on every mission that would repeat something without it', () => {
    let came = 0, out = 0;
    for (let seed = 0; seed < 90; seed++) {
      const g = new Game('standard', seed, { ...orders, level: 5, kit: kitOf(['strafing', 'eat']) }), calls: string[] = []; // seven of them
      for (let i = 0; i < 7 && !g.homeward; i++) { calls.push(g.active.stratagemId); for (let k = 0; k < 4; k++) g.advance(0.25); answer(g, 0.9); if (!g.mission.reached) g.mission.progress = 0.1; }
      expect(new Set(calls).size, `${seed}: ${calls}`).toBe(calls.length);
      if (calls.slice(0, 5).includes('rearm')) came++; else out++;
    }
    expect(came).toBeGreaterThan(20); expect(out).toBeGreaterThan(10); // still the rarest of them
  });
  it('remembers the calls of a mission that was kept before they were counted', () => {
    const m = new Mission(orders, 1); call(m, 0.9); const kept = m.keep(); delete kept.asked;
    expect(Mission.resume(kept, 1).asked).toEqual(['airstrike']);
  });
});

describe('favorites', () => {
  const who = (squad: string[], kit?: string[], fresh?: string[]) => {
    const out: [string, string][] = [];
    for (let seed = 0; seed < 48; seed++) {
      let g = new Game('standard', seed, { ...orders, squad, level: 5, kit, fresh });
      for (let i = 0; i < 60; i++) {
        out.push([g.active.stratagemId, g.active.diver]); answer(g, i % 3 ? 0.8 : 0.05); g.mission.progress = Math.min(g.mission.progress, 0.3); g.drops = [];
        if (i % 7 === 6) g = Game.resume(JSON.parse(JSON.stringify(g.keep())), seed * 100 + i); // and when the page starts over
      }
    }
    return out.filter(([id]) => id in FAVORITES);
  };
  it('the 380 is always asked for by Almo, cluster bombs by UncleBob and the FRVs by Ballgame68, also when they were just down', () => {
    const calls = who(['Ballgame68', 'UncleBob', 'Axeboy', 'Almo']); for (const id of Object.keys(FAVORITES)) expect(calls.filter(([q]) => q === id).length, id).toBeGreaterThan(5);
    for (const [id, diver] of calls) expect(diver).toBe(FAVORITES[id]);
  });
  it('nobody else asks for them when they are not there', () => {
    const rest = ['Fibi', 'Firo-Argent', 'Axeboy']; // three, and one who loves something else
    expect(who([...rest, 'Ballgame68']).every(([id]) => FAVORITES[id] === 'Ballgame68')).toBe(true);
    expect(who([...rest, 'Ballgame68'], kitOf(['cluster', 'barrage380']), ['cluster'])).toEqual([]);
    expect(who(['Fibi', 'Firo-Argent', 'Axeboy', 'UncleBob'], kitOf(['cluster', 'barrage380'])).every(([id]) => id === 'cluster')).toBe(true);
  });
  it('whoever loves something new comes along', () => {
    expect(muster(FOUR, ['eat'])).toEqual(FOUR); expect(muster(FOUR, ['cluster'])).toEqual(FOUR);
    expect(muster(FOUR, ['barrage380', 'cluster'])).toEqual(['Fibi', 'Axeboy', 'Almo', 'UncleBob']);
    expect(muster(['Fibi', 'Axeboy', 'Firo-Argent', 'Ballgame68'], ['barrage380', 'cluster'])).toEqual(['Fibi', 'Axeboy', 'UncleBob', 'Almo']);
    expect(muster(['Fibi', 'Axeboy', 'Firo-Argent', 'UncleBob'], ['frv', 'barrage380', 'cluster'])).toEqual(['Fibi', 'Almo', 'Ballgame68', 'UncleBob']);
  });
  it('with a small rack everybody comes whose favorite is in it, and with a full one it is anybody', () => {
    const four = muster(FOUR, [], kitOf(['barrage380', 'frv'])); expect(four).toHaveLength(4); expect(new Set(four).size).toBe(4); expect(four).toEqual(expect.arrayContaining(['Almo', 'Ballgame68']));
    expect(muster(FOUR, [], kitOf(['eat', 'gas']))).toEqual(FOUR); expect(muster(FOUR, [], kitOf(Object.keys(SHOP)))).toEqual(FOUR);
  });
  it('they play it on the Codes screen too', () => {
    for (const [id, diver] of Object.entries(FAVORITES)) for (let seed = 0; seed < 5; seed++) { const g = new Game('standard', seed, orders); g.practice(id); expect(((g.run ?? g.feed) as unknown as { diver: string }).diver).toBe(diver); }
  });
});

describe('the way home', () => {
  const back = (deeds: Mission['deeds'] = []) => new LiftRun('standard', 3, { squad: FOUR, deeds });
  const until = (run: LiftRun, done: () => boolean) => { let n = 0; while (!done() && n++ < 60 * 60) run.step(); return n / 60; };
  it('knows who came as a replacement', () => {
    const deed = (sent: string, down: string | null) => ({ diver: FOUR[0], sent, score: 0.8, down });
    expect(back([deed('mech', null), deed('cluster', FOUR[2]), deed('gas', FOUR[3])]).fresh).toEqual([FOUR[2], FOUR[3]]);
  });
  it('comes up, and then waits for your salute as long as it takes', () => {
    const run = back(), said: string[] = [];
    until(run, () => run.up); expect(run.height).toBe(1);
    run.salute(); expect(run.ended).toBe(false); // not before they stand still
    expect(until(run, () => run.ready)).toBeCloseTo(LIFT.settle, 1);
    expect(until(run, () => run.over)).toBeGreaterThan(59);
    run.salute(); expect(run.ready).toBe(false);
    let n = 0; while (!run.over) { said.push(...run.step()); n++; }
    expect(n / 60).toBeCloseTo(LIFT.over, 1); expect(said).toEqual(['lift-salute', 'lift-home']);
  });
  it('a tap on the way up makes the plate go faster, and changes nothing after that', () => {
    const slow = back(), quick = back();
    const tapped = until(quick, () => { quick.hurry(); return quick.ready; });
    expect(tapped).toBeLessThan(until(slow, () => slow.ready) - 2);
    const { time } = quick; quick.hurry(); expect(quick.time).toBe(time);
  });
});

it('every diver can be on a mission', () => { expect(SQUAD.length).toBeGreaterThanOrEqual(4 + SHARED.calls - 1); });
