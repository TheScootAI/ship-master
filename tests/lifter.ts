import type { CurlRun } from '../src/game/curl';

/** Lifts by itself: lets go and pushes `off` beside the middle of the green, and a bad one does it at the wrong end now and then. */
export class Lifter {
  private n = 0;
  constructor(private run: CurlRun, private good = true, private off = 0) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this; if (!run.open || run.dazed) return;
    const wild = !this.good && run.count % 3 === 1 && this.n < 6;
    if (run.held) { if (run.p >= (wild ? [9, 0.4][this.n % 2] : run.top.at + this.off)) { run.release(); this.n++; } if (wild && run.p > 0.97) this.n++; }
    else if (run.p === 0 || (this.good && run.p <= run.low.at + this.off) || (wild && this.n === 2)) run.press();
  }
}
