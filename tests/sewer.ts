import type { SewRun } from '../src/game/sew';

/** Sews with one plan: hold, look at the line a bit ahead and turn the cloth until it heads there. `slow` is how late it sees that, in seconds, `shaky` how far off it aims at most, in radians, `sees` how far ahead of the needle it takes a pin out, and `skill` how much of a turn it makes at once. */
export class Sewer {
  private seen: number[] = [];
  private way = 0;
  constructor(private run: SewRun, private slow = 0.1, private shaky = 0.05, private sees = 0.22, private skill = 0.16) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, pin = run.nextPin;
    run.hold(run.phase !== 'done');
    if (pin && pin.at - run.s < this.sees) run.pull(pin);
    if (run.ready) run.salute();
    let aim = run.phase === 'sew' ? run.aim() : 0; if (Math.abs(aim) > 2.4 && aim * this.way < 0) aim += this.way * 2 * Math.PI; if (aim) this.way = Math.sign(aim); // halfway round it goes on the way it was turning
    this.seen.push(aim); if (this.seen.length <= this.slow * 60) return;
    const turn = (this.seen.shift()! + this.shaky * Math.sin(run.time * 2.3 + run.seed)) * this.skill; run.slide(Math.max(-0.11, Math.min(0.11, turn))); // no thumb is faster
  }
}
