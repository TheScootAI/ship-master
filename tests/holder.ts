import { REACH, type GlowRun } from '../src/game/glow';

/** Draws rings around the light. A careful one sees the tongues coming and turns back or waits; the other one just goes around. */
export class Holder {
  private a = Math.PI / 2; private way = 1; private held = false;
  constructor(readonly run: GlowRun, readonly careful = true, /** Radians a second. */ readonly fast = 5) {}
  step(): void {
    const { run: r } = this;
    if (!r.open) return;
    if (!this.held) { this.held = true; r.finger = null; }
    const gap = (from: number, way: number) => Math.min(9, ...r.flares.filter((f) => r.time > f.warnAt + 0.25).map((f) => { let d = (f.angle - from) * way; d = ((d % 6.283) + 6.283) % 6.283; return d; }));
    let go = this.fast / 60;
    const wide = r.size + (this.careful && r.size < 0.34 ? REACH + 0.1 : 0.17);
    if (this.careful && wide < r.size + REACH && gap(this.a, this.way) < 0.45) { if (r.round < 0.35 && gap(this.a, -this.way) > 2) this.way *= -1; else go = 0; }
    this.a += go * this.way;
    r.draw(r.at.x + Math.cos(this.a) * wide, r.at.y + Math.sin(this.a) * wide);
  }
}
