import { around, BALL, METAL, OPENS, RINGS, type CoreRun } from '../src/game/core';

/** Carries the ball like a person: waits for a gap, follows the way around, and pushes the rod it leans at a moment late. */
export class Tongs {
  constructor(readonly run: CoreRun, /** Seconds it takes to see something, units a second, and how far off it holds the ball. */ readonly late = 0.42, readonly speed = 2.6, readonly off = 0.05) {}
  private leanFrom = -1;
  private going = false;
  /** Call it before every tick. */
  step(): void {
    const { run } = this, t = run.time;
    if (run.phase === 'rods') {
      if (!run.lean) { this.leanFrom = -1; return; }
      if (this.leanFrom < 0) this.leanFrom = t;
      if (t > this.leanFrom + this.late) { run.pushAt(run.leaning!); this.leanFrom = -1; }
      return;
    }
    if (!run.open || run.recoils) { this.going = false; return; }
    if (t < OPENS + 0.6) return;
    const { ball, zone } = run, r = Math.hypot(ball.x, ball.y), a = Math.atan2(ball.y, ball.x), wob = this.off * Math.sin(t * 2.7);
    if (zone === 3) return this.to(0, 0);
    const R = RINGS[zone], lane = zone ? (RINGS[zone - 1] + R) / 2 : 3.22, half = run.half(zone) - (METAL + BALL) / R;
    const takes = (r - R + 0.35) / this.speed, clear = (at: number) => run.gaps(zone, t + at).some((g) => Math.abs(around(a - g)) < half * 0.62), quiet = (at: number) => run.spark(zone, t + at).now !== 'on';
    if (!this.going && r < lane + 0.2 && clear(0) && [0, 0.5, 1].every((k) => quiet(takes * k))) this.going = true;
    if (this.going && !clear(0) && r > R + METAL + BALL + 0.05) this.going = false;
    if (this.going) { // in, and along with the gap
      const g = run.gaps(zone, t + 0.12).sort((p, q) => Math.abs(around(a - p)) - Math.abs(around(a - q)))[0], to = R - 0.4;
      return this.to(Math.cos(g) * to, Math.sin(g) * to);
    }
    if (!zone) return this.to(wob, -lane);
    // Along the way to the next gap, and never through the vane.
    const v = run.vane(zone), way = (g: number) => { let d = around(g - a); if (v !== null) { const o = around(v - a); if (o * d > 0 && Math.abs(o) < Math.abs(d)) d -= Math.sign(d) * Math.PI * 2; } return d; };
    const best = run.gaps(zone).map(way).sort((p, q) => Math.abs(p) - Math.abs(q))[0], near = v === null ? 9 : around(a - v);
    const step = Math.abs(near) < 0.5 ? Math.sign(near) * 0.35 : Math.max(-0.35, Math.min(0.35, best)), to = lane + wob;
    this.to(Math.cos(a + step) * to, Math.sin(a + step) * to);
  }
  private to(x: number, y: number): void {
    const dx = x - this.run.ball.x, dy = y - this.run.ball.y, d = Math.hypot(dx, dy), k = Math.min(1, this.speed / 60 / Math.max(d, 1e-6));
    this.run.drag(dx * k, dy * k);
  }
}
