import { TALES } from './cigar';
import { PUMP, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type PumpEvent = 'pump-on' | 'pump-off' | 'pump-glug' | 'brasch-step' | 'foam-over' | 'tank-gurgle' | 'tank-burp' | 'tank-full' | 'tank-capped' | 'floor-dry' | 'brasch-tells' | 'brasch-talks' | 'pump-last' | 'pump-late' | 'brasch-comes' | 'brasch-in' | 'ash-falls' | 'ash-safe' | 'floor-burns' | 'fumes-burn' | 'fuel-away' | 'pump-told';

export interface Tank {
  /** What is in it, 0 to 1, and the foam on top of that, in the same measure. */
  fuel: number; foam: number;
  /** When its cap started to turn. */
  capAt: number;
  /** When it started to gurgle, and when it last foamed over. */
  gurgleAt: number; overAt: number;
}
export type Burnt = 'nothing' | 'floor' | 'tanks';
export interface PumpResult { diver: string; /** Seconds of fire, of SECONDS. */ fuel: number; total: number; full: number; /** How often it foamed over. */ spills: number; burnt: Burnt; score: number }

/** A whole backpack burns this long in Helldivers 2. */
export const SECONDS = 62;
export const OPENS = 2.2;
/** Fuel and foam together reach the neck here; the line on the tank is at 1. */
export const BRIM = 1.2;
const GLUG = 0.17; // seconds between two of those
const SWINGS = 0.24; // seconds for the hose to get to the other tank
const TRIPS = 0.9, LOSES = 0.05; // seconds until its valve opens again after it foamed over, once the finger has been off it, and what is gone by then
export const GURGLES = 1.25, CAP = 0.55;
/** General Brasch: how far away he starts, how fast he gets here once the caps are on, and what he does then, in seconds after he has arrived. */
export const FAR = 15, BRISK = 3.4;
/** How long one of his steps is. */
export const STRIDE = 0.74;
export const ASH = 1, FALLS = 0.42, LEAVES = 2.7, TOLD = 3.4, OVER = 5.9;
const QUICK = 0.56; // the part of the time a skilled player needs

/**
 * The Cremator burns what is in its two tanks, and somebody has to put it there before General Brasch comes by with his
 * cigar. Hold a tank to fill it. The fuel foams, more the longer it runs, so let go in time and fill the other one while
 * it settles. Same seed and same input, same run.
 */
export class PumpRun {
  readonly kind = 'pump';
  readonly seconds: number;
  readonly rules;
  time = 0;
  tanks: Tank[] = [0, 1].map(() => ({ fuel: 0, foam: 0, capAt: Infinity, gurgleAt: -9, overAt: -9 }));
  /** The hose: over which tank it is, 0 to 1, where it has to go, whether somebody holds it, and how much comes out, 0 to 1. */
  x = 0; side = 0; pressed = false; flow = 0;
  /** How much is on the floor, and how much of it there has ever been. */
  puddle = 0; spilled = 0; spills = 0;
  /** The caps are on, or the time is up. */
  doneAt = Infinity; late = false;
  arrivesAt = Infinity;
  burnt: Burnt = 'nothing';
  /** Which of his stories he tells on his way, or told last, and when he began it. They are the ones from the Flame Sentry. */
  tale: number; private began = -Infinity; private tales = 0;
  /** It foamed over, and the finger is still there. */
  tripped = false;
  private heldFor = 0; private shutUntil = 0; private wetAt = -9;
  private burps: number[]; private from = FAR; private lost = 0;
  private events: PumpEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, first = seed % TALES.length) {
    this.tale = first;
    const rules = this.rules = PUMP[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    this.burps = Array.from({ length: rules.burps }, (_, i) => OPENS + 5.5 + ((i + 0.7 * rng.next()) * 15) / rules.burps);
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get open(): boolean { return this.time >= OPENS && this.doneAt === Infinity; }
  /** He is telling a story. */
  get telling(): boolean { return this.doneAt === Infinity && this.time < this.began + TALES[this.tale]; }
  get full(): number { return this.tanks.filter((q) => q.fuel >= 1).length; }
  /** Something is coming out of the hose. */
  get pouring(): boolean { return this.flow > 0.05 && this.open; }
  top(i: number): number { return this.tanks[i].fuel + this.tanks[i].foam; }
  gurgling(i: number): boolean { return this.time < this.tanks[i].gurgleAt + GURGLES; }
  /** Its cap is on, or on its way. */
  shut(i: number): boolean { return this.tanks[i].capAt < Infinity; }
  /** Since he is here. */
  get here(): number { return this.time - this.arrivesAt; }
  get leaving(): number { return this.here - LEAVES; }
  get ended(): boolean { return this.here >= TOLD; }
  get over(): boolean { return this.here >= OVER; }

  /** How far away he is, in meters. He stops twice on his way, to tell somebody about the war. Without a clock he stays where he is, telling. */
  get away(): number { return this.awayAt(this.time); }
  private awayAt(t: number): number {
    if (this.doneAt < Infinity) return this.late ? 0 : this.from * Math.max(0, 1 - (t - this.doneAt) / Math.max(0.01, this.arrivesAt - this.doneAt));
    if (!this.timed) return FAR * 0.62;
    const k = Math.max(0, Math.min(1, (t - OPENS) / this.seconds)), walked = STOPS.reduce((n, [a, b]) => n - Math.max(0, Math.min(k, b) - a), k), all = STOPS.reduce((n, [a, b]) => n - (b - a), 1);
    return FAR * (1 - walked / all);
  }
  /** Whether his feet move. */
  get walking(): boolean { return this.here < 0 && this.awayAt(this.time - 0.02) - this.away > 0.001; }

  get result(): PumpResult {
    const { diver, tanks, full, spills, burnt } = this, share = ((tanks[0].fuel + tanks[1].fuel) / 2) * (1 - this.lost), used = Math.min(this.time, this.doneAt) - OPENS;
    const spare = !this.timed ? UNTIMED : full === 2 ? Math.max(0, Math.min(1, (1 - used / this.seconds) / (1 - QUICK))) : 0;
    return { diver, fuel: Math.round(share * SECONDS), total: SECONDS, full, spills, burnt, score: Math.max(0, share * (0.45 + 0.3 * Math.max(0, 1 - spills / 4) + 0.05 * +(burnt === 'nothing')) + 0.2 * spare) };
  }

  /** A finger on one of the tanks, 0 the left one. */
  aim(side: number): void { this.side = side ? 1 : 0; }
  hold(on: boolean): void { this.pressed = on; if (!on) this.tripped = false; }

  /** One fixed tick. Returns what happened in it. */
  step(): PumpEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, far = this.awayAt(was), passed = (at: number) => was < at && t >= at;
    this.pump(dt);
    this.settle(dt, passed);
    this.mop(dt);
    if (this.doneAt === Infinity) {
      if (this.timed) {
        if (passed(OPENS + this.seconds * STOPS[1][0])) this.events.push('brasch-talks');
        if (passed(OPENS + this.seconds - 6)) this.events.push('pump-last');
        if (passed(OPENS + this.seconds)) { this.late = true; this.doneAt = this.arrivesAt = t; this.pressed = false; this.events.push('pump-late', 'brasch-in'); }
      } else if (passed(OPENS + 14)) this.events.push('brasch-talks');
      if (passed(TELLS) || (!this.timed && passed(OPENS + 22))) { if (this.tales++) this.tale = (this.tale + 1) % TALES.length; this.began = t; this.events.push('brasch-tells'); }
      if (this.tanks.every((q) => t >= q.capAt + CAP)) { this.from = this.away; this.doneAt = t; this.arrivesAt = t + Math.max(1.3, this.from / BRISK); this.pressed = false; this.events.push('brasch-comes'); }
    }
    if (t > OPENS && this.here < 0 && Math.floor(this.away / STRIDE) !== Math.floor(far / STRIDE) && far > this.away) this.events.push('brasch-step');
    if (!this.late && passed(this.arrivesAt)) this.events.push('brasch-in');
    if (passed(this.arrivesAt + ASH)) this.events.push('ash-falls');
    if (passed(this.arrivesAt + ASH + FALLS)) this.ash();
    if (passed(this.arrivesAt + LEAVES)) this.events.push('fuel-away');
    if (passed(this.arrivesAt + TOLD)) this.events.push('pump-told');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private pump(dt: number): void {
    const { time: t, rules } = this, on = this.x === this.side;
    if (!on) this.x = Math.max(0, Math.min(1, this.x + Math.sign(this.side - this.x) * (dt / SWINGS)));
    const i = this.side, q = this.tanks[i], runs = this.pressed && this.open && this.x === i && !this.shut(i) && q.fuel < 1 && !this.tripped && t >= this.shutUntil, before = this.flow;
    this.flow = Math.max(0, Math.min(1, this.flow + (runs ? dt / 0.3 : -dt / 0.08)));
    this.heldFor = runs ? this.heldFor + dt : 0;
    if (!before && this.flow) this.events.push('pump-on');
    if (before && !this.flow) this.events.push('pump-off');
    if (!runs) return;
    const g = rules.rate * this.flow * dt;
    if (Math.floor(this.heldFor / GLUG) > Math.floor((this.heldFor - dt) / GLUG)) this.events.push('pump-glug');
    q.fuel += g; q.foam += g * (rules.foam[0] + (rules.foam[1] - rules.foam[0]) * Math.min(1, this.heldFor / 3));
    if (q.fuel >= 1) { q.fuel = 1; this.events.push('tank-full'); }
  }

  private settle(dt: number, passed: (at: number) => boolean): void {
    const { time: t, rules, tanks } = this;
    if (passed(this.burps[0] ?? Infinity)) { // whichever has more in it and is still open
      this.burps.shift();
      const i = [0, 1].filter((k) => !this.shut(k) && tanks[k].fuel > 0.2 && tanks[k].fuel < 0.97).sort((a, b) => tanks[b].fuel - tanks[a].fuel)[0];
      if (i !== undefined && this.open) { tanks[i].gurgleAt = t; this.events.push('tank-gurgle'); }
    }
    tanks.forEach((q, i) => {
      if (passed(q.gurgleAt + GURGLES) && !this.shut(i) && this.open) { q.foam += rules.burp; this.events.push('tank-burp'); }
      const busy = this.flow > 0 && this.x === i;
      q.foam *= Math.exp(-dt * rules.settle * (busy ? 0.25 : 1));
      if (q.foam < 0.002) q.foam = 0;
      const over = q.fuel + q.foam - BRIM;
      if (over > 0 && !this.shut(i)) {
        q.foam -= over;
        if (t > q.overAt + TRIPS) { q.overAt = t; this.spills++; q.fuel = Math.max(0, q.fuel - LOSES); if (this.x === i && this.pressed) { this.tripped = true; this.shutUntil = t + TRIPS; } this.puddle = Math.min(1, this.puddle + 0.4); this.spilled += 0.4; this.wetAt = t; q.foam *= 0.8; this.events.push('foam-over'); }
      }
      if (q.fuel >= 1 && q.foam < 0.05 && !this.shut(i) && this.doneAt === Infinity) q.capAt = t;
      if (passed(q.capAt + CAP)) this.events.push('tank-capped');
    });
  }

  /** Somebody mops for as long as there is something to mop. */
  private mop(dt: number): void {
    if (!this.puddle || this.time < this.wetAt + 0.7 || this.here > 0) return;
    this.puddle = Math.max(0, this.puddle - dt * this.rules.mop);
    if (!this.puddle) this.events.push('floor-dry');
  }

  /** It lands. What happens then is up to whoever was here before him. */
  private ash(): void {
    this.burnt = this.tanks.some((_, i) => !this.shut(i)) ? 'tanks' : this.puddle > 0.02 ? 'floor' : 'nothing';
    if (this.burnt === 'tanks') { this.lost = 0.15; for (const q of this.tanks) { q.foam = 0; } this.puddle = 0; }
    this.events.push(this.burnt === 'tanks' ? 'fumes-burn' : this.burnt === 'floor' ? 'floor-burns' : 'ash-safe');
  }
}
/** When he begins a story: the ship has just finished saying what this is about. */
const TELLS = OPENS + 3.4;
/** Where on his way he stands still, in parts of the time. */
export const STOPS: readonly [number, number][] = [[0.24, 0.38], [0.6, 0.72]];
