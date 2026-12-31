import { type FoldRun, type Way } from '../src/game/fold';

/** Somebody with one thumb: a swipe takes a while, and so does the time in between. `slow` is how long until they notice that a wing shakes, `far` how much of the screen a swipe goes over. */
export class Folder {
  private act: { what: Way | 'haul'; until: number } | null = null;
  private free = 0;
  constructor(private run: FoldRun, private slow = 0.35, private rate = 1, private far = 0.4) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, t = run.time, swipe = 0.17 / this.rate, rest = 0.14 / this.rate, { far } = this;
    if (!run.open) return;
    if (this.act) {
      const by = (far / swipe) / 60; if (this.act.what === 'haul') run.haul(by); else run.fold(this.act.what, by);
      if (t >= this.act.until) { this.act = null; this.free = t + rest; }
      return;
    }
    if (t < this.free) return;
    const shaking = ([0, 1] as Way[]).filter((i) => t > run.wings[i].shakesAt + this.slow), out = ([0, 1] as Way[]).filter((i) => run.wings[i].clicks < 4 && !run.wild(run.wings[i]));
    const what = shaking.length ? shaking[0] : out.length ? out.sort((a, b) => run.wings[b].clicks - run.wings[a].clicks)[0] : run.phase === 'belt' && run.shut ? 'haul' : null;
    if (what !== null) this.act = { what, until: t + swipe };
  }
}
