import type { SpinRun } from '../src/game/spin';

const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Pushes a gun around: to the one that will be there first, the short way unless that makes too dizzy, and it takes a moment to see a new one. */
export class Pusher {
  private seen = new Map<number, number>();
  constructor(private run: SpinRun, private slow = 0.35, private care = true) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t } = run;
    for (const c of run.standing) if (!this.seen.has(c.id)) this.seen.set(c.id, t + this.slow);
    const c = run.standing.filter((q) => t >= this.seen.get(q.id)!).sort((a, b) => b.near - a.near)[0];
    if (c) {
      let off = near(c.angle - run.aim);
      if (this.care && Math.abs(off) > 0.3 && Math.abs(run.spun + off / (Math.PI * 2 * run.rules.dizzy)) > 0.93) off -= Math.sign(off) * Math.PI * 2; // the long way, and less dizzy
      const want = Math.max(-0.4, Math.min(0.4, off));
      run.push(want - run.lead);
      if (Math.abs(off) < 0.04) run.rest();
    } else run.rest();
  }
}
