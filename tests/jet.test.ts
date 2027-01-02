import { describe, expect, it } from 'vitest';
import { JET } from '../src/game/config';
import { JetRun, type JetEvent } from '../src/game/jet';
import { TestPilot } from './testpilot';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
function play(run: JetRun, careful = true, most = 99): JetEvent[] { const bot = new TestPilot(run, careful), seen: JetEvent[] = []; while (!run.over && run.time < most) { bot.step(); seen.push(...run.step()); } return seen; }

describe('the jet pack that only jumps', () => {
  it.each(LEVELS)('%s: every course can be done, in good time', (level) => {
    for (let seed = 0; seed < 60; seed++) {
      const run = new JetRun(level, seed, 'Almo'), seen = play(run), { seconds } = JET[level];
      expect(run.home, `seed ${seed}`).toBe(true); expect(run.bumps + run.falls, `seed ${seed}`).toBeLessThan(3);
      if (run.timed) expect(run.doneAt, `seed ${seed}`).toBeLessThan(seconds * 0.85);
      expect(run.result.score).toBeGreaterThan(0.75);
      for (const e of ['jet-go', 'jet-lost', 'jet-dead', 'jet-done', 'jet-strike', 'jet-write', 'jet-boxed', 'jet-away', 'jet-told'] as const) expect(seen.filter((x) => x === e)).toHaveLength(1);
    }
  });
  it('waits on the ground until somebody holds', () => { const run = new JetRun('recruit', 1, ''); for (let i = 0; i < 600; i++) run.step(); expect(run.x).toBe(0); });
  it('burns as long as you like, then for a moment, and then only from the ground', () => {
    const run = new JetRun('standard', 3, ''), bot = new TestPilot(run);
    while ((run.stage < 2 || !run.grounded) && run.time < 99) { bot.step(); run.step(); if (run.stage === 0) expect(run.charge).toBe(1); }
    while (run.grounded && run.time < 99) { bot.step(); run.step(); }
    run.hold(false); for (let i = 0; i < 8; i++) run.step();
    expect(run.burning).toBe(false); run.hold(true); for (let i = 0; i < 8; i++) run.step(); expect(run.burning).toBe(false);
  });
  it('lands where the ring says', () => {
    const run = new JetRun('veteran', 5, ''), bot = new TestPilot(run); let said: { x: number } | null = null, checked = 0;
    while (!run.home && run.time < 100) { const was = run.burning; bot.step(); run.step(); if (run.stage === 2 && run.hops && was && !run.burning && !run.grounded) said = run.landing(); if (said && run.grounded && !run.home) { expect(Math.abs(run.x - said.x)).toBeLessThan(0.3); said = null; checked++; } }
    expect(checked).toBeGreaterThan(4);
  });
  it('puts whoever falls in the paint back where they were', () => {
    const run = new JetRun('standard', 2, ''), bot = new TestPilot(run);
    while (run.on < 1 && run.time < 99) { bot.step(); run.step(); }
    const on = run.on; run.hold(false); while (run.charge < 1 && run.time < 99) run.step(); run.hold(true); for (let i = 0; i < 4; i++) run.step(); run.hold(false);
    const seen: JetEvent[] = []; for (let i = 0; i < 300; i++) seen.push(...run.step());
    if (run.falls) { expect(seen).toContain('jet-splash'); expect(seen).toContain('jet-out'); expect(run.on).toBe(on); } else expect(run.on).toBeGreaterThanOrEqual(on);
  });
  it('sends the pack without them when the time is up', () => {
    const run = new JetRun('standard', 4, ''), seen = play(run, true, 0); expect(seen).toEqual([]);
    while (!run.over && run.time < 99) seen.push(...run.step());
    expect(seen).toContain('jet-late'); expect(seen).toContain('jet-away'); expect(run.result.home).toBe(false); expect(run.result.score).toBeLessThan(0.1);
  });
  it('is worth less when somebody does not look', () => {
    const scores = Array.from({ length: 10 }, (_, seed) => { const run = new JetRun('standard', seed, ''); play(run, false); return run.result.score; });
    for (const s of scores) expect(s).toBeLessThan(0.8); // the luckiest of them
    expect(scores.reduce((a, b) => a + b) / 10).toBeLessThan(0.55);
  });
  it('lets nobody get stuck: what is hit twice gives way', () => {
    const run = new JetRun('recruit', 1, ''), seen: JetEvent[] = []; run.hold(true);
    while (run.stage < 1 && run.time < 99) seen.push(...run.step()); // flat against the roof all the way
    expect(seen).toContain('jet-crash'); expect(run.stage).toBe(1); expect(Math.max(...run.gates.map((g) => g.hits))).toBe(2);
  });
});
