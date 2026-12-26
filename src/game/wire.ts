import { BOARDS } from './boards';
import { SHARED, UNTIMED, WIRE, type DifficultyId } from './config';
import type { Point } from './parts';
import { Rng } from './rng';

export type WireEvent = 'wire-up' | 'wire-back' | 'wire-in' | 'zap' | 'spark' | 'wire-hurry' | 'wire-done' | 'mast-up' | 'bolt' | 'bolt-diver' | 'fizzle' | 'tower-packed';

/** What is painted on a plug and on its socket. Each has a color of its own as well. */
export type Mark = 'ring' | 'bolt' | 'square' | 'triangle' | 'cross' | 'bars';
export const MARKS: Mark[] = ['ring', 'bolt', 'square', 'triangle', 'cross', 'bars'];

export interface Wire {
  /** Its place in the order, from 0. It is also the number on its socket. */
  order: number;
  mark: Mark;
  /** Where its plug waits. The cable comes out of the duct right below. */
  home: Point;
  socket: Point;
  /** The bare tip of the plug. */
  plug: Point;
  /** How the cable lies, from the duct to the plug. */
  path: Point[];
  state: 'home' | 'held' | 'back' | 'in';
  inAt: number;
}
/** Two posts that a spark jumps between, every now and then. */
export interface Gap { a: Point; b: Point; phase: number }
export type Fault = 'live' | 'spark' | 'order' | 'pull';
export interface Zap { at: number; x: number; y: number; by: Fault; wire: Wire }
/** What the finished tower hits when it is switched on. */
export interface Bolt { at: number; what: 'bot' | 'diver'; spot: number }

export interface WireResult {
  diver: string;
  wired: number; total: number;
  /** How often you got shocked. */
  zaps: number;
  /** Seconds to spare. Infinity if there was no limit, null if the time ran out first. */
  left: number | null;
  /** 0 to 1, for the slips. */
  score: number;
}

/** The board: 6 across, plugs in a row along the bottom, sockets in the upper half. */
export const PANEL = { half: 3, top: 7.3, home: 0.95, duct: 0.1, exit: 0.5 };
const EDGE = { x: 2.9, low: PANEL.home, high: 7.05 };
const LANE = { x: 2.4, high: 6.5 }; // cables keep this much farther in, so a plug can always get past them

const OPENS = 1.15; // the camera has arrived and the hatch is open
const STUN = 0.85; // seconds before a shocked hand works again
const REEL = 0.32; // and for a cable to be pulled back
const LIVE_IN = 0.3, SETTLES = 0.7; // after it goes in: until it can shock you, and until it lies still
const WARNS = 0.45; // a spark crackles this long before it jumps
const FAST = 26; // units a second, for a plug that follows a finger
const PUSH = 4.2; // by keyboard
const REACH = 0.85; // a finger this close to a plug picks it up
const APART = { wire: 0.5, socket: 0.8, live: 0.56, home: 0.6, post: 0.34 }; // how far a loose cable keeps from things
const MAST = 1.5, FIRST = 2.6; // seconds from the end until the mast is up, and until the first bolt
const SPOTS = { bot: [0, 1, 2], diver: 3 };

const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** The closest point to `p` on the line from `a` to `b`. */
export function nearest(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return { x: a.x + dx * t, y: a.y + dy * t };
}
/** How far `p` is from a cable, and where. */
export function offPath(p: Point, path: Point[]): { d: number; at: Point } {
  let d = Infinity, at = path[0];
  for (let i = 1; i < path.length; i++) { const q = nearest(p, path[i - 1], path[i]), e = far(p, q); if (e < d) { d = e; at = q; } }
  return { d, at };
}
const crosses = (a: Point, b: Point, c: Point, d: Point) => {
  const side = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
};

/**
 * Wiring a Tesla Tower. Each plug goes into the socket with its own mark, in
 * the order of the numbers. A wire that is in is live, and it stays where you
 * laid it, so every wire makes the next one harder. Touch anything live with
 * the bare tip and it shocks you. There is always a way: cables only ever come
 * from the bottom, so you can go around the end of any of them.
 * Same seed and same input, same run.
 */
export class WireRun {
  readonly kind = 'wire';
  readonly wires: Wire[] = [];
  readonly gaps: Gap[] = [];
  readonly rules;
  readonly seconds: number;
  held: Wire | null = null;
  /** Where the hand wants the plug. */
  hand: Point = { x: 0, y: 0 };
  /** Keyboard, -1 to 1 each way. */
  push = { x: 0, y: 0 };
  /** The plug the keyboard is on. */
  eye: Wire | null = null;
  time = 0;
  zaps: Zap[] = [];
  doneAt = Infinity;
  bolts: Bolt[] = [];
  private events: WireEvent[] = [];

  /** `board` picks one that is not on the list, to look for new ones. */
  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false, board = BOARDS[level][seed % BOARDS[level].length]) {
    this.rules = WIRE[level];
    this.seconds = this.rules.seconds;
    this.lay(new Rng(board));
    if (Math.floor(seed / BOARDS[level].length) % 2) this.flip();
  }
  /** The same board in a mirror. */
  private flip(): void {
    for (const w of this.wires) for (const p of [w.home, w.socket, w.plug, ...w.path]) p.x *= -1;
    for (const g of this.gaps) { const { a, b } = g; g.a = { x: -b.x, y: b.y }; g.b = { x: -a.x, y: a.y }; }
  }

  /** Deals out the board: again and again, until it has the right number of knots in it. */
  private lay(rng: Rng): void {
    const { wires: n, gaps, knots, every } = this.rules;
    const homes = Array.from({ length: n }, (_, i): Point => ({ x: (i - (n - 1) / 2) * (4.8 / (n - 1)), y: PANEL.home }));
    let best: Point[] = [], least = Infinity;
    for (let i = 0; i < 80 && least > 0; i++) {
      const sockets: Point[] = [];
      for (let k = 0; k < 400 && sockets.length < n; k++) {
        const p = { x: (rng.next() - 0.5) * 3.8, y: 3.5 + rng.next() * 2.4 };
        if (sockets.every((s) => Math.abs(s.x - p.x) > 0.5 && Math.hypot(s.x - p.x, (s.y - p.y) * 0.86) > (n > 5 ? 1.35 - i * 0.004 : 1.5))) sockets.push(p);
      }
      if (sockets.length < n) continue;
      let k = 0;
      for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) if (crosses(homes[a], sockets[a], homes[b], sockets[b])) k++;
      const off = Math.max(knots[0] - k, k - knots[1], 0);
      if (off < least) { least = off; best = sockets; }
    }
    const order = rng.shuffle(homes.map((_, i) => i)), marks = rng.shuffle(MARKS);
    // `best` goes with the homes from left to right; which one of them is first is anybody's guess, so the knots are counted again.
    let turn = order;
    const count = (o: number[]) => { let k = 0; for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) if (crosses(homes[o[a]], best[o[a]], homes[o[b]], best[o[b]])) k++; return k; };
    for (let i = 0; i < 20 && count(turn) < knots[0]; i++) turn = rng.shuffle(order);
    turn.forEach((h, i) => {
      const home = homes[h];
      this.wires.push({ order: i, mark: marks[i], home, socket: best[h], plug: { ...home }, path: this.rest(home), state: 'home', inAt: Infinity });
    });
    // Posts in a row, a little up and down, with a spark between each and the next.
    const wide = gaps > 2 ? 1.42 : 1.65, from = -(gaps * wide) / 2 + (rng.next() - 0.5) * Math.max(0, 4.3 - gaps * wide);
    const posts = Array.from({ length: gaps + 1 }, (_, i): Point => ({ x: from + i * wide, y: 2.3 + (i % 2 ? 0.26 : -0.16) + (rng.next() - 0.5) * 0.2 }));
    for (let i = 0; i < gaps; i++) this.gaps.push({ a: posts[i], b: posts[i + 1], phase: (i * every) / gaps + rng.next() * 0.3 });
  }
  private rest(home: Point): Point[] { return [{ x: home.x, y: PANEL.duct }, { x: home.x, y: PANEL.exit }, { ...home }]; }

  get open(): boolean { return this.time >= OPENS && this.doneAt === Infinity; }
  get stunned(): boolean { const z = this.zaps.at(-1); return !!z && this.time < z.at + STUN; }
  get ended(): boolean { return this.time >= this.saysAt; }
  get saysAt(): number { return this.doneAt + FIRST + 1.25; }
  get over(): boolean { return this.time >= this.saysAt + 2.7; }
  get mastAt(): number { return this.doneAt + MAST; }
  get chargeAt(): number { return this.doneAt + FIRST; }
  get secondsLeft(): number { return Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))); }
  get wired(): number { return this.wires.filter((w) => w.state === 'in').length; }
  /** The one whose turn it is. */
  get next(): Wire | null { return this.wires.find((w) => w.state !== 'in') ?? null; }
  live(w: Wire): boolean { return w.state === 'in' && this.time >= w.inAt + LIVE_IN; }

  /** What a pair of posts is doing, and how far along it is, 0 to 1. */
  spark(g: Gap, t = this.time): { now: 'off' | 'warn' | 'on'; k: number } {
    const { every, burns } = this.rules, at = (((t - OPENS + g.phase) % every) + every) % every, on = every - burns, warn = on - WARNS;
    if (t < OPENS || t >= this.doneAt || at < warn) return { now: 'off', k: Math.max(0, at / warn) };
    return at < on ? { now: 'warn', k: (at - warn) / WARNS } : { now: 'on', k: (at - on) / burns };
  }

  get result(): WireResult {
    const { wired, zaps } = this, total = this.wires.length, left = wired === total ? Math.max(0, OPENS + this.seconds - Math.max(...this.wires.map((w) => w.inAt))) : null;
    // As good as it gets leaves nearly half of the time.
    const spare = left === null ? 0 : left < Infinity ? Math.min(1, left / (this.seconds * 0.45)) : UNTIMED;
    const score = Math.max(0, Math.min(1, (0.7 * wired) / total + 0.3 * spare - 0.1 * zaps.length));
    return { diver: this.diver, wired, total, zaps: zaps.length, left, score };
  }

  /** Picks up the plug under this spot, or the one a finger must have meant. */
  grab(x: number, y: number): Wire | null {
    if (!this.open || this.held || this.stunned) return null;
    const at = { x, y }, w = this.wires.filter((q) => q.state !== 'in').sort((a, b) => far(a.plug, at) - far(b.plug, at))[0];
    if (w && far(w.plug, at) <= REACH) { this.take(w); this.eye = null; return w; } // a finger needs no ring to show which one it is on
    const { last } = this;
    if (last && this.live(last) && far(last.plug, at) < 0.45) this.pullOut(last);
    return null;
  }
  /** The wire that went in last. */
  get last(): Wire | null { return this.wires.filter((w) => w.state === 'in').at(-1) ?? null; }
  /** For whoever has walled themselves in: the last wire comes out again, and that hurts. */
  pullOut(w = this.last): void {
    if (!w || !this.open || this.held || this.stunned) return;
    w.inAt = Infinity;
    this.held = w;
    this.shock(w.socket, 'pull');
  }
  take(w: Wire): Wire | null {
    if (!this.open || this.held || this.stunned || w.state === 'in') return null;
    if (w.state === 'back') { w.plug = { ...w.home }; w.path = this.rest(w.home); }
    w.state = 'held';
    this.held = this.eye = w;
    this.hand = { ...w.plug };
    this.events.push('wire-up');
    return w;
  }
  moveTo(x: number, y: number): void { this.hand = { x: Math.max(-EDGE.x, Math.min(EDGE.x, x)), y: Math.max(EDGE.low, Math.min(EDGE.high, y)) }; }
  /** Let go: the cable is pulled back into its duct. */
  release(): void { if (this.held) { this.reel(this.held); this.events.push('wire-back'); } }
  /** Keyboard: on to the next plug that is not in, or let go of this one. */
  look(way = 1): void {
    if (this.held) return this.release();
    const free = this.wires.filter((w) => w.state !== 'in').sort((a, b) => a.home.x - b.home.x);
    if (free.length) this.eye = free[(free.indexOf(this.eye!) + way + free.length) % free.length];
  }

  /** One fixed tick. Returns what happened in it. */
  step(): WireEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (this.held && (this.push.x || this.push.y)) this.moveTo(this.hand.x + this.push.x * PUSH * dt, this.hand.y + this.push.y * PUSH * dt);
    if (this.held) this.carry(this.held, FAST * dt);
    for (const w of this.wires) {
      if (w.state === 'held' || (w.state === 'in' && t < w.inAt + SETTLES)) this.settle(w);
      if (w.state === 'back') this.pull(w, dt);
    }
    if (this.open) for (const g of this.gaps) {
      if (this.spark(g, t).now !== 'on') continue;
      if (this.spark(g, was).now !== 'on') this.events.push('spark');
      if (this.held && this.open) { const q = nearest(this.held.plug, g.a, g.b); if (far(q, this.held.plug) < this.rules.touch) this.shock(q, 'spark'); }
    }
    if (passed(OPENS + this.seconds - 4) && this.open) this.events.push('wire-hurry');
    if (this.doneAt === Infinity && (!this.next || t >= OPENS + this.seconds)) this.finish();
    if (passed(this.mastAt - 0.75)) this.events.push('mast-up');
    for (const b of this.bolts) if (passed(b.at)) this.events.push(b.what === 'bot' ? 'bolt' : 'bolt-diver');
    if (!this.bolts.length && passed(this.chargeAt)) this.events.push('fizzle');
    if (passed(this.saysAt)) this.events.push('wire-done');
    if (passed(this.saysAt + 2.1)) this.events.push('tower-packed');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private finish(): void {
    if (this.held) this.reel(this.held);
    this.doneAt = this.time;
    const { wired } = this, all = !this.next, hits = all ? 3 : Math.min(2, Math.floor((wired / this.wires.length) * 3));
    this.bolts = SPOTS.bot.slice(0, hits).map((spot, i) => ({ at: this.chargeAt + i * 0.42, what: 'bot', spot }));
    // It is a Tesla Tower. It does not care who is standing there.
    if (all) this.bolts.push({ at: this.chargeAt + 1.65, what: 'diver', spot: SPOTS.diver });
  }

  /** Moves the plug after the hand, and stops at the first live thing in the way. */
  private carry(w: Wire, most: number): void {
    const all = far(w.plug, this.hand), go = Math.min(all, most), steps = Math.ceil(go / 0.08);
    const dx = all ? ((this.hand.x - w.plug.x) / all) * go : 0, dy = all ? ((this.hand.y - w.plug.y) / all) * go : 0;
    for (let i = 0; i < steps; i++) {
      w.plug = { x: w.plug.x + dx / steps, y: w.plug.y + dy / steps };
      this.trail(w);
      for (const o of this.wires) {
        if (o === w || !this.live(o)) continue;
        const { d, at } = offPath(w.plug, o.path);
        if (d < this.rules.touch) return this.shock(at, 'live');
      }
    }
    if (far(w.plug, w.socket) > this.rules.snap) return;
    if (this.next !== w) return this.shock(w.socket, 'order');
    w.plug = { ...w.socket };
    w.path[w.path.length - 1] = w.plug;
    w.state = 'in';
    w.inAt = this.time;
    this.held = null;
    if (this.eye === w) this.eye = null;
    this.events.push('wire-in');
  }

  private shock(at: Point, by: Fault): void {
    const wire = this.held!;
    this.zaps.push({ at: this.time, x: at.x, y: at.y, by, wire });
    this.reel(wire);
    this.events.push('zap');
  }
  private reel(w: Wire): void { w.state = 'back'; this.held = null; this.reeling.set(w, Math.max(4, this.length(w.path) / REEL)); }
  private reeling = new Map<Wire, number>();
  private length(path: Point[]): number { return path.reduce((l, p, i) => (i ? l + far(p, path[i - 1]) : 0), 0); }

  /** Back along the way it came. */
  private pull(w: Wire, dt: number): void {
    let go = this.reeling.get(w)! * dt;
    const { path } = w;
    while (go > 0 && path.length > 2) {
      const a = path[path.length - 1], b = path[path.length - 2], d = far(a, b);
      if (path.length === 3 && b.y >= w.home.y - 0.01) { /* the last bit goes straight home */ }
      if (d > go) { path[path.length - 1] = { x: a.x + ((b.x - a.x) / d) * go, y: a.y + ((b.y - a.y) / d) * go }; go = 0; } else { path.pop(); go -= d; }
    }
    w.plug = path[path.length - 1];
    if (path.length > 2 && w.plug.y > PANEL.home) return;
    w.plug = { ...w.home };
    w.path = this.rest(w.home);
    w.state = 'home';
  }

  /** The cable follows the plug. Going back over it takes it up again. */
  private trail(w: Wire): void {
    const { path, plug } = w, n = path.length;
    for (let i = 2; i < n - 5; i++) if (far(path[i], plug) < 0.17) { path.length = i + 1; path.push({ ...plug }); return; }
    if (n > 3 && far(path[n - 2], plug) < 0.14) path[n - 1] = { ...plug }; else path[n - 1] = { ...plug }, far(path[n - 2], plug) > 0.14 && path.push({ ...plug });
  }

  /** Pulls a loose cable straight, around everything it should not lie on. */
  private settle(w: Wire): void {
    const { path } = w, others = this.wires.filter((o) => o !== w);
    const taut = others.filter((o) => o.state === 'in'), waiting = others.filter((o) => o.state !== 'in');
    const posts = this.gaps.length ? [this.gaps[0].a, ...this.gaps.map((g) => g.b)] : [];
    for (let round = 0; round < 3; round++) {
      for (let i = 2; i < path.length - 1; i++) {
        const p = path[i], a = path[i - 1], b = path[i + 1];
        let dx = ((a.x + b.x) / 2 - p.x) * 0.7, dy = ((a.y + b.y) / 2 - p.y) * 0.7;
        const near = far(p, w.plug) < 0.4 ? 0.35 : 1; // the hand is stronger than the cable
        const away = (q: Point, keep: number, hard: number) => {
          const ex = p.x + dx - q.x, ey = p.y + dy - q.y, d = Math.hypot(ex, ey);
          if (d >= keep) return;
          const k = ((keep - d) * hard * near) / Math.max(d, 0.001);
          dx += d < 0.001 ? keep * hard : ex * k; dy += ey * k;
        };
        for (const o of taut) away(offPath({ x: p.x + dx, y: p.y + dy }, o.path).at, APART.wire, 0.5);
        for (const o of others) away(o.socket, o.state === 'in' ? APART.live : APART.socket, 0.6);
        for (const q of posts) away(q, APART.post, 0.6);
        for (const o of waiting) { // over the plugs that still wait, never under them
          const ex = Math.abs(p.x + dx - o.home.x), low = o.home.y + Math.sqrt(Math.max(0, APART.home ** 2 - ex * ex));
          if (ex < APART.home && p.y + dy < low) dy += (low - p.y - dy) * 0.6;
        }
        const wall = Math.abs(p.x + dx) - LANE.x, roof = p.y + dy - LANE.high;
        if (wall > 0) dx -= Math.sign(p.x) * wall * 0.6 * near;
        if (roof > 0) dy -= roof * 0.6 * near;
        const step = Math.hypot(dx, dy), most = 0.07;
        if (step > most) { dx *= most / step; dy *= most / step; }
        p.x = Math.max(-EDGE.x, Math.min(EDGE.x, p.x + dx));
        p.y = Math.max(Math.abs(p.x - w.home.x) > 0.3 ? EDGE.low : PANEL.exit, Math.min(EDGE.high + 0.1, p.y + dy));
      }
      for (let i = path.length - 2; i > 1; i--) {
        if (path.length > 4 && far(path[i], path[i - 1]) < 0.07) path.splice(i, 1);
        else if (far(path[i], path[i - 1]) > 0.24) path.splice(i, 0, { x: (path[i].x + path[i - 1].x) / 2, y: (path[i].y + path[i - 1].y) / 2 });
      }
      const n = path.length;
      if (n > 3 && far(path[n - 1], path[n - 2]) > 0.24) path.splice(n - 1, 0, { x: (path[n - 1].x + path[n - 2].x) / 2, y: (path[n - 1].y + path[n - 2].y) / 2 });
    }
  }
}
