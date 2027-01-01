import { BELL, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type BellEvent = 'bell-tap' | 'bell-charged' | 'bell-swing' | 'bell-hit' | 'bell-foot' | 'bell-top' | 'bell-down' | 'barrel-comes' | 'barrel-here' | 'charge-grabbed' | 'charge-on' | 'bell-bang' | 'bell-flush' | 'bell-duck' | 'bell-pod' | 'charge-in' | 'hammer-in' | 'bell-last' | 'bell-late' | 'bell-shut' | 'hammer-away' | 'bell-told';
/** Tapping up strength, waiting for the green, the swing and what comes of it, a barrel on its way, a charge to put on, and packing. */
export type BellPhase = 'charge' | 'aim' | 'swing' | 'barrel' | 'fit' | 'pack' | 'done';
export interface Swing { at: number; /** 0 to 1: how close to the middle of the green. */ good: number; clean: boolean; /** Of the way up to the bell. */ height: number }
export interface BellResult { diver: string; /** The best hit, of 500. */ best: number; /** Whether the bell has rung at last. */ rang: boolean; charges: number; total: number; score: number }

export const OPENS = 2;
/** So many honest hits, and then one with a charge on. */
export const TRIES = 3;
export const POINTS = 500;
/** What the best hit of each try gets to. The bell is at 1, and nobody has ever been there. */
export const TOPS = [0.93, 0.972, 0.998];
/** As many as the real one comes with, and the hammer itself has the last place. */
export const CHARGES = 10, HAMMER = CHARGES;
/** Seconds: from the start of a swing to the pad, how long he needs afterwards, the walk with the barrel, and the last bit onto the hammer or into the pod. */
export const HIT = 0.3, WAITS = 0.45, WALKS = 2.7, FLIES = 0.34;
/** After the charge has gone off: at the bell, through the ceiling, what falls out of there, and time to pack. */
export const RINGS = 0.1, FLUSH = 0.8, DUCK = 1.7, BLAST = 4.3;
/** The camera goes to the pod and it opens; and at the end it shuts, leaves, the words come up, and it is over. */
export const UNLOCKS = 1.2, SHUTS = 0.55, LEAVES = 1.25, TOLD = 1.8, OVER = 4.4;
const DEAF = 0.3, CALM = 0.2, AGAIN = 0.95; // who is still tapping when the needle starts does not swing: seconds at first, since the last tap, and at most
const QUICK = 0.62; // the part of the time a skilled player needs

/**
 * The Breaching Hammer is tested on the strength tester of the crew's own fair. Tap fast to charge up, then tap once more when the
 * needle is in the green. The bell never rings, however good that was, until somebody finds out about the explosive charges. Then
 * hammer and charges go into the pod. Same seed and same input, same run.
 */
export class BellRun {
  readonly kind = 'bell';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: BellPhase = 'charge';
  /** When this phase began. */
  since = 0;
  /** 0 to TRIES - 1, and TRIES for the one with a charge on. */
  round = 0;
  power = 0; tappedAt = -9;
  swings: Swing[] = [];
  /** When a charge went onto the hammer, and when it went off. */
  fittedAt = Infinity; bangAt = Infinity;
  /** When each of the things for the pod was put in: the charges, and then the hammer. */
  packed: number[] = Array(CHARGES + 1).fill(Infinity);
  /** The pod is full, or has to go. */
  doneAt = Infinity; late = false;
  /** How much of the time is gone. Only what the player does takes any. */
  used = 0;
  private greens: number[];
  private events: BellEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = BELL[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    this.greens = Array.from({ length: TRIES + 1 }, (_, i) => (i === TRIES ? 0.56 : 0.5 + 0.3 * rng.next()));
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, this.seconds - this.used) : Infinity; }
  /** The one with the charge. */
  get loaded(): boolean { return this.round === TRIES; }
  /** The middle of the green part and half of its width. With a charge on, nearly anything will do. */
  get green(): { at: number; half: number } { return { at: this.greens[this.round], half: this.loaded ? 0.38 : this.rules.green[this.round] }; }
  /** Where the needle is, 0 to 1. It goes back and forth. */
  get needle(): number { const k = ((this.time - this.since) / this.rules.sweep) % 2; return k < 1 ? k : 2 - k; }
  get swing(): Swing | null { return this.swings[this.swings.length - 1] ?? null; }
  /** Whether a tap swings the hammer now. */
  get ready(): boolean { const t = this.time - this.since; return this.phase === 'aim' && (t > AGAIN || (t > DEAF && this.time - this.tappedAt > CALM)); }
  get open(): boolean { return this.phase === 'pack' && this.time >= this.since + UNLOCKS; }
  get charges(): number { return this.packed.slice(0, CHARGES).filter((q) => q < Infinity).length; }
  get leaving(): number { return this.time - this.doneAt - LEAVES; }
  get ended(): boolean { return this.time - this.doneAt >= TOLD; }
  get over(): boolean { return this.time - this.doneAt >= OVER; }
  /** The clock runs: it is up to the player. */
  get busy(): boolean { return this.time >= OPENS && (this.phase === 'charge' || this.phase === 'aim' || this.phase === 'fit' || this.open); }

  /** How high the puck is, 0 to 1. It hangs there for a moment when it was close. */
  get puck(): number {
    const s = this.swing; if (!s || this.bangAt < Infinity) return 0;
    const t = this.time - s.at - HIT, { up, hang, down } = flight(s.height); if (t < 0) return 0;
    if (t < up) return s.height * (1 - (1 - t / up) ** 2);
    return t < up + hang ? s.height : s.height * Math.max(0, 1 - ((t - up - hang) / down) ** 2);
  }

  get best(): number { return Math.max(0, ...this.swings.slice(0, TRIES).map((s) => Math.floor(s.height * POINTS))); }
  get result(): BellResult {
    const { diver, best, charges } = this, tests = this.swings.slice(0, TRIES), hits = tests.reduce((n, s) => n + s.good, 0) / TRIES, rang = this.bangAt < Infinity;
    const spare = !this.timed ? UNTIMED : this.late ? 0 : Math.max(0, Math.min(1, (1 - this.used / this.seconds) / (1 - QUICK)));
    return { diver, best, rang, charges, total: CHARGES, score: 0.35 * hits + 0.1 * +rang + 0.35 * (charges / CHARGES) + 0.2 * spare };
  }

  /** A finger, anywhere. */
  tap(): void {
    if (this.time < OPENS) return;
    if (this.phase === 'charge') {
      this.tappedAt = this.time; this.power = Math.min(1, this.power + this.rules.tap * (this.loaded ? 1.5 : 1)); this.events.push('bell-tap');
      if (this.power >= 1) { this.go('aim'); this.events.push('bell-charged'); }
    } else if (this.phase === 'aim') {
      const ready = this.ready; this.tappedAt = this.time; if (!ready) return;
      const { at, half } = this.green, off = Math.abs(this.needle - at), clean = off <= half, good = clean ? 1 - 0.12 * (off / half) ** 2 : Math.max(0, 0.62 - (off - half) * 2.4);
      this.swings.push({ at: this.time, good: good * this.power, clean, height: this.loaded ? 1 : clean && this.power > 0.97 ? TOPS[this.round] * (1 - 0.03 * (off / half) ** 2) : TOPS[this.round] * (0.05 + 0.95 * good * this.power) });
      this.go('swing'); this.events.push('bell-swing');
    }
  }
  /** Out of the barrel, and still in the hand. */
  grab(): boolean { const can = this.phase === 'fit' && this.fittedAt === Infinity; if (can) this.events.push('charge-grabbed'); return can; }
  /** A charge goes onto the head of the hammer. */
  fit(): void { if (this.phase === 'fit' && this.fittedAt === Infinity) this.fittedAt = this.time; }
  /** Puts one thing where it belongs in the pod. */
  put(i: number): boolean {
    if (!this.open || !(this.packed[i] === Infinity)) return false;
    this.packed[i] = this.time; return true;
  }

  private go(phase: BellPhase): void { this.phase = phase; this.since = this.time; }

  /** One fixed tick. Returns what happened in it. */
  step(): BellEvent[] {
    const dt = SHARED.tickSeconds, was = this.time, { rules } = this;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (this.phase === 'charge') this.power = Math.max(0, this.power - rules.leak * dt);
    else if (this.phase === 'aim' && !this.loaded) this.power = Math.max(0.6, this.power - rules.drain * dt);
    else if (this.phase === 'swing') this.fly(passed);
    else if (this.phase === 'barrel') { if (passed(this.since + WALKS)) { this.go('fit'); this.events.push('barrel-here'); } }
    else if (this.phase === 'fit') { if (passed(this.fittedAt + FLIES)) { this.power = 0; this.round = TRIES; this.go('charge'); this.events.push('charge-on'); } }
    else if (this.phase === 'pack') {
      if (passed(this.since + UNLOCKS)) this.events.push('bell-pod');
      this.packed.forEach((at, i) => { if (passed(at + FLIES)) this.events.push(i === HAMMER ? 'hammer-in' : 'charge-in'); });
      if (this.packed.every((at) => t >= at + FLIES)) this.finish();
    }
    if (this.timed && this.doneAt === Infinity && this.busy) {
      const left = this.secondsLeft; this.used += dt;
      if (left > 6 && this.secondsLeft <= 6) this.events.push('bell-last');
      if (this.secondsLeft <= 0) { this.late = true; this.events.push('bell-late'); this.finish(); }
    }
    if (passed(this.doneAt + SHUTS)) this.events.push('bell-shut');
    if (passed(this.doneAt + LEAVES)) this.events.push('hammer-away');
    if (passed(this.doneAt + TOLD)) this.events.push('bell-told');
    const happened = this.events;
    this.events = [];
    return happened;
  }
  private finish(): void { this.doneAt = this.time; this.go('done'); }

  private fly(passed: (at: number) => boolean): void {
    const s = this.swing!, hit = s.at + HIT;
    if (this.loaded) {
      if (passed(hit)) { this.bangAt = this.time; this.events.push('bell-bang'); }
      if (passed(hit + FLUSH)) this.events.push('bell-flush');
      if (passed(hit + DUCK)) this.events.push('bell-duck');
      if (passed(hit + BLAST)) this.go('pack');
      return;
    }
    const { up, hang, down } = flight(s.height);
    if (passed(hit)) this.events.push(s.good < FOOT ? 'bell-foot' : 'bell-hit');
    if (passed(hit + up)) this.events.push('bell-top');
    if (passed(hit + up + hang + down)) this.events.push('bell-down');
    if (!passed(hit + up + hang + down + WAITS)) return;
    this.power = 0; this.round++;
    if (this.round < TRIES) return this.go('charge');
    this.round = TRIES - 1; this.go('barrel'); this.events.push('barrel-comes');
  }
}
/** Under this it was his own foot. */
export const FOOT = 0.2;
/** Up, a moment there, and down again, in seconds. */
export const flight = (height: number) => ({ up: 0.25 + 0.5 * height, hang: height > 0.9 ? 0.5 : 0.08, down: 0.2 + 0.4 * height });
