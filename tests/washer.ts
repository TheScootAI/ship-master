import { ARMS, CELL, COLS, GLASS, PAD, SPOT, type WashRun } from '../src/game/wash';
import type { Point } from '../src/game/parts';

/** Washes the way a person does: pane after pane in stripes, down for fuel in time, and back to what is left. `slow` is how fast the thumb goes, in meters a second, and `brave` how empty the tank may get. */
export class Washer {
  private at: Point = { x: 0, y: 1.5 }; private goal: Point | null = null; private tanking = false; private wait = 0;
  constructor(private run: WashRun, private speed = 3.4, private brave = 0.3) {}
  /** Call it before every tick. */
  step(): void {
    const { run, at } = this;
    if (run.wanted) return this.go({ x: SPOT.x, y: 1.5 });
    if (run.doneAt < Infinity || run.satAt !== null || run.fellAt !== null) return run.aim(null);
    if (run.flying && run.fuel < this.brave) this.tanking = true;
    if (this.tanking && run.fuel >= 1) this.tanking = false;
    if (this.tanking) {
      const low = this.next(true); if (low) this.go(low); else { run.aim(null); at.x = run.pad.x; at.y = run.pad.y; } // there may be something to do down there
      return;
    }
    if (this.wait-- > 0 && this.goal) return this.go(this.goal);
    this.goal = this.next(false); this.wait = 4; if (this.goal) this.go(this.goal);
  }
  private go(to: Point): void { const { at } = this, dx = to.x - at.x, dy = to.y - at.y, d = Math.hypot(dx, dy), k = Math.min(1, this.speed / 60 / Math.max(d, 1e-6)); at.x += dx * k; at.y += dy * k; this.run.aim(at); }
  /** The nearest thing that is still dirty, rather at the same height. */
  private next(low: boolean): Point | null {
    const { run, at } = this; let best: Point | null = null, cost = Infinity;
    for (let i = 0; i < run.dirt.length; i += 2) {
      if (run.dirt[i] + run.prints[i] < 0.12) continue;
      const x = ((i % COLS) + 0.5) * CELL - GLASS.half, y = (Math.floor(i / COLS) + 0.5) * CELL + GLASS.low;
      if (low && y > ARMS + PAD * 0.7) break;
      const c = Math.abs(x - at.x) + Math.abs(y - at.y) * 1.7; if (c < cost) { cost = c; best = { x, y }; }
    }
    return best && low ? { x: best.x, y: Math.min(ARMS, best.y) } : best;
  }
}
