import { describe, expect, it } from 'vitest';
import { AMMO, REARM, type DifficultyId } from '../src/game/config';
import { COMES, DECK, RearmRun, deckHalf, fromPlane, toPlane, type Ammo } from '../src/game/rearm';

const LEVELS = Object.keys(REARM) as DifficultyId[];
const wait = (run: RearmRun, seconds: number) => { const e = []; for (let i = 0; i < Math.round(seconds * 60); i++) e.push(...run.step()); return e; };
const above = (a: Ammo) => ({ from: { x: a.x, y: 20, z: a.z }, way: { x: 0, y: -1, z: 0 } });
const free = (run: RearmRun) => run.pylons.find((p) => !p.ammo)!;
/** Digs one out from under whatever is on it, and holds it. */
function dig(run: RearmRun, a: Ammo): void {
  for (let i = 0; i < 40; i++) {
    const got = run.grab(above(a))!;
    if (got === a) return;
    run.moveTo({ x: a.x > 0 ? -2.5 : 2.5, y: 1.5, z: a.z > 2.5 ? 0.5 : 4.5 }); wait(run, 0.3); run.release(); wait(run, 0.5);
  }
  throw new Error('could not reach it');
}
const bring = (run: RearmRun, a: Ammo) => { dig(run, a); const p = free(run); run.moveTo(fromPlane({ ...p, z: 0.75 })); wait(run, 0.1); };

it('a place on the plane is the same place in the bay', () => {
  const p = { x: 1.2, y: 5.1, z: 0.7 }, q = toPlane(fromPlane(p));
  for (const k of ['x', 'y', 'z'] as const) expect(q[k]).toBeCloseTo(p[k], 6);
  expect(fromPlane({ x: 0, y: 7, z: 0 }).z).toBeLessThan(fromPlane({ x: 0, y: 1, z: 0 }).z); // her nose is away from you
  expect(fromPlane({ ...p, z: 1 }).y).toBeLessThan(fromPlane({ ...p, z: 0 }).y); // and her belly is down
});

describe('the order', () => {
  for (const level of LEVELS) it(`${level}: carries what an Eagle carries, and all of it is on the deck`, () => {
    for (let seed = 0; seed < 150; seed++) {
      const run = new RearmRun(level, seed), { loads, extra, lying, kinds } = REARM[level], total = run.order.reduce((n, w) => n + w.loads, 0);
      expect(total).toBeGreaterThanOrEqual(loads[0]); expect(total).toBeLessThanOrEqual(loads[1]);
      expect(run.pylons.length).toBe(total);
      expect(run.order.length).toBeGreaterThanOrEqual(kinds[0]); expect(run.order.length).toBeLessThanOrEqual(kinds[1]);
      for (const w of run.order) { expect(w.loads).toBe(AMMO[w.kind].loads + extra); expect(run.ammo.filter((a) => a.kind === w.kind).length).toBeGreaterThanOrEqual(w.loads); }
      expect(run.ammo.length).toBe(lying);
      for (const a of run.ammo) {
        expect(Math.abs(a.x)).toBeLessThan(deckHalf(a.z)); expect(a.z).toBeGreaterThan(DECK.back - 0.01); expect(a.z).toBeLessThan(DECK.front + 0.01);
        expect(a.y).toBeGreaterThanOrEqual(AMMO[a.kind].round - 1e-6); expect(a.y).toBeLessThan(2.5); expect(Math.abs(a.pitch)).toBeLessThan(0.6);
      }
    }
  });
  it('the same seed gives the same heaps', () => {
    expect(new RearmRun('standard', 7).ammo).toEqual(new RearmRun('standard', 7).ammo);
  });
  it('every kind gets asked for', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 200; seed++) for (const w of new RearmRun('standard', seed).order) seen.add(w.kind);
    expect(seen.size).toBe(8);
  });
});

describe('loading', () => {
  it('waits for the Eagle to arrive', () => {
    const run = new RearmRun('standard', 3);
    expect(run.grab(above(run.ammo.at(-1)!))).toBeNull();
    expect(wait(run, COMES + 0.1)).toContain('eagle-in');
    expect(run.grab(above(run.ammo.at(-1)!))).not.toBeNull();
  });
  for (const level of LEVELS) it(`${level}: the right loads fill the wings and it leaves`, () => {
    const run = new RearmRun(level, 11);
    wait(run, COMES + 0.1);
    for (const w of run.order) for (let i = 0; i < w.loads; i++) {
      run.time = COMES + 1; // digging takes a test longer than a person
      bring(run, run.ammo.filter((a) => a.kind === w.kind && !a.pylon).sort((a, b) => b.layer - a.layer)[0]);
    }
    expect(run.result).toMatchObject({ loaded: run.pylons.length, wrong: 0 });
    expect(run.result.score).toBe(level === 'recruit' ? 0.875 : 1);
    expect(wait(run, 1)).toContain('eagle-off');
    wait(run, 4);
    expect(run.over).toBe(true);
  });
  it('turns down the wrong kind, and it falls back to the deck', () => {
    const run = new RearmRun('standard', 5);
    wait(run, COMES + 0.1);
    const a = run.ammo.filter((q) => !run.wants(q.kind)).sort((p, q) => q.layer - p.layer)[0];
    bring(run, a);
    expect(run.held).toBe(a);
    run.release();
    const events = wait(run, 1.5);
    expect(events).toContain('ammo-no');
    expect(run.wrong).toBe(1); expect(a.pylon).toBeNull();
    expect(a.y).toBeLessThan(2.5); expect(a.z).toBeGreaterThanOrEqual(DECK.back - 0.01);
  });
  it('turns down one more than was asked for', () => {
    const run = new RearmRun('recruit', 1), w = run.order[0];
    wait(run, COMES + 0.1);
    w.in = w.loads;
    expect(run.wants(w.kind)).toBe(false);
  });
  it('what lay on top comes down when you pull one out', () => {
    for (let seed = 0; seed < 40; seed++) {
      const run = new RearmRun('veteran', seed);
      wait(run, COMES + 0.1);
      const low = run.ammo[0], was = run.ammo.map((a) => a.rest.y);
      run.held = null;
      const got = run.grab({ from: { x: low.x, y: low.y, z: 30 }, way: { x: 0, y: 0, z: -1 } }, 0.3);
      if (!got) continue;
      wait(run, 1);
      run.ammo.forEach((a, i) => { if (a !== got) expect(a.rest.y).toBeLessThanOrEqual(was[i] + 0.35); });
      for (const a of run.ammo) if (a !== got) expect(a.y).toBeCloseTo(a.rest.y, 1);
    }
  });
  it('leaves without the rest when the time is up', () => {
    const run = new RearmRun('standard', 2);
    const events = wait(run, COMES + run.seconds + 5);
    expect(events).toContain('last-seconds'); expect(events).toContain('eagle-off');
    expect(run.over).toBe(true);
    expect(run.result).toMatchObject({ loaded: 0, seconds: null, score: 0 });
  });
});
