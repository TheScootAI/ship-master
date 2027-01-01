import { PARRY, SHARED, UNTIMED, type DifficultyId, type ShieldKind } from './config';
import { Rng } from './rng';

export type ParryEvent = 'parry-warn' | 'parry-fire' | 'parry-thump' | 'parry-ow' | 'parry-held' | 'parry-sheet' | 'parry-lock' | 'parry-rocket' | 'parry-boom' | 'parry-crash' | 'parry-fetch' | 'parry-picked' | 'parry-in' | 'parry-shut' | 'parry-away' | 'parry-told';
/** The sentries around him, in the order of `GUNS`. The rocket one waits under a sheet, straight ahead, and comes last. */
export type GunKind = 'machinegun' | 'laser' | 'flame' | 'autocannon' | 'rocket';
export const GUNS: GunKind[] = ['machinegun', 'laser', 'flame', 'autocannon', 'rocket'];
/** Where they stand, in meters from him. He is at zero, x goes to the right and z comes toward you. The last place is the one under the sheet. */
export const SPOTS = [{ x: -1.3, z: -1.5 }, { x: 1.3, z: -1.5 }, { x: 1.3, z: 1.55 }, { x: -1.3, z: 1.55 }, { x: 0, z: -2.75 }] as const;
export const SHEET = 4;
/** Which way that is from him, in radians: 0 is away from you, and it goes around to the right. */
export const wayTo = (spot: number): number => Math.atan2(SPOTS[spot].x, -SPOTS[spot].z);
/** The shortest way around from one direction to another. */
export const around = (from: number, to: number): number => { const d = (to - from) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };
/** How far to either side a shield covers him, in radians. The one made of light goes half way around him, so it stops two neighbors at once. */
export const COVERS: Record<ShieldKind, number> = { ballistic: 0.6, directional: 1.47 };
/** How long each of them fires, in seconds, and when the rounds of the autocannon go off. */
export const FIRES: Record<GunKind, number> = { machinegun: 0.9, laser: 1.1, flame: 1.2, autocannon: 1, rocket: 0 };
export const ROUNDS = [0, 0.38, 0.76];
export const OPENS = 1.7;
/** Seconds after the last shot: the sheet comes down, the rocket sentry looks at him, and fires. */
export const PAUSE = 0.8, LOCKS = 1.5, FIRST = 3.1, FLIES = 0.26;
/** Seconds after the bang: he comes down somewhere, somebody comes for the shield, has it, has it in the pod, and the pod shuts, leaves, and the words come up. */
export const CRASH = 0.95, FETCH = 1.5, PICKED = 2.8, STOWED = 5, SHUT = 5.6, LEAVES = 6.1, TOLD = 6.7, OVER = 9.4;
/** How fast he turns, in radians a second. */
export const TURNS = 9.5;
const EDGE = 0.07; // seconds at both ends of a shot that don't count

export interface Volley { guns: number[]; /** Lights up. */ warnAt: number; fireAt: number; endAt: number; /** When each of them got past the shield. */ hitAt: number[]; /** For how long he had been facing it when it went off. */ early: number; done: boolean }
export interface ParryResult { shield: ShieldKind; diver: string; stopped: number; total: number; /** What got past the shield. */ past: GunKind[]; score: number }

/**
 * Testing a shield: somebody stands in the middle of the ship's sentries, and you point him at the one that is about to fire. A new one
 * may light up while another is still firing, and who turns away too soon gets the rest of it in the back. The last one fires a rocket:
 * the shield stops that as well, but not what comes after. Then the shield goes into the pod. Same seed and same input, same run.
 */
export class ParryRun {
  readonly kind = 'parry';
  readonly rules;
  readonly seconds: number;
  time = 0;
  /** Where each kind of gun stands: a place for every one of `GUNS`. */
  readonly places: number[];
  /** Which place he is told to face, and which way he does. */
  facing = SHEET; heading = 0; turnedAt = -9;
  volleys: Volley[] = [];
  sheetAt = Infinity; rocketAt = Infinity; boomAt = Infinity;
  private order: number[][] = [];
  private faced = 0;
  private events: ParryEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly shield: ShieldKind = 'ballistic') {
    const rules = this.rules = PARRY[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    const mix = (list: number[]) => { const q = [...list]; for (let i = q.length - 1; i > 0; i--) { const k = rng.int(i + 1); [q[i], q[k]] = [q[k], q[i]]; } return q; };
    this.places = [...mix([0, 1, 2, 3]), SHEET];
    // Every kind once by itself, and then any of them, never the same one twice in a row.
    this.order = mix([0, 1, 2, 3]).map((g) => [g]);
    while (this.order.length < rules.volleys) {
      const last = this.order[this.order.length - 1], [gun] = mix([0, 1, 2, 3].filter((g) => !last.includes(g))), across = this.places.indexOf([1, 0, 3, 2][this.places[gun]]);
      this.order.push(shield === 'directional' && this.order.length % 2 === 0 && !last.includes(across) ? [gun, across] : [gun]); // two neighbors, both behind him or both in front
    }
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get volley(): Volley | null { return this.volleys[this.volleys.length - 1] ?? null; }
  get total(): number { return this.order.length; }
  /** The guns that are lit up or firing now: what it is, where, and how far along it is, 0 to 1 until it fires and then 1. */
  get hot(): { gun: number; spot: number; firing: boolean; k: number; volley: Volley }[] {
    return this.volleys.slice(-2).filter((v) => this.time >= v.warnAt && this.time < v.endAt).flatMap((v) => v.guns.map((gun) => ({ gun, spot: this.places[gun], firing: this.time >= v.fireAt, k: v.fireAt === Infinity ? 0.5 : Math.min(1, (this.time - v.warnAt) / (v.fireAt - v.warnAt)), volley: v })));
  }
  get stopped(): number { return this.volleys.filter((v) => v.done && !v.hitAt.length).length; }
  get shots(): number { return this.volleys.filter((v) => v.done).length; }
  /** The last thing that got him. */
  get hurtAt(): number { return Math.max(-9, ...this.volleys.slice(-2).flatMap((v) => v.hitAt)); }
  /** Seconds since the bang. */
  get since(): number { return this.time - this.boomAt; }
  get ended(): boolean { return this.since >= TOLD; }
  get over(): boolean { return this.since >= OVER; }
  /** Whether the shield is between him and that place. */
  covers(spot: number): boolean { return Math.abs(around(this.heading, wayTo(spot))) <= COVERS[this.shield]; }
  get result(): ParryResult {
    const { shield, diver, stopped, total } = this, past = [...new Set(this.volleys.flatMap((v) => (v.hitAt.length ? v.guns : [])))].map((g) => GUNS[g]);
    const early = !this.timed ? UNTIMED : this.volleys.reduce((n, v) => n + (v.hitAt.length ? 0 : Math.min(1, v.early / 0.5)), 0) / total;
    return { shield, diver, stopped, total, past, score: 0.82 * (stopped / total) ** 1.3 + 0.18 * early };
  }

  /** Turn to whoever stands there. */
  face(spot: number): void {
    if (this.time < 0.4 || this.time >= this.boomAt || spot === this.facing) return;
    this.facing = spot; this.turnedAt = this.time;
  }
  /** The next one around, for the arrow keys: 1 to the right, -1 to the left. */
  next(by: number): void { const all = [3, 0, SHEET, 1, 2], at = all.indexOf(this.facing); this.face(all[(at + by + all.length) % all.length]); }

  /** One fixed tick. Returns what happened in it. */
  step(): ParryEvent[] {
    const dt = SHARED.tickSeconds, was = this.time; this.time += dt;
    const { time: t, rules } = this, passed = (at: number) => was < at && t >= at;
    const d = around(this.heading, wayTo(this.facing)); this.heading += Math.sign(d) * Math.min(Math.abs(d), TURNS * dt, Math.abs(d) * 16 * dt + 0.004);
    for (const v of this.volleys) if (!v.done) this.test(v, passed);
    if (t >= OPENS && this.volleys.length < this.total) {
      const v = this.volley, n = this.volleys.length, first = n < GUNS.length - 1, k = Math.max(0, (n - 4) / Math.max(1, this.total - 5)), lead = first || !v ? 0 : rules.lead, react = first ? rules.first : rules.react[0] + (rules.react[1] - rules.react[0]) * k, from = v ? v.endAt - lead + (first ? 0.25 : 0) : OPENS;
      if (t >= from) { const fireAt = rules.waits ? Infinity : t + lead + react, guns = this.order[n]; this.volleys.push({ guns, warnAt: t, fireAt, endAt: fireAt + this.lasts(guns), hitAt: [], early: 0, done: false }); this.faced = 0; this.events.push('parry-warn'); }
    }
    this.finale(passed, dt);
    const happened = this.events; this.events = [];
    return happened;
  }
  private lasts(guns: number[]): number { return Math.max(...guns.map((g) => FIRES[GUNS[g]])); }

  private test(v: Volley, passed: (at: number) => boolean): void {
    const { time: t } = this, safe = v.guns.every((g) => this.covers(this.places[g])), dt = SHARED.tickSeconds;
    if (v === this.volley && t < v.fireAt) this.faced = safe ? this.faced + dt : 0;
    if (v.fireAt === Infinity) { if (this.faced > 0.4 && t > v.warnAt + 0.8) { v.fireAt = t + 0.25; v.endAt = v.fireAt + this.lasts(v.guns); } return; } // without a clock they wait for him
    if (passed(v.fireAt)) { v.early = this.faced; this.events.push('parry-fire'); }
    if (v.guns.some((g) => GUNS[g] === 'autocannon')) for (const r of ROUNDS) if (passed(v.fireAt + r)) this.events.push('parry-thump');
    if (t > v.fireAt + EDGE && t < v.endAt - EDGE && !v.hitAt.length && v.guns.some((g) => t < v.fireAt + FIRES[GUNS[g]] - EDGE && !this.covers(this.places[g]))) { v.hitAt.push(t); this.events.push('parry-ow'); }
    if (passed(v.endAt)) { v.done = true; if (!v.hitAt.length) this.events.push('parry-held'); }
  }

  private finale(passed: (at: number) => boolean, dt: number): void {
    const { time: t, rules } = this, v = this.volley;
    if (this.sheetAt === Infinity) { if (this.volleys.length === this.total && v!.done && t >= v!.endAt + PAUSE) { this.sheetAt = t; this.faced = 0; this.events.push('parry-sheet'); } return; }
    if (passed(this.sheetAt + LOCKS)) this.events.push('parry-lock');
    if (this.rocketAt === Infinity && t >= this.sheetAt + LOCKS) {
      this.faced = this.covers(SHEET) ? this.faced + dt : 0;
      if (t >= this.sheetAt + FIRST && (!rules.waits || this.faced > 0.5)) { this.rocketAt = t; this.boomAt = t + FLIES; this.events.push('parry-rocket'); }
    }
    for (const [at, e] of [[0, 'parry-boom'], [CRASH, 'parry-crash'], [FETCH, 'parry-fetch'], [PICKED, 'parry-picked'], [STOWED, 'parry-in'], [SHUT, 'parry-shut'], [LEAVES, 'parry-away'], [TOLD, 'parry-told']] as const) if (passed(this.boomAt + at)) this.events.push(e);
  }
}
