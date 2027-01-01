import { near, type DodgeRun } from '../src/game/dodge';

/** Ducks when the barrel is less than `early` seconds away, and is up again as soon as it is past. */
export class Dodger {
  constructor(private run: DodgeRun, private early = 0.3) {}
  /** Call it before every tick. */
  step(): void { const { run } = this; run.hold(run.inside && (run.above || run.eta < this.early || (Math.abs(run.speed) < 0.3 && Math.abs(near(run.angle)) < 0.5))); }
}
