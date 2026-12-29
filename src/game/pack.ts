import { GREEN, PACK, SHARED, type DifficultyId } from './config';
import { packed } from './load';
import { Rng } from './rng';

export type PackEvent = 'pour' | 'lid-on' | 'crouch' | 'hop' | 'bonk' | 'thud' | 'big-thud' | 'pop-out' | 'toss' | 'toss-in' | 'lid-shut' | 'latch' | 'lid-pop' | 'box-shut' | 'to-pod' | 'rammed' | 'last-seconds' | 'supplies-away';

/** Four boxes to a pod, as in the real one. */
export const BOXES = 4;
export type Stuff = 'mag' | 'stim' | 'grenade' | 'shell' | 'rocket' | 'belt' | 'mug' | 'flag' | 'boot';
/** What is supposed to go into each box, and how full that makes it, in percent. Every box has something in it that nobody ordered. */
export const ORDERS: { full: number; stuff: Partial<Record<Stuff, number>> }[] = [
  { full: 380, stuff: { mag: 26, stim: 12, grenade: 12, shell: 14 } },
  { full: 470, stuff: { mag: 28, stim: 14, grenade: 14, shell: 18, belt: 1, mug: 1 } },
  { full: 610, stuff: { mag: 30, stim: 16, grenade: 16, shell: 22, belt: 2, rocket: 3, flag: 1 } },
  { full: 840, stuff: { mag: 34, stim: 20, grenade: 20, shell: 26, belt: 2, rocket: 4, boot: 1 } },
];
const inBox = (i: number) => Object.values(ORDERS[i].stuff).reduce((a, b) => a + b, 0);
export const THINGS = ORDERS.reduce((n, _, i) => n + inBox(i), 0);

/** Something that jumped out of the box and lies on the deck. */
export interface Stray { id: number; kind: Stuff; /** Which of the places on the deck it landed in. */ spot: number; outAt: number; /** When it was thrown back. */ backAt: number | null }
export const SPOTS = 6;
export interface Hop { at: number; lands: number; /** Meters. */ high: number; power: number; over: boolean }
/** Hanging from the bar, standing on the lid, crouched on it, in the air, on the way to the pod, or gone with it. */
export type Pose = 'hang' | 'stand' | 'crouch' | 'air' | 'leap' | 'gone';
type Phase = 'pour' | 'jump' | 'latch' | 'swap' | 'pod' | 'done';

export interface PackResult {
  diver: string;
  /** Boxes that made it into the pod. */
  boxes: number;
  /** Things in them, and things there should have been. */
  things: number; total: number;
  /** Null if the pod had to leave by itself. */
  seconds: number | null;
  /** The packer went along. */
  stowaway: boolean;
  /** 0 to 1, for the pay. */
  score: number;
}

export const OPENS = 1.1; // the camera has arrived, and the first box is full
const POUR = 0.95, SWAP = 0.7, LEAP = 0.95; // seconds to fill a box, to get it out of the way, and to get onto the pod
const FALL = 15; // how fast a packer comes down, in meters a second, every second
const TOSS = 0.38, CROWD = 0.12, POPS = 0.45; // seconds for something to fly back in, how much of a jump it costs, and how far a lid nobody latched comes up
const LEAVES = 2.3, WAITS = 0.75; // seconds until it is over, and what the camera needs to look at a pod that would not wait
const QUICK = 0.68, FEW = 0.55; // the share of the time a quick packer needs, and the most of a jump that a small hop is worth
/** Seconds from the last landing until the pod lets go. */
export const RAMMED = 0.12;

/**
 * Superior Packing Methodology. Far too much goes into each of four small
 * boxes, and a crew member jumps on the lid until it shuts. Hold to crouch,
 * let go to jump: too little does little, and too much throws things out.
 * Then the latches, before it changes its mind. The pod gets the same
 * treatment. Same seed and same input, same run.
 */
export class PackRun {
  readonly kind = 'pack';
  readonly seconds: number;
  readonly rules;
  time = 0;
  box = 0;
  phase: Phase = 'pour';
  phaseAt = OPENS - POUR;
  /** How many good jumps the lid is still up. */
  above: number;
  pose: Pose = 'hang';
  /** 0 to 1, how far the packer is down. */
  charge = 0;
  hop: Hop | null = null;
  /** The last landing: when, how hard, and how much higher the lid was. */
  landed = { at: -9, power: 0, from: 0 };
  /** When each latch was shut, left and right. */
  latches: [number | null, number | null] = [null, null];
  strays: Stray[] = [];
  /** Things in the boxes that are shut. */
  things = 0;
  /** Boxes in the pod. */
  done = 0;
  /** Every time it was too much. */
  bonks = 0;
  /** When the pod lets go. */
  shutAt = Infinity;
  /** The clock ran out. */
  late = false;
  stowaway = false;
  /** The last time things flew out. Most of them fall back in. */
  burst = -9;
  /** Seconds that the good part has been on the move in this box, and the two swings that it makes there: seconds, and where they start. */
  private drifted = 0;
  private swings: [number, number][];
  private held = false;
  private nextId = 0;
  private rng: Rng;
  private sway: Rng;
  private events: PackEvent[] = [];

  /** `tough` is the level of the mission, 1 to 10. */
  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false, readonly tough: number = PACK[level].like) {
    this.rules = PACK[level];
    this.seconds = this.rules.seconds;
    this.above = this.rules.jumps[0];
    this.rng = new Rng(seed);
    this.sway = new Rng(seed ^ 0x5a4b);
    this.swings = this.swing();
  }

  get open(): boolean { return this.time >= OPENS && this.shutAt === Infinity; }
  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.shutAt))) : Infinity; }
  get ended(): boolean { return this.time >= this.shutAt + 0.5; }
  get over(): boolean { return this.time >= this.shutAt + LEAVES; }
  /** Seconds since the pod dropped out of the ship. Below zero: not yet. */
  get leaving(): number { return this.time - this.shutAt; }
  /** 0 to 1, how much of this box is still above its rim. */
  get heap(): number { return Math.max(0, this.above / this.rules.jumps[this.box]); }
  /** How full the box is, in percent. A hundred is legal. */
  get full(): number { return 100 + (ORDERS[this.box].full - 100) * this.heap; }
  /** Things that are out of the box and have not been thrown back. */
  get loose(): Stray[] { return this.strays.filter((s) => s.backAt === null); }
  private swing(): [number, number][] { return [GREEN.slow, GREEN.quick].map(([a, b]) => [a + (b - a) * this.sway.next(), this.sway.next()]); }
  /** The good part of the crouch: smaller with every box, and from the second one on the move. For the pod it is as in the last box. It holds still for a jump, so that you can see where you let go. */
  get zone(): [number, number] {
    const { box, tough } = this, half = (GREEN.seconds[tough - 1] * GREEN.left[box]) / this.rules.crouch / 2, [easy, hard] = GREEN.far;
    const [slow, quick] = this.swings.map(([seconds, from]) => Math.sin(2 * Math.PI * (from + this.drifted / seconds)));
    const at = GREEN.middle + (easy[box] + ((hard[box] - easy[box]) * (tough - 1)) / 9) * (GREEN.share * slow + (1 - GREEN.share) * quick);
    return [at - half, at + half];
  }

  get result(): PackResult {
    const seconds = this.shutAt < Infinity && !this.late ? this.shutAt - RAMMED - OPENS : null;
    // Without a clock there is no time left over to be paid for, only the packing itself.
    return { diver: this.diver, boxes: this.done, things: this.things, total: THINGS, seconds, stowaway: this.stowaway, score: packed(this.things, THINGS, seconds, this.seconds, QUICK) };
  }

  /** A finger goes down: start to crouch, or be ready to as soon as the feet are on something. */
  press(): void { this.held = true; this.duck(); }
  /** And up: jump. */
  release(): void {
    if (this.held && this.pose === 'crouch') this.jump();
    this.held = false;
  }
  /** Up again without a jump: the game was paused, or the phone took the finger away. */
  ease(): void { this.held = false; if (this.pose === 'crouch') { this.pose = 'stand'; this.charge = 0; } }
  private duck(): void {
    if (this.pose !== 'stand' || !this.open || (this.phase !== 'jump' && this.phase !== 'pod')) return;
    this.pose = 'crouch'; this.charge = 0;
    this.events.push('crouch');
  }
  private jump(): void {
    const { charge } = this, over = charge > this.zone[1], high = over ? 1.05 : 0.12 + 0.42 * charge;
    this.pose = 'air';
    this.hop = { at: this.time, lands: this.time + 2 * Math.sqrt((2 * high) / FALL), high, power: charge, over };
    this.events.push('hop');
  }
  /** Where the packer's feet are, above the lid. */
  get up(): number {
    if (!this.hop || this.pose !== 'air') return 0;
    const { at, lands, high } = this.hop, k = (this.time - at) / (lands - at);
    return Math.max(0, 4 * high * k * (1 - k));
  }

  /** Shuts one latch, 0 left and 1 right. */
  latch(side: 0 | 1): void {
    if (this.phase !== 'latch' || !this.open || this.latches[side] !== null) return;
    this.latches[side] = this.time;
    this.events.push('latch');
  }

  /** Throws something back in. The lid goes up for it, and a shut one is held shut a little longer. */
  toss(s: Stray): void {
    if (s.backAt !== null || !this.open || (this.phase !== 'jump' && this.phase !== 'latch') || this.time < s.outAt + 0.25) return;
    s.backAt = this.time;
    this.events.push('toss');
  }

  /** One fixed tick. Returns what happened in it. */
  step(): PackEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (this.open) this.play(dt, passed);
    if (this.phase === 'pour' && passed(this.phaseAt + 0.02)) this.events.push('pour');
    if (this.phase === 'pour' && passed(this.phaseAt + POUR)) this.lidOn();
    if (this.timed) {
      if (passed(OPENS + this.seconds - 3) && this.shutAt === Infinity) this.events.push('last-seconds');
      // Someone in the air over the pod comes down on it first. Someone who only stands on it goes along: nobody jumped, so nobody got off.
      if (this.shutAt === Infinity && t >= OPENS + this.seconds && !(this.phase === 'pod' && (this.pose === 'leap' || this.pose === 'air'))) { this.late = true; this.stowaway = this.phase === 'pod'; this.shutAt = t + (this.stowaway ? 0.3 : WAITS); this.phase = 'done'; this.strays = []; if (this.pose === 'crouch') this.pose = 'stand'; }
    }
    if (this.late && this.hop && t >= this.hop.lands) { this.hop = null; this.pose = 'stand'; }
    if (passed(this.shutAt)) { if (this.stowaway) this.pose = 'gone'; this.events.push('supplies-away'); }
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private lidOn(): void {
    this.phase = 'jump'; this.phaseAt = this.time; this.pose = 'stand';
    this.landed = { at: this.time, power: 0.2, from: this.heap * 1.06 };
    this.events.push('lid-on');
    if (this.held) this.duck();
  }

  private play(dt: number, passed: (at: number) => boolean): void {
    const { time: t, rules } = this;
    if (this.pose === 'stand' || this.pose === 'crouch') this.drifted += dt;
    if (this.pose === 'crouch') this.charge = Math.min(1, this.charge + dt / rules.crouch);
    if (this.hop?.over && passed(this.hop.at + (this.hop.lands - this.hop.at) / 2)) { this.bonks++; this.events.push('bonk'); }
    if (this.pose === 'air' && t >= this.hop!.lands) this.land(this.hop!);
    for (const s of this.strays) if (s.backAt !== null && passed(s.backAt + TOSS)) {
      this.strays = this.strays.filter((q) => q !== s);
      if (this.phase === 'latch') this.phaseAt = Math.max(this.phaseAt, t - 0.4); else if (this.phase === 'jump') this.above = Math.min(rules.jumps[this.box], this.above + CROWD);
      this.events.push('toss-in');
    }
    if (this.phase === 'latch') {
      if (this.latches.every((l) => l !== null)) {
        this.things += inBox(this.box) - this.loose.length;
        this.done++;
        this.phase = 'swap'; this.phaseAt = t; this.pose = 'hang'; this.strays = [];
        this.events.push('box-shut');
      } else if (t > this.phaseAt + rules.holds) {
        this.pop();
      }
    } else if (this.phase === 'swap' && passed(this.phaseAt + SWAP)) {
      this.phaseAt = t; this.latches = [null, null];
      if (this.done < BOXES) { this.phase = 'pour'; this.box++; this.drifted = 0; this.swings = this.swing(); this.above = rules.jumps[this.box]; } else { this.phase = 'pod'; this.pose = 'leap'; this.above = 0; this.events.push('to-pod'); }
    } else if (this.phase === 'pod' && this.pose === 'leap' && passed(this.phaseAt + LEAP)) { this.pose = 'stand'; this.landed = { at: t, power: 0.4, from: 0 }; this.events.push('thud'); if (this.held) this.duck(); }
  }

  /** The lid comes up again, latches and all. */
  private pop(): void {
    this.latches = [null, null]; this.phase = 'jump'; this.phaseAt = this.time; this.above = POPS;
    this.landed = { at: this.time, power: 0.3, from: 0 };
    this.events.push('lid-pop');
    if (this.held) this.duck();
  }

  private land(hop: Hop): void {
    const { zone: [low], rules } = this, before = this.heap;
    this.hop = null; this.pose = 'stand';
    if (this.phase === 'pod') { // any landing will do for a pod
      this.landed = { at: this.time, power: hop.power, from: 0 };
      this.stowaway = hop.over;
      this.shutAt = this.time + RAMMED; this.phase = 'done';
      this.events.push('rammed');
      return;
    }
    if (this.phase !== 'jump') return;
    this.above -= hop.power >= low ? 1 : FEW * (hop.power / low);
    if (this.above < 0.08) this.above = 0;
    this.landed = { at: this.time, power: hop.power, from: before };
    this.events.push(hop.power >= low ? 'big-thud' : 'thud');
    if (hop.over) this.spill(rules.spills);
    if (this.above === 0) { this.phase = 'latch'; this.phaseAt = this.time; this.latches = [null, null]; this.events.push('lid-shut'); } else if (this.held) this.duck();
  }

  private spill(n: number): void {
    const kinds = Object.keys(ORDERS[this.box].stuff) as Stuff[], taken = new Set(this.strays.map((s) => s.spot)), free = this.rng.shuffle(Array.from({ length: SPOTS }, (_, i) => i).filter((i) => !taken.has(i)));
    for (const spot of free.slice(0, n)) this.strays.push({ id: this.nextId++, kind: kinds[this.rng.int(Math.min(4, kinds.length))], spot, outAt: this.time, backAt: null });
    this.burst = this.time;
    this.events.push('pop-out');
  }
}
