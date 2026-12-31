import type { SewRun } from '../src/game/sew';

/** Sews with one plan: hold, and slide the cloth back when the needle is off the line. `slow` is how late it sees that, in seconds, `shaky` how far off it aims at most, in meters, and `sees` how far ahead of the needle it takes a pin out. */
export class Sewer {
  private seen: number[] = [];
  constructor(private run: SewRun, private slow = 0.18, private shaky = 0.007, private sees = 0.22) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, pin = run.nextPin;
    run.hold(run.phase !== 'done');
    if (pin && pin.at - run.s < this.sees) run.pull(pin);
    this.seen.push(run.phase === 'sew' ? run.off : 0); if (this.seen.length <= this.slow * 60) return;
    const off = this.seen.shift()! - this.shaky * Math.sin(run.time * 2.3 + run.seed);
    run.slide(-off * 0.07);
  }
}
