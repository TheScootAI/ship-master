import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { FerryRun, SKY, trail, TROOPERS, type FerryEvent } from '../src/game/ferry';
import { unsaid } from '../src/ui/unsaid';
import { Copilot, onScreen } from './copilot';

const fly = (level: DifficultyId, seed: number, slow = 0.3, taps = 4, rough = 0) => { const run = new FerryRun(level, seed, 'Almo'), pilot = new Copilot(run, slow, taps, rough), seen: FerryEvent[] = []; while (!run.over && run.time < 200) { pilot.step(); seen.push(...run.step()); }; return { run, seen, r: run.result }; };
const LEVELS: DifficultyId[] = ['recruit', 'standard', 'veteran'], SEEDS = Array.from({ length: 30 }, (_, i) => i + 1), mean = (l: number[]) => l.reduce((a, b) => a + b) / l.length;

describe('the pick-up with troopers on board', () => {
  it('a good pilot drops nearly everybody, on every pace', () => {
    for (const level of LEVELS) { const all = SEEDS.map((s) => fly(level, s).r); expect(mean(all.map((r) => r.score)), level).toBeGreaterThan(0.85); }
  });
  it('a slow one does worse, and is still home in time', () => {
    for (const level of LEVELS) { const all = SEEDS.map((s) => fly(level, s, 1.5, 1.1, 14).r), good = SEEDS.map((s) => fly(level, s).r); expect(mean(all.map((r) => r.downed)), level).toBeLessThan(mean(good.map((r) => r.downed)) - 3); if (level !== 'recruit') expect(mean(all.map((r) => r.score)), level).toBeLessThan(mean(good.map((r) => r.score)) - 0.02); } // on Recruit there is time for everything
  });
  it('nobody is lost count of, and doing nothing still ends', () => {
    for (const level of LEVELS) for (const seed of SEEDS.slice(0, 8)) {
      const run = new FerryRun(level, seed, 'Almo'); // nobody touches anything, except to load on Recruit, where nobody is in a hurry
      while (!run.over && run.time < 200) { if (level === 'recruit' && run.open) run.troopers.forEach((_, i) => run.send(i)); run.step(); }
      const r = run.result;
      expect(run.over).toBe(true); expect(run.jumps.length + r.kept).toBe(r.boarded + r.crew); expect(r.boarded).toBeGreaterThanOrEqual(4); expect(r.dents, `${level} ${seed}`).toBeGreaterThan(1);
    }
  });
  it('wakes a sleeper with the first tap and sends him with the second', () => {
    const run = new FerryRun('standard', 3, 'Almo'), i = run.troopers.findIndex((p) => p.asleep); while (!run.open) run.step();
    run.send(i); expect(run.sent).toBe(0); expect(run.send(i)).toBe(false); for (let k = 0; k < 20; k++) run.step(); run.send(i); expect(run.sent).toBe(1);
  });
  it('lets them jump only over the spot', () => {
    const run = new FerryRun('standard', 5, 'Almo'), pilot = new Copilot(run); while (run.phase !== 'hover') { pilot.step(); run.step(); }
    const n = run.jumps.length; for (let k = 0; k < 200 && run.phase === 'hover'; k++) { run.x = 9; run.hand.x = 9; run.step(); } expect(run.jumps.length).toBe(n);
  });
  it('is the same with the same seed, and another way down with another one', () => {
    expect(fly('standard', 7).r).toEqual(fly('standard', 7).r);
    expect(new Set(SEEDS.map((s) => new FerryRun('standard', s, 'Almo').flavors.join())).size).toBeGreaterThan(4);
    expect(fly('standard', 2).seen.filter((e) => e === 'ferry-aboard')).toHaveLength(TROOPERS);
  });
  it('goes back up over the clouds between two stops, and is down in the valley at every gun', () => {
    for (const level of LEVELS) for (const seed of SEEDS.slice(0, 6)) {
      const run = new FerryRun(level, seed, 'Almo'), pilot = new Copilot(run), highest = [0, 0, 0];
      while (!run.over) { pilot.step(); run.step(); if (run.phase === 'fly') highest[run.leg] = Math.max(highest[run.leg], run.height()); else expect(run.height()).toBe(0); for (const f of run.foes) if (f.base && Math.abs(f.at - run.time) < 0.05) expect(run.height()).toBe(0); }
      for (const h of highest) expect(h).toBeGreaterThan(SKY * 0.99);
    }
  });
  it('flies around bends both ways, and they push', () => {
    const run = new FerryRun('standard', 4, 'Almo'), pilot = new Copilot(run); let left = 0, right = 0, most = 0;
    while (!run.over) { pilot.step(); run.step(); if (run.phase !== 'fly') continue; left = Math.min(left, run.turning); right = Math.max(right, run.turning); most = Math.max(most, Math.abs(run.aside(150))); expect(run.aside(0)).toBeCloseTo(0); }
    expect(left).toBeLessThan(-0.4); expect(right).toBeGreaterThan(0.4); expect(most).toBeGreaterThan(20);
  });
  const airborne = (seed: number, q = 1) => { const run = new FerryRun('standard', seed, 'Almo'), pilot = new Copilot(run); while (run.phase !== 'fly' || run.q < q) { if (run.phase !== 'fly') pilot.step(); run.step(); } return run; };
  it('a round ends right where the sight was when it was fired, wherever that is', () => {
    for (const q of [1, 6.5, 7.5, 10, 16]) for (const [x, y] of [[-0.4, 0.4], [0.35, 0.05], [0, 0], [0.1, 0.2], [-0.3, 0]]) {
      const run = airborne(4, q); run.point(x, y); for (let k = 0; k < 20; k++) run.step(); run.foes = []; run.hold(true); run.hold(false); const view = { ...run.view };
      const was = onScreen(run, { x: 0, y: 0, ahead: 50 }); run.step(); const [r] = run.rounds, at = onScreen(run, r.to), moved = Math.hypot(view.x - run.view.x, view.y - run.view.y); expect(was).toBeDefined(); expect(moved).toBeLessThan(0.6);
      expect(run.aim).toEqual({ x, y }); expect(at.x).toBeCloseTo(x, 1); expect(at.y).toBeCloseTo(y, 1); expect(r.hits - r.at).toBeLessThanOrEqual(1);
    }
  });
  it('whoever is under the sight is hit, however they move, and nobody else', () => {
    for (const seed of SEEDS.slice(0, 12)) {
      const run = airborne(seed, 3.2), foe = run.foes.find((f) => !f.base && f.downAt === Infinity)!, at = onScreen(run, run.foeAt(foe)); run.point(at.x, at.y); expect(run.aimed).not.toBeNull(); const hit = run.aimed!;
      run.hold(true); run.hold(false); run.step(); run.point(at.x > 0 ? -0.4 : 0.4, 0.4); for (let k = 0; k < 60; k++) run.step(); expect(hit.downAt, `${seed}`).toBeLessThan(Infinity); expect(run.downed).toBe(1); // the sight may go on to the next one at once
    }
  });
  it('fires as long as the button is held, one heavy round at a time', () => {
    const run = airborne(4); let shots = 0; run.foes = []; run.hold(true); for (let k = 0; k < 60; k++) shots += run.step().filter((e) => e === 'gun-fires').length; expect(shots).toBe(3); expect(run.downed).toBe(0);
  });
  it('the thumb moves the sight, nothing else does, and the Pelican flies after it', () => {
    const run = airborne(4); run.point(0.3, 0.3); const aim = { ...run.aim }, x0 = run.x; run.step(); expect(Math.abs(run.x - x0)).toBeLessThan(0.5); // the sight is there at once, and it follows
    for (;;) { run.step(); if (run.arriving) break; expect(run.aim).toEqual(aim); if (run.q > 3 && run.q < run.low && run.time > run.hitAt + 2) { expect(run.x).toBeCloseTo(trail(aim).x, 0); const ship = onScreen(run, { x: run.x, y: run.y, ahead: 0 }); expect(ship.x).toBeLessThan(aim.x - 0.06); expect(ship.y).toBeLessThan(aim.y - 0.1); } }
  });
  it('gunships come in groups, hold their place on the screen where the sight can go, and the next group is there sooner when they are shot down', () => {
    for (const level of LEVELS) for (const seed of SEEDS.slice(0, 8)) {
      const run = new FerryRun(level, seed, 'Almo'), pilot = new Copilot(run, 99); let groups = 0, last: object | null = null; if (level === 'recruit') continue;
      while (!run.over) {
        if (run.phase !== 'board') run.point(0, 0.16); run.step(); const here = run.foes.filter((f) => !f.base && run.time > f.from + 1.5 && run.time < f.till); if (run.phase !== 'fly') continue;
        if (here.length && here[0].from !== (last as { from: number } | null)?.from) { groups++; last = here[0]; }
        for (const f of here) { const at = onScreen(run, run.foeAt(f)); expect(Math.abs(at.x), `${level} ${seed}`).toBeLessThan(0.46); expect(at.y).toBeGreaterThan(-0.06); expect(at.y).toBeLessThan(0.46); }
      }
      expect(pilot).toBeDefined(); expect(groups).toBeGreaterThan(5);
    }
    expect(mean(SEEDS.slice(0, 10).map((s) => fly('standard', s).r.foes))).toBeGreaterThan(35);
  });
  it('can not be shot down: a hit only slows it, and nobody falls out', () => {
    const calm = new FerryRun('standard', 5, 'Almo'), hit = new FerryRun('standard', 5, 'Almo'), pilots = [calm, hit].map((r) => new Copilot(r));
    for (const [i, r] of [calm, hit].entries()) while (r.phase !== 'fly') { pilots[i].step(); r.step(); }
    for (const r of [calm, hit]) { r.flak = [{ from: r.time - 1, at: r.time + 0.05, x: r.x + (r === hit ? 0 : 50), y: r.y, hit: false, by: null }]; const before = r.inside; let told = 0; for (let k = 0; k < 120; k++) told += r.step().filter((e) => e === 'radio').length; expect(r.inside).toBe(before); expect(r.jumps).toHaveLength(0); expect(told).toBe(1); }
    expect(hit.dents).toBe(1); expect(hit.q).toBeLessThan(calm.q - 0.1); expect(hit.q).toBeGreaterThan(0.5); expect(hit.pace).toBeGreaterThan(0.95);
  });
  it('an anti-air gun near the middle shoots until it is hit', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const run = new FerryRun('standard', seed, 'Almo'), pilot = new Copilot(run); while (run.phase !== 'fly') { pilot.step(); run.step(); }
      const guns = run.foes.filter((f) => f.base); expect(guns.length).toBeGreaterThan(0); for (const g of guns) expect(Math.abs(g.x)).toBeLessThanOrEqual(13);
for (const g of guns) expect(g.at).toBeGreaterThan(run.since + run.low);
      run.foes = guns; while (run.time < guns[0].at - 3) run.step(); run.foes = [guns[0]]; expect(run.gunner).toBe(guns[0]); guns[0].downAt = run.time; expect(run.gunner).toBeNull();
    }
  });
  it('a round counts anywhere on a gunship, out to both side engines', () => {
    for (const off of [-7, -3.5, 0, 3.5, 7, 14]) {
      const run = airborne(4, 3.2), foe = run.foes.find((f) => !f.base)!; run.foes = [foe]; const p = run.foeAt(foe), at = onScreen(run, { ...p, x: p.x + off }); run.aim = { ...at };
      expect(run.aimed === foe, `${off} meters off`).toBe(Math.abs(off) < 8);
    }
  });
  it('nobody says a line twice on one flight, and a hit gets one remark', () => {
    const spoken = new Set<string>(), next = (key: string, many: number, only?: number, topic = false) => { const i = unsaid(spoken, key, many, 4, only, topic); if (i >= 0) spoken.add(`${key}-${i}`); return i; };
    expect([0, 1, 2, 3].map(() => next('bribe', 3)).sort()).toEqual([-1, 0, 1, 2]);
    expect(next('scratch', 3, undefined, true)).toBeGreaterThanOrEqual(0); expect(next('scratch', 3, undefined, true)).toBe(-1);
    expect([next('notsoldier', 3, 1), next('notsoldier', 3, 1), next('notsoldier', 3, 0)]).toEqual([1, -1, 0]);
  });
});
it('a dropship comes once in the second valley and once in the third, and only goes down after enough rounds', () => {
  for (const level of LEVELS) {
    const run = new FerryRun(level, 4, 'Almo'), pilot = new Copilot(run, 0.3), met = new Map<object, number>(); let hits = 0, down = 0;
    while (!run.over && run.time < 200) { pilot.step(); for (const f of run.foes) if (f.tough && !met.has(f)) { met.set(f, run.leg); expect(f.tough).toBe(run.rules.tough); } for (const e of run.step()) { if (e === 'big-hit') hits++; if (e === 'big-down') down++; } }
    expect([...met.values()], level).toEqual([1, 2]); expect(down, level).toBe(2); expect(hits, level).toBe(2 * (run.rules.tough - 1));
  }
});
