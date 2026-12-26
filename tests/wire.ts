import { PANEL, nearest, offPath, type Wire, type WireRun } from '../src/game/wire';
import type { Point } from '../src/game/parts';

const CELL = 0.12;

/** The shortest way for a plug to its socket that stays clear of everything live, if there is one. */
export function route(run: WireRun, w: Wire, clear = run.rules.touch + 0.05): Point[] | null {
  const live = run.wires.filter((o) => o !== w && o.state === 'in'), nx = Math.round(5.76 / CELL), ny = Math.round((7 - PANEL.home) / CELL);
  const at = (i: number, j: number): Point => ({ x: -2.88 + i * CELL, y: PANEL.home + j * CELL });
  const cell = (p: Point) => [Math.round((p.x + 2.88) / CELL), Math.round((p.y - PANEL.home) / CELL)];
  const cost = (p: Point) => { let c = 1; for (const o of live) { const { d } = offPath(p, o.path); if (d < clear) return Infinity; c += Math.max(0, 0.6 - d) * 4; }
    for (const o of run.wires) if (o !== w && o.state !== 'in') c += Math.max(0, 0.8 - Math.hypot(p.x - o.socket.x, p.y - o.socket.y)) * 3; return c; };
  const costs: number[] = [];
  const [si, sj] = cell(w.home), [ti, tj] = cell(w.socket), key = (i: number, j: number) => j * (nx + 1) + i;
  const best = new Map<number, number>([[key(si, sj), 0]]), from = new Map<number, number>(), open: [number, number, number][] = [[0, si, sj]];
  // Kept in order, the cheapest last.
  const insert = (e: [number, number, number]) => { let lo = 0, hi = open.length; while (lo < hi) { const m = (lo + hi) >> 1; if (open[m][0] > e[0]) lo = m + 1; else hi = m; } open.splice(lo, 0, e); };
  while (open.length) {
    const [c, i, j] = open.pop()!;
    if (i === ti && j === tj) {
      const out: Point[] = [{ ...w.socket }];
      for (let k = from.get(key(i, j)); k !== undefined; k = from.get(k)) out.unshift(at(k % (nx + 1), Math.floor(k / (nx + 1))));
      return out;
    }
    if (c > best.get(key(i, j))!) continue;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = i + a, y = j + b;
      if (x < 0 || y < 0 || x > nx || y > ny) continue;
      const k = key(x, y), d = c + (costs[k] ??= cost(at(x, y))) * Math.hypot(a, b);
      if (d < (best.get(k) ?? Infinity)) { best.set(k, d); from.set(k, key(i, j)); insert([d, x, y]); }
    }
  }
  return null;
}

/**
 * Wires the tower like someone with a steady hand. `pace` is units a second and `idle`
 * the seconds they look for the next one. Waits for sparks. `wobble` makes them sloppy.
 */
export class Hand {
  private way: Point[] | null = null;
  private wait = 0;
  stuck = false;
  constructor(private run: WireRun, private pace = 5.5, private idle = 0.7, private wobble: () => number = () => 0, private room = 0.05) { this.wait = 1.2 + idle; }
  step(): void {
    const { run } = this, dt = 1 / 60;
    if (this.stuck || !run.open || run.stunned || run.time < this.wait) return;
    if (!run.held) {
      if (this.way) { this.way = null; this.wait = run.time + this.idle; return; }
      const w = run.next;
      if (!w || w.state !== 'home') return;
      this.way = route(run, w, run.rules.touch + this.room);
      if (!this.way) { this.stuck = true; return; }
      run.take(w);
      return;
    }
    const w = run.held;
    if (!this.way) return;
    let go = this.pace * dt, { x, y } = run.hand;
    while (this.way.length && go > 0) {
      const to = this.way[0], d = Math.hypot(to.x - x, to.y - y);
      if (d <= go) { x = to.x; y = to.y; go -= d; this.way.shift(); } else { x += ((to.x - x) / d) * go; y += ((to.y - y) / d) * go; go = 0; }
    }
    // Would it run into a spark on the way through? Then hold it in front of the posts.
    for (const g of run.gaps) {
      const off = (p: Point) => { const q = nearest(p, g.a, g.b); return Math.hypot(q.x - p.x, q.y - p.y); }, near = run.rules.touch + 0.2;
      if (off(w.plug) < near) continue; // already in it: on, and out
      let along = 0, last: Point = { x, y }, enters = off(last) < near ? 0 : -1, leaves = -1;
      for (const p of this.way) { along += Math.hypot(p.x - last.x, p.y - last.y); last = p; if (off(p) < near) { if (enters < 0) enters = along; leaves = along; } if (along > 2.5) break; }
      if (enters < 0 || enters > 0.35) continue;
      const until = Math.max(enters, leaves) / this.pace + 0.2;
      for (let t = 0; t < until; t += 0.05) if (run.spark(g, run.time + t).now === 'on') { this.way.unshift({ x, y }); return; }
    }
    run.moveTo(x + this.wobble(), y + this.wobble());
  }
}
