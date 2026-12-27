import { LABEL, type Shell, type StashRun } from '../src/game/stash';

/** Looks for the smoke like a person: rubs at a thumb's pace, reads, thinks for a moment, and shakes what cannot be read. Careless hands load whatever they pick up. */
export class Finder {
  private wait = 0.3;
  private k = 0; // how far along the swipe
  constructor(readonly run: StashRun, readonly careless = false, /** Meters a second. */ readonly pace = 2.2, readonly thinks = 0.45) {}
  /** Call it before every tick. */
  step(): void {
    const { run } = this, dt = 1 / 60;
    if (!run.open || (this.wait -= dt) > 0) return;
    if (run.phase === 'wake') {
      const w = run.webs.find((q) => q.goneAt === null)!, at = (k: number) => w.x + 0.8 * w.r * Math.sin(k), next = this.k + (dt * this.pace) / (0.8 * w.r) * 1.4;
      run.brush(at(this.k), w.y + 0.02 * Math.sin(this.k * 0.7), at(next), w.y);
      this.k = next;
      return;
    }
    if (run.phase === 'ready') { if (run.time > run.phaseAt + 1) run.press(); return; }
    if (run.phase !== 'hunt') return;
    const s = run.held;
    if (!s) { this.k = 0; this.wait = this.thinks; const next = this.next(); if (next) run.take(next); return; }
    if (!run.settled) return;
    if (this.careless) { this.wait = this.thinks; return run.load(); }
    if (!s.read) {
      const at = (k: number): [number, number] => { const row = Math.floor(k), f = k - row; return [(row % 2 ? 0.5 - f : f - 0.5) * LABEL.w, 0.19 - 0.19 * (row % 3)]; }, next = this.k + (dt * this.pace) / LABEL.w;
      run.rub(...at(this.k), ...at(next));
      this.k = next;
      if (s.read) this.wait = this.thinks;
      return;
    }
    if (s.worn && !s.shaken) { run.shake(); this.wait = 0.7 + this.thinks; return; }
    this.wait = this.thinks;
    if (s.filling === 'smoke') run.load(); else run.putBack();
  }
  private next(): Shell | undefined { return this.run.shells.find((s) => s.is === 'shelf' && s.filling === null) ?? this.run.shells.find((s) => s.is === 'shelf'); }
}
