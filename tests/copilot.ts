import { HALF, HOVERS, lead, trail, VALLEY, type FerryRun } from '../src/game/ferry';

/** Flies the Pelican with the troopers in it, before each step of the run: `slow` is how long this person takes to notice, `taps` how many troopers a second they send. */
export class Copilot {
  private next = 1; private seen = new Map<object, number>();
  constructor(readonly run: FerryRun, private slow = 0.3, private taps = 4, /** How far off the hand ends up, in meters. */ private rough = 0, /** Takes anybody for a soldier. */ private blind = false) {}
  step(): void {
    const { run } = this, t = run.time;
    if (run.phase === 'board' && run.open && t >= this.next) { const i = run.troopers.findIndex((p) => p.sentAt === Infinity && (!p.crew || this.blind)); if (i >= 0) { run.send(i); this.next = t + 1 / this.taps; } }
    if (run.phase === 'fly' && !run.arriving) {
      const sees = (o: object, from = t) => { if (!this.seen.has(o)) this.seen.set(o, from); return t >= this.seen.get(o)! + this.slow; };
      let { x, y } = trail(run.hand), aims = false; // where the Pelican goes, and the sight is moved for that
      const rocks = run.rocks.filter((r) => r.at > t && r.at < t + 1.7 && sees(r)).sort((a, b) => a.at - b.at), shells = run.flak.filter((f) => f.at > t && sees(f));
      // Of all the places it could be, the nearest one where nothing is about to happen.
      const bad = (px: number, py: number) => rocks.some((r) => Math.abs(r.x - px) < r.half + HALF.w + 1) || shells.some((f) => Math.hypot((f.x - px) * 0.8, f.y - py) < run.rules.blast + 1);
      const foe = run.foes.filter((f) => f.downAt === Infinity && f.at > t + 0.4 && f.at < t + 3.2 && sees(f)).sort((a, b) => a.at - b.at)[0], p = foe && run.foeAt(foe); if (p && foe.base) p.y += 5;
      // Nobody chases one across the front of a rock that is nearly there.
      const across = p && rocks.some((r) => r.at < t + 1.1 && (r.x - run.x) * (r.x - p.x) < 0);
      if (p && !across && !bad(trail(p).x, trail(p).y)) { ({ x, y } = p); aims = true; } else if (bad(x, y)) { let best = Infinity; for (let px = -VALLEY.side; px <= VALLEY.side; px += 1) for (let py = VALLEY.low; py <= VALLEY.high; py += 1.5) { const far = Math.abs(px - run.x) + 1.3 * Math.abs(py - run.y); if (far < best && !bad(px, py)) { best = far; x = px; y = py; } } x += this.rough * Math.sin(t * 7.3); y += this.rough * 0.6 * Math.cos(t * 5.1); }
      const to = aims ? { x, y } : lead({ x, y }); run.steer(to.x, to.y);
      if (run.aimed && sees(run.aimed)) { run.hold(true); run.hold(false); }
    }
    if (run.phase === 'hover' && Math.abs(run.x) > 1.2 && Math.floor(t * 60) % Math.max(1, Math.round(this.slow * 60)) === 0) run.steer(-run.vx * 0.1 + this.rough * 1.3 * Math.sin(t * 3.1), HOVERS);
  }
}
