import type { SeekRun, Target } from '../src/game/seek';

/** Teaches a launcher with one plan: circle over the group, then tap one bot after another. `pause` is how long it looks before each tap, and `wrong` is how many friends it takes for bots. */
export class Seeker {
  private wait = 0; private missed = 0;
  constructor(private run: SeekRun, private pause = 0.32, private wrong = 0) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t, here: g } = run;
    if (!run.open || !g) return void (this.wait = t + this.pause);
    const mid = run.around(g), { ring } = run, dx = mid.az - ring.az, dy = mid.el - ring.el, far = Math.hypot(dx, dy), most = 0.55 / 60, k = Math.min(1, most / Math.max(1e-9, far));
    if (far > 0.004) run.drag(dx * k, dy * k); // a thumb that is not very fast
    if (t < this.wait) return;
    const free = (q: Target) => q.taggedAt === null && q.hitAt === Infinity && run.inside(q), friend = this.missed < this.wrong ? g.targets.find((q) => q.friend && free(q)) : undefined, q = friend ?? g.targets.find((o) => !o.friend && free(o));
    if (!q) return;
    if (friend) this.missed++;
    const s = run.spot(q); run.tap(s.az, s.el, 0.01); this.wait = t + this.pause;
  }
}
