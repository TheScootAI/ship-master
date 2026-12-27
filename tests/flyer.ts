import { DOGS } from '../src/game/config';
import { room } from '../src/game/decks';
import { BLADE, type RaceRun } from '../src/game/race';

/**
 * Flies a race like somebody with one thumb: looks a moment ahead, goes for the next point of the best line, and leaves it for a
 * cardboard bot when there is time. `slow` is how late it reacts (seconds) and `off` how far beside it steers (meters).
 */
export class Flyer {
  private seen: { x: number; y: number }[] = [];
  constructor(readonly run: RaceRun, readonly slow = 0.12, readonly off = 0.12, readonly hunts = true) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this;
    if (!run.flying) return;
    const ahead = run.line.find((p) => p.s > run.s + 0.3) ?? run.line[run.line.length - 1], hazard = run.hazards.find((h) => h.s === ahead.s), behind = run.hazards.find((h) => h.s < run.s && h.s > run.s - 1);
    let to = { x: ahead.x, y: ahead.y };
    if (behind && behind.kind !== 'fan') to = { x: behind.x, y: behind.y }; // all the way past it first
    else if (hazard?.kind === 'fan') { // to the side that the blade will have left free
      const a = run.bladeAt(hazard, run.time + (hazard.s - run.s) / run.speed), r = room(hazard.s), sides = [1, -1].map((q) => ({ x: Math.max(-r.x, Math.min(r.x, q * -Math.sin(a) * 0.95)), y: Math.max(r.low, Math.min(r.high, BLADE.middle + q * Math.cos(a) * 0.95)) }));
      const free = (p: { x: number; y: number }) => Math.abs(p.x * Math.sin(a) - (p.y - BLADE.middle) * Math.cos(a)), near = (p: { x: number; y: number }) => Math.hypot(p.x - run.x, p.y - run.y);
      to = sides.sort((p, q) => near(p) - free(p) * 2 - near(q) + free(q) * 2)[0];
    } else if (this.hunts && ahead.s - run.s > 3.5) {
      const { reach, wide } = DOGS[run.dog], bot = run.dummies.find((d) => d.flatAt === null && d.s > run.s + 1.5 && d.s < run.s + reach);
      if (bot && ahead.s > bot.s && Math.abs(bot.x - run.x) > wide * 0.7) to = { x: bot.x - Math.sign(bot.x - run.x) * wide * 0.6, y: to.y };
    }
    const wob = { x: Math.sin(run.time * 2.1 + run.seed) * this.off, y: Math.cos(run.time * 1.7 + run.seed) * this.off };
    this.seen.push({ x: to.x + wob.x, y: to.y + wob.y });
    if (this.seen.length > this.slow * 60) { const p = this.seen.shift()!; run.steer(p.x, p.y); }
  }
}
