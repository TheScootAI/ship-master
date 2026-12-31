import { BRIM, type PumpRun } from '../src/game/pump';

/** Fills both tanks with one plan: hold the one with more room, let go `spare` under the brim, and go to the other one. `slow` is how long it takes to notice. */
export class Pumper {
  private since = -1; private rest = 0;
  constructor(private run: PumpRun, private spare = 0.15, private slow = 0.2) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t } = run, room = (i: number) => (run.shut(i) || run.tanks[i].fuel >= 1 ? -1 : BRIM - run.top(i) - (run.gurgling(i) ? run.rules.burp : 0));
    if (!run.open) return run.hold(false);
    if (run.pressed) {
      if (!run.tripped && room(run.side) > this.spare) { this.since = -1; return; }
      if (this.since < 0) this.since = t;
      if (t < this.since + this.slow) return;
      run.hold(false); this.rest = t + this.slow; this.since = -1; return;
    }
    if (t < this.rest) return;
    const i = room(0) >= room(1) ? 0 : 1;
    if (room(i) > this.spare + 0.1 || (room(i) > 0 && run.tanks[i].foam < 0.03 && !run.gurgling(i))) { run.aim(i); run.hold(true); }
  }
}
