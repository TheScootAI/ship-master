import { NOZZLE, PIVOT, type CigarRun } from '../src/game/cigar';

/** Keeps the tip of the flame on the end of the cigar, `slow` seconds late. `heeds` is whether he pulls it back when the general draws. */
export class Lighter {
  private seen: { x: number; y: number; pull: number }[] = [];
  constructor(private run: CigarRun, private slow = 0.16, private heeds = true) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { x, y } = run.end; this.seen.push({ x, y, pull: Math.max(run.pull, +(run.gasp > 0.75)) });
    if (!run.open) { run.hold(false); return; }
    const p = this.seen[Math.max(0, this.seen.length - 1 - Math.round(this.slow * 60))], dx = p.x - PIVOT.x, dy = p.y - PIVOT.y, far = Math.hypot(dx, dy), k = this.heeds ? p.pull : 0;
    const want = (far - NOZZLE - 0.1 * k) / (1 + 0.3 * k) - 0.01, l = (NOZZLE + want) / far;
    run.aim(PIVOT.x + dx * l, PIVOT.y + dy * l); run.hold(true);
  }
}
