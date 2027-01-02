import { MOUTH, type GlowRun } from '../src/game/glow';

/** Pulls the light into the funnel. A careful one lets go when it turns red; the other one just keeps pulling. */
export class Holder {
  constructor(readonly run: GlowRun, readonly careful = true, /** Seconds until they have seen it. */ readonly slow = 0.3) {}
  step(): void {
    const { run: r } = this, g = r.rage;
    if (!r.open) return;
    if (this.careful && g && r.time > g.at - 0.2 + this.slow) return r.lift();
    r.pull(MOUTH.x, MOUTH.y);
  }
}
