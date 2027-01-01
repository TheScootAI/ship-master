import { PRISM, SHARED, UNTIMED, type DifficultyId, type PrismGun } from './config';
import type { Point } from './parts';
import { Rng } from './rng';

/** Things that stand beside the tray, where light ends up that leaves it at the side. */
export type Burnt = 'mug' | 'cake' | 'toaster' | 'plant' | 'crew';
export type PrismEvent = 'prism-turn' | 'prism-lit' | 'prism-lost' | 'prism-in' | 'prism-fire' | 'prism-hit' | 'prism-next' | `burnt-${Burnt}` | 'prism-last' | 'prism-late' | 'cannon-shut' | 'cannon-away' | 'prism-told' | 'sentry-up' | 'sentry-looks';

/** The tray, in cells: x from the left, y away from you. The light comes in below the middle column and has to leave above it, or above another one where the barrel moves. */
export const COLS = 5, ROWS = 6, MID = 2;
/** Half the length of a crystal's gold back, and how far beside the tray things stand. */
export const BACK = 0.44, BESIDE = 0.95;
export const FAR = [50, 100, 200] as const;
export const ROUNDS = FAR.length;
export const OPENS = 2.9; // the cannon comes apart first
/** After the light is in: when it fires, when it has burned long enough, when the next crystals come up, and when they can be turned. */
export const CHARGE = 0.5, BURNS = 1.9, SWAP = 2.35, NEXT = 2.95;
const HELD = 0.12; // the light has to stay in this long
const SPEED = 9; // quarter turns in a second
const SINGES = 0.6; // seconds until something notices
/** Seconds after the last shot: when it is one piece again, when it is gone, when they hear how it went, and when it is over. */
const ENDS: Record<PrismGun, { shuts: number; leaves: number; told: number; over: number }> = { lasercannon: { shuts: 1.3, leaves: 2.5, told: 3.1, over: 5.9 }, lasersentry: { shuts: 1.3, leaves: 5.1, told: 5.6, over: 8.4 } };
/** A sentry gets up once it is in one piece, looks around, and then at the engineer. */
export const RISES = 1.5, LOOKS = 2.9;
const QUICK = 0.4;

export interface Crystal { x: number; y: number; /** Where it is going and where it is, in quarter turns to the left. */ turn: number; angle: number; held: boolean }
/** What the light runs into. `back` is the gold back of a crystal, `post` something that is bolted down, `core` where it came from. */
export type End = 'barrel' | 'rim' | 'wall' | 'back' | 'post' | 'core' | 'away' | Burnt;
export interface Ray { points: Point[]; /** The crystals it goes through, in order. */ through: number[]; end: End; dir: Point }
export interface Layout { crystals: Crystal[]; posts: Point[]; /** The way it was made for, and how many quarter turns that takes at least. */ way: { crystal: number; turn: number }[]; par: number; /** The column the barrel is behind. */ out: number }
export interface PrismResult { diver: string; aligned: number; rounds: number; turns: number; burnt: Burnt[]; score: number }

const quarters = (from: number, to: number) => { const d = (((to - from) % 4) + 4) % 4; return Math.min(d, 4 - d); };
/** Which way the open corner of a crystal looks. */
export const facing = (angle: number): Point => { const a = (angle + 0.5) * Math.PI / 2; return { x: Math.cos(a), y: Math.sin(a) }; };
/** The turn that sends light that comes along `from` off along `to`. */
export const bends = (from: Point, to: Point): number => { const a = Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 2) - 0.5; return ((Math.round(a) % 4) + 4) % 4; };

/** Follows the light from the core through whatever is on the tray. `beside` says what stands at the side of a row. */
export function shine(crystals: readonly Crystal[], posts: readonly Point[], beside: (side: -1 | 1, row: number) => Burnt | null, out = MID): Ray {
  let p: Point = { x: MID, y: -0.72 }, d: Point = { x: 0, y: 1 }, last = -1;
  const points = [p], through: number[] = [];
  const stop = (s: number, end: End): Ray => { points.push({ x: p.x + d.x * s, y: p.y + d.y * s }); return { points, through, end, dir: d }; };
  for (let n = 0; n < 40; n++) {
    let near = Infinity, at = -1, what: End = 'away';
    crystals.forEach((c, i) => {
      if (i === last) return;
      const f = facing(c.angle), k = d.x * f.x + d.y * f.y; if (Math.abs(k) < 1e-6) return;
      const s = ((c.x - p.x) * f.x + (c.y - p.y) * f.y) / k; if (s < 1e-4 || s >= near) return;
      if (Math.abs((p.x + d.x * s - c.x) * -f.y + (p.y + d.y * s - c.y) * f.x) > BACK) return;
      near = s; at = i; what = 'back';
    });
    for (const q of posts) { const b = (q.x - p.x) * d.x + (q.y - p.y) * d.y, off = Math.abs((q.x - p.x) * d.y - (q.y - p.y) * d.x), r = 0.33; if (b > 0 && off < r) { const s = b - Math.sqrt(r * r - off * off); if (s > 0 && s < near) { near = s; at = -1; what = 'post'; } } }
    // The ends of the tray are walls, with a hole for the light in the middle of one and in front of the barrel in the other. The sides are open.
    if (Math.abs(d.y) > 1e-6) { const s = ((d.y > 0 ? ROWS - 0.36 : -0.64) - p.y) / d.y, x = p.x + d.x * s; if (s > 1e-4 && s < near && x > -0.75 && x < COLS - 0.25) { near = s; at = -1; const way = d.y > 0 ? out : MID, hole = Math.abs(x - way) < 0.3; what = !hole ? 'wall' : d.y < 0 ? 'core' : Math.abs(d.x) < 0.02 && Math.abs(x - way) < 0.05 ? 'barrel' : 'rim'; } }
    if (at < 0 && what === 'away') {
      if (Math.abs(d.x) < 1e-6) return stop(3, 'away');
      const side = d.x > 0 ? 1 : -1, s = ((side > 0 ? COLS - 1 + BESIDE : -BESIDE) - p.x) / d.x, y = p.y + d.y * s, thing = Math.abs(y - Math.round(y)) < 0.36 ? beside(side, Math.round(y)) : null;
      return thing ? stop(s, thing) : stop(s + 4, 'away');
    }
    if (at < 0) return stop(near, what);
    const f = facing(crystals[at].angle), k = d.x * f.x + d.y * f.y;
    if (k >= 0) return stop(near, 'back'); // gold lets nothing through from behind
    p = { x: p.x + d.x * near, y: p.y + d.y * near }; points.push(p); through.push(at); last = at;
    d = { x: d.x - 2 * k * f.x, y: d.y - 2 * k * f.y };
  }
  return { points, through, end: 'away', dir: d };
}

const WAYS: Point[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
/** The fewest crystals that any way through needs. */
export function fewest(crystals: readonly Crystal[], posts: readonly Point[], out = MID): number {
  const see = (x: number, y: number, d: Point): number | 'out' | null => { for (;;) { x += d.x; y += d.y; const i = crystals.findIndex((c) => c.x === x && c.y === y); if (i >= 0) return i; if (posts.some((q) => q.x === x && q.y === y)) return null; if (y >= ROWS) return x === out ? 'out' : null; if (x < 0 || y < 0 || x >= COLS) return null; } };
  const seen = new Set<string>(); let edge: [number | 'out' | null, Point][] = [[see(MID, -1, WAYS[1]), WAYS[1]]];
  for (let n = 0; edge.length; n++) {
    if (edge.some(([to]) => to === 'out')) return n;
    const next: typeof edge = [];
    for (const [to, d] of edge) { if (typeof to !== 'number' || seen.has(`${to},${d.x},${d.y}`)) continue; seen.add(`${to},${d.x},${d.y}`); for (const w of WAYS) if (w.x * d.x + w.y * d.y === 0) next.push([see(crystals[to].x, crystals[to].y, w), w]); }
    edge = next;
  }
  return Infinity;
}

/** Lays out a tray with a way through that has `bent` corners, `spare` crystals that are not on it, and `bolted` things in the way. */
export function layOut(rng: Rng, bent: number, spare: number, bolted: number, out = MID): Layout {
  for (let tries = 0; tries < 20000; tries++) {
    const corners: { x: number; y: number; from: Point; to: Point }[] = [], used = new Map<string, 'corner' | 'x' | 'y'>(), key = (x: number, y: number) => `${x},${y}`;
    let x = MID, y = -1, d = WAYS[1], fine = true;
    for (let n = 0; n < bent && fine; n++) {
      const free: Point[] = [], over: Point[] = [];
      for (let k = 1; ; k++) { const q = { x: x + d.x * k, y: y + d.y * k }, was = used.get(key(q.x, q.y)); if (q.x < 0 || q.y < 0 || q.x >= COLS || q.y >= ROWS || was === 'corner' || was === (d.x ? 'x' : 'y')) break; over.push(q); if (!was) free.push(q); }
      const here = n === bent - 1 ? free.find((q) => q.x === out) : free[rng.int(Math.max(1, free.length))]; if (!here) { fine = false; break; }
      for (const q of over) { if (q.x === here.x && q.y === here.y) break; used.set(key(q.x, q.y), d.x ? 'x' : 'y'); }
      const to = n === bent - 1 ? WAYS[1] : d.x ? WAYS[rng.next() < 0.68 ? 1 : 3] : WAYS[rng.next() < 0.5 ? 0 : 2];
      corners.push({ ...here, from: d, to }); used.set(key(here.x, here.y), 'corner'); x = here.x; y = here.y; d = to;
    }
    if (!fine || d !== WAYS[1]) continue;
    for (let q = y + 1; q < ROWS; q++) if (used.get(key(out, q)) === 'corner' || used.get(key(out, q)) === 'y') fine = false; else used.set(key(out, q), 'y');
    if (!fine) continue;
    const empty: Point[] = []; for (let i = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++) if (!used.has(key(i, j))) empty.push({ x: i, y: j });
    if (empty.length < spare + bolted) continue;
    const take = () => empty.splice(rng.int(empty.length), 1)[0];
    const way = corners.map((c, i) => ({ crystal: i, turn: bends(c.from, c.to) }));
    const at = (q: Point, turn: number): Crystal => ({ x: q.x, y: q.y, turn, angle: turn, held: false });
    const crystals = corners.map((c, i) => at(c, rng.next() < 0.88 ? (way[i].turn + 1 + rng.int(3)) % 4 : way[i].turn)); for (let i = 0; i < spare; i++) crystals.push(at(take(), rng.int(4)));
    const posts = Array.from({ length: bolted }, take);
    if (fewest(crystals, posts, out) < (bent > 4 ? bent - 2 : bent)) continue;
    const ray = shine(crystals, posts, () => null, out); if (ray.end === 'barrel' || ray.through.length > 2) continue;
    const par = way.reduce((n, w) => n + quarters(crystals[w.crystal].turn, w.turn), 0); if (par < bent - 1) continue;
    return { crystals, posts, way, par, out };
  }
  throw new Error('no way through');
}

/**
 * The light of a Laser Cannon has to go around what is bolted into it, from crystal to crystal, and into the barrel. Turn them
 * until it does. Then it fires: three trays of crystals, three targets. A Laser Sentry goes after its target by itself, so its
 * barrel is somewhere else for every tray. Same seed and same input, same run.
 */
export class PrismRun {
  readonly kind = 'prism';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'turn' | 'fire' | 'done' = 'turn';
  round = 0;
  /** The column the barrel is behind, for every round. */
  readonly outs: readonly number[];
  layout: Layout;
  ray: Ray;
  turns = 0;
  /** When the light went into the barrel, for every round that is done. */
  inAt: number[] = [];
  burns: { kind: Burnt; at: number; round: number }[] = [];
  doneAt = Infinity; lateAt = Infinity;
  /** Seconds of the clock that have gone. It stands still while the cannon fires. */
  used = 0;
  /** For the keyboard: the crystal that the keys turn. */
  picked: number | null = null;
  private pars = 0; private stays = 0; private rests: { on: End; for: number } = { on: 'away', for: 0 }; private lit = 0;
  private rows: Record<'-1' | '1', Partial<Record<number, Burnt>>>;
  private events: PrismEvent[] = [];
  private rng: Rng;

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly what: PrismGun = 'lasercannon') {
    this.rules = PRISM[level]; this.seconds = this.rules.seconds; this.rng = new Rng(seed);
    const two = (): [number, number] => { const a = this.rng.int(3); return [a, a + 2 + this.rng.int(3 - a)]; }, [a, b] = two(), [c, d] = two(), swap = this.rng.next() < 0.5;
    this.rows = { '-1': { [a]: swap ? 'cake' : 'mug', [b]: swap ? 'mug' : 'cake' }, '1': { [c]: 'toaster', [d]: 'plant', 5: 'crew' } };
    const left = this.what === 'lasersentry' && this.rng.next() < 0.5; this.outs = this.what === 'lasersentry' ? [1, 4, 0].map((x) => (left ? COLS - 1 - x : x)) : [MID, MID, MID];
    this.layout = this.lay(); this.ray = this.look(); this.lit = this.ray.through.length;
  }
  private lay(): Layout { const { bent, spare, bolted } = this.rules, i = this.round, l = layOut(this.rng, bent[i], spare[i], bolted[i], this.outs[i]); this.pars += l.par; return l; }
  /** What stands beside a row, if anything. */
  beside = (side: -1 | 1, row: number): Burnt | null => this.rows[side < 0 ? '-1' : '1'][row] ?? null;
  /** The row something stands beside, and on which side. */
  spotOf(kind: Burnt): { side: -1 | 1; row: number } { for (const s of [-1, 1] as const) for (const [row, k] of Object.entries(this.rows[s < 0 ? '-1' : '1'])) if (k === kind) return { side: s, row: +row }; return { side: 1, row: 5 }; }
  private look(): Ray { return shine(this.layout.crystals, this.layout.posts, this.beside, this.layout.out); }

  get crystals(): Crystal[] { return this.layout.crystals; }
  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, this.seconds - this.used) : Infinity; }
  get late(): boolean { return this.lateAt < Infinity; }
  get open(): boolean { return this.phase === 'turn' && this.time >= OPENS && !this.late; }
  /** Nothing turns at the moment. */
  get still(): boolean { return this.crystals.every((c) => !c.held && c.angle === c.turn); }
  /** Seconds since the light went in, while that is all that happens. */
  get since(): number { return this.phase === 'turn' ? -1 : this.time - (this.inAt.at(-1) ?? this.time); }
  get aligned(): number { return this.inAt.length; }
  get called(): number { return this.time - this.doneAt; }
  get shut(): number { return this.called / ENDS[this.what].shuts; }
  get leaving(): number { return this.called - ENDS[this.what].leaves; }
  get ended(): boolean { return this.called >= ENDS[this.what].told; }
  get over(): boolean { return this.called >= ENDS[this.what].over; }
  burntAt(kind: Burnt): number { for (let i = this.burns.length - 1; i >= 0; i--) if (this.burns[i].kind === kind) return this.burns[i].at; return -1e5; }

  get result(): PrismResult {
    const { aligned, diver, timed, turns } = this, share = aligned / ROUNDS, par = Math.max(1, this.pars) * 1.6;
    const thrifty = Math.max(0, 1 - Math.max(0, turns - par) / (par * 1.5)), spare = !timed ? UNTIMED : aligned === ROUNDS ? Math.min(1, this.secondsLeft / this.seconds / QUICK) : 0;
    return { diver, aligned, rounds: ROUNDS, turns, burnt: [...new Set(this.burns.map((b) => b.kind))], score: 0.65 * share + 0.15 * share * thrifty + 0.2 * spare };
  }

  /** The crystal at a spot on the tray, or the nearest one that a finger can have meant. */
  at(p: Point): number | null {
    let best = 0.68, who: number | null = null;
    this.crystals.forEach((c, i) => { const far = Math.hypot(p.x - c.x, p.y - c.y); if (far < best) { best = far; who = i; } });
    return who;
  }
  /** A tap: a quarter turn, to the right unless told otherwise. */
  tap(i: number, by = -1): void { if (!this.open || !this.crystals[i]) return; this.crystals[i].turn += by; this.turns += Math.abs(by); this.events.push('prism-turn'); }
  /** A finger goes around one: it turns along, and falls into the nearest quarter when that lets go. */
  twist(i: number, by: number): void { const c = this.crystals[i]; if (!this.open || !c) return; if (!c.held) { c.held = true; c.angle = c.turn; } const was = Math.round(c.angle); c.angle += by; if (Math.round(c.angle) !== was) { this.turns++; this.events.push('prism-turn'); } }
  drop(i: number): void { const c = this.crystals[i]; if (c?.held) { c.held = false; c.turn = Math.round(c.angle); } }
  /** The next crystal that way, for the keyboard. */
  pick(dx: number, dy: number): void {
    const from = this.picked === null ? { x: MID, y: -0.5 } : this.crystals[this.picked]; let best = Infinity, who = this.picked;
    this.crystals.forEach((c, i) => { if (i === this.picked) return; const x = c.x - from.x, y = c.y - from.y, ahead = x * dx + y * dy, off = Math.abs(x * dy - y * dx); if (ahead <= 0.01) return; const far = ahead + off * 2; if (far < best) { best = far; who = i; } });
    this.picked = who;
  }

  /** One fixed tick. Returns what happened in it. */
  step(): PrismEvent[] {
    const dt = SHARED.tickSeconds, was = this.time, t = (this.time += dt), passed = (at: number) => was < at && t >= at;
    if (this.open) this.used += dt;
    let moved = false;
    for (const c of this.crystals) if (!c.held && c.angle !== c.turn) { const d = c.turn - c.angle, k = SPEED * dt * Math.max(1, Math.abs(d)); c.angle = Math.abs(d) <= k ? c.turn : c.angle + Math.sign(d) * k; moved = true; } else if (c.held) moved = true;
    if (moved) { this.ray = this.look(); if (this.still) { const n = this.ray.through.length; if (n > this.lit) this.events.push('prism-lit'); else if (n < this.lit) this.events.push('prism-lost'); this.lit = n; } }
    if (this.phase === 'turn' && !this.late) {
      if (this.open) this.singe(dt);
      this.stays = this.open && this.still && this.ray.end === 'barrel' ? this.stays + dt : 0;
      if (this.stays >= HELD) { this.phase = 'fire'; this.inAt.push(t); this.picked = null; this.events.push('prism-in'); }
      else if (this.timed) { const before = this.used - (this.open ? dt : 0); if (before < this.seconds - 5 && this.used >= this.seconds - 5) this.events.push('prism-last'); if (this.used >= this.seconds && this.stays === 0) { this.lateAt = t; this.phase = 'done'; this.doneAt = t + 0.9; for (const c of this.crystals) { c.turn = Math.round(c.angle); c.held = false; } this.events.push('prism-late'); } }
    } else if (this.phase === 'fire') {
      const at = this.inAt.at(-1)!;
      if (passed(at + CHARGE)) this.events.push('prism-fire');
      if (passed(at + CHARGE + 0.3)) this.events.push('prism-hit');
      if (this.aligned === ROUNDS) { if (t >= at + BURNS) { this.phase = 'done'; this.doneAt = at + BURNS + 0.3; } }
      else { if (passed(at + SWAP)) { this.round++; this.layout = this.lay(); this.ray = this.look(); this.lit = this.ray.through.length; this.stays = 0; this.events.push('prism-next'); } if (t >= at + NEXT) this.phase = 'turn'; }
    }
    const { shuts, leaves, told } = ENDS[this.what];
    if (passed(this.doneAt + shuts)) this.events.push('cannon-shut');
    if (this.what === 'lasersentry') { if (passed(this.doneAt + RISES)) this.events.push('sentry-up'); if (passed(this.doneAt + LOOKS)) this.events.push('sentry-looks'); }
    if (passed(this.doneAt + leaves)) this.events.push('cannon-away');
    if (passed(this.doneAt + told)) this.events.push('prism-told');
    const happened = this.events; this.events = [];
    return happened;
  }
  /** Light that rests on something for a while is noticed there. */
  private singe(dt: number): void {
    const { end } = this.ray; if (end !== this.rests.on) this.rests = { on: end, for: 0 };
    const before = this.rests.for; this.rests.for += dt; if (before >= SINGES || this.rests.for < SINGES) return;
    if (end !== 'mug' && end !== 'cake' && end !== 'toaster' && end !== 'plant' && end !== 'crew') return;
    if (this.burns.some((b) => b.kind === end && (b.round === this.round || end === 'plant' || end === 'cake'))) return;
    this.burns.push({ kind: end, at: this.time, round: this.round }); this.events.push(`burnt-${end}`);
  }
}
