import type { PrismRun } from '../src/game/prism';

/** Turns the crystals the way a person does who sees the way through: one after the other, a tap at a time. `slow` is how long it takes to see the next one, `lost` how many crystals it turns once too often. */
export class Aligner {
  private at = 0; private round = -1; private over = new Set<number>();
  constructor(private run: PrismRun, private slow = 0.55, private lost = 1) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t } = run;
    if (!run.open) { this.at = t + this.slow * 2; return; }
    if (run.round !== this.round) { this.round = run.round; this.over.clear(); this.at = t + this.slow * 3; }
    if (t < this.at || !run.still) return;
    for (const { crystal, turn } of run.layout.way) {
      const off = (((run.crystals[crystal].turn - turn) % 4) + 4) % 4;
      if (off || (this.over.size < this.lost && !this.over.has(crystal))) { if (!off) this.over.add(crystal); run.tap(crystal); this.at = t + (off > 1 ? 0.22 : this.slow); return; }
    }
  }
}
