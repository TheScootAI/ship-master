import { CLONE, SHARED, SQUAD, type DifficultyId } from './config';
import { Rng } from './rng';

export type CloneEvent = 'plug-near' | 'plug-in' | 'ring-tick' | 'ring-in' | 'ring-loose' | 'memory-up' | 'memory-in' | 'memory-bad' | 'forgot-bad' | 'forgot-good' | 'clone-hurry' | 'clone-done' | 'hose-off' | 'doors-shut' | 'pod-away';

export type MemoryId = 'salute' | 'planet' | 'rifle' | 'stim' | 'grenade' | 'squad' | 'tea' | 'dog' | 'death' | 'tanks' | 'flower' | 'beach';
/** In the order of the pictures in src/scene/memories.webp. The last four are bad for morale. */
export const MEMORIES: MemoryId[] = ['salute', 'planet', 'rifle', 'stim', 'grenade', 'squad', 'tea', 'dog', 'death', 'tanks', 'flower', 'beach'];
export const isGood = (id: MemoryId): boolean => MEMORIES.indexOf(id) < 8;

export interface Memory {
  id: MemoryId;
  /** How far each ring is turned from where it belongs, from the inside out. A ring that is in is at 0. */
  rings: number[];
  in: boolean[];
  /** When it came up, and when it was loaded or forgotten. */
  from: number;
  doneAt: number | null;
  fate: 'waiting' | 'loaded' | 'forgotten' | 'lost';
}

/** How the diver comes out of it: all there, with holes, or with more than is good for them. */
export type Mind = 'fine' | 'blank' | 'knows';
export interface CloneResult {
  /** Who called, and who comes back. */
  diver: string; fallen: string;
  /** Which copy of them this is. */
  copy: number;
  /** Right decisions, of all the memories there were. */
  right: number; total: number;
  /** Good memories that are not in there, and bad ones that are. */
  missing: MemoryId[]; knows: MemoryId[];
  mind: Mind;
  /** Seconds it took. Null if the time ran out first. */
  seconds: number | null;
  /** 0 to 1, for the slips. */
  score: number;
}

const OPENS = 2.1; // the camera has arrived and the plug is at the port
const LATCH = 1.9; // radians from where the plug starts to where it locks
const COMES = 0.4; // seconds for a memory to come up
const SHOWS = { loaded: 1.1, forgotten: 1.1 }; // and to go again, with its name on the screen
const NOTCH = 0.17; // radians from one click of a ring to the next
const HOSE = 0.5, DOORS = 2.1, AWAY = 3.5, OVER = 4.7; // seconds after the last memory
/** Share of the points for speed that you get where there is no clock. */
const CALM = 0.75;

const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/**
 * Reinforce: somebody died, and there is another one of them in a tank. You plug into the port on
 * the back of the helmet and load the memories. Each comes up in rings that have to be turned until
 * the picture fits. Some would only get in the way of a good Helldiver, and those are for the Forget button.
 */
export class CloneRun {
  readonly seconds: number;
  readonly fallen: string;
  time = 0;
  /** Seconds the clone has been held up so far. */
  used = 0;
  /** How far the plug still has to be twisted. */
  latch = LATCH;
  pluggedAt = Infinity;
  /** All of them, in order. `at` is the one in the port. */
  readonly memories: Memory[];
  at = -1;
  /** The ring under the finger: 0 is the innermost, and -1 is the plug. */
  held: number | null = null;
  /** The ring the keyboard is on. */
  eye: number | null = null;
  /** Held keys: turns the ring. */
  push = 0;
  /** When the last memory was dealt with, or the time ran out. */
  doneAt = Infinity;
  private ranOut = false;
  private events: CloneEvent[] = [];
  private clicks = 0;
  private slips: number[];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false, /** Which one of them this is, from 0. */ public copy = 0) {
    const rng = new Rng(seed ^ 0xc10e), { memories, bad: [few, many], rings, seconds, slip } = CLONE[level];
    this.seconds = seconds;
    this.fallen = rng.shuffle(SQUAD.filter((d) => d !== diver))[0];
    const n = few + rng.int(many - few + 1), good = rng.shuffle(MEMORIES.filter(isGood)).slice(0, memories - n), bad = rng.shuffle(MEMORIES.filter((m) => !isGood(m))).slice(0, n);
    // The first one is always good, so you find out what loading is before you have to choose.
    const order = [good[0], ...rng.shuffle([...good.slice(1), ...bad])];
    this.memories = order.map((id) => ({ id, rings: this.scramble(rng, rings), in: Array(rings).fill(false), from: Infinity, doneAt: null, fate: 'waiting' }));
    this.slips = Array.from({ length: rings }, (_, i) => slip * (i % 2 ? -1 : 1) * (0.8 + rng.next() * 0.5));
  }

  /** Every ring well off its place, and well off the ones beside it. */
  private scramble(rng: Rng, n: number): number[] {
    const out: number[] = [];
    while (out.length < n) {
      const a = (rng.next() * 2 - 1) * Math.PI;
      if (Math.abs(a) > 0.75 && Math.abs(wrap(a - (out.at(-1) ?? 0))) > 0.55) out.push(a);
    }
    return out;
  }

  get memory(): Memory | null { return this.memories[this.at] ?? null; }
  /** The plug is there and wants a twist. */
  get twisting(): boolean { return this.time >= OPENS && this.pluggedAt === Infinity && this.doneAt === Infinity; }
  /** A memory is in the port and waits for you. */
  get open(): boolean { const m = this.memory; return !!m && m.fate === 'waiting' && this.time >= m.from + COMES && this.doneAt === Infinity; }
  get secondsLeft(): number { return Math.max(0, this.seconds - this.used); }
  get ended(): boolean { return this.doneAt < Infinity; }
  get over(): boolean { return this.time >= this.doneAt + OVER; }
  /** Seconds since the hose came off, since the doors began to shut, and since the pod left. Negative before. */
  get unplugged(): number { return this.time - this.doneAt - HOSE; }
  get leaving(): number { return this.time - this.doneAt - AWAY; }
  get closing(): number { return Math.max(0, Math.min(1, (this.time - this.doneAt - DOORS + 0.55) / 0.55)); }
  /** How much of the picture in the port fits, 0 to 1. */
  get clear(): number { const m = this.memory; return m ? m.in.filter(Boolean).length / m.in.length : 0; }

  get result(): CloneResult {
    const { memories } = this, missing = memories.filter((m) => isGood(m.id) && m.fate !== 'loaded').map((m) => m.id), knows = memories.filter((m) => !isGood(m.id) && m.fate === 'loaded').map((m) => m.id);
    const right = memories.filter((m) => m.fate === (isGood(m.id) ? 'loaded' : 'forgotten')).length, share = right / memories.length;
    const pace = this.seconds === Infinity ? CALM : Math.min(1, this.secondsLeft / (this.seconds * 0.7));
    return {
      diver: this.diver, fallen: this.fallen, copy: this.copy, right, total: memories.length, missing, knows, mind: knows.length ? 'knows' : missing.length ? 'blank' : 'fine',
      seconds: this.ranOut ? null : this.used, score: share ** 1.5 * (0.5 + 0.5 * pace),
    };
  }

  /** Takes hold of a ring, or of the plug while that is loose. False if there is nothing to turn. */
  grab(ring: number): boolean {
    if (this.twisting) { this.held = -1; return true; }
    const m = this.memory;
    if (!this.open || !m || m.in[ring] !== false) return false;
    this.held = ring; this.clicks = 0;
    return true;
  }

  /** Turns what is held, in radians, the way of the clock. */
  turn(by: number): void {
    if (this.held === null || !Number.isFinite(by)) return;
    this.clicks += Math.abs(by);
    if (this.clicks > NOTCH) { this.clicks %= NOTCH; this.events.push('ring-tick'); }
    if (this.held === -1) {
      if (!this.twisting) return;
      this.latch = Math.max(0, Math.min(LATCH, this.latch - by));
      if (this.latch < 0.12) { this.latch = 0; this.held = null; this.pluggedAt = this.time; this.events.push('plug-in'); }
      return;
    }
    const m = this.memory;
    if (m && this.open) m.rings[this.held] = wrap(m.rings[this.held] + by);
  }

  /** Lets go. A ring that is close enough clicks in, and with the last one the memory loads. */
  release(): void {
    const { held } = this, m = this.memory;
    this.held = null;
    if (held === null || held < 0 || !m || !this.open) return;
    if (Math.abs(m.rings[held]) > CLONE[this.level].snap) { this.events.push('ring-loose'); return; }
    m.rings[held] = 0; m.in[held] = true;
    this.events.push('ring-in');
    if (m.in.every(Boolean)) this.settle(m, 'loaded');
  }

  /** Lets the memory in the port go down the drain, whatever it is. */
  forget(): void { if (this.open) this.settle(this.memory!, 'forgotten'); }

  private settle(m: Memory, fate: 'loaded' | 'forgotten'): void {
    m.fate = fate; m.doneAt = this.time; this.held = null; this.eye = null;
    const good = isGood(m.id);
    this.events.push(fate === 'loaded' ? (good ? 'memory-in' : 'memory-bad') : good ? 'forgot-good' : 'forgot-bad');
  }

  /** The keyboard: from ring to ring, 1 is outward. */
  look(out: number): void {
    const m = this.memory;
    if (!m || !this.open) return;
    if (this.held !== null) this.release();
    if (!this.open) return;
    const loose = m.in.flatMap((v, i) => (v ? [] : [i])), at = loose.indexOf(this.eye ?? -1);
    this.eye = loose[Math.max(0, Math.min(loose.length - 1, at < 0 ? 0 : at + out))] ?? null;
  }

  /** One fixed tick. Returns what happened in it. */
  step(): CloneEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const passed = (t: number) => was < t && this.time >= t;
    if (passed(OPENS - 0.35)) this.events.push('plug-near');
    if (this.push && (this.twisting || (this.open && this.eye !== null))) { if (this.held === null) this.grab(this.eye ?? 0); this.turn(this.push * dt * 1.9); }
    if (this.open || this.twisting) {
      const before = this.secondsLeft;
      this.used += dt;
      if (before > 5 && this.secondsLeft <= 5) this.events.push('clone-hurry');
      if (this.used >= this.seconds) { this.ranOut = true; this.finish(); }
    }
    const m = this.memory;
    if (this.open && m) m.rings.forEach((a, i) => { if (!m.in[i] && this.held !== i && this.eye !== i) m.rings[i] = wrap(a + this.slips[i] * dt); });
    if (!this.ended && (passed(this.pluggedAt + 0.75) || (m && m.doneAt !== null && passed(m.doneAt + SHOWS[m.fate === 'loaded' ? 'loaded' : 'forgotten'])))) {
      if (this.at === this.memories.length - 1) this.finish();
      else { this.at++; this.memory!.from = this.time; this.events.push('memory-up'); }
    }
    if (passed(this.doneAt + HOSE)) this.events.push('hose-off');
    if (passed(this.doneAt + DOORS)) this.events.push('doors-shut');
    if (passed(this.doneAt + AWAY)) this.events.push('pod-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private finish(): void {
    for (const m of this.memories) if (m.fate === 'waiting') m.fate = 'lost';
    this.held = this.eye = null;
    this.doneAt = this.time;
    this.events.push('clone-done');
  }
}
