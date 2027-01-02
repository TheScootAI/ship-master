import { JET, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type JetEvent = 'jet-go' | 'jet-burn' | 'jet-cough' | 'jet-bump' | 'jet-crash' | 'jet-lost' | 'jet-dead' | 'jet-hop' | 'jet-dry' | 'jet-land' | 'jet-ready' | 'jet-splash' | 'jet-out' | 'jet-done' | 'jet-late' | 'jet-strike' | 'jet-write' | 'jet-boxed' | 'jet-away' | 'jet-told';

/** Something to fly between: what stands on the deck up to `low`, and what hangs from the roof down to `high`. */
export interface Gate { x: number; low: number; high: number; bumpedAt: number; /** How often they flew into it, and when what they hit gave way. */ hits: number; brokeAt: number }
/** Something to land on, over the wet paint. */
export interface Perch { /** Its middle, if it stands still. */ home: number; half: number; top: number; /** How far it rolls to each side, and where in that it starts. */ rolls: number; phase: number; /** When somebody last landed on it. */ hitAt: number }
export interface JetResult {
  diver: string;
  /** Whether they got to the pod, and how much of the way they did, 0 to 1. */
  home: boolean; way: number;
  bumps: number; falls: number; hops: number;
  /** 0 to 1, for the pay. */
  score: number;
}

// One meter is one unit. They go along +x, y is up, the deck is at 0.
export const OPENS = 1.6; // the camera has arrived
export const ROOF = 8.2, HALF = 0.34; // how high they can go, and half as wide as they are
/** Half as deep as what they fly between. */
export const DEEP = 0.62;
/** How tall they are in the air: flat out, half upright, and upright. */
export const TALL = [1.0, 1.3, 1.7];
/** As long as it works: how fast it goes, what it weighs, and what the jets do about that. */
const CRUISE = [6.2, 5], FALLS = 10, LIFTS = 22, UP = 5.6, DOWN = 7;
/** Once it has lost the first part: seconds until it coughs, and until it has caught its breath. */
const BREATH = 0.62, GASP = 0.42;
/** What it is in the end: the kick off the ground, how hard it still pulls and for how long at most, the way ahead, and the weight. */
const KICK = 2.4, PULLS = 3.6, BURNS = 0.85, AHEAD = 2.9, WEIGHT = 9;
export const RECHARGE = 0.5; // seconds after a landing. The real one takes fifteen
const GIVES = 2; // how often something has to be flown into before it is out of the way
const LEAN = 0.16, GRABS = 0.4; // how far over the edge still counts as on it, and how far below it they can still pull themselves up
const SWIMS = 1.15, CLIMBS = 0.55; // seconds in the paint, and until they are back where they came from
/** The end, in seconds after they land by the pod: the word is crossed out, the new one is written, the pack goes into the box, the box goes, the words, and over. */
export const STRIKE = 1.0, WRITE = 1.75, WRITES = 1.2, TOSS = 3.5, TOSSES = 0.5, GOES = 5.1;
const TOLD = 0.5, OVER = 3.4, LATE = 1.1; // and how long the camera takes to get there without them
const SPARE = 0.3; // the share of the time a good one has left

/**
 * The last test of a jet pack. Hold, and it burns. Then a part falls off, and it only burns for a moment; then another, and all it can do is jump.
 * So the same thumb that flew has to get them over the wet paint, one hop at a time. Same seed and same input, same run.
 */
export class JetRun {
  readonly kind = 'jet';
  readonly seconds: number;
  readonly rules;
  time = 0;
  /** 0 a jet pack, 1 something is missing, 2 a jump pack. */
  stage: 0 | 1 | 2 = 0;
  x = 0; y = 0; vx = 0; vy = 0;
  grounded = true;
  burning = false;
  /** 0 to 1: how much it has left in it. */
  charge = 1;
  held = false;
  /** When it first went up. */
  wentAt = Infinity;
  lostAt = Infinity; deadAt = Infinity;
  gates: Gate[] = []; perches: Perch[] = [];
  /** Where the first part comes off, and the second, where the paint begins and where it ends, and where they have to land. */
  readonly loses: number; readonly dies: number; readonly paint: [number, number]; readonly dock: number;
  /** What they stand on, or stood on last: -1 is the deck. */
  on = -1;
  landedAt = -9; hopAt = -9; bumpAt = -9; splashAt = -9;
  bumps = 0; falls = 0; hops = 0;
  /** Where they go in, and where they climb out. */
  swims: { x: number; to: number } | null = null;
  doneAt = Infinity; late = false;
  private gasp = false; private pressedAt = -9; private events: JetEvent[] = []; private best = 0;

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = JET[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    let x = 11, mid = 3.4;
    const row = (n: number, gap: number, step: number) => { for (let i = 0; i < n; i++) { const up = mid < 2.9 || (mid < 4.9 && rng.int(2) === 0); mid = Math.max(gap / 2 + 0.9, Math.min(ROOF - 1 - gap / 2, mid + (up ? 1 : -1) * (1.2 + rng.next() * 1.2))); this.gates.push({ x, low: mid - gap / 2, high: mid + gap / 2, bumpedAt: -9, hits: 0, brokeAt: Infinity }); x += step; } };
    row(rules.gates[0], rules.gap, 9.6);
    this.loses = x - 3.6; x += 5; mid = 3.6;
    row(rules.gates[1], rules.gap + 0.7, 9.4);
    this.dies = x - 4.4;
    const from = this.dies + 11, to: Perch[] = this.perches;
    x = from - 0.7;
    for (let i = 0; i < rules.hops; i++) {
      const half = rules.wide / 2 * (0.9 + rng.next() * 0.2), rolls = i > 1 && i % 2 === 0 && to.filter((p) => p.rolls).length < rules.carts ? 0.75 : 0;
      x += (i === 0 ? 2.9 : 3.1 + rng.next() * 1.7) + (rolls ? 0.2 : 0);
      to.push({ home: x, half, top: rolls ? 0.75 : 0.7 + rng.int(i ? 4 : 2) * 0.28, rolls, phase: rng.next() * 6.28, hitAt: -9 });
    }
    this.paint = [from, x + 2.5]; this.dock = x + 4.6;
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.doneAt === Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get tall(): number { return TALL[this.stage]; }
  /** Where the middle of a perch is, now or later. */
  at(p: Perch, t = this.time): number { return p.rolls ? p.home + p.rolls * Math.sin(t * 1.7 + p.phase) : p.home; }
  /** Seconds since they got to the pod, or since the camera got there without them. Below zero: not yet. */
  get ending(): number { return this.time - this.doneAt - (this.late ? LATE : 0); }
  /** Seconds since the box went down its shaft. */
  get leaving(): number { return this.ending - GOES; }
  get ended(): boolean { return this.ending >= GOES + TOLD; }
  get over(): boolean { return this.ending >= GOES + OVER; }
  /** How much of the way is behind them. */
  get way(): number { return Math.max(0, Math.min(1, this.best / (this.paint[1] + 0.1))); }
  get home(): boolean { return this.doneAt < Infinity && !this.late; }

  get result(): JetResult {
    const { bumps, falls, hops, way, home } = this, used = (this.doneAt === Infinity ? this.time : this.doneAt) - OPENS;
    const spare = !home ? 0 : this.timed ? Math.max(0, Math.min(1, (1 - used / this.seconds) / SPARE)) : UNTIMED;
    return { diver: this.diver, home, way, bumps, falls, hops, score: (home ? 0.52 : 0.42 * way) + 0.3 * way * Math.max(0, 1 - (bumps + falls) / 6) + 0.18 * spare };
  }

  /** A finger down, or up again. */
  hold(on: boolean): void { if (on && !this.held) this.pressedAt = this.time; this.held = on; }

  /** Where they come down if the thumb lets go right now, and on what: a perch, -1 the deck, or null the paint. */
  landing(): { x: number; y: number; on: number | null; /** When. */ t: number } {
    let { x, y, vy } = this; const dt = 1 / 30, { vx } = this; let t = this.time;
    for (let i = 0; i < 120; i++) {
      vy -= WEIGHT * dt; y += vy * dt; x += vx * dt; t += dt;
      const n = this.perches.findIndex((p) => y <= p.top && Math.abs(x - this.at(p, t)) <= p.half + LEAN), top = n < 0 ? 0 : this.perches[n].top;
      if (n >= 0 && y < top - GRABS) return { x, y: 0, on: null, t };
      if (n >= 0 && vy <= 0) return { x, y: top, on: n, t };
      if (y <= 0) return { x, y: 0, on: x > this.paint[0] && x < this.paint[1] ? null : -1, t };
    }
    return { x, y: 0, on: null, t };
  }

  /** One fixed tick. Returns what happened in it. */
  step(): JetEvent[] {
    const dt = SHARED.tickSeconds, was = this.ending; this.time += dt;
    if (this.doneAt === Infinity) {
      if (this.time >= OPENS) this.fly(dt);
      if (this.timed && this.doneAt === Infinity && this.time >= OPENS + this.seconds) { this.late = true; this.burning = false; this.doneAt = this.time; this.events.push('jet-late'); }
    } else {
      const passed = (at: number) => was < at && this.ending >= at;
      if (!this.late && this.time < this.doneAt + 1) { this.vx *= Math.exp(-dt * 7); this.x += this.vx * dt; }
      if (this.late && !this.grounded) this.drop(dt);
      if (passed(STRIKE)) this.events.push('jet-strike');
      if (passed(WRITE)) this.events.push('jet-write');
      if (passed(TOSS + TOSSES)) this.events.push('jet-boxed');
      if (passed(GOES)) this.events.push('jet-away');
      if (passed(GOES + TOLD)) this.events.push('jet-told');
    }
    const happened = this.events; this.events = [];
    return happened;
  }

  private fly(dt: number): void {
    if (this.swims) this.swim(); else if (this.stage === 2) this.jump(dt); else this.jet(dt);
    this.best = Math.max(this.best, this.x);
    if (this.stage === 0 && this.x >= this.loses) { this.stage = 1; this.lostAt = this.time; this.charge = 0.35; this.events.push('jet-lost'); }
    if (this.stage === 1 && this.x >= this.dies) { this.stage = 2; this.deadAt = this.time; this.burning = false; this.charge = 0; this.vy = Math.max(this.vy, 1.5); this.events.push('jet-dead'); }
  }

  /** It flies. And then it nearly does. */
  private jet(dt: number): void {
    const t = this.time, weak = this.stage === 1;
    if (this.wentAt === Infinity) { if (!this.held) return; this.wentAt = t; this.events.push('jet-go'); }
    const burns = this.held && !this.gasp;
    if (burns && !this.burning && this.wentAt !== t) this.events.push('jet-burn');
    this.burning = burns;
    if (weak) {
      this.charge = Math.max(0, Math.min(1, this.charge + dt * (burns ? -1 / BREATH : 1 / GASP)));
      if (burns && this.charge <= 0) { this.gasp = true; this.burning = false; this.events.push('jet-cough'); }
      if (this.gasp && this.charge >= 1) this.gasp = false;
    }
    const cruise = CRUISE[this.stage]; this.vx += Math.max(-9 * dt, Math.min(9 * dt, cruise - this.vx));
    this.vy = Math.max(-DOWN, Math.min(UP, this.vy + (this.burning ? LIFTS - FALLS : -FALLS) * dt));
    this.y += this.vy * dt; this.x += this.vx * dt; this.grounded = false;
    if (this.y <= 0) { this.y = 0; this.vy = Math.max(0, this.vy); this.grounded = true; }
    if (this.y > ROOF - this.tall) { this.y = ROOF - this.tall; this.vy = Math.min(0, this.vy); }
    for (const g of this.gates) {
      const near = this.x - g.x, room = DEEP + HALF;
      if (Math.abs(near) >= room || (this.y >= g.low && this.y + this.tall <= g.high)) continue;
      const from = near - this.vx * dt;
      if (from <= -room || this.y < g.low - 0.35 || this.y + this.tall > g.high + 0.35) { // straight into it
        if (near > 0.3) continue; // too late to matter
        this.bumps++; this.bumpAt = g.bumpedAt = t;
        if (++g.hits < GIVES) { this.x = g.x - room - 0.01; this.vx = -3.4; this.vy *= 0.3; this.events.push('jet-bump'); continue; }
        if (this.y < g.low) g.low = 0; else g.high = Infinity; // nobody gets stuck: it is the crates that give in
        g.brokeAt = t; this.vx *= 0.4; this.events.push('jet-crash');
      } else if (this.y < g.low) { this.y = g.low; this.vy = Math.max(0, this.vy); } else { this.y = g.high - this.tall; this.vy = Math.min(0, this.vy); } // it only slides along
    }
  }

  /** All that is left: one hop, as long as the thumb is down, and then it needs a rest. */
  private jump(dt: number): void {
    const t = this.time;
    if (this.grounded) {
      const ready = this.charge >= 1; this.charge = Math.min(1, this.charge + dt / RECHARGE);
      if (!ready && this.charge >= 1) this.events.push('jet-ready');
      if (this.on >= 0) { const p = this.perches[this.on]; if (p.rolls) this.x += this.at(p) - this.at(p, t - dt); }
      else { const edge = this.paint[0] - 0.7; this.vx = this.x < edge ? Math.min(3.4, (edge - this.x) * 5 + 0.3) : 0; this.x = Math.min(edge, this.x + this.vx * dt); if (this.x < edge - 0.02) return; }
      if (!this.held || this.charge < 1 || this.pressedAt < this.landedAt - 0.1) return;
      this.grounded = false; this.burning = true; this.hopAt = t; this.hops++; this.vy = KICK; this.vx = AHEAD; this.events.push('jet-hop');
    }
    if (this.burning) { this.charge = Math.max(0, this.charge - dt / BURNS); if (!this.held && t > this.hopAt + 0.05 || this.charge <= 0) { this.burning = false; if (this.charge <= 0) this.events.push('jet-dry'); this.charge = 0; } }
    this.vy += (this.burning ? PULLS : -WEIGHT) * dt; this.y += this.vy * dt; this.x += this.vx * dt;
    const [from, to] = this.paint;
    for (const [i, p] of this.perches.entries()) {
      const off = this.x - this.at(p);
      if (Math.abs(off) > p.half + LEAN) continue;
      if (this.vy <= 0 && this.y <= p.top && this.y >= p.top - GRABS) { this.y = p.top; p.hitAt = t; this.land(i); return; }
      if (this.y < p.top - GRABS && this.vx > 0 && off < 0) { this.x = this.at(p) - p.half - LEAN; this.vx = 0; this.bumpAt = t; } // the side of it
    }
    if (this.y > 0) return;
    this.y = 0;
    if (this.x <= from || this.hops === 0) { this.x = Math.min(this.x, from - 0.5); this.land(-1); }
    else if (this.x >= to - 0.1) { this.x = Math.max(this.x, to + 0.15); this.grounded = true; this.landedAt = t; this.best = Math.max(this.best, this.x); this.doneAt = t; this.burning = false; this.events.push('jet-land', 'jet-done'); }
    else { this.falls++; this.splashAt = t; this.burning = false; this.vx = this.vy = 0; const back = this.on >= 0 ? this.perches[this.on] : null; this.swims = { x: this.x, to: back ? back.home : from - 0.9 }; this.events.push('jet-splash'); }
  }
  private land(on: number): void { this.grounded = true; this.on = on; this.landedAt = this.time; this.vx = on < 0 ? this.vx : 0; this.vy = 0; this.charge = 0; this.burning = false; this.events.push('jet-land'); }

  /** In the paint, and out again, back to where the hop began. */
  private swim(): void {
    const age = this.time - this.splashAt, { x } = this.swims!, back = this.on >= 0 ? this.perches[this.on] : null, to = back ? this.at(back) : this.swims!.to, top = back?.top ?? 0;
    if (age < SWIMS) return;
    const k = Math.min(1, (age - SWIMS) / CLIMBS); this.x = x + (to - x) * k; this.y = top * k + 2.4 * k * (1 - k) * 1.2;
    if (k < 1) return;
    this.swims = null; this.y = top; this.land(this.on); this.charge = 0.5; this.events.push('jet-out');
  }
  /** The time is up, and so they come down where they are. */
  private drop(dt: number): void { this.vx *= Math.exp(-dt * 3); this.vy -= FALLS * dt; this.y = Math.max(0, this.y + this.vy * dt); this.x += this.vx * dt; if (this.y === 0) { this.grounded = true; this.vx = 0; } }
}
