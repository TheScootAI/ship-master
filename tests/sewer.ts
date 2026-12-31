import type { SewRun } from '../src/game/sew';

/** Sews with one plan: hold, move the cloth along with the line that comes, and correct when the needle is off it. `skill` is how much of the line's way it follows by eye, `slow` is how late it sees that the needle is off, in seconds, `shaky` how far off it aims at most, in meters, and `sees` how far ahead of the needle it takes a pin out. */
export class Sewer {
  private seen: number[] = [];
  constructor(private run: SewRun, private slow = 0.18, private shaky = 0.007, private sees = 0.22, private skill = 0.9) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, pin = run.nextPin;
    run.hold(run.phase !== 'done');
    if (pin && pin.at - run.s < this.sees) run.pull(pin);
    if (run.phase === 'sew') run.slide(-this.skill * (run.way(run.s + run.v / 60) - run.way(run.s)));
    if (run.ready) run.salute();
    this.seen.push(run.phase === 'sew' ? run.off : 0); if (this.seen.length <= this.slow * 60) return;
    const off = this.seen.shift()! - this.shaky * Math.sin(run.time * 2.3 + run.seed);
    run.slide(-off * 0.07);
  }
}
