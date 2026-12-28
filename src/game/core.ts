import { CORE, SHARED, UNTIMED, type DifficultyId } from './config';
import type { Point } from './parts';
import { Rng } from './rng';

export type CoreEvent = 'core-up' | 'gate-shut' | 'core-touch' | 'core-last' | 'gate-spark' | 'core-seated' | 'core-leans' | 'rod-in' | 'rod-full' | 'rod-wrong' | 'core-lit' | 'core-late' | 'core-boom' | 'ship-gone' | 'ship-new' | 'bomb-shut' | 'bomb-away' | 'core-told' | 'last-seconds';

/** The three rings around the heart of the bomb, from the outside in: how far out the middle of the metal is. */
export const RINGS = [2.75, 1.85, 0.95] as const;
export const METAL = 0.08; // half of how thick a ring is
export const BALL = 0.15;
/** Where the ball waits, in the throat under the rings, and how wide that is. */
export const FLASK: Point = { x: 0, y: -3.5 };
export const THROAT = { x: 0.62, low: -3.66 };
/** The rods point at the heart: how far out their tips are at first, and how far one notch takes them in. */
export const TIPS = { out: 1.12, notch: 0.2 };
/** Close enough to the heart for the cradle to take it. */
const SNAPS = 0.36;
const VANE = 0.07; // half of how thick a vane is
export const OPENS = 1.6; // the camera has arrived, and the hatch is open
const SHY = 0.85, RECOIL = 0.32; // seconds that nothing can touch it after a touch, and that it takes to jump clear
const FAST = 9; // the most units a second that the field can take it along
const RODS_IN = 1.0; // seconds from the cradle until the first lean
const RESTS = 0.24; // between a push and the next lean
const WARNS = 0.5; // a gate crackles this long before it sparks
const LANES = [0, (RINGS[0] + RINGS[1]) / 2, (RINGS[1] + RINGS[2]) / 2, 0]; // the middle of the way around inside each ring

/** Something that the ball must not touch, and where it is closest. */
export interface Near { d: number; x: number; y: number; by: 'ring' | 'vane' | 'spark' | 'rod' }
export interface Touch { at: number; x: number; y: number; by: Near['by'] }
export type Ending = 'armed' | 'dud' | 'boom';
export interface Rod { angle: number; depth: number; pushedAt: number; wrongAt: number }
export interface Lean { rod: number; from: number; /** 0 to 1: how far it has got since then. */ far: number }

export interface CoreResult {
  diver: string;
  end: Ending;
  /** Rings it got through, and notches that the rods went in. */
  rings: number; notches: number; of: number;
  touches: number;
  /** Seconds to spare. Infinity without a limit, null if it was never finished. */
  left: number | null;
  /** 0 to 1, for the slips. */
  score: number;
}

const TAU = Math.PI * 2;
/** An angle from -half a turn to half a turn. */
export const around = (a: number): number => a - TAU * Math.round(a / TAU);
const onto = (p: Point, a: Point, b: Point): Point => {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return { x: a.x + dx * t, y: a.y + dy * t };
};

/**
 * Putting the heart into a Hellbomb. It is a very small star in a magnetic field, and it must not touch metal. First it
 * has to go in, past three rings that turn, through the gap in each. A ring closes behind it. Then it sits in the
 * cradle and leans to one side, and the rod on that side pushes it back and goes in a notch, until they all hold it.
 * A touch upsets it. One too many, and there is no ship any more. Same seed and same input, same run.
 */
export class CoreRun {
  readonly kind = 'core';
  readonly rules;
  readonly seconds: number;
  time = 0;
  phase: 'carry' | 'rods' | 'done' = 'carry';
  ball: Point = { ...FLASK };
  /** How many rings it is past. */
  zone = 0;
  /** When each ring closed behind it. */
  shutAt = [Infinity, Infinity, Infinity];
  touches: Touch[] = [];
  rods: Rod[];
  lean: Lean | null = null;
  seatedAt = Infinity;
  doneAt = Infinity;
  end: Ending | null = null;
  /** Someone has moved it. */
  moved = false;
  /** Keyboard, -1 to 1 each way. */
  push: Point = { x: 0, y: 0 };
  private goal: Point = { ...FLASK };
  private safe: Point = { ...FLASK };
  private leansAt = Infinity;
  private last = -1;
  private readonly phases: number[];
  private readonly ways: number[];
  private rng: Rng;
  private events: CoreEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    this.rules = CORE[level];
    this.seconds = this.rules.seconds;
    const rng = this.rng = new Rng(seed), way = rng.next() < 0.5 ? 1 : -1;
    this.ways = [way, -way, way];
    // The first gap comes by the throat a moment after the ball is yours.
    this.phases = [-Math.PI / 2 - way * this.rules.turns * (OPENS + 1.7), rng.next() * TAU, rng.next() * TAU];
    this.rods = Array.from({ length: this.rules.rods }, (_, i) => ({ angle: Math.PI / 2 + (this.rules.rods % 2 ? 0 : Math.PI / this.rules.rods) + (i * TAU) / this.rules.rods, depth: 0, pushedAt: -9, wrongAt: -9 }));
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.phase !== 'done'; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  /** Just after a touch: it is on its way out of there. */
  get shy(): boolean { const t = this.touches.at(-1); return !!t && this.time < t.at + SHY; }
  get recoils(): boolean { const t = this.touches.at(-1); return !!t && this.time < t.at + RECOIL; }
  /** How upset it is, 0 to 1. At 1 it goes off. */
  get heat(): number { return Math.min(1, this.touches.length / this.rules.nerves); }
  get notches(): number { return this.rods.reduce((n, r) => n + r.depth, 0); }
  get needed(): number { return this.rules.rods * this.rules.notches; }
  /** 0 to 1: how far along it all is. Getting in is worth as much as the rods. */
  get progress(): number { return this.seatedAt === Infinity ? (this.zone / 3) * 0.5 : 0.5 + (0.5 * this.notches) / this.needed; }
  /** When the monitor has something to say, and when it is all over. */
  get saysAt(): number { return this.doneAt + (this.end === 'boom' ? 5.3 : 1.9); }
  get ended(): boolean { return this.time >= this.saysAt; }
  get over(): boolean { return this.time >= this.saysAt + (this.end === 'boom' ? 3.6 : 2.8); }

  /** How far ring `i` has turned. The innermost cannot make up its mind. */
  turn(i: number, t = this.time): number {
    const s = this.rules.turns * this.ways[i];
    return this.phases[i] + (i === 2 ? s * 2.6 * Math.sin(t * 0.62 + this.phases[1]) : s * (i ? 1.25 : 1) * t);
  }
  /** Where the gaps of ring `i` are now, and half of how wide they are, as angles. */
  gaps(i: number, t = this.time): number[] { const n = this.rules.gaps[i], a = this.turn(i, t); return Array.from({ length: n }, (_, k) => a + (k * TAU) / n); }
  half(i: number): number { return (this.rules.gap / 2 + METAL) / RINGS[i]; }
  /** The vane on the outside of ring `i`, if it has one: it sweeps the way around. */
  vane(i: number, t = this.time): number | null { return this.rules.vanes.includes(i) ? this.turn(i, t) + Math.PI / this.rules.gaps[i] : null; }
  /** What the spark across the gaps of ring `i` is doing, and how far along that is. */
  spark(i: number, t = this.time): { now: 'off' | 'warn' | 'on'; k: number } {
    const { sparks, every, burns } = this.rules;
    if (!sparks.includes(i) || this.shutAt[i] < Infinity || t < OPENS || this.phase !== 'carry') return { now: 'off', k: 0 };
    const at = (t - OPENS + i * 0.7) % every, on = every - burns;
    return at < on - WARNS ? { now: 'off', k: at / (on - WARNS) } : at < on ? { now: 'warn', k: (at - on + WARNS) / WARNS } : { now: 'on', k: (at - on) / burns };
  }
  tip(r: Rod): number { return TIPS.out - TIPS.notch * r.depth * (2 / this.rules.notches); }

  /** The closest thing it could touch from `p`. `d` is the room that is left. */
  nearest(p: Point = this.ball, t = this.time): Near {
    let best: Near = { d: Infinity, x: 0, y: 0, by: 'ring' };
    const offer = (x: number, y: number, thick: number, by: Near['by']) => { const d = Math.hypot(p.x - x, p.y - y) - thick - BALL; if (d < best.d) best = { d, x, y, by }; };
    const r = Math.hypot(p.x, p.y), a = Math.atan2(p.y, p.x);
    if (this.phase !== 'carry') { for (const q of this.rods) offer(Math.cos(q.angle) * this.tip(q), Math.sin(q.angle) * this.tip(q), 0, 'rod'); return best; }
    RINGS.forEach((R, i) => {
      if (Math.abs(r - R) > 1.2) return;
      const half = this.half(i), gap = this.shutAt[i] < Infinity ? undefined : this.gaps(i, t).find((g) => Math.abs(around(a - g)) < half);
      if (gap === undefined) offer(Math.cos(a) * R, Math.sin(a) * R, METAL, 'ring');
      else {
        for (const s of [-1, 1]) offer(Math.cos(gap + s * half) * R, Math.sin(gap + s * half) * R, METAL, 'ring');
        if (this.spark(i, t).now === 'on') offer(Math.cos(a) * R, Math.sin(a) * R, 0.03, 'spark');
      }
      const v = this.vane(i, t);
      if (v !== null && this.zone === i) { const c = Math.cos(v), s = Math.sin(v), q = onto(p, { x: c * R, y: s * R }, { x: c * (RINGS[i - 1] - 0.14), y: s * (RINGS[i - 1] - 0.14) }); offer(q.x, q.y, VANE, 'vane'); }
    });
    return best;
  }

  get result(): CoreResult {
    const { end, zone, notches, needed: of, touches } = this, left = end === 'armed' ? Math.max(0, OPENS + this.seconds - this.doneAt) : null;
    const spare = left === null ? 0 : left < Infinity ? Math.min(1, left / this.seconds) : UNTIMED;
    const score = end === 'armed' ? 0.45 + 0.3 * (1 - touches.length / this.rules.nerves) + 0.25 * spare : end === 'dud' ? 0.35 * this.progress : 0.1 * this.progress;
    return { diver: this.diver, end: end ?? 'dud', rings: zone, notches, of, touches: touches.length, left, score };
  }

  /** Takes the ball along: how far the finger went. */
  drag(dx: number, dy: number): void {
    if (!this.open || this.phase !== 'carry' || this.recoils) return;
    this.moved ||= Math.hypot(dx, dy) > 0;
    this.goal = this.inside({ x: this.goal.x + dx, y: this.goal.y + dy });
    // The hand never gets far ahead of it, or it would cut corners later on.
    const ex = this.goal.x - this.ball.x, ey = this.goal.y - this.ball.y, d = Math.hypot(ex, ey);
    if (d > 0.7) this.goal = { x: this.ball.x + (ex / d) * 0.7, y: this.ball.y + (ey / d) * 0.7 };
  }
  /** In the throat there is glass on both sides, and glass is fine. */
  private inside(p: Point): Point { return this.zone || Math.hypot(p.x, p.y) < RINGS[0] ? p : { x: Math.max(-THROAT.x, Math.min(THROAT.x, p.x)), y: Math.max(THROAT.low, p.y) }; }

  /** Pushes the rod that is closest to this side of the heart. */
  pushAt(angle: number): void {
    if (!this.open || this.phase !== 'rods' || this.time < this.seatedAt + RODS_IN * 0.8) return;
    const { rods, time: t, lean } = this, i = rods.reduce((best, r, k) => (Math.abs(around(angle - r.angle)) < Math.abs(around(angle - rods[best].angle)) ? k : best), 0), r = rods[i];
    if (!lean) return; // it sits still, and needs nothing
    if (lean.rod === i) {
      r.depth++; r.pushedAt = t;
      this.lean = null; this.last = i; this.leansAt = t + RESTS;
      this.events.push(r.depth >= this.rules.notches ? 'rod-full' : 'rod-in');
      if (this.notches >= this.needed) this.finish('armed');
      return;
    }
    if (t < r.wrongAt + 0.25) return;
    r.wrongAt = t; this.events.push('rod-wrong');
    lean.far = Math.min(1, lean.far + 0.22); // it pushes the wrong way
  }
  /** The way the ball leans, for the keyboard and for a robot. */
  get leaning(): number | null { return this.lean ? this.rods[this.lean.rod].angle : null; }

  /** One fixed tick. Returns what happened in it. */
  step(): CoreEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (passed(OPENS)) this.events.push('core-up');
    if (this.phase === 'carry' && this.open) this.carry(dt, was);
    else if (this.phase === 'rods') this.hold(dt);
    if (this.timed && this.phase !== 'done') {
      if (passed(OPENS + this.seconds - 4)) this.events.push('last-seconds');
      if (t >= OPENS + this.seconds) this.finish('dud');
    }
    if (this.end === 'boom') { if (passed(this.doneAt + 0.75)) this.events.push('core-boom'); if (passed(this.doneAt + 2.2)) this.events.push('ship-gone'); if (passed(this.doneAt + 4.5)) this.events.push('ship-new'); }
    else if (this.end) { if (passed(this.doneAt + 1.35)) this.events.push('bomb-shut'); if (passed(this.doneAt + 3.1)) this.events.push('bomb-away'); }
    if (this.end && passed(this.saysAt)) this.events.push('core-told');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private carry(dt: number, was: number): void {
    const { ball, time: t } = this;
    if (this.push.x || this.push.y) this.drag(this.push.x * dt * 2.6, this.push.y * dt * 2.6);
    if (this.spark(1).now === 'on' && this.spark(1, was).now !== 'on') this.events.push('gate-spark');
    if (this.recoils) { const k = 1 - Math.exp(-dt * 15); ball.x += (this.safe.x - ball.x) * k; ball.y += (this.safe.y - ball.y) * k; this.goal = { ...ball }; return; }
    const all = Math.hypot(this.goal.x - ball.x, this.goal.y - ball.y), go = Math.min(all * (1 - Math.exp(-dt * 24)), FAST * dt), steps = Math.max(1, Math.ceil(go / 0.05));
    const dx = all > 1e-6 ? ((this.goal.x - ball.x) / all) * go : 0, dy = all > 1e-6 ? ((this.goal.y - ball.y) / all) * go : 0;
    for (let i = 0; i < steps; i++) {
      ball.x += dx / steps; ball.y += dy / steps;
      if (this.shy) this.keepIn();
      else { const n = this.nearest(); if (n.d < 0) return this.touch(n); }
      const r = Math.hypot(ball.x, ball.y);
      if (this.zone < 3 && r < RINGS[this.zone] - METAL - BALL - 0.03) { this.shutAt[this.zone++] = t; this.events.push('gate-shut'); }
      if (this.zone === 3 && r < SNAPS) return this.seat();
    }
  }
  /** While nothing can touch it, it also does not slip through anything. */
  private keepIn(): void {
    const { ball, zone } = this, r = Math.hypot(ball.x, ball.y), low = zone < 3 ? RINGS[zone] + METAL + BALL + 0.01 : 0, high = zone ? RINGS[zone - 1] - METAL - BALL - 0.01 : 9, to = Math.max(low, Math.min(high, r));
    if (to !== r) { ball.x *= to / r; ball.y *= to / r; }
  }

  private touch(n: Near): void {
    const { ball, time: t, zone } = this, a = Math.atan2(ball.y, ball.x);
    this.touches.push({ at: t, x: n.x, y: n.y, by: n.by });
    // It jumps to the middle of the way it is on. A vane also throws it ahead.
    if (!zone) this.safe = { x: Math.max(-0.3, Math.min(0.3, ball.x)), y: -3.3 };
    else if (zone < 3) {
      const v = this.vane(zone, t), off = v === null ? 9 : around(a - v), clear = Math.abs(off) < 0.42 ? a + ((off < 0 ? -1 : 1) * 0.42 - off) : a;
      this.safe = { x: Math.cos(clear) * LANES[zone], y: Math.sin(clear) * LANES[zone] };
    } else this.safe = { x: ball.x * 0.7, y: ball.y * 0.7 };
    this.upset();
  }
  private upset(): void {
    if (this.touches.length >= this.rules.nerves) return this.finish('boom');
    this.events.push('core-touch');
    if (this.touches.length === this.rules.nerves - 1) this.events.push('core-last');
  }

  private seat(): void {
    this.phase = 'rods'; this.seatedAt = this.time; this.leansAt = this.time + RODS_IN;
    this.events.push('core-seated');
  }
  /** It leans, further and further. With the rods in there is less room for that. */
  private hold(dt: number): void {
    const { rods, rules, time: t, ball } = this;
    if (!this.lean && t >= this.leansAt) {
      const free = rods.map((_, i) => i).filter((i) => rods[i].depth < rules.notches), other = free.filter((i) => i !== this.last), from = other.length ? other : free;
      this.lean = { rod: from[this.rng.int(from.length)], from: t, far: 0 };
      this.events.push('core-leans');
    }
    const { lean } = this;
    if (lean) lean.far = Math.min(rules.waits ? 0.8 : 1, lean.far + dt / rules.leans);
    const r = lean ? rods[lean.rod] : null, room = r ? this.tip(r) - BALL : 0, out = lean ? room * (0.12 + 0.88 * lean.far ** 1.7) : 0;
    const k = 1 - Math.exp(-dt * (lean ? 16 : 22)), to = r ? { x: Math.cos(r.angle) * out, y: Math.sin(r.angle) * out } : { x: 0, y: 0 };
    ball.x += (to.x - ball.x) * k; ball.y += (to.y - ball.y) * k;
    if (!lean || lean.far < 1) return;
    const a = r!.angle, d = this.tip(r!);
    this.touches.push({ at: t, x: Math.cos(a) * d, y: Math.sin(a) * d, by: 'rod' });
    this.lean = null; this.last = lean.rod; this.leansAt = t + 0.75;
    this.upset();
  }

  private finish(end: Ending): void {
    if (this.phase === 'done') return;
    this.end = end; this.phase = 'done'; this.doneAt = this.time; this.lean = null;
    this.events.push(end === 'armed' ? 'core-lit' : end === 'dud' ? 'core-late' : 'core-touch');
  }
}
