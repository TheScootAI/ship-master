import { describe, expect, it } from 'vitest';
import { CRANKED, ZERO, type DifficultyId } from '../src/game/config';
import { Game } from '../src/game/game';
import { DISTANCES, OPENS, RELOADS, ROUNDS, STATIONS, ZeroRun, type RifleKind, type ZeroEvent } from '../src/game/zero';
import { sighted, tallyOf, zeroed } from '../src/ui/zero';
import { advice } from '../src/ui/ZeroView';
import { send } from './drive';
import { Zeroer } from './zeroer';

const levels: DifficultyId[] = ['recruit', 'standard', 'veteran'], rifles: RifleKind[] = ['antimateriel', 'apex'], seeds = Array.from({ length: 12 }, (_, i) => i + 1);
const until = (r: ZeroRun, done: () => boolean, each?: () => void) => { const seen: ZeroEvent[] = []; for (let i = 0; i < 60 * 120 && !done(); i++) { each?.(); seen.push(...r.step()); } return seen; };
const opened = (level: DifficultyId, seed: number, rifle: RifleKind = 'antimateriel') => { const r = new ZeroRun(level, seed, 'Almo', rifle); until(r, () => r.open); return r; };
/** Fires with the cross right on the bull, and waits until the hole is there. */
const shoot = (r: ZeroRun) => { until(r, () => r.open && !r.reloading); if (!r.cocked) { until(r, () => r.cocked, () => r.crank(0.2)); } until(r, () => r.ready); const m = r.mark; r.aim(-m.x, -m.y); expect(r.fire()).toBe(true); const n = r.shots.length; return until(r, () => r.shots[n - 1].landed); };

describe('the long range', () => {
  it.each(levels.flatMap((l) => rifles.map((r) => [l, r] as const)))('%s, %s: a careful hand dials in all three, in time', (level, rifle) => {
    for (const seed of seeds) {
      const r = new ZeroRun(level, seed, 'Almo', rifle), bot = new Zeroer(r), seen = until(r, () => r.over, () => bot.step());
      expect(r.result.dialed).toBe(DISTANCES); expect(r.result.score).toBeGreaterThan(0.6); expect(r.result.score).toBeLessThanOrEqual(1);
      expect(seen.filter((e) => ['amr-bull', 'range-next', 'rifle-away', 'zero-told', 'zero-late'].includes(e))).toEqual(['amr-bull', 'range-next', 'amr-bull', 'range-next', 'amr-bull', 'rifle-away', 'zero-told']);
      expect(seen.includes('crank-set')).toBe(rifle === 'apex');
    }
  });
  it('never hits with the first round, at any distance, and always leaves something to turn back to', () => {
    for (const level of levels) for (const seed of seeds) { const r = opened(level, seed); expect(Math.hypot(r.off.x, r.off.y)).toBeGreaterThan(ZERO[level].bull * 2); shoot(r); expect(r.dialed).toBe(0); expect(r.last!.struck).not.toBe('bull'); expect(r.hole).toBe(r.last); }
  });
  it('is dialed in once the cross is on the hole, with the rifle where it lay', () => {
    for (const level of ['recruit', 'standard'] as const) for (const seed of seeds) {
      const r = opened(level, seed); shoot(r); const { hole, mark } = r; r.turn(hole!.x - mark.x, hole!.y - mark.y); r.settle(); expect(r.wrong).toBeLessThan(1); const seen = shoot(r); expect(seen).toContain('amr-bull'); expect(r.dialed).toBe(1);
    }
  });
  it('brings the rifle back when a wheel is turned, but not for a Veteran', () => {
    const r = opened('standard', 3); shoot(r); const was = { ...r.eye }; r.aim(4, 3); until(r, () => r.time > r.last!.at + 1); r.aim(4, 3); expect(r.rests).toBe(false); r.turn(1, 0); const t = r.time; until(r, () => r.time > t + 1); expect(r.rests).toBe(true); expect(r.eye.x).toBeCloseTo(was.x, 1);
    const v = opened('veteran', 3); shoot(v); expect(v.rests).toBe(false); expect(advice(v)[0]).toMatch(/It slipped|off/); until(v, () => v.time > v.last!.lands + 1.2); expect(advice(v)[0]).toMatch(/slipped/); const m = v.mark; v.aim(-m.x, -m.y); expect(advice(v)[0]).toMatch(/turn the wheels/i); v.aim(4, 0); v.turn(1, 0); const at = v.time; until(v, () => v.time > at + 1); expect(v.rests).toBe(false);
  });
  it('says to turn the wheels to where it hit, and does not say whether they saw it right', () => {
    for (const level of levels) {
      const r = opened(level, 6); shoot(r); const s = r.last!; expect(advice(r)[0]).toBe('It is off!'); until(r, () => r.time > s.lands + 1.2);
      const m = r.mark; r.aim(-m.x, -m.y); expect(advice(r)[0]).toBe('Turn the wheels to where it hit');
      const fits = (dx: number) => { r.turn(dx, 0); r.settle(); return advice(r); }; const wrong = fits(r.off.x > r.cross.x ? -2 : 2), right = fits(Math.round(r.off.x) - r.cross.x); r.turn(0, Math.round(r.off.y) - r.cross.y); expect(r.wrong).toBeLessThan(1); expect(advice(r)).toEqual(wrong); expect(right).toEqual(wrong);
    }
  });
  it('sends many a first round into something that somebody will miss', () => {
    let games = 0; for (let seed = 0; seed < 100; seed++) { const r = new ZeroRun('standard', seed, 'Almo'), bot = new Zeroer(r); until(r, () => r.over, () => bot.step()); if (STATIONS.some((p, k) => p.props.some((q) => q.kind === r.shots.find((s) => s.station === k)?.struck))) games++; } expect(games).toBeGreaterThan(75);
  });
  it('does not count a hit from aiming beside it', () => {
    const r = opened('standard', 2), m = r.mark; r.aim(-m.x - r.off.x, -m.y - r.off.y); expect(r.fire()).toBe(true); const seen = until(r, () => r.last!.landed); expect(seen).toContain('amr-fluke'); expect(r.dialed).toBe(0); expect(advice(r)).toEqual(['Lucky! But the scope is still off.', true]);
  });
  it('counts every hit with the cross on the red, even when the wheels are a click or two out', () => {
    for (const level of levels) for (const seed of seeds) for (let a = 0; a < 6.2; a += 0.4) {
      const r = opened(level, seed), { bull } = r.rules; shoot(r); if (r.phase !== 'aim') continue;
      r.turn(Math.round(r.off.x + Math.cos(a) * bull * 1.6) - r.wheel.x, Math.round(r.off.y + Math.sin(a) * bull * 1.6) - r.wheel.y); until(r, () => r.ready && r.time > r.last!.lands + 1);
      const m = r.mark, d = { x: r.off.x - r.cross.x, y: r.off.y - r.cross.y }; r.aim(-m.x - d.x / 2, -m.y - d.y / 2); expect(r.fire()).toBe(true); expect(until(r, () => r.last!.landed)).toContain('amr-bull');
    }
  });
  it('calls it luck when they aim beside the red, also after turning the wheels a little', () => {
    for (const level of levels) for (const seed of seeds) {
      const r = opened(level, seed); shoot(r); const k = (r.rules.bull + 1) / r.wrong; r.turn(Math.round(r.off.x * (1 - k)) - r.wheel.x, Math.round(r.off.y * (1 - k)) - r.wheel.y); until(r, () => r.ready && r.time > r.last!.lands + 1);
      const m = r.mark, d = { x: r.off.x - r.cross.x, y: r.off.y - r.cross.y }; if (Math.hypot(d.x, d.y) <= r.rules.bull + 0.5) continue;
      r.aim(-m.x - d.x, -m.y - d.y); expect(r.fire()).toBe(true); expect(until(r, () => r.last!.landed)).toContain('amr-fluke'); expect(r.dialed).toBe(0);
    }
  });
  it('winds the Apex up before every shot, and only one way', () => {
    for (const level of levels) {
      const r = opened(level, 4, 'apex'); expect(r.fire()).toBe(false); expect(r.step()).toContain('amr-dry'); expect(r.time - r.nagged).toBeLessThan(0.1); r.crank(0.1); expect(r.nagged).toBeLessThan(0); r.wound = 0; r.crank(-3); expect(r.wound).toBe(0); expect(advice(r)[0]).toMatch(/Wind it up/);
      let n = 0; while (!r.cocked) { r.crank(0.1); n++; } expect(n).toBe(Math.ceil((CRANKED[level].turns * Math.PI * 2) / 0.1 - 1e-6)); expect(r.fire()).toBe(true); expect(r.cocked).toBe(false);
    }
    expect(opened('standard', 1).cocked).toBe(true); expect(new ZeroRun('standard', 1, '', 'apex').seconds).toBe(ZERO.standard.seconds + CRANKED.standard.seconds);
  });
  it('puts in a new magazine by itself', () => {
    const r = opened('recruit', 5); let seen: ZeroEvent[] = []; for (let i = 0; i < ROUNDS.antimateriel; i++) seen = seen.concat(shoot(r)); seen = seen.concat(until(r, () => r.reloading)); expect(seen).toContain('amr-reload'); expect(r.fire()).toBe(false); const t = r.time; until(r, () => r.left > 0); expect(r.time - t).toBeCloseTo(RELOADS, 1); expect(r.left).toBe(ROUNDS.antimateriel);
  });
  it('stops when the time is up, and never for a Recruit', () => {
    const r = new ZeroRun('standard', 1, 'Almo'), seen = until(r, () => r.over); expect(seen).toContain('zero-late'); expect(r.doneAt).toBeLessThan(OPENS + r.seconds + 2); expect(r.result).toMatchObject({ dialed: 0, shots: 0, score: 0 });
    const s = new ZeroRun('recruit', 1, 'Almo'); until(s, () => s.time > 100); expect(s.late).toBe(false); expect(s.open).toBe(true);
  });
  it('breaks a thing only once, and has every prop, shield and hole inside the glass', () => {
    for (const s of STATIONS) for (const p of s.props) if (p.kind !== 'pipe') { expect(Math.hypot(p.x, p.y)).toBeGreaterThan(5); expect(Math.hypot(p.x, p.y)).toBeLessThan(12); }
    const kinds = new Set<string>(); for (let seed = 1; seed < 60; seed++) { const r = new ZeroRun('standard', seed, 'Almo'), bot = new Zeroer(r); until(r, () => r.over, () => bot.step()); r.broken.forEach((b) => kinds.add(b.kind)); expect(new Set(r.broken.map((b) => b.station + b.kind)).size).toBe(r.broken.filter((b, i) => r.broken.findIndex((q) => q.kind === b.kind && q.station === b.station) === i).length); }
    expect(kinds.size).toBeGreaterThanOrEqual(5);
  });
  it('goes down in a pod, and the diver hears about the scope', () => {
    for (const rifle of rifles) {
      const g = new Game('standard', 3); g.practice(rifle); expect(g.zero?.rifle).toBe(rifle); const bot = new Zeroer(g.zero!), events: string[] = []; g.onEvent = (e) => events.push(e); while (g.zero) { bot.step(); g.advance(1 / 60); }
      expect(g.lastZero!.dialed).toBe(DISTANCES); expect(events).toEqual(expect.arrayContaining(['amr-fire', 'rifle-away', 'run-done']));
    }
    let g!: Game; for (let seed = 0; ; seed++) { g = new Game('standard', seed); if (g.active.stratagemId === 'apex') break; }
    send(g, 'apex'); const bot = new Zeroer(g.zero!); while (g.zero) { bot.step(); g.advance(1 / 60); } expect(g.drops.at(-1)!.scope!.dialed).toBe(DISTANCES);
  });
  it('says how it went', () => {
    const r = { rifle: 'apex' as const, diver: 'Almo', dialed: 3, distances: 3, shots: 6, broken: 0, score: 1 };
    expect(tallyOf(r)).toMatchObject({ title: 'Scope dialed in', bad: false }); expect(tallyOf({ ...r, dialed: 0 }).bad).toBe(true); expect(tallyOf({ ...r, dialed: 2, broken: 2 })).toMatchObject({ title: 'Dialed in at 100 meters', bad: false });
    expect(sighted({ ...r, dialed: 0 })).toBe('with a crooked scope'); expect(sighted(r)).toBe('dialed in at 200 meters'); expect(zeroed({ ...r, shots: 1, broken: 1 })).toEqual(['3 of 3 distances', ', 1 round, 1 broken']);
  });
});
