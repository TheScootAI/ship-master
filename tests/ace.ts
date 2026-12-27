import type { Figure, FlybyRun, Point } from '../src/game/flyby';

const arc = (x: number, y: number, r: number, from: number, by: number): Point[] => { const n = Math.ceil(Math.abs(by) * 8); return Array.from({ length: n + 1 }, (_, i) => ({ x: x + r * Math.cos(from + (by * i) / n), y: y + r * Math.sin(from + (by * i) / n) })); };
const line = (a: Point, b: Point): Point[] => Array.from({ length: 13 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 12, y: a.y + ((b.y - a.y) * i) / 12 }));

/** What a finger draws for each figure, wherever she is. */
export function strokes(run: FlybyRun, is: Figure): Point[] {
  const { half, top } = run, m = top * 0.5, r = Math.min(half * 0.62, 9.5);
  if (is === 'loop') return arc(0, m, r, -Math.PI / 2, Math.PI * 2.15);
  if (is === 'eight') return [...arc(0, m + r, r, -Math.PI / 2, Math.PI * 2), ...arc(0, m - r, r, Math.PI / 2, -Math.PI * 2.05)];
  if (is === 'climb') return line({ x: half * 0.3, y: 9 }, { x: half * 0.3, y: top });
  if (is === 'buzz') return line({ x: -half, y: 5 }, { x: half, y: 5 });
  return [];
}

/** Flies the show at a person's pace: what they shout for first, and otherwise what they have not seen for longest. With `only`, a one-trick pony. */
export class Ace {
  private path: Point[] = [];
  private next = 0;
  private rng = 1;
  constructor(private run: FlybyRun, private rest = 0.45, private only: Figure | null = null, private pace = 0.95) {}

  step(): void {
    const { run } = this;
    if (run.showers) { if (Math.floor(run.time * 60) % 14 === 0) run.roll(); return; }
    if (!run.open) return;
    if (this.path.length) { // a finger moves at about the speed of the plane
      for (let far = run.rules.speed * this.pace * 1.6 / 60; far > 0 && this.path.length;) { const p = this.path[0], f = this.at, d = Math.hypot(p.x - f.x, p.y - f.y); if (d <= far) { this.at = p; this.path.shift(); far -= d; } else { this.at = { x: f.x + ((p.x - f.x) * far) / d, y: f.y + ((p.y - f.y) * far) / d }; far = 0; } }
      run.drag(this.at.x, this.at.y);
      if (!this.path.length) run.lift();
      return;
    }
    if (run.route.length || run.rollAt !== null) { this.next = run.time + this.rest; return; }
    if (run.time < this.next) return;
    const ago = (f: Figure) => run.done.map((d) => d.is).lastIndexOf(f), all: Figure[] = ['loop', 'roll', 'buzz', 'climb', 'eight'];
    const is = this.only ?? run.request?.is ?? all.sort((a, b) => ago(a) - ago(b))[0];
    this.rng++;
    if (is === 'roll') { run.roll(); this.next = run.time + this.rest; return; }
    this.path = strokes(run, is);
    this.at = this.path.shift()!;
    run.touch(this.at.x, this.at.y);
  }
  private at: Point = { x: 0, y: 0 };
}
