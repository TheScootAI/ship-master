import { DROP, NOZZLE, RING, THINGS, type FluidRun } from '../src/game/fluid';
import type { Point } from '../src/game/parts';

/** Carries dark fluid like a person: sets off gently, goes around what floats about, and stops when it gets angry or when something is about to shake it. */
export class Carrier {
  private v: Point = { x: 0, y: 0 };
  private rests = false;
  constructor(readonly run: FluidRun, /** Meters a second, how hard it brakes and sets off, how angry the drop may get before it stops, and seconds until it notices a warning. */ readonly speed = 1.15, readonly grip = 4, readonly nerve = 0.55, readonly late = 0.35) {}
  /** Call it before every tick. */
  step(): void {
    const { run, v } = this, { hand, drop, time: t } = run;
    if (!run.open) return;
    const to = drop ? RING : NOZZLE, dx = to.x - hand.x, dy = to.y - hand.y, d = Math.hypot(dx, dy), top = drop ? this.speed : 2.6, grip = drop ? this.grip : 14;
    let x = 0, y = 0;
    if (run.anger > this.nerve) this.rests = true; else if (run.anger < this.nerve * 0.45) this.rests = false;
    const { shock } = run, still = drop && ((shock && t > shock.warnsAt + this.late && t < shock.hitsAt + 0.35) || this.rests);
    if (!still && d > 0.02) {
      const pace = Math.min(top, Math.sqrt(2 * grip * 0.6 * Math.max(0, d - 0.03)));
      x = (dx / d) * pace; y = (dy / d) * pace;
      if (drop) for (const q of run.things) { // around it, on the side that is nearer
        if (q.goneAt !== null) continue;
        const ax = q.x - hand.x, ay = q.y - hand.y, ahead = (ax * dx + ay * dy) / d, side = (ax * -dy + ay * dx) / d, room = THINGS[q.kind] + DROP + 0.14;
        if (ahead < -0.1 || ahead > 0.6 || Math.abs(side) > room) continue;
        const push = pace * (1.25 - Math.abs(side) / room) * (side > 0 ? -1 : 1) * 1.1;
        x += (-dy / d) * push; y += (dx / d) * push;
        if (ahead < 0.3) { x -= (dx / d) * pace * 0.35; y -= (dy / d) * pace * 0.35; }
      }
    }
    const change = Math.hypot(x - v.x, y - v.y), k = Math.min(1, (grip / 60) / Math.max(change, 1e-6));
    v.x += (x - v.x) * k; v.y += (y - v.y) * k;
    run.drag(v.x / 60, v.y / 60);
  }
}
