import { type BellRun } from '../src/game/bell';

/** Taps `every` so many seconds, swings when the needle is in the green, `off` beside the middle of it, and packs. */
export class Ringer {
  private next = 0;
  constructor(private run: BellRun, private every = 0.16, private off = 0.02) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t } = run;
    if (t < this.next) return;
    if (run.phase === 'charge') { run.tap(); this.next = t + this.every; }
    else if (run.phase === 'aim') { if (run.ready && Math.abs(run.needle - run.green.at - this.off) < 0.02) run.tap(); }
    else if (run.phase === 'fit') { if (t > run.since + 0.8) run.fit(); }
    else if (run.open && t > run.since + 1.6) { run.put(run.packed.indexOf(Infinity)); this.next = t + this.every * 1.6; }
  }
}
