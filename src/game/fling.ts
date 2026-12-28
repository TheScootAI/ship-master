import { FLING, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type FlingEvent = 'tank-up' | 'spring-back' | 'fling' | 'tank-down' | 'fling-miss' | 'volunteer-on' | 'fling-last' | 'call-in' | 'gun-away';

/** A plywood tank, somewhere down the hall. Meters: x to the right, z away from you. */
export interface Tank { id: number; x: number; z: number; /** How far it drives to each side of where it started, and how fast. */ home: number; swing: number; speed: number; from: number; upAt: number; downAt: number | null; /** Where the hole is, from its middle. */ hole: number }
/** Somebody who is on the way, or has been. */
export interface Flight { id: number; who: number; at: number; lands: number; x: number; z: number; tank: Tank | null }

export interface FlingResult {
  diver: string;
  down: number; total: number;
  flung: number;
  /** The farthest one, in meters. */
  record: number;
  score: number;
}

export const OPENS = 1.7;
/** Somebody is on the way already when you look in. */
const BEFORE = 1;
/** How far the shortest and the longest one goes, in meters. */
export const REACH = [6, 31];
/** How far it turns to each side, in radians. */
export const TURN = 0.2;
/** Volunteers there are. They walk back and get in line again. */
export const VOLUNTEERS = 5;
const CLIMBS = 0.8; // seconds until the next one is on the barrel
const SOFT = 0.06; // pulled less than this is not pulled
const ROWS = [10, 15, 20, 25, 29]; // where tanks stand
const WIDE = 0.13; // how far out they may be, as a part of how far away they are
const ENJOYS = 0.8; // seconds after the last tank until the call comes
const LEAVES = 2.9, TOLD = 4.3, OVER = 6.6; // seconds after the call until the gun goes down its shaft, until it says how it went, and until it is all over
const FASTER = 0.6;

export const reachOf = (pull: number): number => REACH[0] + (REACH[1] - REACH[0]) * pull;
/** Seconds in the air for this many meters. */
export const airtime = (d: number): number => 0.75 + 0.03 * d;

/**
 * Whoever stands on the barrel of an Anti-Tank Emplacement goes flying when it springs up, and the crew has found that
 * out. Pull back, aim and let go: they go through plywood tanks. Nobody is testing anything. They play around until a
 * diver calls and the gun has to go down. Same seed and same input, same run.
 */
export class FlingRun {
  readonly kind = 'fling';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'fling' | 'done' = 'fling';
  /** How far the spring is back, 0 to 1, and which way it points, in radians to the right. */
  pull = 0;
  turn = 0;
  held = false;
  tanks: Tank[] = [];
  flights: Flight[] = [];
  /** When the last one left, and when the next one is on. */
  flungAt = BEFORE;
  /** The one who was flying before anybody touched the glass. It does not count. */
  readonly before: Flight = { id: -1, who: VOLUNTEERS - 1, at: BEFORE, lands: BEFORE + airtime(13), x: 0.9, z: 13, tank: null };
  readyAt = OPENS;
  doneAt = Infinity;
  private plan: { row: number; side: number; drives: boolean }[];
  private rng: Rng;
  private events: FlingEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = FLING[level], rng = this.rng = new Rng(seed);
    this.seconds = rules.seconds;
    // Every row once before any comes again, the first one not too far, and never the same one twice in a row.
    const rows: number[] = [];
    while (rows.length < rules.tanks) { const next = rng.shuffle(ROWS.map((_, i) => i)); if (rows.length ? next[0] === rows.at(-1) : next[0] > 2) continue; rows.push(...next); }
    const drives = new Set(rng.shuffle(Array.from({ length: rules.tanks }, (_, i) => i).filter((i) => i > 1)).slice(0, rules.drive));
    this.plan = rows.slice(0, rules.tanks).map((row, i) => ({ row, side: (i % 2 ? 1 : -1) * (0.25 + rng.next() * 0.75), drives: drives.has(i) }));
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.phase !== 'done'; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get total(): number { return this.plan.length; }
  get down(): number { return this.tanks.filter((t) => t.downAt !== null).length; }
  get standing(): Tank[] { return this.tanks.filter((t) => t.downAt === null); }
  /** Somebody is on the barrel. */
  get loaded(): boolean { return this.open && this.time >= this.readyAt && this.down < this.total; }
  /** Who is on it, or next. */
  get next(): number { return this.flights.length % VOLUNTEERS; }
  get inAir(): Flight[] { return this.flights.filter((f) => this.time < f.lands); }
  /** Where one would come down now. */
  get spot(): { x: number; z: number } { const d = reachOf(this.pull); return { x: Math.sin(this.turn) * d, z: Math.cos(this.turn) * d }; }
  get leaving(): number { return this.time - this.doneAt - LEAVES; }
  /** Seconds since the call came in, or less than 0. */
  get called(): number { return this.time - this.doneAt; }
  get ended(): boolean { return this.time >= this.doneAt + TOLD; }
  get over(): boolean { return this.time >= this.doneAt + OVER; }

  get result(): FlingResult {
    const { down, total } = this, flung = this.flights.length, used = Math.min(this.time, this.doneAt - (down === total ? ENJOYS : 0)) - OPENS;
    const spare = !this.timed ? UNTIMED : down === total ? Math.max(0, Math.min(1, (1 - used / this.seconds) / (1 - FASTER))) : 0;
    return { diver: this.diver, down, total, flung, record: Math.round(Math.max(0, ...this.flights.map((f) => Math.hypot(f.x, f.z)))), score: 0.65 * (down / total) + 0.2 * (flung ? down / flung : 0) + 0.15 * spare };
  }

  /** Pull the spring back this far, 0 to 1, and point it, -1 to 1. */
  draw(pull: number, side: number): void {
    if (!this.open) return;
    if (!this.held) { this.held = true; this.events.push('spring-back'); }
    this.pull = Math.max(0, Math.min(1, pull)); this.turn = Math.max(-1, Math.min(1, side)) * TURN;
  }
  /** Arrow keys that are held: x to the right, and y pulls. */
  keys = { x: 0, y: 0 };
  /** Let go. Nobody flies if it was hardly pulled, or if nobody is on it yet. */
  release(): void {
    if (!this.held) return;
    this.held = false;
    if (this.loaded && this.pull > SOFT) {
      const d = reachOf(this.pull), t = this.time;
      this.flights.push({ id: this.flights.length, who: this.next, at: t, lands: t + airtime(d), ...this.spot, tank: null });
      this.flungAt = t; this.readyAt = t + CLIMBS;
      this.events.push('fling');
    }
    this.pull = 0;
  }
  cancel(): void { this.held = false; this.pull = 0; }

  /** One fixed tick. Returns what happened in it. */
  step(): FlingEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (this.keys.x || this.keys.y) this.draw(this.pull + this.keys.y * dt * 0.7, this.turn / TURN + this.keys.x * dt * 1.3);
    if (this.phase === 'fling' && t >= OPENS) {
      const last = this.tanks.at(-1), gone = Math.max(-9, ...this.tanks.map((q) => q.downAt ?? -9));
      if (this.tanks.length < this.plan.length && this.standing.length < this.rules.up && (!last || t > Math.max(last.upAt, gone) + 0.5)) this.raise();
    }
    for (const q of this.standing) if (q.speed && this.phase === 'fling') q.x = q.home + q.swing * Math.sin(q.from + ((t - q.upAt) * q.speed) / q.swing);
    for (const f of this.flights) if (passed(f.lands)) this.land(f);
    if (passed(this.before.at)) this.events.push('fling'); if (passed(this.before.lands)) this.events.push('fling-miss');
    if (passed(this.readyAt) && this.open && this.flights.length) this.events.push('volunteer-on');
    if (this.timed && this.phase === 'fling' && passed(OPENS + this.seconds - 5)) this.events.push('fling-last');
    if (this.phase === 'fling' && !this.inAir.length && ((this.down === this.total && t >= Math.max(...this.tanks.map((q) => q.downAt!)) + ENJOYS) || (this.timed && t >= OPENS + this.seconds))) { this.phase = 'done'; this.doneAt = t; this.cancel(); this.events.push('call-in'); }
    if (this.timed && t >= OPENS + this.seconds) { this.cancel(); this.readyAt = Infinity; } // nobody else goes
    if (passed(this.doneAt + LEAVES)) this.events.push('gun-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private raise(): void {
    const id = this.tanks.length, { row, side, drives } = this.plan[id], z = ROWS[row], most = z * WIDE;
    // One that drives has the whole width, and starts somewhere on it.
    const swing = drives ? most * 0.85 : 0, from = drives ? this.rng.next() * Math.PI * 2 : 0, home = drives ? 0 : side * most;
    this.tanks.push({ id, x: home + swing * Math.sin(from), z, home, swing, speed: drives ? this.rules.speed : 0, from, upAt: this.time, downAt: null, hole: 0 });
    this.events.push('tank-up');
  }

  private land(f: Flight): void {
    const [wide, deep] = this.rules.near, hit = this.standing.filter((q) => Math.abs(q.x - f.x) < wide && Math.abs(q.z - f.z) < deep).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0];
    if (!hit) { this.events.push('fling-miss'); return; }
    f.tank = hit; hit.downAt = this.time; hit.hole = Math.max(-0.75, Math.min(0.75, f.x - hit.x));
    this.events.push('tank-down');
  }
}
