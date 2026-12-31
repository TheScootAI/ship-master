import { SHARED, SPEAR, UNTIMED, type DifficultyId } from './config';
import type { Point } from './parts';
import { Rng } from './rng';

export type SpearEvent = 'spear-stuck' | 'spear-half' | 'spear-full' | 'spear-out' | 'spear-dry' | 'spear-in' | 'spear-next' | 'stinky-feels' | 'stinky-looks' | 'stinky-calm' | 'stinky-kicks' | 'crew-back' | 'spear-last' | 'spear-late' | 'case-lid' | 'case-shut' | 'stinky-blows' | 'spears-told' | 'spears-away';

/** One time he turns around: when he starts to, from when to when he looks, and whether a spear was in him. */
export interface Look { warnsAt: number; from: number; to: number; caught: boolean }
/** A spear in the case: how full of gas, and when it was let go. The ones that were there before you came have a time below zero. */
export interface Laid { gas: number; at: number; from: Point }

export interface SpearResult {
  diver: string;
  /** Spears with gas in the case, how many of those are quite full, and how many fit. */
  spears: number; full: number; total: number;
  /** Times he kicked. */
  kicks: number;
  /** 0 to 1, for the pay. */
  score: number;
}

/** The case takes twelve, as many as the real one brings along. */
export const CASE = 12;
export const OPENS = 1.2; // the camera has arrived, and the spear is yours
/** His backside, when he stands still, and where the first spear waits: meters on the picture, x to the right and y up from the deck. A place is that of the tip. */
export const REAR: Point = { x: 0.2, y: 2 };
export const READY: Point = { x: -0.4, y: 1.62 };
/** Where the tip can go. */
export const REACH = { left: -0.75, right: 1.35, low: -0.6, high: 2.7 };
/** Under this the case takes it out of your hands. */
export const RIM = 0.62;
/** How close the tip has to come to go in, and how far the hand has to pull until it comes out. */
export const CATCHES = 0.36, LETS_GO = 0.52;
/** So much gas is enough for the case. */
export const ENOUGH = 0.5;
export const LAYS = 0.26; // seconds from the hand to the foam
export const NEXT = 0.42; // seconds until the next spear is in the hand
export const DAZED = 1.5; // seconds after a kick: up, over, down, and on his feet again
const GREEDY = 0.9; // how long a full spear can stay in before he feels it
export const LID = 0.5, SHUTS = 1.0, BLOWS = 1.75;
const TOLD = 2.3, LEAVES = 2.5, OVER = 5; // seconds after the last one

const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };

/**
 * The Speargun's spears carry gas, and Stinky has it. Stick one into his backside, wait until it glows, pull it out and
 * put it into the case. Now and then he feels something and turns around: whatever is in him then, he kicks out, and it
 * is empty again. Same seed and same input, same run.
 */
export class SpearRun {
  readonly kind = 'spear';
  readonly seconds: number;
  readonly rules;
  time = 0;
  /** The tip of the spear in the hand. */
  tip: Point = { ...READY };
  /** How much gas is in it, 0 to 1. */
  gas = 0;
  /** It is in him. */
  stuck = false;
  stuckAt = -9;
  outAt = -9;
  laid: Laid[] = [];
  looks: Look[] = [];
  kickedAt = -9;
  kicks = 0;
  /** Since when the spear in the hand has been there. */
  heldAt = 0;
  doneAt = Infinity;
  late = false;
  /** Which way the arrow keys pull it, -1 to 1. */
  push: Point = { x: 0, y: 0 };
  /** Where the finger has taken it. The tip comes after. */
  goal: Point = { ...READY };
  /** Where a tap sent it, and then it follows him by itself. */
  private sent: 'rear' | 'case' | null = null;
  private lookAt = Infinity;
  private fullAt = Infinity;
  private dryAt = -9;
  private phase0: number;
  private rng: Rng;
  private events: SpearEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    this.rules = SPEAR[level];
    this.seconds = this.rules.seconds;
    this.rng = new Rng(seed);
    this.phase0 = this.rng.next() * 6.283;
    for (let i = 0; i < CASE - this.rules.spears; i++) this.laid.push({ gas: 1, at: -9, from: READY }); // the night shift
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get done(): boolean { return this.doneAt !== Infinity; }
  get open(): boolean { return this.time >= OPENS && !this.done; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get dazed(): boolean { return this.time < this.kickedAt + DAZED; }
  /** There is a spear in the hand, and the hand is yours. */
  get free(): boolean { return this.open && !this.dazed && this.time >= this.heldAt && this.laid.length < CASE; }
  /** He is turning around, or looking. */
  get look(): Look | null { const l = this.looks.at(-1); return l && this.time < l.to ? l : null; }
  get looking(): boolean { const l = this.look; return !!l && this.time >= l.from; }
  /** How far his head has come around, 0 to 1. */
  get turned(): number { const l = this.looks.at(-1); return l ? smooth((this.time - l.warnsAt) / (l.from - l.warnsAt)) * (1 - smooth((this.time - l.to) / 0.45)) : 0; }
  /** The share of your own that is done. */
  get along(): number { return (this.laid.length - CASE + this.rules.spears) / this.rules.spears; }
  get ended(): boolean { return this.time >= this.doneAt + TOLD; }
  get over(): boolean { return this.time >= this.doneAt + OVER; }
  /** Seconds since the case left. Below zero: not yet. */
  get leaving(): number { return this.time - this.doneAt - LEAVES; }
  /** Seconds since the big one at the end. Below zero: not yet. */
  get blown(): number { return this.time - this.doneAt - BLOWS; }
  /** Seconds since the lid was on. */
  get lidded(): number { return this.time - this.doneAt - SHUTS; }

  /** How far he has stepped to the side: more so with every spear, and less while he looks. */
  wag(at = this.time): number {
    const [first, last] = this.rules.wags, a = first + (last - first) * this.eased, w = this.rules.pace;
    return a * (0.72 * Math.sin(at * w + this.phase0) + 0.28 * Math.sin(at * w * 1.83 + 1.3)) * (1 - 0.85 * this.turned);
  }
  private eased = 0;
  /** Where his backside is now. */
  rear(at = this.time): Point { return { x: REAR.x + this.wag(at), y: REAR.y + 0.05 * Math.sin(at * 1.9) * (1 - this.turned) }; }

  get result(): SpearResult {
    const { spears } = this.rules, mine = this.laid.slice(CASE - spears), full = this.laid.filter((l) => l.gas >= 1).length, gas = mine.reduce((a, l) => a + l.gas, 0) / spears;
    return {
      diver: this.diver, spears: this.laid.length, full, total: CASE, kicks: this.kicks,
      score: gas * 0.75 + (Math.max(0, 1 - this.kicks / 4) * 0.15 + (this.timed ? Math.min(1, (this.secondsLeft / this.seconds) * 5) : UNTIMED) * 0.1) * Math.min(1, gas * 2),
    };
  }

  /** Takes the spear along: how far the finger went, in meters. */
  drag(dx: number, dy: number): void {
    if (!this.free) return;
    this.sent = null; this.reach({ x: this.goal.x + dx, y: this.goal.y + dy });
  }
  /** A tap on him or on the case sends it there. */
  send(to: 'rear' | 'case'): void { if (this.free) this.sent = to; }
  private reach(p: Point): void { this.goal = { x: Math.max(REACH.left, Math.min(REACH.right, p.x)), y: Math.max(REACH.low, Math.min(REACH.high, p.y)) }; }

  /** One fixed tick. Returns what happened in it. */
  step(): SpearEvent[] {
    const dt = SHARED.tickSeconds, was = this.time, before = this.rear();
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    this.eased += (this.along - this.eased) * (1 - Math.exp(-dt * 1.5));
    if (this.push.x || this.push.y) this.drag(this.push.x * dt * 3.6, this.push.y * dt * 3.6);
    if (!this.done) {
      if (passed(this.heldAt) && t > OPENS) this.events.push('spear-next');
      if (passed(this.kickedAt + DAZED)) this.events.push('crew-back');
      this.mind(passed);
      this.hand(dt, before);
      if (this.timed && passed(OPENS + this.seconds - 5)) this.events.push('spear-last');
      if (this.laid.length >= CASE) { this.doneAt = t + LAYS; }
      else if (this.timed && t >= OPENS + this.seconds) { this.late = true; this.stuck = false; this.doneAt = t; this.events.push('spear-late'); }
    }
    for (const [at, e] of [[LID, 'case-lid'], [SHUTS, 'case-shut'], [BLOWS, 'stinky-blows'], [TOLD, 'spears-told'], [LEAVES, 'spears-away']] as const) if (passed(this.doneAt + at)) this.events.push(e);
    const happened = this.events;
    this.events = [];
    return happened;
  }

  /** What he makes of it all. */
  private mind(passed: (at: number) => boolean): void {
    const { time: t, rules, rng } = this, l = this.looks.at(-1), calm = () => { this.lookAt = t + rules.calm[0] + (rules.calm[1] - rules.calm[0]) * rng.next(); };
    if (l && passed(l.from)) this.events.push('stinky-looks');
    if (l && passed(l.to)) { this.events.push('stinky-calm'); calm(); }
    if (this.look) return;
    if (this.lookAt === Infinity && this.along > 0) calm(); // the first one he sleeps through
    if (t < this.lookAt && !(this.stuck && t > this.fullAt + GREEDY)) return;
    if (this.lookAt === Infinity) return;
    const from = t + rules.warns; this.lookAt = Infinity;
    this.looks.push({ warnsAt: t, from, to: from + rules.stares, caught: false }); this.events.push('stinky-feels');
  }

  private hand(dt: number, before: Point): void {
    const { tip, time: t } = this, rear = this.rear();
    if (this.dazed || t < this.heldAt || t < OPENS) { this.goal = { ...READY }; this.sent = null; tip.x += (READY.x - tip.x) * (1 - Math.exp(-dt * 8)); tip.y += (READY.y - tip.y) * (1 - Math.exp(-dt * 8)); return; }
    if (this.sent === 'rear') this.goal = { ...rear };
    else if (this.sent === 'case') this.goal = { x: 0, y: REACH.low };
    if (this.stuck) { // the hand goes along with him, and has to pull to get it out
      if (!this.sent) this.goal = { x: this.goal.x + rear.x - before.x, y: this.goal.y + rear.y - before.y };
      if (this.looking) return this.kick();
      if (Math.hypot(this.goal.x - rear.x, this.goal.y - rear.y) > LETS_GO) { this.stuck = false; this.outAt = t; this.events.push('spear-out'); }
      else {
        const had = this.gas; this.gas = Math.min(1, had + dt / this.rules.fills);
        if (had < ENOUGH && this.gas >= ENOUGH) this.events.push('spear-half');
        if (had < 1 && this.gas >= 1) { this.fullAt = t; this.events.push('spear-full'); }
        const k = 1 - Math.exp(-dt * 24); tip.x += (rear.x - tip.x) * k; tip.y += (rear.y - tip.y) * k;
        return;
      }
    }
    const { goal } = this, dx = goal.x - tip.x, dy = goal.y - tip.y, far = Math.hypot(dx, dy), step = Math.min(far * (1 - Math.exp(-dt * 22)), 9 * dt);
    if (far > 1e-4) { tip.x += (dx / far) * step; tip.y += (dy / far) * step; }
    if (t > this.outAt + 0.3 && this.gas < 1 && Math.hypot(tip.x - rear.x, tip.y - rear.y) < CATCHES && Math.hypot(goal.x - rear.x, goal.y - rear.y) < LETS_GO) {
      this.stuck = true; this.stuckAt = t; this.fullAt = Infinity; this.events.push('spear-stuck');
      if (this.looking) this.kick();
      return;
    }
    if (tip.y >= RIM) return;
    if (this.gas < ENOUGH) { tip.y = Math.max(tip.y, RIM - 0.05); if (this.sent === 'case') this.sent = null; this.goal.y = Math.max(this.goal.y, RIM - 0.05); if (t > this.dryAt + 1.2) { this.dryAt = t; this.events.push('spear-dry'); } return; }
    this.laid.push({ gas: this.gas, at: t, from: { ...tip } }); this.events.push('spear-in');
    this.gas = 0; this.fullAt = Infinity; this.heldAt = t + NEXT; this.tip = { x: READY.x - 0.5, y: READY.y - 0.2 };
  }
  /** Seconds since somebody tried to put a dry one into the case. */
  get dry(): number { return this.time - this.dryAt; }

  private kick(): void {
    const l = this.looks.at(-1)!;
    l.caught = true; l.to = Math.max(this.time + 0.7, Math.min(l.to, this.time + 1)); this.stuck = false; this.gas = 0; this.kickedAt = this.time; this.kicks++; this.sent = null; this.fullAt = Infinity;
    this.events.push('stinky-kicks');
  }
}
