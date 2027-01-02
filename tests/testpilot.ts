import { type JetRun } from '../src/game/jet';

/** Flies a jet pack for as long as it is one, and then hops. `careful` off holds and lets go without looking. */
export class TestPilot {
  constructor(private run: JetRun, private careful = true) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this; if (!run.open) return;
    if (!this.careful) { run.hold(Math.sin(run.time * 3.1) > 0.1); return; }
    if (run.stage < 2) {
      const next = run.gates.find((g) => g.x > run.x - 0.9), want = (next ? (next.low + next.high) / 2 : 3.4) - run.tall / 2;
      run.hold(run.y + run.vy * 0.22 < want); return;
    }
    if (run.grounded) { run.hold(!run.held && run.charge >= 1 && run.x >= run.paint[0] - 0.75 || (run.held && run.time - run.hopAt < 0.05)); return; }
    if (!run.burning) { run.hold(false); return; }
    const to = run.perches[run.on + 1], down = run.landing(), top = run.y + run.vy ** 2 / 18;
    run.hold(to ? !(down.on === run.on + 1 ? down.x >= run.at(to, down.t) - 0.3 : top > to.top + 0.1 && down.x > run.at(to, down.t) + 0.2) : down.x < run.paint[1] + 0.9);
  }
}
