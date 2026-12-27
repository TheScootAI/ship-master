import type { PedalRun } from '../src/game/pedal';

/** Pedals like a person: a steady pace somewhere in the green, a little uneven, and a beat late to notice that the gear has changed. */
export class Rider {
  private wait = 0;
  private foot: 0 | 1 = 0;
  private n = 0;
  constructor(readonly run: PedalRun, /** Where in the green, 0 to 1. Above it is in the red. */ readonly aim = 0.55, readonly uneven = 0.12) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this;
    if (!run.open || run.stunned) { this.wait = 0.1; return; }
    if ((this.wait -= 1 / 60) > 0) return;
    const [low, high] = run.green, pace = low + (high - low) * this.aim;
    run.push(this.foot);
    this.foot = this.foot ? 0 : 1;
    this.wait += (1 / pace) * (1 + this.uneven * Math.sin(this.n++ * 2.4));
  }
}
