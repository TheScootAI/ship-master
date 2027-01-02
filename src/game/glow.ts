import { GLOW, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type GlowEvent = 'glow-ring' | 'glow-snap' | 'glow-warn' | 'glow-flare' | 'glow-loose' | 'glow-smaller' | 'glow-done' | 'glow-late' | 'glow-in' | 'glow-dark' | 'glow-told' | 'quasar-away';

export interface Dot { x: number; y: number }
/** A tongue of light: first the spot it will come out of gets hot, and then it is out for a while. */
export interface Flare { id: number; angle: number; warnAt: number; outAt: number; endAt: number; /** How fast it goes around, in radians a second. */ sweep: number; told: boolean }

export interface GlowResult {
  diver: string;
  rings: number; total: number;
  /** How often the light burned through the line. */
  snaps: number;
  /** 0 to 1, for the pay. */
  score: number;
}

// One meter is one unit. The light hangs in a plane that faces you: x to the right, y up from the floor, and the cannon lies under it.
export const OPENS = 1.4; // the camera has arrived
/** How big the light is at first, and when all the rings are on. */
export const BIG = 0.5, SMALL = 0.17;
/** Where a finger has room, and how much of that stays free beside the light. */
export const FIELD = { left: -1.14, right: 1.14, low: 1.0, high: 3.2 }, BESIDE = 0.34;
/** How far a tongue comes out, and half of how wide it is. */
export const REACH = 0.4, WIDE = 0.055;
/** Seconds without a line after the light has burned through it. */
export const BURNT = 0.35;
const SLACK = 0.5; // a ring is closed this many radians early: a thumb hides the place where it began
const LONG = 7, STEP = 0.025; // the longest line, and how far apart its points are
const NEAR = 0.015; // from the line to the light
const GROWS = 0.13, SHRINKS = 0.2;
/** After the last ring: the cannon looks up, the light goes in, the cannon lies down again. Seconds since it was done. */
export const UP = 0.8, IN = 1.5, DOWN = 2.3;
const DARK = 2.5, TOLD = 4.9, LEAVES = 5.6, OVER = 7.9;
const SPARE = 0.35; // the share of the time a good one has left

const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** From a point to a piece of the line. */
const off = (px: number, py: number, a: Dot, b: Dot): number => { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, k = l ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l)) : 0; return Math.hypot(a.x + dx * k - px, a.y + dy * k - py); };

/**
 * What a Quasar Cannon shoots is a very bright light, and somebody has to get it in there. Draw rings around it: each one holds it
 * tighter, and when it is small enough it fits. It does not like that, and burns through any line that it can reach. Same seed and same input, same run.
 */
export class GlowRun {
  readonly kind = 'glow';
  readonly seconds: number;
  readonly total: number;
  readonly rules;
  time = 0;
  /** The light: where it is, and how fast it moves. */
  at: Dot & { vx: number; vy: number } = { x: 0, y: 2.1, vx: 0, vy: 0 };
  rings = 0;
  /** When each ring that is on closed, and how it was drawn: how big, and which way around. */
  closed: { at: number; r: number; way: number }[] = [];
  looseAt = -9;
  snaps = 0;
  /** When the line broke last, when all of it was gone, and what burned. */
  brokeAt = -9; snapAt = -9; snapped: Dot[] = [];
  flares: Flare[] = [];
  /** The line behind the finger. */
  line: Dot[] = [];
  /** How far around the light the line goes, 0 to 1. */
  round = 0;
  finger: Dot | null = null;
  /** For the arrow keys: which way around, and whether far out. */
  turn = 0; wide = false;
  doneAt = Infinity;
  late = false;
  private rng: Rng;
  private goal: Dot = { x: 0, y: 2.1 };
  private nextFlare: number;
  private seen = 0;
  private way = 1;
  private events: GlowEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = GLOW[level];
    this.seconds = rules.seconds; this.total = rules.rings; this.rng = new Rng(seed);
    this.nextFlare = OPENS + 1.6;
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.doneAt === Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  /** How big the light is with the rings that are on. */
  get size(): number { return BIG + (SMALL - BIG) * (this.rings / this.total); }
  /** 0, 1 and 2: it gets smaller, and worse. */
  get stage(): number { return Math.min(2, Math.floor((this.rings / this.total) * 3)); }
  /** Seconds since it was done. Below zero: not yet. */
  get since(): number { return this.time - this.doneAt; }
  /** Seconds since the cannon went down its shaft. Below zero: not yet. */
  get leaving(): number { return this.since - LEAVES; }
  get ended(): boolean { return this.since >= TOLD; }
  get over(): boolean { return this.since >= OVER; }

  get result(): GlowResult {
    const { rings, total, snaps } = this, share = rings / total, used = Math.min(this.time, this.doneAt) - OPENS;
    const spare = !this.timed ? UNTIMED : rings === total ? Math.max(0, Math.min(1, (1 - used / this.seconds) / SPARE)) : 0;
    return { diver: this.diver, rings, total, snaps, score: 0.68 * share + 0.14 * share * Math.max(0, 1 - snaps / 8) + 0.18 * spare };
  }

  /** How far a tongue is out, 0 to 1. */
  out(f: Flare): number { const t = this.time; return t < f.outAt || t >= f.endAt ? 0 : Math.min(1, (t - f.outAt) / GROWS, (f.endAt - t) / SHRINKS); }

  /** The finger is here. */
  draw(x: number, y: number): void {
    if (!this.open) return;
    this.finger = { x, y }; this.stretch();
  }
  lift(): void { this.finger = null; this.line = []; this.round = 0; }

  /** One fixed tick. Returns what happened in it. */
  step(): GlowEvent[] {
    const dt = SHARED.tickSeconds, was = this.since;
    this.time += dt;
    if (this.open) {
      this.drift(dt);
      this.blaze();
      if (this.turn) this.spin(dt);
      this.burn();
      const last = Math.max(this.closed.at(-1)?.at ?? OPENS, this.looseAt, this.snapAt);
      if (this.time > last + this.rules.holds && this.rings % (this.total / 3) > 0) { this.rings--; this.closed.pop(); this.looseAt = this.time; this.events.push('glow-loose'); }
      if (this.timed && this.time >= OPENS + this.seconds) { this.late = true; this.finish(); this.events.push('glow-late'); }
    }
    const passed = (at: number) => was < at && this.since >= at;
    if (passed(IN)) this.events.push('glow-in');
    if (passed(DARK)) this.events.push('glow-dark');
    if (passed(TOLD)) this.events.push('glow-told');
    if (passed(LEAVES)) this.events.push('quasar-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private finish(): void { this.doneAt = this.time; this.lift(); this.flares = this.flares.filter((f) => this.out(f) > 0).map((f) => ({ ...f, endAt: Math.min(f.endAt, this.time + SHRINKS) })); this.turn = 0; }

  /** It wanders, and the smaller it is the faster. */
  private drift(dt: number): void {
    const { at, goal, rng } = this, fast = this.rules.speed[this.stage], r = this.size + BESIDE, x = Math.max(0.02, FIELD.right - r), low = FIELD.low + r, high = FIELD.high - r;
    const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), gx = goal.x - at.x, gy = goal.y - at.y, far = Math.hypot(gx, gy);
    if (far < 0.06) { goal.x = (rng.next() * 2 - 1) * x; goal.y = low + rng.next() * (high - low); return; }
    const k = 1 - Math.exp(-3 * dt), slow = Math.min(1, far * 5); at.vx += ((gx / far) * fast * slow - at.vx) * k; at.vy += ((gy / far) * fast * slow - at.vy) * k;
    at.x = clamp(at.x + at.vx * dt, -x, x); at.y = clamp(at.y + at.vy * dt, low, high);
    goal.x = clamp(goal.x, -x, x); goal.y = clamp(goal.y, low, high);
  }

  /** Tongues of light: the first one goes where the finger is going. */
  private blaze(): void {
    const { time: t, rules, rng, stage } = this;
    for (const f of this.flares) { if (!f.told && t >= f.outAt) { f.told = true; this.events.push('glow-flare'); } if (t >= f.outAt) f.angle += f.sweep * SHARED.tickSeconds; }
    this.flares = this.flares.filter((f) => t < f.endAt);
    if (t < this.nextFlare) return;
    const n = rules.tongues[stage], f = this.finger, first = f ? Math.atan2(f.y - this.at.y, f.x - this.at.x) + this.way * (0.5 + rng.next() * 1.3) : rng.next() * 6.283, sweep = rules.sweep[stage] * (rng.int(2) ? 1 : -1);
    for (let i = 0; i < n; i++) this.flares.push({ id: this.seen++, angle: first + (i * 6.283) / n + (i ? (rng.next() - 0.5) * 0.7 : 0), warnAt: t, outAt: t + rules.warn, endAt: t + rules.warn + rules.lasts, sweep, told: i > 0 });
    this.nextFlare = t + rules.every[stage] * (0.85 + 0.3 * rng.next());
    this.events.push('glow-warn');
  }

  private spin(dt: number): void {
    const { at, finger: f } = this, a = (f ? Math.atan2(f.y - at.y, f.x - at.x) : Math.PI / 2) - this.turn * 4.4 * dt, r = this.size + (this.wide ? REACH + 0.12 : 0.17);
    this.draw(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r);
  }

  /** Whether the light is here, its tongues too. */
  private hot(a: Dot, b: Dot): boolean {
    const { at, size } = this;
    if (off(at.x, at.y, a, b) < size + NEAR) return true;
    for (const f of this.flares) {
      const k = this.out(f); if (k < 0.15) continue;
      const c = Math.cos(f.angle), s = Math.sin(f.angle);
      for (let d = size; d <= size + REACH * k; d += WIDE) if (off(at.x + c * d, at.y + s * d, a, b) < WIDE * (1.15 - 0.55 * ((d - size) / REACH))) return true;
    }
    return false;
  }

  /** The line gets longer, and maybe that was all the way around. */
  private stretch(): void {
    const f = this.finger!, { line } = this, last = line.at(-1);
    if (this.time < this.snapAt + BURNT) return;
    if (!last) { if (!this.hot(f, f)) line.push({ ...f }); return; }
    if (Math.hypot(f.x - last.x, f.y - last.y) < STEP) return;
    if (this.hot(last, f)) { this.snap(); return; }
    line.push({ ...f });
    let long = 0; for (let i = line.length - 1; i > 0; i--) { long += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y); if (long > LONG) { line.splice(0, i); break; } }
    this.measure();
  }
  private measure(): void {
    const { line, at } = this;
    // How far around: from the finger back along the line, until it has gone all the way.
    let sum = 0, most = 0, mean = 0;
    for (let i = line.length - 1; i > 0; i--) {
      const a = line[i], b = line[i - 1]; sum += near(Math.atan2(a.y - at.y, a.x - at.x) - Math.atan2(b.y - at.y, b.x - at.x)); mean += Math.hypot(a.x - at.x, a.y - at.y);
      if (Math.abs(sum) > Math.abs(most)) most = sum;
      if (Math.abs(sum) >= Math.PI * 2 - SLACK) { this.close(mean / (line.length - i), Math.sign(sum)); return; }
    }
    this.way = Math.sign(most) || 1; this.round = Math.min(1, Math.abs(most) / (Math.PI * 2 - SLACK));
  }

  private close(r: number, way: number): void {
    const before = this.stage;
    this.line = [{ ...this.finger! }]; this.round = 0; this.rings++; this.closed.push({ at: this.time, r, way });
    this.events.push('glow-ring');
    if (this.rings >= this.total) { this.finish(); this.events.push('glow-done'); return; }
    if (this.stage > before) this.events.push('glow-smaller');
  }

  /** What the light can reach now. */
  private burn(): void {
    const { line } = this;
    for (let i = line.length - 1; i > 0; i--) if (this.hot(line[i - 1], line[i])) { const f = line[line.length - 1]; this.snap(Math.hypot(f.x - line[i].x, f.y - line[i].y) < 0.13 ? line.length : i); return; }
    if (this.finger && !line.length) this.stretch(); // it begins again under the finger
  }
  /** It burns through: what is behind that spot is gone. At the finger, all of it is, and the finger has to wait a moment. */
  private snap(i = this.line.length): void {
    this.snapped = this.line.slice(0, i + 1); this.line = this.line.slice(i); const again = this.time < this.brokeAt + 0.5; if (!again) this.snaps++; this.brokeAt = this.time; if (!this.line.length) { this.round = 0; this.snapAt = this.time; } else this.measure();
    if (!again) this.events.push('glow-snap'); // one tongue is one burn
  }
}
