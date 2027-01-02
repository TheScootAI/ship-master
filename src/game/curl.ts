import { CURL, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type CurlEvent = 'curl-push' | 'curl-rep' | 'curl-turn' | 'curl-short' | 'curl-cheat' | 'curl-bonk' | 'curl-clang' | 'curl-half' | 'curl-swap' | 'curl-ready' | 'curl-last' | 'curl-done' | 'curl-late' | 'curl-pose' | 'curl-photo' | 'curl-door' | 'curl-step' | 'curl-yell' | 'curl-lie' | 'curl-told' | 'commando-away';
/** A green part of the way: its middle and half of how long it is, of the whole way. */
export interface Zone { at: number; half: number }
export interface CurlResult { diver: string; reps: number; total: number; /** How often the weight was caught in the green on its way back. */ clean: number; /** Chins, knees and half reps. */ slips: number; /** Around the thickest arm, in centimeters. */ arms: number; score: number }

export const OPENS = 1.6;
/** Two sets: curls by one of them, and then triceps pulldowns by the other one. */
export const SETS = 2;
/** From one of them to the other. */
export const SWAP = 2.3;
/** Seconds that somebody needs after a knock on the chin or the knees. */
export const DAZED = 0.85;
/** After the last rep: the way to the photo corner, the pose, the photo, and how long it is looked at. Then the door, what the general wants to know, what they say, and the end. */
export const PAN = 0.8, PANS = 1.3, POSED = 2.9, PHOTO = 3.5, LOOKED = 1.7, DOOR = 5.1, WALKS = 1.25, YELL = 5.5, LIE = 10.5;
const TOLD = 12.3, LEAVES = 12.5, OVER = 14.7;
export const OVER_AT = OVER;
/** Around a noodle, and how much there can be on top of that, in centimeters. */
const NOODLE = 21, GROWS = 37;
const SPARE = 0.45, TWITCH = 0.14;

/**
 * Pumping up before anybody may hold the Commando. Hold to lift, let go while the weight is in the green, and push again while it is in the green on
 * its way back. Same seed and same input, same run.
 */
export class CurlRun {
  readonly kind = 'curl';
  readonly rules;
  readonly seconds: number;
  /** In each set, and in both. */
  readonly reps: number; readonly total: number;
  time = 0;
  set = 0;
  /** Reps that count, for each set, and how many of them had a good turn at the other end. */
  done: number[] = [0, 0]; turned: number[] = [0, 0];
  /** How far the weight is: 0 at rest, 1 as far as an arm goes. */
  p = 0;
  held = false;
  /** This one has counted, and it has to come back first. */
  spent = false;
  slips = 0;
  /** What went last, and when. */
  last: { what: 'rep' | 'turn' | 'short' | 'over' | 'cheat' | 'bonk' | 'clang' | 'none'; at: number } = { what: 'none', at: -9 };
  bonkAt = -9; swapAt = Infinity; doneAt = Infinity; late = false; used = 0;
  private tops: Zone[]; private lows: Zone[];
  private events: CurlEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = CURL[level], rng = new Rng(seed);
    this.seconds = rules.seconds; this.reps = rules.reps; this.total = rules.reps * SETS;
    const n = this.total;
    this.tops = Array.from({ length: n }, (_, i) => ({ at: i % rules.reps ? 0.68 + 0.15 * rng.next() : 0.78, half: rules.green }));
    this.lows = Array.from({ length: n }, () => ({ at: 0.15 + 0.09 * rng.next(), half: rules.green * 0.95 }));
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, this.seconds - this.used) : Infinity; }
  /** It is up to the player, and the clock runs. */
  get open(): boolean { return this.time >= OPENS && this.swapAt === Infinity && this.doneAt === Infinity; }
  get dazed(): boolean { return this.time < this.bonkAt + DAZED; }
  get count(): number { return this.done[0] + this.done[1]; }
  get since(): number { return this.time - this.doneAt; }
  get leaving(): number { return this.since - LEAVES; }
  get ended(): boolean { return this.since >= TOLD; }
  get over(): boolean { return this.since >= OVER; }
  get good(): boolean { return this.count === this.total; }
  private get nth(): number { return Math.min(this.total - 1, this.set * this.reps + Math.min(this.reps - 1, this.done[this.set])); }
  /** Where to let go, and where to push again. */
  get top(): Zone { return this.tops[this.nth]; }
  get low(): Zone { return this.lows[this.nth]; }
  /** How tired those arms are, 0 to 1. */
  get tired(): number { return this.done[this.set] / this.reps; }
  /** Of the whole way, in a second. It gets faster with every rep. */
  get rises(): number { const [a, b] = this.rules.rise; return a + (b - a) * this.tired; }
  get falls(): number { const [a, b] = this.rules.fall; return a + (b - a) * this.tired; }
  inside(z: Zone): boolean { return Math.abs(this.p - z.at) <= z.half; }
  /** Whether it is time to let go, or to push. */
  get now(): boolean { return this.open && !this.dazed && (this.held ? !this.spent && this.inside(this.top) : this.p > 0 && this.spentOrDown && this.inside(this.low)); }
  private get spentOrDown(): boolean { return ['rep', 'short', 'over'].includes(this.last.what); }
  /** How big the arms of one of them have got, 0 to 1. */
  pump(i: number): number { return Math.min(1, (this.done[i] / this.reps) * 0.86 + 0.14 * (this.turned[i] / (this.reps - 1))); }
  /** Around the arm of whoever has them out. */
  get arms(): number { return this.around(this.pump(this.set)); }
  private around(size: number): number { return Math.round(NOODLE + GROWS * size); }

  get result(): CurlResult {
    const { count, total, slips } = this, clean = this.turned[0] + this.turned[1], share = count / total;
    const spare = !this.timed ? UNTIMED : this.good ? Math.max(0, Math.min(1, (1 - this.used / this.seconds) / SPARE)) : 0;
    return { diver: this.diver, reps: count, total, clean, slips, arms: this.around(Math.max(this.pump(0), this.pump(1))), score: 0.52 * share + 0.2 * (clean / (total - SETS)) + 0.1 * share * Math.max(0, 1 - slips / 6) + 0.18 * spare };
  }

  private note(what: CurlRun['last']['what'], e: CurlEvent): void { this.last = { what, at: this.time }; this.events.push(e); }
  /** The thumb comes down: up it goes, or down, whichever is the hard way. */
  press(): void {
    if (!this.open || this.held || this.dazed) return;
    this.held = true;
    if (this.p > 0 && this.spent) { this.slips++; this.note('cheat', 'curl-cheat'); return; }
    if (this.p > 0 && this.last.what === 'rep' && this.inside(this.low)) { this.turned[this.set]++; this.note('turn', 'curl-turn'); return; }
    this.events.push('curl-push');
  }
  release(): void {
    if (!this.held) return;
    this.held = false; if (!this.open) return;
    const { top } = this;
    if (this.spent) return;
    if (!this.inside(top)) { if (this.p > TWITCH) this.note(this.p < top.at ? 'short' : 'over', 'curl-short'); return; }
    this.spent = true; this.done[this.set]++; this.note('rep', 'curl-rep');
    const n = this.done[this.set];
    if (n === this.reps) { if (this.set + 1 < SETS) { this.swapAt = this.time; this.events.push('curl-swap'); } else { this.finish(); this.events.push('curl-done'); } }
    else if (n === this.reps - 1) this.events.push('curl-last'); else if (n === this.reps >> 1) this.events.push('curl-half');
  }

  /** One fixed tick. Returns what happened in it. */
  step(): CurlEvent[] {
    const dt = SHARED.tickSeconds, was = this.since;
    this.time += dt;
    if (this.held && this.open) {
      this.p += this.rises * dt;
      if (this.p >= 1) { this.p = 1; this.held = false; this.spent = false; this.bonkAt = this.time; this.slips++; this.note('bonk', 'curl-bonk'); }
    } else if (this.p > 0) {
      this.p = Math.max(0, this.p - this.falls * (this.dazed ? 1.6 : 1) * dt);
      if (this.p <= this.low.at + this.low.half) this.spent = false;
      if (this.p === 0 && this.open && !this.dazed) this.note('clang', 'curl-clang'); // it rests, and nothing is lost but the swing of it
    }
    if (this.time >= this.swapAt + SWAP) { this.swapAt = Infinity; this.set++; this.p = 0; this.spent = false; this.last = { what: 'none', at: this.time }; this.events.push('curl-ready'); }
    if (this.timed && this.open) { this.used += dt; if (this.used >= this.seconds) { this.late = true; this.finish(); this.events.push('curl-late'); } }
    const passed = (at: number) => was < at && this.since >= at;
    if (passed(PAN)) this.events.push('curl-pose');
    if (passed(PHOTO)) this.events.push('curl-photo');
    if (passed(DOOR)) this.events.push('curl-door');
    for (let i = 0; i < 3; i++) if (passed(DOOR + 0.1 + i * 0.4)) this.events.push('curl-step');
    if (passed(YELL)) this.events.push('curl-yell');
    if (passed(LIE)) this.events.push('curl-lie');
    if (passed(TOLD)) this.events.push('curl-told');
    if (passed(LEAVES)) this.events.push('commando-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }
  private finish(): void { this.doneAt = this.time; this.held = false; this.swapAt = Infinity; }
}
