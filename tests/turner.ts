import type { ParryRun } from '../src/game/parry';

/** Turns him the way a person does: sees a light, needs a moment, and waits for the shot that is on to end. With `hasty` it turns at once. */
export class Turner {
  private seen = new Map<object, number>();
  constructor(private run: ParryRun, private slow = 0.25, private hasty = false) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, { time: t, hot } = run, now = hot.find((h) => h.firing), next = hot.find((h) => !h.firing);
    if (t > run.sheetAt + 1) return run.face(4);
    if (!next) return;
    const since = this.seen.get(next.volley) ?? t; this.seen.set(next.volley, since);
    if (t - since >= this.slow && (!now || this.hasty)) run.face(next.spot);
  }
}
