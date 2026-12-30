import { mirrored, SHEET_UP, type CatchRun } from '../src/game/catch';

/** Two people with a sheet and one plan: stand where the next shell comes down. `off` is how far they are wrong, in meters, and `slow` how many seconds they take to see it. */
export class Catcher {
  constructor(private run: CatchRun, private off = 0.25, private slow = 0.25) {}
  /** Somebody who sees that they run the wrong way points the other way. */
  private go(x: number): void { this.run.aim(this.run.muddled ? mirrored(x) : x); }
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t } = run, all = run.flying.filter((q) => !q.missed && q.leg.goal === 'sheet' && t > (q.bounces ? q.leg.at : q.seenAt) + this.slow).sort((a, b) => a.leg.lands - b.leg.lands), next = all.find((q) => q.kind !== 'junk');
    if (next) { this.go(next.leg.to + this.off * Math.sin(next.id * 2.3 + next.bounces * 1.7)); }
    // Out of the way of what does not belong in there.
    const junk = all.find((q) => q.kind === 'junk' && Math.abs(q.leg.to - run.target) < 0.95 && run.where(q).y < SHEET_UP + 3);
    if (junk && (!next || next.leg.lands > junk.leg.lands + 0.3)) this.go(junk.leg.to + (junk.leg.to > -0.6 ? -1.1 : 1.1));
  }
}
