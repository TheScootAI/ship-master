import { ACROSS, LOAD_OF, type CramRun } from '../src/game/cram';

/** Pours grenades with one plan: fill the first one that is open, and let go when what is in it and in the air is enough. `more` is how many it is wrong by at most, `slow` how long a live one lies there before it is tapped, and `off` how far beside the middle it pours. */
export class Crammer {
  private wait = 0; private topping = ''; private noticed = new Map<number, number>();
  constructor(private run: CramRun, private more = 2, private slow = 0.7, private off = 0.04) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t } = run;
    for (const b of run.liveOnes) { if (!this.noticed.has(b.id)) this.noticed.set(b.id, t); if (b.at !== 'air' && t > this.noticed.get(b.id)! + this.slow) run.tap(b.x + 0.05, b.y - 0.05); }
    const i = Array.from({ length: ACROSS }, (_, k) => k).find((k) => run.ready(k) && run.inside(k) < LOAD_OF);
    if (i === undefined || !run.open) return run.hold(false);
    run.aim(run.mouth(i).x + this.off * Math.sin(t * 3));
    const air = run.balls.filter((b) => b.at === 'air').length, wrong = Math.round(this.more * Math.sin(run.packed * 7.3 + run.seed + i));
    if (run.inside(i) + air >= LOAD_OF + (this.topping === `${run.rack}${i}` ? 0 : wrong)) { if (run.pressed) this.wait = t + 0.45; this.topping = `${run.rack}${i}`; run.hold(false); return; }
    run.hold(t > this.wait);
  }
}
