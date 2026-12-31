import type { ZeroRun } from '../src/game/zero';

/** Zeroes a scope the way a person does: aim, fire, look, turn the wheels, aim again. `misread` is how many clicks it can be wrong about where the hole is, `slow` how long it thinks, and `shaky` how far off its aim may be when it fires. */
export class Zeroer {
  private at = 0; private seen: unknown = null; private goal: { x: number; y: number } | null = null;
  constructor(private run: ZeroRun, private misread = 1.6, private slow = 0.6, private shaky = 0.6) {}
  private wrong(k: number): number { const v = Math.sin(this.run.shots.length * 12.9 + this.run.seed * 78.2 + k * 3.1) * 43758.5; return (v - Math.floor(v)) * 2 - 1; }
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t, hole } = run;
    if (!run.open) { this.at = t + this.slow; return; }
    if (hole && hole !== this.seen) { // a second look is always sharper than the first
      const k = this.misread / Math.max(1, run.shots.filter((s) => s.station === run.station).length); this.seen = hole; this.at = t + this.slow;
      this.goal = { x: run.cross.x + hole.x - hole.cross.x + this.wrong(1) * k, y: run.cross.y + hole.y - hole.cross.y + this.wrong(2) * k };
    }
    if (t < this.at) return;
    if (!run.cocked) return run.crank(9 / 60); // about a turn and a half in a second
    if (this.goal) {
      const dx = this.goal.x - run.wheel.x, dy = this.goal.y - run.wheel.y, k = 8 / 60, step = (d: number) => Math.max(-k, Math.min(k, d));
      if (Math.abs(dx) > 0.1) return run.turn(step(dx), 0); // one wheel, and then the other
      if (Math.abs(dy) > 0.1) return run.turn(0, step(dy));
      run.settle(); this.goal = null; this.at = t + this.slow * 0.6; return;
    }
    const m = run.mark, far = Math.hypot(m.x, m.y), k = Math.min(1, (14 / 60) / Math.max(far, 0.01));
    if (far > this.shaky) { run.aim(-m.x * k, -m.y * k); this.steady = t + 0.25; } else if (run.ready && t > this.steady) { run.fire(); this.at = t + this.slow; }
  }
  private steady = 0;
}
