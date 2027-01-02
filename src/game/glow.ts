import { GLOW, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type GlowEvent = 'glow-pull' | 'glow-warn' | 'glow-rage' | 'glow-snap' | 'glow-gulp' | 'glow-spit' | 'glow-done' | 'glow-late' | 'glow-in' | 'glow-dark' | 'glow-told' | 'quasar-away';

export interface Dot { x: number; y: number }
/** The light fights back: it is seen coming, then it is red for a while. */
export interface Rage { warnAt: number; at: number; endAt: number; /** Where it wants to go. */ way: Dot }

export interface GlowResult {
  diver: string;
  /** How much of the light is in the cannon. */
  gulps: number; total: number;
  /** How often it tore loose. */
  snaps: number;
  /** 0 to 1, for the pay. */
  score: number;
}

// One meter is one unit. Everything is in a plane that faces you: x to the right, y up from the floor.
export const OPENS = 1.4; // the camera has arrived
/** How big the light is at first, and before the last gulp. */
export const BIG = 0.42, SMALL = 0.2;
/** Where the light can be, all of it. */
export const FIELD = { left: -1.14, right: 1.14, high: 3.42 };
/** The cannon stands on end. This is the middle of the funnel in its muzzle. */
export const MOUTH: Dot = { x: 0.01, y: 1.36 };
/** How long the crew member is down after the light has torn loose, how long a gulp takes, and when in it the light gets smaller. */
export const DOWN = 1.15, GULP = 0.95, SWALLOWS = 0.4;
/** After the last gulp began: all of it is over the funnel, and then it is in. Seconds since it was done. */
export const UP = 0.4, IN = 1;
const NEAR = 0.07, BOLTS = 0.6, DARK = 1.9, TOLD = 4.9, LEAVES = 5.6, OVER = 7.9;
const SPARE = 0.4; // the share of the time a good one has left

/**
 * What a Quasar Cannon shoots is a very bright light, and somebody has to get it in there. A crew member holds it on a beam, and the finger
 * says where to. In the funnel the cannon takes a gulp of it, and what is left shoots out again, smaller and worse. Now and then it turns red
 * and fights: let go, or it tears loose. Same seed and same input, same run.
 */
export class GlowRun {
  readonly kind = 'glow';
  readonly seconds: number;
  readonly total: number;
  readonly rules;
  time = 0;
  /** The light: where it is, and how fast it moves. */
  at: Dot & { vx: number; vy: number } = { x: -0.1, y: 2.75, vx: 0, vy: 0 };
  gulps = 0;
  snaps = 0;
  /** When it tore loose last, when the last gulp began, and when it shot out of the funnel. */
  snapAt = -9; gulpAt = -9; spitAt = -9;
  rage: Rage | null = null;
  /** 0 to 1: how much more the beam can take. At 1 it is gone. */
  strain = 0;
  /** Where it should go, while a finger is down. */
  finger: Dot | null = null;
  /** For the arrow keys. */
  push: Dot = { x: 0, y: 0 };
  doneAt = Infinity;
  late = false;
  private keyed = false;
  private rng: Rng;
  private goal: Dot = { x: 0.2, y: 2.7 };
  /** Seconds of pulling until it fights again. */
  private calm: number;
  private was = false; private took = false;
  private events: GlowEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = GLOW[level];
    this.seconds = rules.seconds; this.total = rules.gulps; this.rng = new Rng(seed);
    this.calm = 1.1;
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.doneAt === Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  /** How big the light is with what is in the cannon already. */
  get size(): number { return BIG + (SMALL - BIG) * Math.min(1, this.gulps / (this.total - 1)); }
  /** 0, 1 and 2: it gets smaller, and worse. */
  get stage(): number { return Math.min(2, Math.floor((this.gulps / this.total) * 3)); }
  get gulping(): boolean { return this.time < this.gulpAt + GULP; }
  /** The crew member is on the floor. */
  get down(): boolean { return this.time < this.snapAt + DOWN; }
  /** The beam is on, and holds. */
  get pulling(): boolean { return this.open && !!this.finger && !this.down && !this.gulping; }
  /** It is red, and pulls. */
  get raging(): boolean { const r = this.rage; return !!r && this.time >= r.at; }
  /** It is about to. */
  get warning(): boolean { const r = this.rage; return !!r && this.time < r.at; }
  /** Seconds since it was done. Below zero: not yet. */
  get since(): number { return this.time - this.doneAt; }
  /** Seconds since the cannon went down its shaft. Below zero: not yet. */
  get leaving(): number { return this.since - LEAVES; }
  get ended(): boolean { return this.since >= TOLD; }
  get over(): boolean { return this.since >= OVER; }

  get result(): GlowResult {
    const { gulps, total, snaps } = this, share = gulps / total, used = Math.min(this.time, this.doneAt) - OPENS;
    const spare = !this.timed ? UNTIMED : gulps === total ? Math.max(0, Math.min(1, (1 - used / this.seconds) / SPARE)) : 0;
    return { diver: this.diver, gulps, total, snaps, score: 0.66 * share + 0.16 * share * Math.max(0, 1 - snaps / 4) + 0.18 * spare };
  }

  /** The light should come here. */
  pull(x: number, y: number): void { if (this.open) this.finger = { x, y }; }
  lift(): void { this.finger = null; }

  /** One fixed tick. Returns what happened in it. */
  step(): GlowEvent[] {
    const dt = SHARED.tickSeconds, was = this.since;
    this.time += dt;
    if (this.open) {
      const { push, at } = this;
      if (push.x || push.y) { this.keyed = true; this.pull(at.x + push.x * 0.6, at.y + push.y * 0.6); } else if (this.keyed) { this.keyed = false; this.lift(); }
      if (this.gulping) this.swallow(dt); else this.move(dt);
      if (this.pulling && !this.was) this.events.push('glow-pull');
      this.was = this.pulling;
      if (this.open && this.timed && this.time >= OPENS + this.seconds) { this.late = true; this.finish(); this.events.push('glow-late'); }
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

  private finish(): void { this.doneAt = this.time; this.lift(); this.rage = null; this.strain = 0; }

  private move(dt: number): void {
    const { at, goal, rng, rules, stage, time: t } = this, r = this.size, pulling = this.pulling, x = FIELD.right - r, high = FIELD.high - r, low = MOUTH.y + r * 0.75;
    const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), aim = (to: Dot, fast: number) => { const dx = to.x - at.x, dy = to.y - at.y, far = Math.hypot(dx, dy) || 1, v = fast * Math.min(1, far * 4); return [(dx / far) * v, (dy / far) * v]; };
    // Being pulled is what makes it angry.
    if (!this.rage && pulling) { this.calm -= dt; if (this.calm <= 0) { const way = at.x > 0.05 ? -1 : at.x < -0.05 ? 1 : rng.int(2) ? 1 : -1; this.rage = { warnAt: t, at: t + rules.warn, endAt: t + rules.warn + rules.lasts[stage], way: { x: way * 0.5, y: 0.86 } }; this.events.push('glow-warn'); } }
    const { rage } = this;
    if (rage && t >= rage.at && t - dt < rage.at) this.events.push('glow-rage');
    if (rage && t >= rage.endAt) { this.rage = null; this.calm = rules.every[stage] * (0.8 + 0.4 * rng.next()); }
    const red = this.raging;
    if (red && pulling) { this.strain += dt / rules.gives; if (this.strain >= 1) { this.tear(); return; } } else this.strain = Math.max(0, this.strain - dt * 3);
    if (Math.hypot(goal.x - at.x, goal.y - at.y) < 0.08) { goal.x = (rng.next() * 2 - 1) * x; goal.y = high - rng.next() * 0.5; }
    let [vx, vy] = [0, 0];
    const free = Math.max(t - this.spitAt < BOLTS ? 1 : 0, t - this.snapAt < BOLTS ? 1 : 0);
    if (free) [vx, vy] = aim(goal, 2); // out of there
    else if (red) { const k = pulling ? 0.16 : 0.5; vx = rage!.way.x * k; vy = rage!.way.y * k; }
    else if (pulling) [vx, vy] = aim(this.finger!, rules.pull[stage]);
    else [vx, vy] = aim(goal, rules.speed[stage]);
    const k = 1 - Math.exp(-(free ? 9 : 7) * dt); at.vx += (vx - at.vx) * k; at.vy += (vy - at.vy) * k;
    at.x = clamp(at.x + at.vx * dt, -x, x); at.y = clamp(at.y + at.vy * dt, low, high);
    if (pulling && !red && !free && Math.hypot(at.x - MOUTH.x, at.y - MOUTH.y) < r + NEAR) this.gulp();
  }

  private gulp(): void {
    this.gulpAt = this.time; this.took = false; this.rage = null; this.strain = 0; this.at.vx = this.at.vy = 0;
    if (this.gulps + 1 < this.total) return;
    this.gulps++; this.events.push('glow-done'); this.finish();
  }
  /** In the funnel: it is held there, gets smaller, and what does not go in comes out again at the top. */
  private swallow(dt: number): void {
    const { at } = this, t = this.time - this.gulpAt, k = 1 - Math.exp(-12 * dt);
    at.x += (MOUTH.x - at.x) * k; at.y += (MOUTH.y + this.size * 0.8 - at.y) * k;
    if (!this.took && t >= SWALLOWS) { this.took = true; this.gulps++; this.events.push('glow-gulp'); }
    if (t + dt >= GULP) { this.gulpAt = -9; this.spitAt = this.time; this.calm = this.rules.every[this.stage] * 0.75; this.goal = { x: (this.rng.int(2) ? 1 : -1) * (0.35 + 0.35 * this.rng.next()), y: FIELD.high - this.size - 0.25 * this.rng.next() }; this.events.push('glow-spit'); }
  }
  private tear(): void { this.snaps++; this.snapAt = this.time; this.strain = 0; this.rage = null; this.calm = this.rules.every[this.stage]; this.goal = { x: -0.3 + 0.6 * this.rng.next(), y: FIELD.high - this.size }; this.events.push('glow-snap'); }
}
