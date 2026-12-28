import { airtime, REACH, TURN, type FlingRun, type Tank } from '../src/game/fling';

/** Aims a volunteer at a tank, at a person's pace, and a little ahead of one that drives. `off` is how many meters it is wrong. */
export class Flinger {
  private since = -1;
  private at: Tank | null = null;
  constructor(private run: FlingRun, private off = 0.4, private takes = 1.1) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t } = run;
    if (!run.loaded) { this.since = -1; return; }
    if (this.since < 0 || !this.at || this.at.downAt !== null) { this.at = run.standing.find((q) => !run.inAir.some((f) => Math.abs(f.z - q.z) < 2)) ?? null; this.since = t; }
    const { at } = this;
    if (at) {
      const soon = t + airtime(at.z) + 0.02, x = (at.speed ? at.home + at.swing * Math.sin(at.from + ((soon - at.upAt) * at.speed) / at.swing) : at.x) + this.off * Math.sin(run.flights.length * 2.1), d = Math.hypot(x, at.z), k = Math.min(1, (t - this.since) / this.takes), e = k * k * (3 - 2 * k);
      run.draw((e * (d - REACH[0])) / (REACH[1] - REACH[0]), (e * Math.atan2(x, at.z)) / TURN);
      if (k >= 1) { run.release(); this.since = -1; this.at = null; }
    }
  }
}
