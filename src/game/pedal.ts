import { PEDAL, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type PedalEvent = 'pedal' | 'foot-slip' | 'gear-up' | 'too-hot' | 'bubble-up' | 'bubble-pop' | 'wind-up' | 'pin-out' | 'thrown' | 'blocked' | 'clonk' | 'blast-held' | 'blast-in' | 'shield-full' | 'last-seconds' | 'relay-away';

/** What the rest of the crew tests a shield with. */
export type Missile = 'wrench' | 'boot' | 'toolbox' | 'grenade';
export interface Throw {
  id: number;
  kind: Missile;
  /** Who throws it: the one on the left or the one on the right. */
  side: -1 | 1;
  /** When the arm goes back, when it leaves the hand, and when it gets to where the shield should be. */
  windsAt: number; leavesAt: number; landsAt: number;
  /** Whether the shield was there. Null until then. */
  held: boolean | null;
}

export interface PedalResult {
  diver: string;
  /** Seconds the shield will last on the ground, and how many a full one does. */
  charge: number; full: number;
  /** Things that were thrown, and how many the shield stopped. */
  thrown: number; stopped: number;
  pops: number;
  /** The grenade came through. */
  sooty: boolean;
  /** Seconds until it was full, or null if it never was. */
  seconds: number | null;
  /** 0 to 1, for the pay. */
  score: number;
}

export const OPENS = 1.1; // the camera has arrived, and the pedals are free
/** How long a full relay holds: the real one's 40 seconds. */
export const LASTS = 40;
/** How far the bubble has to be up, 0 to 1, to be around all of him. */
export const COVERS = 0.45;
/** And how far for a grenade. */
export const FIRM = 0.6;
export const FLIGHT = 0.55;
const WINDS = { wrench: 1.05, boot: 1.05, toolbox: 1.25, grenade: 1.7 }, FLIES = 0.75; // seconds an arm goes back, and that a grenade is in the air
const DENT = { wrench: 0.3, boot: 0.24, toolbox: 0.4, grenade: 0.35 }; // what stopping it costs the bubble
const SPARE = 0.25; // seconds a second pair of hands waits
const STUNNED = 0.55, RESTART = 0.75; // seconds he can't pedal after a wrench to the head, and after a pop
const YIELDS = 0.42; // how fast the bubble gives in, a second, if nobody sprints for the grenade
const LOST = 0.3, LEAVES = 1.15, OVER = 3.3; // the share of the charge a grenade costs, and seconds after it until the relay goes and until it is all over
const QUICK = 0.72; // the share of the time a good rider needs
const IDLE = 0.75; // seconds without a tap until the legs count as still

/**
 * The ship will not spare the power, so somebody has to charge the shield by
 * bicycle. Tap left and right in turn to pedal. In the green the bubble grows
 * and the relay charges; too slow and the bubble shrinks; in the red it charges
 * faster, until it is too hot and pops. Meanwhile the crew throws things at it,
 * to see if it works, and ends with a grenade, which takes a sprint. Same seed and same input, same run.
 */
export class PedalRun {
  readonly kind = 'pedal';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'ride' | 'final' | 'done' = 'ride';
  /** Pushes a second, the way the dial shows it. */
  pace = 0;
  /** How far around the pedals are, in half turns. A left foot is down on the odd ones. */
  crank = 0;
  /** 0 to 1: how far the bubble is up, how hot it is, and how much is in the relay. */
  bubble = 0;
  heat = 0;
  charge = 0;
  gear = 0;
  geared = -9;
  pops = 0;
  poppedAt = -9;
  /** The last time something hit him. */
  hurtAt = -9;
  slipAt = -9;
  throws: Throw[] = [];
  fullAt: number | null = null;
  /** The grenade has gone off. */
  doneAt = Infinity;
  sooty = false;
  /** Which foot went last: 0 left, 1 right. */
  last: 0 | 1 | null = null;
  private taps = 0;
  private tapAt = -9;
  private gaps: number[] = [];
  private up = false;
  private warned = false;
  private plan: number;
  private kinds: Missile[];
  private restAt = OPENS;
  private rng: Rng;
  private events: PedalEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false) {
    this.rules = PEDAL[level];
    this.seconds = this.rules.seconds;
    this.rng = new Rng(seed);
    this.plan = this.rules.throws.length;
    this.kinds = this.rng.shuffle<Missile>(['wrench', 'boot', 'wrench', 'toolbox', 'boot', 'wrench']).slice(0, this.plan);
    this.kinds[0] = 'wrench'; // it always starts with a wrench
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.phase !== 'done'; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  /** Pushes a second that the dial shows in green. A grenade takes a sprint. */
  get green(): [number, number] { return this.phase === 'ride' ? this.rules.gears[this.gear] : this.rules.sprint; }
  get covered(): boolean { return this.bubble >= COVERS; }
  /** He cannot pedal: a wrench, or no shield to pedal for. */
  get stunned(): boolean { return this.time < this.hurtAt + STUNNED || this.time < this.poppedAt + RESTART; }
  /** Seconds the relay would hold now. */
  get holds(): number { return Math.round(this.charge * LASTS); }
  /** The foot that has to go next, or null if either will do. */
  get next(): 0 | 1 | null { return this.last === null ? null : this.last ? 0 : 1; }
  /** Seconds since the relay went down its tube. Below zero: not yet. */
  get leaving(): number { return this.time - this.doneAt - LEAVES; }
  get ended(): boolean { return this.time >= this.doneAt + LEAVES - 0.2; }
  get over(): boolean { return this.time >= this.doneAt + OVER; }

  get result(): PedalResult {
    const thrown = this.throws.filter((t) => t.held !== null), stopped = thrown.filter((t) => t.held).length, seconds = this.fullAt === null ? null : this.fullAt - OPENS;
    const spare = seconds === null ? 0 : this.timed ? Math.max(0, Math.min(1, (1 - seconds / this.seconds) / (1 - QUICK))) : UNTIMED;
    return {
      diver: this.diver, charge: this.holds, full: LASTS, thrown: thrown.length, stopped, pops: this.pops, sooty: this.sooty, seconds,
      score: this.charge * 0.6 + (thrown.length ? stopped / thrown.length : 0) * 0.2 * Math.min(1, this.charge * 2) + spare * 0.2,
    };
  }

  /** One foot goes down, 0 left and 1 right. The same one twice does nothing: it is at the bottom already. */
  push(foot: 0 | 1): void {
    if (!this.open || this.stunned) return;
    if (foot === this.last) { this.slipAt = this.time; this.events.push('foot-slip'); return; }
    const gap = this.time - this.tapAt;
    this.gaps = gap > IDLE ? [] : [...this.gaps, gap].slice(-3);
    this.tapAt = this.time; this.last = foot; this.taps++;
    if (this.taps === 1 && foot === 1) { this.taps = 2; this.crank = 1; } // he starts with whichever you like
    this.events.push('pedal');
  }

  /** One fixed tick. Returns what happened in it. */
  step(): PedalEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    this.legs(dt);
    if (this.open) this.field(dt);
    this.test(passed);
    if (this.timed && this.phase === 'ride' && passed(OPENS + this.seconds - WINDS.grenade - FLIES - 3)) this.events.push('last-seconds');
    if (this.phase === 'done') this.bubble = Math.max(0, this.bubble - dt * (t > this.doneAt + LEAVES - 0.4 ? 2.4 : 0));
    if (passed(this.doneAt + LEAVES)) this.events.push('relay-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private legs(dt: number): void {
    const { time: t } = this, since = t - this.tapAt, mean = this.gaps.reduce((a, b) => a + b, 0) / this.gaps.length;
    const wants = this.stunned || since > IDLE || this.phase === 'done' ? 0 : this.gaps.length ? 1 / Math.max(mean, since) : 1.2;
    this.pace += (wants - this.pace) * (1 - Math.exp(-dt * (wants > this.pace ? 7 : 4)));
    if (this.pace < 0.02) this.pace = 0;
    // The pedals turn at that pace, and stay with the foot that went last.
    this.crank += Math.max(0, dt * (this.pace + Math.max(-this.pace, Math.min(9, 7 * (this.taps - this.crank)))));
  }

  /** The bubble, the heat and the charge. */
  private field(dt: number): void {
    const { rules, pace, green: [low, high] } = this;
    if (this.time < this.poppedAt + RESTART) return;
    const hot = pace > high ? (pace - high) / high : 0;
    if (pace >= low) this.bubble = Math.min(1, this.bubble + dt * rules.grows * (1 + Math.min(0.5, hot * 2)));
    else this.bubble = Math.max(0, this.bubble - dt * (this.phase === 'final' ? YIELDS : rules.sinks * (1 - 0.75 * (pace / low))));
    this.heat = Math.max(0, this.heat + dt * (hot ? rules.heats * (0.35 + Math.min(1, hot) * 2.2) : -0.5));
    if (this.covered !== this.up) { this.up = this.covered; if (this.up) this.events.push('bubble-up'); }
    if (this.heat > 0.55 && !this.warned) { this.warned = true; this.events.push('too-hot'); }
    if (this.heat < 0.3) this.warned = false;
    if (this.heat >= 1) return this.pop();
    if (this.fullAt === null && pace > low * 0.6) this.charge = Math.min(1, this.charge + dt * this.bubble * (hot ? 1.35 : 1) / rules.fills);
    const gear = Math.min(2, Math.floor(this.charge * 3));
    if (gear > this.gear) { this.gear = gear; this.geared = this.time; this.events.push('gear-up'); }
    if (this.charge >= 1 && this.fullAt === null) { this.fullAt = this.time; this.events.push('shield-full'); }
  }

  private pop(): void {
    this.bubble = 0; this.heat = 0; this.pace *= 0.3; this.pops++; this.poppedAt = this.time; this.warned = this.up = false; this.gaps = [];
    this.events.push('bubble-pop');
  }

  /** Quality control. */
  private test(passed: (at: number) => boolean): void {
    const { time: t, rules } = this;
    for (const m of this.throws) {
      if (passed(m.leavesAt)) this.events.push('thrown');
      if (passed(m.landsAt)) this.land(m);
    }
    if (this.phase !== 'ride' || t < OPENS) return;
    const last = this.timed && t >= OPENS + this.seconds - WINDS.grenade - FLIES;
    if ((this.fullAt !== null || last) && this.throws.every((m) => m.held !== null || last)) {
      this.phase = 'final';
      this.wind('grenade', this.rng.int(2) ? 1 : -1, t);
      return;
    }
    const n = this.throws.length;
    if (n >= this.plan || this.fullAt !== null) return;
    // With a clock they come when they come. Without one they are polite about it, and wait until there is a shield to test.
    const due = this.timed ? t >= OPENS + rules.throws[n] && t < OPENS + this.seconds - WINDS.grenade - FLIES - 1.6 : this.bubble > COVERS + 0.3 && t > this.restAt + rules.throws[n];
    if (!due) return;
    const before = this.throws.at(-1), busy = before && before.landsAt > t;
    this.wind(this.kinds[n], busy ? (before.side === 1 ? -1 : 1) : this.rng.int(2) ? 1 : -1, t + (busy ? SPARE : 0));
  }

  private wind(kind: Missile, side: -1 | 1, at: number): void {
    const leavesAt = at + WINDS[kind];
    this.throws.push({ id: this.throws.length, kind, side, windsAt: at, leavesAt, landsAt: leavesAt + (kind === 'grenade' ? FLIES : FLIGHT), held: null });
    this.events.push(kind === 'grenade' ? 'pin-out' : 'wind-up');
  }

  private land(m: Throw): void {
    m.held = this.bubble >= (m.kind === 'grenade' ? FIRM : COVERS); this.restAt = this.time;
    if (m.held) this.bubble = Math.max(0, this.bubble - DENT[m.kind]); else { this.hurtAt = this.time; this.pace *= 0.3; this.gaps = []; }
    this.up = this.covered;
    if (m.kind !== 'grenade') { this.events.push(m.held ? 'blocked' : 'clonk'); return; }
    if (!m.held) { this.sooty = true; this.charge *= 1 - LOST; }
    this.phase = 'done'; this.doneAt = this.time;
    this.events.push(m.held ? 'blast-held' : 'blast-in');
  }
}
