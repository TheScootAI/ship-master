import type { LatchRun } from '../src/game/latch';

/** Pulls the rails down one after the other. A careful one waits for the catch and follows it; the other one stops about where it ought to be and lets go. */
export class Puller {
  private y = 0; private stop = 0; private n = 0; private wait = 0.3;
  constructor(readonly run: LatchRun, readonly careful = true, /** Meters a second. */ readonly fast = 0.34) {}
  step(): void {
    const { run: r } = this, i = r.rails[0].locks <= r.rails[1].locks ? 0 : 1;
    if (!r.open) return;
    if ((this.wait -= 1 / 60) > 0) return;
    const mine = r.rails[0].thumb ? 0 : r.rails[1].thumb ? 1 : -1;
    if (mine < 0) { if (r.grab(i, 0)) { this.y = 0; this.n++; const a = r.rails[i], k = Math.sin(this.n * 7.3 + r.seed) * 0.045; this.stop = (r.step_ + k) * r.stiff(a); } return; }
    const a = r.rails[mine as 0 | 1], goal = this.careful ? (r.catchAt(a) - r.base(a)) * r.stiff(a) : this.stop, d = goal + this.y, go = Math.min(Math.abs(d), this.fast / 60);
    this.y -= Math.sign(d) * go; r.pull(mine, this.y);
    if (this.careful ? Math.abs(a.depth - r.catchAt(a)) < r.rules.room * 0.5 : Math.abs(d) < 0.001) { r.letGo(mine); this.wait = this.careful ? 0.5 : 0.35; }
  }
}
