import { LATCH, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type LatchEvent = 'latch-grab' | 'latch-ready' | 'latch-lock' | 'latch-half' | 'latch-last' | 'latch-back' | 'latch-miss' | 'latch-done' | 'latch-late' | 'latch-rib' | 'latch-hum' | 'latch-fire' | 'latch-told' | 'railgun-away';
/** Why a rail got away: let go beside the catch, pulled past it, or held for too long. */
export type Slip = 'early' | 'far' | 'tired';

export interface Rail {
  /** How many of its catches hold it. */
  locks: number;
  /** How far down it is, in meters. */
  depth: number;
  /** The thumb that has it: where that began, where it is, and for how long it has been pulling. */
  thumb: { from: number; at: number; held: number } | null;
  /** When it was let go last, from how deep, and whether it went flying. */
  freeAt: number; freeFrom: number; flew: boolean;
  lockedAt: number; slip: Slip;
  /** When the catch last had it, for a thumb that slides a little while it lifts. */
  hadAt: number;
  /** Where in its swing the next catch is. */
  swing: number;
}

export interface LatchResult { diver: string; locks: number; total: number; /** How often a rail went flying. */ misses: number; /** 0 to 1, for the pay. */ score: number }

export const OPENS = 1.5; // the camera has arrived
/** How far a rail goes down in all, in meters. */
export const TRAVEL = 0.525;
/** How far past its catch a rail can be pulled before it gets away. */
export const PAST = 0.062;
/** Seconds that a rail is in the air, and how far over where it belongs it gets. */
export const FLIGHT = 0.85, LEAP = 0.29;
/** After the last catch: the clamps close, it hums, it fires once. Seconds since then. */
export const RIBS = 0.2, RIB = 0.05, CLAMPS = 11, HUM = 1, FIRE = 2.35;
const TOLD = 4.7, LEAVES = 5.4, OVER = 7.6;
const SETTLE = 0.4; // after a small pull
const GRACE = 0.07, SPARE = 0.35;

/**
 * Two rails stick out of a Railgun, and each has to go down onto its springs, catch by catch. Pull one down and let go while the catch is around it.
 * Beside it, the spring wins. Same seed and same input, same run.
 */
export class LatchRun {
  readonly kind = 'latch';
  readonly rules;
  readonly seconds: number;
  /** Catches for each rail, and for both. */
  readonly catches: number; readonly total: number;
  /** From one catch to the next. */
  readonly step_: number;
  time = 0;
  rails: [Rail, Rail];
  misses = 0;
  /** What went wrong last, and when. */
  last: { rail: number; slip: Slip; at: number } = { rail: 0, slip: 'early', at: -9 };
  /** For the arrow keys: which rail, and whether the key is down. */
  side = 0; pulling = false;
  doneAt = Infinity;
  late = false;
  private events: LatchEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = LATCH[level], rng = new Rng(seed);
    this.seconds = rules.seconds; this.catches = rules.catches; this.total = rules.catches * 2; this.step_ = TRAVEL / rules.catches;
    const rail = (): Rail => ({ locks: 0, depth: 0, thumb: null, freeAt: -9, freeFrom: 0, flew: false, lockedAt: -9, slip: 'early', hadAt: -9, swing: rng.next() * 6.283 });
    this.rails = [rail(), rail()];
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.doneAt === Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get locks(): number { return this.rails[0].locks + this.rails[1].locks; }
  /** Seconds since it was done. Below zero: not yet. */
  get since(): number { return this.time - this.doneAt; }
  get leaving(): number { return this.since - LEAVES; }
  get ended(): boolean { return this.since >= TOLD; }
  get over(): boolean { return this.since >= OVER; }
  get good(): boolean { return this.locks === this.total; }

  get result(): LatchResult {
    const { locks, total, misses } = this, share = locks / total, used = Math.min(this.time, this.doneAt) - OPENS;
    const spare = !this.timed ? UNTIMED : locks === total ? Math.max(0, Math.min(1, (1 - used / this.seconds) / SPARE)) : 0;
    return { diver: this.diver, locks, total, misses, score: 0.64 * share + 0.18 * share * Math.max(0, 1 - misses / 7) + 0.18 * spare };
  }

  /** Where a rail stays by itself. */
  base(r: Rail): number { return r.locks * this.step_; }
  /** The middle of the next catch. It goes up and down, and more so further down. */
  catchAt(r: Rail): number { const n = Math.min(r.locks, this.catches - 1); return (n + 1) * this.step_ + this.rules.sways[n] * Math.sin(r.swing); }
  /** Whether the next catch is around it now. */
  ready(r: Rail): boolean { return !!r.thumb && Math.abs(r.depth - this.catchAt(r)) <= this.rules.room; }
  /** In the air, or still shaking: nobody can hold it. */
  loose(r: Rail): boolean { return r.flew && this.time < r.freeAt + FLIGHT; }
  /** How tired the thumb is, 0 to 1. */
  strain(r: Rail): number { return r.thumb ? Math.min(1, r.thumb.held / this.rules.holds) : 0; }
  /** How many centimeters of thumb one of rail takes: the springs get stronger. */
  stiff(r: Rail): number { return 1.25 + 0.14 * r.locks; }

  /** A thumb takes the handle of a rail. `y` is how high it is, in meters. */
  grab(i: number, y: number): boolean {
    const r = this.rails[i];
    if (!this.open || r.thumb || r.locks >= this.catches || this.loose(r)) return false;
    r.thumb = { from: y + (r.depth - this.base(r)) * this.stiff(r), at: y, held: 0 }; r.hadAt = -9; this.events.push('latch-grab');
    return true;
  }
  pull(i: number, y: number): void { const { thumb } = this.rails[i]; if (thumb) thumb.at = y; }
  letGo(i: number): void {
    const r = this.rails[i]; if (!r.thumb) return;
    if (this.ready(r) || this.time - r.hadAt < GRACE) { this.lock(r); return; }
    const far = r.depth - this.base(r);
    if (far < this.step_ * 0.45) { this.free(r, false); this.events.push('latch-back'); } else this.lose(i, r.depth > this.catchAt(r) ? 'far' : 'early');
  }

  /** One fixed tick. Returns what happened in it. */
  step(): LatchEvent[] {
    const dt = SHARED.tickSeconds, was = this.since;
    this.time += dt;
    if (this.open) {
      if (this.pulling) { const r = this.rails[this.side]; if (!r.thumb) this.grab(this.side, 0); if (r.thumb) r.thumb.at -= 0.2 * dt; }
      this.rails.forEach((r, i) => { r.swing += this.rules.pace[Math.min(r.locks, this.catches - 1)] * dt; this.move(r, i, dt); });
      if (this.timed && this.time >= OPENS + this.seconds) { this.late = true; this.finish(); this.events.push('latch-late'); }
    } else this.rails.forEach((r, i) => this.move(r, i, dt));
    const passed = (at: number) => was < at && this.since >= at;
    if (this.good) for (let i = 0; i < CLAMPS; i++) if (passed(RIBS + i * RIB)) this.events.push('latch-rib');
    if (passed(HUM)) this.events.push('latch-hum');
    if (passed(FIRE)) this.events.push('latch-fire');
    if (passed(TOLD)) this.events.push('latch-told');
    if (passed(LEAVES)) this.events.push('railgun-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private move(r: Rail, i: number, dt: number): void {
    const base = this.base(r);
    if (r.thumb) {
      const before = this.ready(r), goal = base + Math.max(0, r.thumb.from - r.thumb.at) / this.stiff(r);
      r.depth += (goal - r.depth) * (1 - Math.exp(-26 * dt));
      if (r.depth - base > this.step_ * 0.3) r.thumb.held += dt;
      if (this.ready(r)) { r.hadAt = this.time; if (!before) this.events.push('latch-ready'); }
      if (r.depth > this.catchAt(r) + PAST) this.lose(i, 'far'); else if (r.thumb.held >= this.rules.holds) this.lose(i, 'tired');
      return;
    }
    const t = this.time - r.freeAt;
    if (r.flew && t < FLIGHT) {
      // Up through everything, and then it falls back onto its last catch and bounces once.
      const top = base - LEAP, UP = 0.13, DOWN = 0.52;
      if (t < UP) r.depth = r.freeFrom + (top - r.freeFrom) * Math.sin((t / UP) * 1.5708);
      else if (t < DOWN) r.depth = top + (base - top) * ((t - UP) / (DOWN - UP)) ** 2;
      else r.depth = base - 0.035 * Math.sin(((t - DOWN) / (FLIGHT - DOWN)) * Math.PI);
    } else if (!r.flew && t < SETTLE) r.depth = base + (r.freeFrom - base) * Math.exp(-t * 14) * Math.cos(t * 42);
    else r.depth += (base - r.depth) * (1 - Math.exp(-22 * dt));
  }

  private free(r: Rail, flew: boolean): void { r.thumb = null; r.freeAt = this.time; r.freeFrom = r.depth; r.flew = flew; }
  private lose(i: number, slip: Slip): void { const r = this.rails[i]; this.free(r, true); r.slip = slip; this.misses++; this.last = { rail: i, slip, at: this.time }; this.events.push('latch-miss'); }
  private lock(r: Rail): void {
    r.thumb = null; r.flew = false; r.freeAt = -9; r.locks++; r.lockedAt = this.time; r.swing = r.swing * 1.7 + 1;
    this.events.push('latch-lock');
    if (this.good) { this.finish(); this.events.push('latch-done'); } else if (this.locks === this.total - 1) this.events.push('latch-last'); else if (this.locks === this.total / 2) this.events.push('latch-half');
  }
  private finish(): void { this.doneAt = this.time; this.pulling = false; for (const r of this.rails) if (r.thumb) this.free(r, false); }
}
