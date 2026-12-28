import type { StackRun } from '../src/game/stack';

/** Lays bricks: lets go when the crane is over the wall, give or take `off` meters. */
export class Mason {
  private was = 0;
  constructor(private run: StackRun, private off = 0.05, private wait = 0) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { under } = run, middle = (under.from + under.to) / 2, aim = middle + this.off * Math.sin(run.courses.length * 2.4 + run.misses);
    if (run.loaded && run.time > run.readyAt + this.wait && (this.was - aim) * (run.x - aim) <= 0) run.drop();
    this.was = run.x;
  }
}
