import { FLOOR, type StinkRun } from '../src/game/stink';

/** Holds the hose like a person: sees a sac swell a moment late, follows at a hand's speed, and ducks when he gets angry. */
export class Nose {
  constructor(readonly run: StinkRun, /** Seconds until it notices, meters a second, and how far off it holds the hood. */ readonly late = 0.3, readonly speed = 5, readonly off = 0.15) {}
  private turnAt = 0;
  /** Call it before every tick. */
  step(): void {
    const { run } = this, t = run.time;
    if (run.lidOn) { if (t > this.turnAt) { run.twist(); this.turnAt = t + 0.22; } return; }
    if (run.brim && t > run.brimAt! + this.late + 0.25) run.swap();
    if (!run.free) return;
    const { ram } = run, angry = ram && ram.hit === null && t > ram.warnsAt + this.late + 0.1;
    const p = run.live.find((q) => t > q.swellsAt + this.late), to = angry ? { x: run.hood.x, y: FLOOR - 0.5 } : p ? run.place(p.sac) : null;
    if (!to) return;
    const x = to.x + this.off * Math.sin(t * 2.3) - run.hood.x, y = to.y + this.off * Math.cos(t * 1.7) - run.hood.y, d = Math.hypot(x, y), k = Math.min(1, this.speed / 60 / Math.max(d, 1e-6));
    run.moveTo({ x: run.hood.x + x * Math.max(k, 0.1) * 1.4, y: run.hood.y + y * Math.max(k, 0.1) * 1.4 });
  }
}
