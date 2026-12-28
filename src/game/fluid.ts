import { FLUID, SHARED, UNTIMED, type DifficultyId } from './config';
import type { Point } from './parts';
import { Rng } from './rng';

export type FluidEvent = 'drop-out' | 'drop-angry' | 'drop-red' | 'drop-calm' | 'thing-gone' | 'drop-pop' | 'fluid-pour' | 'fluid-in' | 'sneeze-coming' | 'sneeze' | 'guns-coming' | 'guns' | 'pack-full' | 'last-seconds' | 'pack-warps' | 'pack-away';

/** The lab, seen from the front: meters, x to the right and y up from the deck. */
export const NOZZLE: Point = { x: -0.78, y: 3.12 }; // where the drops come out
export const RING: Point = { x: 0.68, y: 1.5 }; // the middle of the ring on the pack, where they go in
export const REACH = { x: 1.18, low: 0.95, high: 3.3 };
export const OPENS = 1.2; // the camera has arrived, and the tongs are yours
export const LOADS = 3;
export const DROP = 0.115; // how big a drop is, from its middle

/** Loose things. Near that much dark fluid nothing quite stays on the floor. */
export const THINGS = { mug: 0.1, duck: 0.115, boot: 0.13, wrench: 0.115, can: 0.09, plunger: 0.13, roll: 0.09 } as const;
export type ThingKind = keyof typeof THINGS;
export interface Thing extends Point { id: number; kind: ThingKind; vx: number; vy: number; home: Point; since: number; /** It touched the fluid, and is somewhere else now. */ goneAt: number | null }

/** Where the assistant is: by the pack, and then wherever the last drop that blew has put him. This is his nose. */
export const NOSES: readonly Point[] = [{ x: -0.72, y: 1.62 }, { x: 0.5, y: 3.0 }, { x: -0.66, y: 2.3 }, { x: -0.2, y: 1.0 }];
export type Spot = 0 | 1 | 2 | 3;

export type ShockKind = 'sneeze' | 'guns';
export interface Shock { kind: ShockKind; warnsAt: number; hitsAt: number }
export interface Pop extends Point { at: number; /** Where he was, and where he is now. */ from: Spot; to: Spot }

export interface FluidResult {
  diver: string;
  loads: number; total: number;
  pops: number;
  /** Things that are somewhere else now. */
  lost: number;
  /** 0 to 1: how calm the fluid in the pack is. */
  calm: number;
  /** 0 to 1, for the pay. */
  score: number;
}

/** From here on it is orange, and from here red. The pack in the game shows the same colors. */
export const ORANGE = 0.4, RED = 0.72;
const STIFF = 9, DAMPS = 0.9, AIR = 3.1; // how the tongs hold a drop: springy
const LOOSE = 0.1, STRAY = 0.2; // this far from the middle of the tongs is a lot, and it cannot get farther than this
const CALM = 0.4; // up to this much of `LOOSE` it does not mind
const HAND = 18; // how closely the tongs follow
const PULLS = 0.85; // from how far away it pulls at things once it is angry
const CLOSE = 0.17; // the tongs are over the nozzle, or over the ring
const CATCH = 0.65; // empty tongs this near the nozzle, or anywhere past it, go to it by themselves
const IDLE = 0.3, HOMES = 1.6; // empty tongs that nobody moves for this long ride back, this many meters a second
const GRACE = 0.25; // for this many seconds a new drop goes no farther up or left, for a finger that is still on its way there
const FILLS = 0.45, POURS = 1.15; // seconds for a drop to come out, and to go in
const AFTER_POP = 0.6;
export const WARPS = 1.3, AWAY = 2.15, OVER = 4.6; // seconds after the end: the pack warps, its pod goes past the window, and all is over

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Getting a Warp Pack ready. It runs on dark fluid, which has to be carried to it across the lab, a drop at a time, and
 * which does not like being moved. Every jerk makes it slosh, and sloshing makes it angry: purple, orange, red, gone.
 * Held still, it calms down. An angry drop also pulls in what floats about, and whatever touches it is suddenly
 * somewhere else. A drop that blows does that to people. Same seed and same input, same run.
 */
export class FluidRun {
  readonly kind = 'fluid';
  readonly seconds: number;
  readonly rules;
  time = 0;
  hand: Point = { ...NOZZLE };
  /** The drop in the tongs, and how fast it moves. */
  drop: (Point & { vx: number; vy: number }) | null = null;
  /** 0 to 1. At 1 it blows. */
  anger = 0;
  /** How much of the next drop is out, and how much of this one is in the pack. */
  filling = 0.6;
  poured = 0;
  pouring = false;
  /** How angry each load was when it went in. */
  loads: number[] = [];
  things: Thing[] = [];
  pops: Pop[] = [];
  shocks: Shock[] = [];
  spot: Spot = 0;
  doneAt = Infinity;
  /** Which way the arrow keys pull, -1 to 1. */
  push: Point = { x: 0, y: 0 };
  private goal: Point = { ...NOZZLE };
  private draggedAt = 0;
  private outAt = -9;
  private carry = -1;
  private due: ShockKind[] = [];
  private mood = 0;
  private pace = 0; // how fast the tongs have been going lately, meters a second
  private nextId = 0;
  private kinds: ThingKind[];
  private rng: Rng;
  private events: FluidEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    this.rules = FLUID[level];
    this.seconds = this.rules.seconds;
    this.rng = new Rng(seed);
    this.kinds = this.rng.shuffle(Object.keys(THINGS) as ThingKind[]);
    this.nextCarry();
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get done(): boolean { return this.time >= this.doneAt; }
  get open(): boolean { return this.time >= OPENS && !this.done; }
  get secondsLeft(): number { return this.timed ? clamp(OPENS + this.seconds - Math.min(this.time, this.doneAt), 0, this.seconds) : Infinity; }
  get full(): boolean { return this.loads.length >= LOADS; }
  /** Something is about to shake the drop, or just did. */
  get shock(): Shock | null { const s = this.shocks.at(-1); return s && this.time < s.hitsAt + 0.5 ? s : null; }
  /** How far the drop has strayed in the tongs. 1 is a lot. */
  get strain(): number { return this.drop ? Math.hypot(this.drop.x - this.held.x, this.drop.y - this.held.y) / LOOSE : 0; }
  /** 0 purple, 1 orange, 2 red. */
  get color(): 0 | 1 | 2 { return this.anger < ORANGE ? 0 : this.anger < RED ? 1 : 2; }
  get ended(): boolean { return this.time >= this.doneAt + AWAY; }
  get over(): boolean { return this.time >= this.doneAt + OVER; }
  /** 0 to 1 on its way from the nozzle to the ring. */
  get along(): number { return clamp(1 - far(this.hand, RING) / far(NOZZLE, RING), 0, 1); }
  /** What holds the drop: the tongs, or the ring once it is in there. */
  private get held(): Point { return this.pouring ? RING : this.hand; }

  get result(): FluidResult {
    const n = this.loads.length, share = n / LOADS, calm = n ? this.loads.reduce((a, b) => a + 1 - b, 0) / n : 0, lost = this.things.filter((q) => q.goneAt !== null).length, tidy = Math.max(0, 1 - this.pops.length * 0.4 - lost * 0.15);
    const spare = this.timed ? Math.min(1, this.secondsLeft / (this.seconds * 0.3)) : UNTIMED;
    return { diver: this.diver, loads: n, total: LOADS, pops: this.pops.length, lost, calm, score: share * (0.45 + 0.25 * Math.min(1, calm / 0.8) + 0.15 * tidy) + (n === LOADS ? 0.15 * spare : 0) };
  }

  /** Takes the tongs along: how far the finger went, in meters. */
  drag(dx: number, dy: number): void { if (!this.open) return; if (this.drop && this.time < this.outAt + GRACE) { dx = Math.max(0, dx); dy = Math.min(0, dy); } if (dx || dy) this.draggedAt = this.time; this.goal = { x: clamp(this.goal.x + dx, -REACH.x, REACH.x), y: clamp(this.goal.y + dy, REACH.low, REACH.high) }; }
  /** Sends them to a place. */
  moveTo(p: Point): void { this.drag(p.x - this.goal.x, p.y - this.goal.y); }

  /** One fixed tick. Returns what happened in it. */
  step(): FluidEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (this.push.x || this.push.y) this.drag(this.push.x * dt * 0.95, this.push.y * dt * 0.95);
    if (this.open && !this.drop) this.ride(dt);
    if (this.done) this.goal = { x: -0.5, y: 2.9 };
    const k = 1 - Math.exp(-dt * (this.done ? 3 : HAND)), from = { ...this.hand };
    this.hand.x += (this.goal.x - this.hand.x) * k; this.hand.y += (this.goal.y - this.hand.y) * k;
    this.pace += (Math.hypot(this.hand.x - from.x, this.hand.y - from.y) / dt - this.pace) * (1 - Math.exp(-dt * 12));
    if (this.open) {
      this.fetch(dt);
      if (this.drop) { this.slosh(dt, (this.hand.x - from.x) / dt, (this.hand.y - from.y) / dt); this.pour(dt); }
      this.shake(passed);
      this.touch();
      this.feel(dt);
      if (this.timed && passed(OPENS + this.seconds - 5)) this.events.push('last-seconds');
      if (this.full || (this.timed && t >= OPENS + this.seconds)) this.finish();
    }
    this.drift(dt);
    if (passed(this.doneAt + WARPS)) this.events.push('pack-warps');
    if (passed(this.doneAt + AWAY)) this.events.push('pack-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  /** Empty tongs find the nozzle: nobody has to hit it, or even go there. */
  private ride(dt: number): void {
    const { goal } = this, d = far(goal, NOZZLE), past = goal.x < NOZZLE.x + CATCH && goal.y > NOZZLE.y - CATCH;
    if (d < CATCH || past) this.goal = { ...NOZZLE };
    else if (this.time > this.draggedAt + IDLE) { const k = Math.min(1, (HOMES * dt) / d); this.goal = { x: goal.x + (NOZZLE.x - goal.x) * k, y: goal.y + (NOZZLE.y - goal.y) * k }; }
  }

  private fetch(dt: number): void {
    if (this.drop) return;
    const last = this.pops.at(-1);
    if (far(this.hand, NOZZLE) > CLOSE || (last && this.time < last.at + AFTER_POP)) { this.filling = Math.max(0, this.filling - dt * 3); return; }
    this.filling += dt / FILLS;
    if (this.filling < 1) return;
    this.filling = 0; this.poured = 0; this.anger = 0; this.mood = 0;
    this.drop = { ...this.hand, vx: 0, vy: 0 }; this.outAt = this.time;
    this.events.push('drop-out');
  }

  /** The tongs hold it on a spring, and the air holds it back. */
  private slosh(dt: number, hx: number, hy: number): void {
    const d = this.drop!, { held } = this;
    if (this.pouring) hx = hy = 0;
    const stiff = STIFF * STIFF * (this.pouring ? 1.4 : 1), damps = DAMPS + (this.pouring ? 5 : 0);
    d.vx += dt * (-stiff * (d.x - held.x) - damps * (d.vx - hx) - AIR * d.vx); d.vy += dt * (-stiff * (d.y - held.y) - damps * (d.vy - hy) - AIR * d.vy);
    d.x += d.vx * dt; d.y += d.vy * dt;
    const x = d.x - held.x, y = d.y - held.y, r = Math.hypot(x, y);
    if (r > STRAY) { d.x = held.x + (x / r) * STRAY; d.y = held.y + (y / r) * STRAY; }
  }

  private pour(dt: number): void {
    const near = far(this.hand, RING) < CLOSE + (this.pouring ? 0.05 : 0);
    if (near && !this.pouring) { this.pouring = true; if (!this.poured) this.events.push('fluid-pour'); } else if (!near) this.pouring = false;
    if (!this.pouring) return;
    this.poured += dt / POURS;
    if (this.poured < 1) return;
    this.loads.push(this.anger);
    this.drop = null; this.pouring = false; this.poured = 0; this.anger = 0; this.mood = 0;
    this.events.push('fluid-in');
    if (!this.full) this.nextCarry();
  }

  /** Every trip has more in its way than the one before. */
  private nextCarry(): void {
    const { rules, things } = this;
    this.carry++;
    this.due = [...rules.shocks[this.carry]];
    for (let n = things.filter((q) => q.goneAt === null).length; n < rules.floats[this.carry]; n++) this.float();
  }
  private float(): void {
    const { rng } = this, dx = RING.x - NOZZLE.x, dy = RING.y - NOZZLE.y, long = Math.hypot(dx, dy), here = this.things.filter((q) => q.goneAt === null);
    let home: Point | null = null;
    for (let i = 0; i < 200 && !home; i++) {
      const f = 0.22 + rng.next() * 0.54, aside = (rng.next() - 0.5) * (i < 100 ? 0.8 : 1.6), p = { x: NOZZLE.x + dx * f - (dy / long) * aside, y: NOZZLE.y + dy * f + (dx / long) * aside };
      // There is always room for the drop between two of them.
      if (Math.abs(p.x) < 1.02 && p.y < 3.2 && p.y > 1.2 && far(p, NOZZLE) > 0.6 && far(p, RING) > 0.6 && here.every((q) => far(q.home, p) > 0.6)) home = p;
    }
    if (!home) return;
    const id = this.nextId++, side = home.x > 0 ? 1 : -1;
    this.things.push({ id, kind: this.kinds[id % this.kinds.length], x: id < this.rules.floats[0] ? home.x : side * 1.75, y: home.y + 0.2 * (rng.next() - 0.5), vx: 0, vy: 0, home, since: this.time, goneAt: null });
  }

  /** They hang about, and an angry drop pulls them in. */
  private drift(dt: number): void {
    const { drop, time: t, anger } = this, last = this.shocks.at(-1);
    for (const q of this.things) {
      if (q.goneAt !== null) continue;
      const w = 0.7 + (q.id % 3) * 0.17;
      let ax = 2.2 * (q.home.x + 0.05 * Math.sin(t * w + q.id * 2) - q.x) - 1.6 * q.vx, ay = 2.2 * (q.home.y + 0.06 * Math.sin(t * w * 1.3 + q.id) - q.y) - 1.6 * q.vy;
      if (drop && !this.pouring && anger > ORANGE * 0.6) { const d = far(q, drop), pull = this.rules.pulls * anger * anger * Math.max(0, 1 - d / PULLS); ax += (pull * (drop.x - q.x)) / (d || 1); ay += (pull * (drop.y - q.y)) / (d || 1); }
      if (last && t >= last.hitsAt && t - dt < last.hitsAt) { if (last.kind === 'guns') q.vy -= 0.35; else { const n = NOSES[this.spot], d = far(q, n); q.vx += (0.3 * (q.x - n.x)) / (d * (0.5 + d)); q.vy += (0.3 * (q.y - n.y)) / (d * (0.5 + d)); } }
      q.vx += ax * dt; q.vy += ay * dt; q.x += q.vx * dt; q.y += q.vy * dt;
    }
  }

  private touch(): void {
    const { drop: d } = this;
    if (!d || this.pouring) return;
    for (const q of this.things) {
      if (q.goneAt !== null || far(q, d) > THINGS[q.kind] + DROP) continue;
      const r = far(q, d) || 1;
      q.goneAt = this.time; this.events.push('thing-gone');
      this.anger += this.rules.shocked; d.vx += ((d.x - q.x) / r) * 0.5; d.vy += ((d.y - q.y) / r) * 0.5;
    }
  }

  /** Somebody sneezes, or the ship fires its guns. Both can be seen coming, and a drop that is held still does not mind half as much. */
  private shake(passed: (at: number) => boolean): void {
    const { drop, time: t, rules } = this, last = this.shocks.at(-1);
    if (last && passed(last.hitsAt)) {
      this.events.push(last.kind);
      if (drop) {
        const n = NOSES[this.spot], d = far(drop, n) || 1, k = rules.kick * (this.pouring ? 0.4 : 0.5 + Math.min(1, this.pace / 0.8));
        if (last.kind === 'guns') drop.vy -= k; else { const gust = k * clamp(1.5 - d * 0.35, 0.6, 1.2); drop.vx += (gust * (drop.x - n.x)) / d; drop.vy += (gust * (drop.y - n.y)) / d; }
      }
    }
    if (!drop || this.pouring || !this.due.length || (last && t < last.hitsAt + 0.4)) return;
    if (this.along < (this.due.length < rules.shocks[this.carry].length ? 0.55 : 0.2)) return;
    const kind = this.due.shift()!;
    this.shocks.push({ kind, warnsAt: t, hitsAt: t + rules.warns });
    this.events.push(kind === 'guns' ? 'guns-coming' : 'sneeze-coming');
  }

  private feel(dt: number): void {
    if (!this.drop) return;
    const { rules, strain } = this;
    this.anger += dt * (strain > CALM ? rules.rises * Math.min(1.6, strain - CALM) : -rules.calms * (1 - (0.6 * strain) / CALM) * +!this.pouring);
    if (this.pouring) this.anger += (dt / POURS) * rules.stirs;
    this.anger = Math.max(0, this.anger);
    const { color } = this;
    if (color > this.mood) this.events.push(color === 2 ? 'drop-red' : 'drop-angry'); else if (color === 0 && this.mood > 0) this.events.push('drop-calm');
    if (color > this.mood || color === 0) this.mood = color; // it has to calm down all the way before it can surprise anyone again
    if (this.anger >= 1) this.blow();
  }

  private blow(): void {
    const { drop: d, spot: from, time: at } = this, to = ((from + 1) % NOSES.length) as Spot;
    this.pops.push({ x: d!.x, y: d!.y, at, from, to }); this.spot = to;
    for (const q of this.things) if (q.goneAt === null && far(q, d!) < 0.5) q.goneAt = at;
    this.drop = null; this.pouring = false; this.poured = 0; this.anger = 0; this.mood = 0; this.filling = 0;
    this.events.push('drop-pop');
  }

  private finish(): void { this.drop = null; this.pouring = false; this.anger = 0; this.doneAt = this.time; this.events.push('pack-full'); }
}
