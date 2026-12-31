import { describe, expect, it } from 'vitest';
import { EXTRACT_CLOCK, OIL } from '../src/game/config';
import { Game } from '../src/game/game';
import { OilRun, SAMPLES, TANKS } from '../src/game/oil';
import { CAST, LINES } from '../src/ui/lines';
import { pickUp, pump } from './drive';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const until = (run: OilRun, done: () => boolean, each: () => void = () => {}) => { const seen: string[] = []; for (let i = 0; i < 60 * 120 && !done(); i++) { each(); seen.push(...run.step()); } return seen; };

describe('Frank gets the oil first', () => {
  it.each(LEVELS)('%s: somebody who has understood the pump gets all of it, in time', (level) => {
    let left = 0, dry = 0, clean = 0, took = 0, score = 0;
    for (let seed = 0; seed < 200; seed++) {
      const run = new OilRun(level, seed, 'Almo');
      until(run, () => run.over, () => pump(run));
      expect(run.over).toBe(true);
      const r = run.result;
      dry += +(run.tank === TANKS); clean += +(!r.oil!.bursts); left += (run.timed ? r.left : EXTRACT_CLOCK - r.waited) / 200; took += run.time / 200; score += r.score / 200;
    }
    expect(dry).toBe(200);
    expect(clean).toBeGreaterThan(190);
    expect(took).toBeLessThan(62);
    expect(left).toBeGreaterThan(level === 'recruit' ? -30 : 30); // room for a burst or two
    expect(score).toBeGreaterThan(0.8);
  });
  it.each(LEVELS)('%s: slow hands still get it done', (level) => {
    let dry = 0;
    for (let seed = 0; seed < 100; seed++) { const run = new OilRun(level, seed, 'Almo'); until(run, () => run.over, () => pump(run, 0.5)); dry += +(run.tank === TANKS); }
    expect(dry).toBeGreaterThan(level === 'veteran' ? 70 : 95);
  });
  it('a thumb that never lets go bursts the hose, again and again', () => {
    const run = new OilRun('standard', 3, 'Almo'), seen = until(run, () => run.over, () => { if (!run.story) run.hold(true); if (run.pressure > 0.96 && !run.learned) run.hold(false); });
    expect(seen).toContain('hose-burst'); expect(run.bursts).toBeGreaterThan(3);
    expect(run.result.oil!.got).toBeLessThan(0.95);
    expect(run.result.score).toBeLessThan(0.6);
  });
  it('nothing starts before somebody pumps: not the clock either', () => {
    for (const level of LEVELS) { const run = new OilRun(level, 3, 'Almo'); until(run, () => run.time > 100); expect(run.phase).toBe('fly'); expect(run.got).toBe(0); expect(run.clock).toBe(level === 'recruit' ? Infinity : EXTRACT_CLOCK); }
  });
  it('who pumps once and then leaves runs out of time, and on Recruit nothing ends it', () => {
    const go = (level: typeof LEVELS[number]) => { const run = new OilRun(level, 3, 'Almo'); until(run, () => !run.story); run.hold(true); run.step(); run.hold(false); return run; };
    const run = go('recruit'); until(run, () => run.time > 100); expect(run.phase).toBe('fly');
    const timed = go('standard'), seen = until(timed, () => timed.over);
    expect(seen).toContain('time-up'); expect(timed.worked).toBeGreaterThanOrEqual(OIL.standard.seconds); expect(timed.result.score).toBeLessThan(0.2);
  });
  it('the first time the hose holds until they let go', () => {
    const run = new OilRun('veteran', 3, 'Almo'); until(run, () => !run.story); run.hold(true);
    for (let i = 0; i < 60 * 6; i++) run.step();
    expect(run.bursts).toBe(0); expect(run.near).toBe(true); run.hold(false); expect(run.learned).toBe(true);
  });
  it('asks about the samples once, after the first tank, and then it is a rescue', () => {
    const run = new OilRun('recruit', 8, 'UncleBob'), seen = until(run, () => run.over, () => pump(run)), talk = seen.filter((e) => /^oil-|^list-done|^touchdown/.test(e));
    expect(talk).toEqual(['oil-far', 'oil-call', 'oil-answer', 'oil-ask', 'oil-count', 'oil-rescue', 'oil-knew', 'oil-hurry', 'list-done', 'touchdown']);
    expect(run.hurry).toBe(true); expect(run.result.oil!.samples).toBe(22);
  });
  it('a tap goes on to the next line, one at a time, and the pump and the clock wait for the talking', () => {
    const run = new OilRun('standard', 8, 'Almo'), lines: string[] = [];
    const listen = () => { while (run.story) { run.hold(true); run.hold(false); lines.push(...run.step().filter((e) => e.startsWith('oil-'))); } };
    listen(); expect(lines).toEqual(['oil-far', 'oil-call', 'oil-answer']); expect(run.time).toBeLessThan(1.3); expect(run.phase).toBe('fly');
    until(run, () => !!run.story, () => pump(run)); const { got, clock } = run;
    listen(); expect(lines.length).toBe(7); expect(run.got).toBe(got); expect(clock - run.clock).toBeLessThan(0.1); // the question itself came with the last tick at the pump
  });
  it('on the last tank the green wanders, but never off the gauge', () => {
    const run = new OilRun('veteran', 5, 'Almo'), at: number[] = []; until(run, () => run.phase === 'rush', () => { pump(run); if (run.tank === 2) at.push(run.green, run.red); });
    expect(Math.max(...at)).toBeLessThan(0.95); expect(Math.min(...at)).toBeGreaterThan(0.3); expect(new Set(at.map((v) => v.toFixed(2))).size).toBeGreaterThan(10);
  });
  it('is the same run for the same seed and hands', () => {
    const [a, b] = [0, 1].map(() => { const run = new OilRun('veteran', 77, 'Almo'); return until(run, () => run.over, () => pump(run)).join(); });
    expect(a).toBe(b);
  });
  it('everybody can say how many samples they have, and the number is the one on the screen', () => {
    const words: Record<number, RegExp> = { 14: /fourteen/i, 9: /nine/i, 22: /twenty-two/i, 17: /seventeen/i, 31: /thirty-one/i, 12: /twelve/i };
    for (const name of Object.keys(SAMPLES)) expect((LINES[CAST[name]] as Record<string, string[]>).samples[0], name).toMatch(words[SAMPLES[name]]);
  });
  it('comes after the code and the call, from the Codes screen, and pays half', () => {
    const g = new Game('standard', 5); g.practicePickup(true); pickUp(g);
    expect(g.frank).toBeInstanceOf(OilRun);
    for (let i = 0; i < 60 * 90 && g.frank; i++) { pump(g.frank as OilRun); g.advance(1 / 60); }
    expect(g.lastFlight?.oil?.got).toBeGreaterThan(0.95); expect(g.mission.flown).toBe(false);
  });
});
