import { HALF, HOVERS, TROOPERS, VALLEY, type FerryRun } from '../src/game/ferry';

/** Flies the Pelican with the troopers in it, before each step of the run: `slow` is how long this person takes to notice, `taps` how many troopers a second they send. */
export class Copilot {
  private next = 1; private seen = new Map<object, number>();
  constructor(readonly run: FerryRun, private slow = 0.3, private taps = 4, /** How far off the hand ends up, in meters. */ private rough = 0) {}
  step(): void {
    const { run } = this, t = run.time;
    if (run.phase === 'board' && run.open && t >= this.next) { const i = run.troopers.findIndex((p) => p.sentAt === Infinity); if (i >= 0 && i < TROOPERS) { run.send(i); this.next = t + 1 / this.taps; } }
    if (run.phase === 'fly' && !run.arriving) {
      const sees = (o: object, from = t) => { if (!this.seen.has(o)) this.seen.set(o, from); return t >= this.seen.get(o)! + this.slow; };
      let { x, y } = run.hand;
      const rocks = run.rocks.filter((r) => r.at > t && r.at < t + 1.7 && sees(r)).sort((a, b) => a.at - b.at), shells = run.flak.filter((f) => f.at > t && sees(f));
      // Of all the places it could be, the nearest one where nothing is about to happen.
      const bad = (px: number, py: number) => rocks.some((r) => (r.kind === 'spire' ? Math.abs(r.x - px) < r.half + HALF.w + 1 : py + HALF.h + 0.8 > r.low && py - HALF.h - 0.8 < r.high)) || shells.some((f) => Math.hypot((f.x - px) * 0.8, f.y - py) < run.rules.blast + 1);
      if (bad(x, y)) { let best = Infinity; for (let px = -VALLEY.side; px <= VALLEY.side; px += 1) for (let py = VALLEY.low; py <= VALLEY.high; py += 1.5) { const far = Math.abs(px - run.x) + 1.3 * Math.abs(py - run.y); if (far < best && !bad(px, py)) { best = far; x = px; y = py; } } x += this.rough * Math.sin(t * 7.3); y += this.rough * 0.6 * Math.cos(t * 5.1); }
      run.steer(x, y);
    }
    if (run.phase === 'hover' && Math.abs(run.x) > 1.2 && Math.floor(t * 60) % Math.max(1, Math.round(this.slow * 60)) === 0) run.steer(-run.vx * 0.1 + this.rough * 1.3 * Math.sin(t * 3.1), HOVERS);
  }
}
