import { HOVERS, trail, type Foe, type FerryRun } from '../src/game/ferry';

/** Flies the Pelican with the troopers in it and shoots, before each step of the run: `slow` is how long this person takes to notice, `taps` how many troopers a second they send. */
export class Copilot {
  private next = 1; private seen = new Map<object, number>(); private foe: Foe | null = null; private was = 0;
  constructor(readonly run: FerryRun, private slow = 0.3, private taps = 4, /** How far off the hand ends up, in meters. */ private rough = 0, /** Takes anybody for a soldier. */ private blind = false) {}
  step(): void {
    const { run } = this, t = run.time, dt = Math.min(0.1, t - this.was); this.was = t;
    if (run.phase === 'board' && run.open && t >= this.next) { const i = run.troopers.findIndex((p) => p.sentAt === Infinity && (!p.crew || this.blind)); if (i >= 0) { run.send(i); this.next = t + 1 / this.taps; } }
    if (run.phase === 'fly' && !run.arriving) {
      const sees = (o: object) => { if (!this.seen.has(o)) this.seen.set(o, t); return t >= this.seen.get(o)! + this.slow; };
      const up = (f: Foe) => f.downAt === Infinity && (f.tough || !run.rounds.some((r) => r.foe === f)) && (f.base ? f.at > t + 0.5 && f.at < t + 4.5 && run.height() < 6 : t > f.from + 0.8 && t < f.till + 0.3);
      if (!this.foe || !up(this.foe)) this.foe = run.foes.filter((f) => up(f) && sees(f)).sort((a, b) => +!!b.base - +!!a.base || this.far(a) - this.far(b))[0] ?? null;
      const shells = run.flak.filter((f) => f.at > t && sees(f)), bad = (x: number, y: number) => shells.some((f) => { const p = trail({ x, y }); return Math.hypot((f.x - p.x) * 0.8, (f.y - p.y) * 1.15) < run.rules.blast + 1.2; });
      let to = this.foe ? this.on(this.foe) : { x: run.aim.x, y: run.aim.y };
      if (bad(to.x, to.y)) to = [0.2, -0.2, 0.3, -0.3].map((d) => ({ x: to.x + d, y: to.y })).sort((a, b) => Math.abs(a.x - run.aim.x) - Math.abs(b.x - run.aim.x)).find((a) => Math.abs(a.x) <= 0.4 && !bad(a.x, a.y)) ?? to; // out of the way first
      const off = this.rough * 0.008, k = Math.min(1, dt * (this.slow > 0.5 ? 4 : 9)); // the hand gets there quickly, but not at once
      run.point(run.aim.x + (to.x + off * Math.sin(t * 2.3) - run.aim.x) * k, run.aim.y + (to.y + off * Math.cos(t * 1.7) - run.aim.y) * k);
      if (run.aimed && sees(run.aimed)) { run.hold(true); run.hold(false); }
    }
    if (run.phase === 'hover' && Math.abs(run.x) > 1.2 && Math.floor(t * 60) % Math.max(1, Math.round(this.slow * 60)) === 0) run.steer(-run.vx * 0.1 + this.rough * 1.3 * Math.sin(t * 3.1), HOVERS);
  }
  /** Where the sight has to be for this one. */
  on(f: Foe): { x: number; y: number } { return onScreen(this.run, this.run.foeAt(f)); }
  private far(f: Foe): number { const p = this.on(f), { aim } = this.run; return Math.hypot(p.x - aim.x, p.y - aim.y); }
}
/** From the world to the screen, the other way around from the rules. */
export function onScreen(run: FerryRun, p: { x: number; y: number; ahead: number }): { x: number; y: number } {
  const v = run.view, n = (a: number[]) => { const l = Math.hypot(...a); return a.map((b) => b / l); }, dot = (a: number[], b: number[]) => a.reduce((s, c, i) => s + c * b[i], 0);
  const f = n([v.tx - v.x, v.ty - v.y, v.tz - v.z]), r = n([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], d = [p.x - v.x, p.y - v.y, -p.ahead - v.z], z = dot(d, f), x = dot(d, r) / z, y = dot(d, u) / z, c = Math.cos(v.lean), s = Math.sin(v.lean);
  return { x: x * c + y * s, y: y * c - x * s };
}
