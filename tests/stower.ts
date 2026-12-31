import { OPENS, type StowRun } from '../src/game/stow';

/** Somebody at the cans. `pace` is how fast the finger goes, in half cans a second, `late` how long they take to see what is wanted, and `off` how many links beside the mark they cut. */
export class Stower {
  private seen = OPENS; private phase = ''; private up = 1; private n = 0; private to = 1; private at = -1;
  constructor(private run: StowRun, private pace = 5, private late = 0.3, private off = 0) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t } = run;
    if (!run.open) return;
    if (run.phase !== this.phase) { if (this.phase === 'twist' || run.phase !== 'twist') { this.to = run.way; this.at = run.x; } this.phase = run.phase; this.seen = t + (run.phase === 'fold' && run.layer ? 0.1 : this.late); this.n = 0; }
    if (run.phase === 'twist') { // still on the way sideways, and then up and down
      if (t < this.seen) return run.drag(run.way * this.pace / 60, 0);
      this.n++; if (this.n % 9 === 0) this.up = -this.up; return run.drag(0, this.up * this.pace / 50);
    }
    if (t < this.seen) return;
    if (run.phase === 'cut') return run.snip(run.mark + this.off);
    if (run.phase !== 'fold') return;
    run.drag(this.to * this.pace / 60, 0); this.at += this.to * this.pace / 60; // from side to side, whatever the belt does
    if (Math.abs(this.at) > 1.08 && this.at * this.to > 0) this.to = -this.to;
  }
}
