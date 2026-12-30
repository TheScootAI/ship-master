import { MOUTH, OPENS, type FeedRun } from '../src/game/feed';

/** Somebody at the belt: takes the hole that is closest to the drum. `beat` is seconds between two taps, `slips` how often one lands on a grenade instead, and `sees` how far the belt has to bring a link before they notice it. */
export class Feeder {
  private ready = OPENS;
  private n = 0;
  constructor(private run: FeedRun, private beat = 0.27, private slips = 0, private sees = 1) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t } = run, i = run.next;
    if (t < this.ready || i < 0 || run.at(i) < this.sees || run.at(i) > MOUTH) return;
    const again = run.links[i].holds !== null; // another tap on the same spot is quicker than one somewhere else
    this.n++; this.ready = t + (again ? Math.min(this.beat, 0.17) : this.beat) * (0.8 + 0.4 * Math.abs(Math.sin(this.n * 2.3)));
    if (this.slips && this.n % Math.round(1 / this.slips) === 0) { const k = [...run.links.keys()].find((q) => run.links[q].holds === 'grenade' && run.at(q) > 1 && run.at(q) < MOUTH - 1 && t - run.links[q].at > 0.6); if (k !== undefined) run.tap(k); return; }
    run.tap(i);
  }
}
