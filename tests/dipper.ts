import { REAR, type SpearRun } from '../src/game/spear';
import type { Point } from '../src/game/parts';

/** Dips spears with one plan: in, wait until it is full, out, and into the case. `slow` is how long it takes to notice anything, in seconds, `minds` whether it pulls out when he feels something, and `fast` how many meters a second the finger goes. */
export class Dipper {
  private seen: { at: number; what: string } = { at: 0, what: '' };
  constructor(private run: SpearRun, private slow = 0.3, private minds = true, private fast = 5) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t } = run;
    if (!run.free) return;
    const turning = !!run.look && this.minds, what = run.gas >= 1 ? 'case' : turning ? 'away' : 'rear';
    if (what !== this.seen.what) this.seen = { at: t, what };
    if (t < this.seen.at + this.slow) return;
    const rear = run.rear(), to: Point = what === 'rear' ? rear : what === 'away' ? { x: REAR.x - 0.8, y: 1.6 } : run.tip.y > 1 && run.tip.x > -0.2 ? { x: -0.5, y: rear.y - 0.4 } : { x: 0, y: 0 };
    if (what === 'rear' && run.stuck) return;
    const dx = to.x - run.goal.x, dy = to.y - run.goal.y, far = Math.hypot(dx, dy), k = Math.min(1, this.fast / 60 / Math.max(far, 1e-6));
    run.drag(dx * k, dy * k);
  }
}
