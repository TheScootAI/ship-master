import { describe, expect, it } from 'vitest';
import type { DifficultyId } from '../src/game/config';
import { FerryRun, SKY, trail, TROOPERS, type FerryEvent } from '../src/game/ferry';
import { unsaid } from '../src/ui/unsaid';
import { Copilot } from './copilot';

const fly = (level: DifficultyId, seed: number, slow = 0.3, taps = 4, rough = 0) => { const run = new FerryRun(level, seed, 'Almo'), pilot = new Copilot(run, slow, taps, rough), seen: FerryEvent[] = []; while (!run.over && run.time < 200) { pilot.step(); seen.push(...run.step()); }; return { run, seen, r: run.result }; };
const LEVELS: DifficultyId[] = ['recruit', 'standard', 'veteran'], SEEDS = Array.from({ length: 30 }, (_, i) => i + 1), mean = (l: number[]) => l.reduce((a, b) => a + b) / l.length;

describe('the pick-up with troopers on board', () => {
  it('a good pilot drops nearly everybody, on every pace', () => {
    for (const level of LEVELS) { const all = SEEDS.map((s) => fly(level, s).r); expect(mean(all.map((r) => r.score)), level).toBeGreaterThan(0.85); }
  });
  it('a slow one does worse, and is still home in time', () => {
    for (const level of LEVELS) { const all = SEEDS.map((s) => fly(level, s, 0.8, 1.1, 5).r), good = SEEDS.map((s) => fly(level, s).r); expect(mean(all.map((r) => r.score)), level).toBeLessThan(mean(good.map((r) => r.score)) - (level === 'recruit' ? 0 : 0.02)); }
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
  it('goes back up over the clouds between two stops, and is down in the valley before the first rock', () => {
    for (const level of LEVELS) for (const seed of SEEDS.slice(0, 6)) {
      const run = new FerryRun(level, seed, 'Almo'), pilot = new Copilot(run), highest = [0, 0, 0];
      while (!run.over) { pilot.step(); run.step(); if (run.phase === 'fly') highest[run.leg] = Math.max(highest[run.leg], run.height()); else expect(run.height()).toBe(0); for (const r of run.rocks) if (Math.abs(r.at - run.time) < 0.05) expect(run.height()).toBe(0); }
      for (const h of highest) expect(h).toBeGreaterThan(SKY * 0.99);
    }
  });
  it('flies around bends both ways, and they push', () => {
    const run = new FerryRun('standard', 4, 'Almo'), pilot = new Copilot(run); let left = 0, right = 0, most = 0;
    while (!run.over) { pilot.step(); run.step(); if (run.phase !== 'fly') continue; left = Math.min(left, run.turning); right = Math.max(right, run.turning); most = Math.max(most, Math.abs(run.aside(150))); expect(run.aside(0)).toBeCloseTo(0); }
    expect(left).toBeLessThan(-0.4); expect(right).toBeGreaterThan(0.4); expect(most).toBeGreaterThan(20);
  });
  it('fires one heavy round at a time, and only hits what it was aimed at', () => {
    const run = new FerryRun('standard', 4, 'Almo'), pilot = new Copilot(run); while (run.phase !== 'fly') { pilot.step(); run.step(); }
    const foe = run.foes[0]; for (const f of run.foes) if (f !== foe) f.downAt = run.time; let shots = 0; run.hold(true);
    for (let k = 0; k < 60; k++) { const p = run.foeAt(foe); run.steer(p.x > 0 ? -21 : 21, p.y); run.x = trail(run.hand).x; shots += run.step().filter((e) => e === 'gun-fires').length; }
    expect(shots).toBe(3); expect(run.downed).toBe(0); // it fires as long as the button is held, slowly, and far off it hits nothing
    run.hold(false); while (!run.aimed && run.time < foe.at) { const p = run.foeAt(foe); run.steer(p.x, p.y); expect(run.step()).not.toContain('gun-fires'); }
    expect(run.aimed).toBe(foe); run.hold(true); run.hold(false); for (let k = 0; k < 50; k++) run.step(); expect(foe.downAt).toBeLessThan(Infinity);
  });
  it('the thumb moves the sight, nothing else does, and the Pelican flies after it', () => {
    const run = new FerryRun('standard', 4, 'Almo'), pilot = new Copilot(run); while (run.phase !== 'fly' || run.q < 1) { if (run.phase !== 'fly') pilot.step(); run.step(); }
    run.steer(14, 22); const { hand } = run, x0 = run.x; run.step(); expect(Math.abs(run.x - x0)).toBeLessThan(0.5); // the sight is there at once, and it follows
    for (;;) { run.step(); if (run.arriving) break; expect(run.hand).toEqual(hand); if (run.q > 3 && run.q < run.low && run.time > run.hitAt + 2) { expect(run.x).toBeCloseTo(trail(hand).x, 0); expect(run.x).toBeLessThan(hand.x); expect(run.y).toBeLessThan(hand.y); } }
  });
  it('can not be shot down: a hit only slows it, and nobody falls out', () => {
    const calm = new FerryRun('standard', 5, 'Almo'), hit = new FerryRun('standard', 5, 'Almo'), pilots = [calm, hit].map((r) => new Copilot(r));
    for (const [i, r] of [calm, hit].entries()) while (r.phase !== 'fly') { pilots[i].step(); r.step(); }
    for (const r of [calm, hit]) { r.flak = [{ from: r.time - 1, at: r.time + 0.05, x: r.x + (r === hit ? 0 : 50), y: r.y, hit: false }]; const before = r.inside; let told = 0; for (let k = 0; k < 120; k++) told += r.step().filter((e) => e === 'radio').length; expect(r.inside).toBe(before); expect(r.jumps).toHaveLength(0); expect(told).toBe(1); }
    expect(hit.dents).toBe(1); expect(hit.q).toBeLessThan(calm.q - 0.1); expect(hit.q).toBeGreaterThan(0.5); expect(hit.pace).toBeGreaterThan(0.95);
  });
  it('an anti-air gun near the middle shoots until it is hit', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const run = new FerryRun('standard', seed, 'Almo'), pilot = new Copilot(run); while (run.phase !== 'fly') { pilot.step(); run.step(); }
      const guns = run.foes.filter((f) => f.base); expect(guns.length).toBeGreaterThan(1); for (const g of guns) expect(Math.abs(g.x)).toBeLessThanOrEqual(13);
      for (const g of guns) g.downAt = run.time; expect(run.gunner).toBeNull(); let shells = 0; while (run.phase === 'fly') { pilot.step(); shells += run.step().filter((e) => e === 'flak-lock').length; } expect(shells).toBe(0);
    }
  });
  it('a round counts anywhere on a gunship, out to both side engines', () => {
    for (const off of [-7, -3.5, 0, 3.5, 7, 10]) {
      const run = new FerryRun('standard', 4, 'Almo'), pilot = new Copilot(run); while (run.phase !== 'fly' || run.q < 1) { if (run.phase !== 'fly') pilot.step(); run.step(); }
      const foe = run.foes[0]; for (const f of run.foes) f.downAt = Math.min(f.downAt, f === foe ? Infinity : run.time);
      while (run.time < foe.at - 1.1 && foe.downAt === Infinity) { const at = Math.min(foe.at, run.time + 0.9), p = run.foeAt(foe, at); run.hand = { x: p.x + off, y: p.y }; ({ x: run.x, y: run.y } = trail(run.hand)); run.vx = run.vy = 0; if (!run.rounds.length) { run.hold(true); run.hold(false); } run.step(); }
      expect(foe.downAt < Infinity, `${off} meters off`).toBe(Math.abs(off) < 8);
    }
  });
  it('nobody says a line twice on one flight, and a hit gets one remark', () => {
    const spoken = new Set<string>(), next = (key: string, many: number, only?: number, topic = false) => { const i = unsaid(spoken, key, many, 4, only, topic); if (i >= 0) spoken.add(`${key}-${i}`); return i; };
    expect([0, 1, 2, 3].map(() => next('bribe', 3)).sort()).toEqual([-1, 0, 1, 2]);
    expect(next('scratch', 3, undefined, true)).toBeGreaterThanOrEqual(0); expect(next('scratch', 3, undefined, true)).toBe(-1);
    expect([next('notsoldier', 3, 1), next('notsoldier', 3, 1), next('notsoldier', 3, 0)]).toEqual([1, -1, 0]);
  });
});
