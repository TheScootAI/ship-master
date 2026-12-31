import { CARGO, CART, SHARED, type AskRules, type CargoId, type CartRules, type DifficultyId } from './config';
import { LoadRun, packed, type LoadEvent, type LoadResult } from './load';
import type { PartKind } from './parts';
import { Rng } from './rng';

export type CartEvent = 'cart-go' | 'cart-bump' | 'crew-bump' | 'cargo-off' | 'cart-in' | 'cart-packed' | 'ask' | 'ask-yes' | 'ask-no'
  | 'bomb-pat' | 'bomb-calm' | 'bomb-flee' | 'bomb-armed' | 'bomb-beep' | 'bomb-hit' | 'bomb-zero' | 'bomb-gone' | 'bomb-sky' | 'bomb-told' | 'ship-gone' | 'ship-new';

/** The ship's main hall, in meters. The cart starts at 0 and rolls toward higher numbers. */
export const HALL = { half: 1.9, lane: 1.42 };
/** Half the size of the cart, seen from above. */
export const DOLLY = { x: 0.46, y: 0.55 };

/** Something in the way. A `door` is half shut and leaves a gap; the others stand or walk on the floor. */
export interface Block {
  kind: 'crates' | 'tools' | 'door' | 'crew';
  y: number;
  /** Half its size along the hall. */
  deep: number;
  /** What it covers, from side to side. A door covers everything else. */
  from: number;
  to: number;
  /** Crew: how fast they walk, and which way they are going now. */
  pace: number;
  hitAt: number | null;
  /** Which side of it the cart hit. */
  side: number;
}
export interface Item { kind: PartKind; offAt: number | null; /** Where it came off, and which way it went. */ x: number; y: number; side: number }
export interface Question { title: string; line: string; yes: string; no: string; /** The launch button is on the left. */ flip: boolean }

export const OPENS = 1.1; // the camera has arrived
const ROLLS_IN = 1.05; // seconds from the end of the run until the picture changes
/** Meters past the end of the run: where the cart stops, and where the bay door is. The pod stands well behind it. */
export const STOP = 1.3, DOOR = 1;
const READS = 0.35; // seconds between two boxes
const LOOKS = 0.75; // seconds that the packed pod stands open before it shuts and leaves
const LEAN = { stiff: 24, drag: 2.7, limit: 0.4 }; // how the pile sways
const BEST = 0.77; // the share of the time that a run without a bump takes
const GRIP = 15; // meters a second, each second, that the wheels can push sideways

export type Words = Omit<Question, 'flip'>;
/** What the computer asks: the first two, some of the rest, and one that is worded the other way around. */
export interface Script extends AskRules { first: Words; second: Words; more: Words[]; last: Words }

/**
 * Why a backpack takes longer: someone has to wheel it over from storage. Steer
 * the cart through the hall without tipping the pile. Getting to the end is
 * enough: the clock stops there, and the pod shuts and leaves by itself. With a
 * `script` the computer has questions first, and the clock runs on until they
 * are answered. Same seed and same input, same run.
 */
export class CartRun {
  readonly kind = 'cart';
  readonly blocks: Block[] = [];
  readonly items: Item[];
  readonly length: number;
  /** The speed it goes for, in meters a second. */
  top: number;
  readonly questions: Question[] = [];
  seconds: number;
  phase: 'roll' | 'in' | 'load' | 'ask' | 'pod' | 'boom' = 'roll';
  time = 0;
  x = 0; y = 0;
  vx = 0; speed = 0;
  /** Where the hand wants the cart, from side to side. */
  hand = 0;
  /** Keyboard, -1 to 1. */
  push = { x: 0, y: 0 };
  /** How far the pile leans, in radians. Above zero is to the right. */
  lean = 0;
  /** Which box is up, and since when. */
  asked = 0;
  askedAt = Infinity;
  /** The pod everything goes into, once the cart is there. */
  readonly pod: LoadRun;
  late = false;
  protected arrivedAt = 0;
  protected sway = 0;
  protected events: (CartEvent | LoadEvent)[] = [];
  protected since = 0; // when this phase began
  protected doneIn = 0;
  private steady = 0; // nothing else comes off until then

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false, readonly cargo: CargoId = 'supplypack', protected readonly rules: CartRules = CART[level], script: Script | null = null) {
    const rng = new Rng(seed);
    this.seconds = rules.seconds; this.length = rules.length; this.top = rules.speed;
    this.items = ([cargo === 'supplypack' ? 'pack' : 'bomb', ...CARGO[cargo][level]] as PartKind[]).map((kind) => ({ kind, offAt: null, x: 0, y: 0, side: 1 }));
    this.pod = new LoadRun(level, seed, diver, wide, cargo);
    this.furnish(rng, rules.room, rules.apart);
    if (!script) return;
    const rest = rng.shuffle(script.more), asks = [script.first, script.second, ...rest].slice(0, script.boxes);
    if (script.trick) asks[asks.length - 1] = script.last;
    this.questions = asks.map((q) => ({ ...q, flip: !!rng.int(2) }));
  }

  /** Puts things in the way, always with a gap of the cart's width and `room` more, never too far from the last one. */
  protected furnish(rng: Rng, room: number, apart: number): void {
    const gap = DOLLY.x * 2 + room, reach = HALL.half - gap / 2;
    let open = 0;
    const kinds: Block['kind'][] = [];
    while (kinds.length < 20) kinds.push(...rng.shuffle<Block['kind']>(['crates', 'crew', 'door', 'crates', 'tools', 'crew']));
    let i = 0;
    for (let y = 10; y < this.length - 5; y += apart * (0.9 + rng.next() * 0.25)) {
      // The next gap is somewhere else, but close enough to steer to.
      const far = 0.7 + rng.next() * 0.9, way = open > reach * 0.5 ? -1 : open < -reach * 0.5 ? 1 : rng.int(2) * 2 - 1;
      open = Math.max(-reach, Math.min(reach, open + way * far));
      const left = open - gap / 2, right = open + gap / 2, kind = kinds[i++], one = { y, pace: 0, hitAt: null, side: 1 };
      if (kind === 'door') { this.blocks.push({ ...one, kind, deep: 0.16, from: left, to: right }); continue; }
      if (kind === 'crew') { const at = rng.next() * 2 - 1, dir = rng.int(2) * 2 - 1; this.blocks.push({ ...one, kind, deep: 0.2, from: at - 0.27, to: at + 0.27, pace: dir * (0.7 + rng.next() * 0.5) }); continue; }
      // Whatever fits beside the gap, on its wider side.
      const wideLeft = left + HALL.half > HALL.half - right, size = Math.min(kind === 'crates' ? 1.5 : 1.05, wideLeft ? left + HALL.half : HALL.half - right);
      this.blocks.push({ ...one, kind, deep: kind === 'crates' ? 0.42 : 0.34, from: wideLeft ? left - size : right, to: wideLeft ? left : right + size });
    }
  }

  get rolling(): boolean { return this.phase === 'roll' && this.time >= OPENS; }
  get question(): Question | null { return this.phase === 'ask' && this.time >= this.askedAt ? this.questions[this.asked] ?? null : null; }
  /** Set once the pod is what there is to look at. */
  get atPod(): boolean { return this.phase === 'load' || this.phase === 'ask' || this.phase === 'pod'; }
  /** Whether time still counts. */
  private get timed(): boolean { return this.phase === 'roll' || (this.questions.length > 0 && this.phase !== 'pod'); }
  get ended(): boolean { return this.phase === 'pod' && this.pod.ended; }
  get over(): boolean { return this.phase === 'pod' && this.pod.over; }
  get secondsLeft(): number { return !this.timed ? Math.max(0, this.seconds - this.doneIn) : Math.max(0, Math.min(this.seconds, OPENS + this.seconds - this.time)); }
  /** 0 to 1: how far the picture has gone dark, between the hall and the pod. */
  get dark(): number { return this.phase === 'roll' ? 0 : this.phase === 'in' ? Math.max(0, Math.min(1, (this.time - this.since - this.rollsIn + 0.35) / 0.3)) : Math.max(0, 1 - (this.time - this.arrivedAt) / 0.35); }
  /** How long it stands at the end of the hall before the picture changes. */
  get rollsIn(): number { return ROLLS_IN; }
  get aboard(): Item[] { return this.items.filter((i) => i.offAt === null); }

  get result(): LoadResult {
    const missing = this.phase === 'pod' ? this.pod.result.missing : this.items.filter((i) => i.offAt !== null).map((i) => i.kind);
    const total = this.items.length, seconds = missing.length || this.late ? null : this.doneIn;
    return { cargo: this.cargo, diver: this.diver, missing, total, seconds, late: this.late, score: packed(total - missing.length, total, seconds, this.rules.seconds, BEST) };
  }

  /** Slides the hand to here, from side to side. */
  steer(x: number): void { this.hand = Math.max(-HALL.lane, Math.min(HALL.lane, x)); }

  /** Answers the box that is up. */
  answer(launch: boolean): void {
    if (!this.question) return;
    this.events.push(launch ? 'ask-yes' : 'ask-no');
    this.asked = launch ? this.asked + 1 : 0; // cancelled: from the top
    this.askedAt = this.time + READS;
    if (this.asked >= this.questions.length) this.send();
  }

  /** One fixed tick. Returns what happened in it. */
  step(): (CartEvent | LoadEvent)[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const passed = (t: number) => was < t && this.time >= t;
    if (passed(OPENS)) this.events.push('cart-go');
    if (this.phase === 'roll') { if (this.time >= OPENS) this.roll(dt); }
    else if (this.phase === 'in') {
      // Brakes smoothly, however fast it came in.
      const want = Math.max(0, this.length + STOP - this.y) * Math.max(3, this.top / STOP);
      this.speed += (want - this.speed) * Math.min(1, dt * 18);
      this.y = Math.min(this.length + STOP, this.y + this.speed * dt); this.x *= 1 - dt * 3;
      this.swing(dt, 0);
      if (this.time - this.since >= this.rollsIn) this.unload();
    } else if (this.phase === 'load') { if (this.time - this.arrivedAt >= LOOKS) this.send(); }
    else if (this.phase === 'ask') { if (passed(this.askedAt)) this.events.push('ask'); }
    else if (this.phase === 'pod') this.events.push(...this.pod.step());
    this.clock(passed);
    const happened = this.events;
    this.events = [];
    return happened;
  }

  /** What happens because time goes by. */
  protected clock(passed: (t: number) => boolean): void {
    if (this.timed) {
      if (passed(OPENS + this.seconds - 3)) this.events.push('last-seconds');
      if (this.time >= OPENS + this.seconds) {
        this.late = true;
        if (this.phase !== 'ask') { for (const i of this.items) i.offAt ??= this.time; this.unload(); } // the pod could not wait
        this.send();
      }
    }
  }

  protected roll(dt: number): void {
    if (this.push.x) this.steer(this.x + this.push.x * 0.75);
    this.speed += (this.top - this.speed) * Math.min(1, dt * 1.7);
    const pull = Math.max(-GRIP, Math.min(GRIP, (this.hand - this.x) * 34 - this.vx * 9.5));
    this.vx += pull * dt;
    this.x += this.vx * dt;
    this.y += this.speed * dt;
    const lane = Math.min(HALL.lane, 0.88 + Math.max(0, this.length - this.y) * 0.2); // the bay door is narrower than the hall
    if (Math.abs(this.x) > lane) { this.x = Math.sign(this.x) * lane; this.vx = 0; }
    for (const b of this.blocks) this.meet(b, dt);
    this.swing(dt, pull);
    if (Math.abs(this.lean) > LEAN.limit) this.drop(Math.sign(this.lean));
    if (this.y >= this.length) { this.stopClock(); this.phase = 'in'; this.since = this.time; this.events.push('cart-in'); }
  }

  /** The pile lags behind the cart, and sways back. */
  protected swing(dt: number, pull: number): void {
    const tall = 0.8 + 0.1 * this.aboard.length; // a taller pile sways more
    this.sway += (-LEAN.stiff * this.lean - LEAN.drag * this.sway - pull * this.rules.sway * tall) * dt;
    this.lean += this.sway * dt;
  }

  protected meet(b: Block, dt: number): void {
    const near = Math.abs(b.y - this.y) < 26;
    if (b.kind === 'crew' && b.hitAt === null && near) {
      const x = (b.from + b.to) / 2 + b.pace * dt;
      if (Math.abs(x) > HALL.half - 0.35) b.pace = -Math.sign(x) * Math.abs(b.pace);
      b.from += b.pace * dt; b.to += b.pace * dt;
    }
    if (Math.abs(b.y - this.y) > b.deep + DOLLY.y) return;
    const left = this.x - DOLLY.x, right = this.x + DOLLY.x;
    if (b.kind === 'door') {
      const over = left < b.from ? -1 : right > b.to ? 1 : 0;
      if (!over) return;
      this.x = over < 0 ? b.from + DOLLY.x : b.to - DOLLY.x; // squeezes through
      this.vx = 0;
      if (b.hitAt === null) this.bump(b, over);
    } else if (b.hitAt === null && right > b.from && left < b.to) this.bump(b, (b.from + b.to) / 2 > this.x ? 1 : -1);
  }

  protected bump(b: Block, side: number): void {
    b.hitAt = this.time; b.side = side;
    this.speed *= 0.25;
    this.sway += side * 1.6;
    this.events.push(b.kind === 'crew' ? 'crew-bump' : 'cart-bump');
    this.drop(side);
  }

  /** The top of the pile comes off. The backpack itself is strapped down. */
  protected drop(side: number): void {
    if (this.time < this.steady) return;
    const loose = this.items.filter((i) => i.offAt === null && i.kind !== 'pack').at(-1);
    this.steady = this.time + 0.9;
    this.sway *= 0.3; this.lean *= 0.6;
    if (!loose) return;
    Object.assign(loose, { offAt: this.time, x: this.x, y: this.y, side });
    this.events.push('cargo-off');
  }

  /** The crew puts what is left into the pod. */
  protected unload(): void {
    this.phase = this.questions.length ? 'ask' : 'load';
    this.arrivedAt = this.time;
    this.askedAt = this.time + 0.45;
    this.pod.pack(this.aboard.map((i) => i.kind));
    if (this.phase === 'load' && !this.late) this.events.push('cart-packed');
  }

  private stopClock(): void { this.doneIn = Math.min(this.seconds, this.time - OPENS); }

  protected send(): void {
    if (this.timed) this.stopClock();
    this.phase = 'pod';
    this.pod.close();
  }
}
