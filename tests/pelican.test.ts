import { describe, expect, it } from 'vitest';
import { FrvRun, HOVER, MechRun, type PelicanRun } from '../src/game/pelican';
import type { RunEvent } from '../src/game/skirmish';
import { deliver } from './pilot';

const LEVELS = ['recruit', 'standard', 'veteran'] as const, BOTH = [MechRun, FrvRun];
function play(run: PelicanRun, hand: (r: PelicanRun) => void = () => {}): RunEvent[] {
  const all: RunEvent[] = [];
  for (let i = 0; !run.over; i++) { if (i > 60 * 90) throw new Error('never ended'); hand(run); all.push(...run.step()); }
  return all;
}
/** Plays on until something is true. */
function until(run: PelicanRun, done: (r: PelicanRun) => boolean, hand: (r: PelicanRun) => void = deliver): void {
  for (let i = 0; !done(run); i++) { if (i > 60 * 60) throw new Error('never happened'); hand(run); run.step(); }
}

describe('the Pelican delivery', () => {
  it.each(LEVELS)('%s: a decent pilot gets both there, and doing nothing smashes them', (level) => {
    for (const Run of BOTH) {
      let score = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const run = new Run(level, seed, 'Almo'), events = play(run, deliver), { delivery } = run.result;
        for (const e of ['hovering', 'winch-on', 'cargo-down', 'cargo-free', 'aboard', 'minigun', 'cannon', 'verdict'] as const) expect(events, `seed ${seed}`).toContain(e);
        expect(delivery).toMatchObject({ smashed: false, cut: false, vehicle: run.kind });
        score += run.result.score / 12;
      }
      expect(score).toBeGreaterThan(0.6);
      const idle = new Run(level, 1, 'Almo'), events = play(idle);
      expect(events).toContain('cargo-crash');
      expect(idle.result.delivery!.smashed).toBe(true);
      expect(idle.result.score).toBeLessThan(0.1);
    }
  });
  it('the winch only runs over the light, and holds still when the button is let go', () => {
    const run = new MechRun('standard', 5, 'Almo');
    until(run, (r) => r.hovering, (r) => { r.lowering = true; });
    expect(run.cable).toBeLessThan(0.5); // held all the way in, and nothing came out
    until(run, (r) => r.cable > 4, (r) => deliver(r, false));
    const at = run.cable;
    for (let i = 0; i < 60; i++) { deliver(run, false); run.lowering = false; run.step(); }
    expect(run.cable).toBe(at);
    run.release();
    expect(run.releasedAt).toBeNull(); // nobody drops five tons from up here
  });
  it('lets go only once it stands, close to where the Pelican hangs', () => {
    const run = new FrvRun('recruit', 3, 'Almo');
    until(run, (r) => r.grounded, (r) => { deliver(r, false); });
    expect(run.cargo.low).toBe(0);
    expect(run.cable).toBeCloseTo(HOVER - run.tall, 0);
    run.release();
    expect(run.releasedAt).toBe(run.time);
    const { off } = run;
    play(run);
    expect(run.off).toBe(off); // where it was set down counts, not where it drove
    expect(run.divers.filter((d) => d.aboard).map((d) => d.name)).toEqual(['Almo']);
  });
  it('comes up again when you wander off with the cargo still hooked', () => {
    const run = new MechRun('recruit', 3, 'Almo'), seen: RunEvent[] = [];
    until(run, (r) => r.grounded, (r) => deliver(r, false));
    for (let i = 0; i < 240 && run.grounded; i++) { run.helm = { x: 1, y: 0 }; run.lowering = false; seen.push(...run.step()); }
    expect(seen).toContain('cargo-up');
    expect(run.grounded).toBe(false);
  });
  it('the cannon hits what it is pointed at, and nothing behind', () => {
    const run = new MechRun('standard', 7, 'Almo');
    until(run, (r) => r.hovering, (r) => { r.target = null; });
    const prey = run.bots.filter((b) => b.kind === 'trooper').sort((a, b) => b.y - a.y)[0];
    for (let i = 0; i < 90 && prey.diedAt === null; i++) { run.target = prey; run.trigger = true; run.step(); }
    expect(prey.diedAt).not.toBeNull();
    expect(run.inReach({ x: run.craft.x, y: run.craft.y + 10 })).toBe(false);
  });
  it('shot to pieces, it drops what it carries', () => {
    const run = new FrvRun('veteran', 2, 'Almo');
    until(run, (r) => r.hovering);
    run.hull = 0.001;
    const events = play(run, (r) => { r.trigger = false; });
    expect(events).toContain('cargo-cut');
    expect(run.result.delivery).toMatchObject({ shotDown: true, smashed: true });
  });
  it('the same seed always gives the same run', () => {
    const [a, b] = [1, 2].map(() => { const r = new MechRun('standard', 11, 'Firo-Agent'); play(r, deliver); return JSON.stringify([r.result, r.fired.length, r.craft]); });
    expect(a).toBe(b);
  });
});
