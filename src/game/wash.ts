import { SHARED, UNTIMED, WASH, type DifficultyId } from './config';
import type { Point } from './parts';
import { Rng } from './rng';

export type WashEvent = 'pane-clean' | 'pack-up' | 'pack-down' | 'pack-low' | 'pack-empty' | 'pack-filled' | 'washer-lands' | 'washer-up' | 'eagle-by' | 'noses-on' | 'noses-off' | 'wash-done' | 'wash-late' | 'wash-yell' | 'wash-there' | 'wash-loose' | 'wash-in' | 'wash-shut' | 'hover-away' | 'wash-told';

export interface WashResult {
  diver: string;
  /** Panes that are clean, and how many there are. */
  panes: number; total: number;
  /** How much of the dirt is off, 0 to 1. */
  clean: number;
  /** How often the tank ran dry up there. */
  falls: number;
  /** 0 to 1, for the pay. */
  score: number;
}
/** Two of the crew with their faces on the glass. */
export interface Visit { at: number; printed: boolean }
/** Something that takes longer to come off. */
export interface Spot { x: number; y: number; r: number }

// Everything happens in the plane of the glass, in meters: x from its middle to the right, y up from the floor.
export const OPENS = 1.7; // the camera has arrived
/** The glass, and how its panes lie. */
export const GLASS = { half: 1.9, low: 0.9, high: 5.55, cols: 2, rows: 3 };
/** How finely the dirt is kept. */
export const CELL = 0.05, COLS = Math.round((GLASS.half * 2) / CELL), ROWS = Math.round((GLASS.high - GLASS.low) / CELL);
/** The round pad that washes, how high it is over the feet of somebody who flies, and how low they can hold it. */
export const PAD = 0.46, ARMS = 1.78, LOWEST = 1.06;
const TOP = GLASS.high - 0.16, SIDE = GLASS.half - 0.18;
const FAST = 5.4, QUICK = 30, PULL = 9, SINKS = 3.1, FALLS = 10; // meters a second, how fast they get going, how hard the finger pulls, down without a finger, and down without fuel
const SCRUB = 1.9, STAYS = 2.6; // dirt that comes off for every pad's width it moves, and for every second that it stays
/** How many seconds of hovering the real one has, and how many seconds on the floor fill it up. */
export const HOVERS = 6, FILLS = 1.5;
/** When it beeps, of 1. */
export const LOW = 0.27;
/** Seconds on the floor after a fall, with a bucket on the head, and when they start to get up. */
export const SITS = 1.7, RISES = 1.3;
const NEARLY = 0.08; // a pane with less than this left is clean
const TOUGH = 4.2;
/** Seconds from when Eagle-1 comes past until there are noses on the glass, until they come off, and until everybody is gone. */
export const NOSES = { on: 1.15, off: 2.9, gone: 3.9, x: 1.34, room: 0.62 };
/** What they leave behind: this far around the middle of a face. */
export const PRINT = { y: 1.5, w: 0.42, h: 0.36 };
/** After the last pane: when somebody yells, when the pod is there, where the pod is, and where to land beside it. */
export const YELLS = 0.55, POD_UP = 1.5, POD_X = 1.24, SPOT = { x: 0.24, near: 0.5 }, PATIENCE = 6;
/** Then, from when he stands there: the pack is off, it gets away, it is in the pod, the door is shut, the pod leaves, the words, and the end. */
export const OFF = 1.0, LOOSE = 1.35, IN = 4.6, SHUT = 5.05, LEAVES = 5.5, TOLD = 6.0, OVER = 8.9;
const SPARE = 0.3; // the share of the time a good one has left

/** Where a pack goes that nobody is wearing, `k` 0 to 1 from a pair of hands to the pod: up, a few loops over the clean glass, and down. */
export function loose(k: number): Point {
  const loops = 2, a = Math.max(0, Math.min(1, (k - 0.16) / 0.62)) * loops * Math.PI * 2, r = 0.85, mid = { x: -0.2 + 0.5 * Math.sin(a * 0.25), y: 3.1 + 1.1 * Math.sin((a / (loops * Math.PI * 2)) * Math.PI) };
  const ring = { x: mid.x + r * Math.sin(a), y: mid.y - r * Math.cos(a) }, ease = (v: number) => { const q = Math.max(0, Math.min(1, v)); return q * q * (3 - 2 * q); };
  const from = { x: SPOT.x, y: 1.1 }, up = ease(k / 0.16), down = ease((k - 0.78) / 0.22), low = { x: POD_X, y: 1.0 }, over = Math.max(0, Math.sin(down * Math.PI)) * 0.5;
  const x = from.x + (ring.x - from.x) * up, y = from.y + (ring.y - from.y) * up;
  return { x: x + (low.x - x) * Math.min(1, down * 1.5), y: y + (low.y - y) * down ** 1.5 + over };
}

/**
 * The crew washes the windows of the hangar bay with hover packs, until somebody yells that they need one on the planet.
 * The pad goes where the finger is and whoever holds it hangs below. Without a finger they go down, and on the floor the pack fills up.
 * Same seed and same input, same run.
 */
export class WashRun {
  readonly kind = 'wash';
  readonly rules; readonly seconds: number;
  time = 0;
  /** What is on the glass, from the lowest row up: 1 is as dirty as usual. */
  readonly dirt = new Float32Array(COLS * ROWS);
  /** What faces and hands have left, and where the pad has just been, 1 is dripping. */
  readonly prints = new Float32Array(COLS * ROWS); readonly wet = new Float32Array(COLS * ROWS);
  /** Goes up whenever the glass looks different. */
  changes = 0;
  readonly spots: Spot[] = [];
  /** The pad, and how fast it goes. */
  pad: Point = { x: 0, y: 1.5 }; speed: Point = { x: 0, y: 0 };
  private target: Point | null = null;
  /** Which way the arrow keys fly, if any. */
  private keys: Point | null = null;
  /** What is in the tank, 0 to 1. */
  fuel = 1;
  /** Since when they fall, since when they sit there, and how far up it was. */
  fellAt: number | null = null; satAt: number | null = null; falls = 0;
  clean: boolean[] = Array.from({ length: GLASS.cols * GLASS.rows }, () => false);
  /** When each pane was done the last time. */
  cleanAt = this.clean.map(() => -9);
  visits: Visit[] = [];
  doneAt = Infinity; thereAt = Infinity; late = false;
  /** How much comes off right now, 0 to 1. */
  scrubbing = 0;
  private full: number[]; private all = 0; private flew = false; private beeped = false;
  /** It was empty, and has to be full before it goes up again. */
  resting = false;
  private events: WashEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    this.rules = WASH[level]; this.seconds = this.rules.seconds;
    const rng = new Rng(seed), bumps = Array.from({ length: 5 }, () => ({ x: rng.next() * 6, y: rng.next() * 6, k: 1 + rng.next() * 2.4, a: rng.next() * 3 }));
    for (let i = 0; i < this.dirt.length; i++) { const { x, y } = this.middle(i); this.dirt[i] = 0.95 + 0.07 * bumps.reduce((n, b) => n + Math.sin((x * Math.cos(b.a) + y * Math.sin(b.a)) * b.k + b.x), 0); }
    // The ones that take longer are in different panes, and not in the row that is reached from the floor.
    const free = Array.from({ length: GLASS.cols * (GLASS.rows - 1) }, (_, i) => i + GLASS.cols);
    for (let n = 0; n < this.rules.spots; n++) { const p = this.corner(free.splice(rng.int(free.length), 1)[0]), r = 0.2 + 0.06 * rng.next(); this.spots.push({ x: p.x + 0.35 + rng.next() * (p.w - 0.7), y: p.y + 0.35 + rng.next() * (p.h - 0.7), r }); }
    for (const s of this.spots) this.around(s.x, s.y, s.r, (i, d) => { this.dirt[i] += TOUGH * Math.min(1, (1 - d / s.r) * 3); });
    this.full = this.clean.map((_, p) => this.left(p)); this.all = this.full.reduce((a, b) => a + b, 0);
  }

  private middle(i: number): Point { return { x: ((i % COLS) + 0.5) * CELL - GLASS.half, y: (Math.floor(i / COLS) + 0.5) * CELL + GLASS.low }; }
  /** The lower left corner of a pane, and its size. They count from there, row by row. */
  corner(p: number): { x: number; y: number; w: number; h: number } { const w = (GLASS.half * 2) / GLASS.cols, h = (GLASS.high - GLASS.low) / GLASS.rows; return { x: -GLASS.half + (p % GLASS.cols) * w, y: GLASS.low + Math.floor(p / GLASS.cols) * h, w, h }; }
  private each(p: number, to: (i: number) => void): void { const w = COLS / GLASS.cols, h = ROWS / GLASS.rows, c = (p % GLASS.cols) * w, r = Math.floor(p / GLASS.cols) * h; for (let y = Math.round(r); y < Math.round(r + h); y++) for (let x = Math.round(c); x < Math.round(c + w); x++) to(y * COLS + x); }
  private around(x: number, y: number, r: number, to: (i: number, d: number) => void): void {
    const c = (v: number) => (v + GLASS.half) / CELL - 0.5, q = (v: number) => (v - GLASS.low) / CELL - 0.5, k = r / CELL;
    for (let j = Math.max(0, Math.ceil(q(y) - k)); j <= Math.min(ROWS - 1, q(y) + k); j++) for (let i = Math.max(0, Math.ceil(c(x) - k)); i <= Math.min(COLS - 1, c(x) + k); i++) { const d = Math.hypot(i - c(x), j - q(y)) * CELL; if (d <= r) to(j * COLS + i, d); }
  }
  /** How much there is on a pane. */
  left(p: number): number { let n = 0; this.each(p, (i) => { n += this.dirt[i] + this.prints[i]; }); return n; }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.doneAt === Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get total(): number { return this.clean.length; }
  get panes(): number { return this.clean.filter(Boolean).length; }
  /** How high the feet are. */
  get feet(): number { return Math.max(0, this.pad.y - ARMS); }
  get flying(): boolean { return this.feet > 0.02 && this.fellAt === null; }
  get held(): boolean { return !!this.target; }
  /** Somebody has yelled, and it has to go to the pod. */
  get wanted(): boolean { return this.time >= this.doneAt + POD_UP && this.thereAt === Infinity; }
  /** Seconds since he stood beside the pod. */
  get since(): number { return this.time - this.thereAt; }
  get visit(): Visit | null { const v = this.visits.at(-1); return v && this.time < v.at + NOSES.gone ? v : null; }
  /** How hard the pack blows that nobody wears. */
  get loose(): number { return this.since > LOOSE && this.since < IN ? 1 : 0; }
  get ended(): boolean { return this.since >= TOLD; }
  get over(): boolean { return this.since >= OVER; }
  get result(): WashResult {
    const left = this.clean.reduce((n, c, p) => n + (c ? 0 : Math.min(this.full[p], this.left(p))), 0), clean = Math.max(0, 1 - left / this.all), { panes, total, falls } = this;
    const used = (this.doneAt === Infinity ? this.time : this.doneAt) - OPENS, spare = !this.timed ? UNTIMED : panes === total ? Math.max(0, Math.min(1, (1 - used / this.seconds) / SPARE)) : 0;
    return { diver: this.diver, panes, total, clean, falls, score: 0.7 * clean + 0.12 * clean * Math.max(0, 1 - falls / 3) + 0.18 * spare };
  }

  /** The pad has to go here. Nothing when the finger is up: then they go down. */
  aim(to: Point | null): void { this.target = to && { x: Math.max(-SIDE, Math.min(SIDE, to.x)), y: Math.max(LOWEST, Math.min(TOP, to.y)) }; }

  /** The same with keys: on and on that way, and down without any. */
  push(to: Point): void { const had = this.keys; this.keys = to.x || to.y ? to : null; if (had && !this.keys) this.aim(null); }

  /** One fixed tick. Returns what happened in it. */
  step(): WashEvent[] {
    const dt = SHARED.tickSeconds, was = this.time, t = (this.time += dt), passed = (at: number) => was < at && t >= at;
    if (this.keys) this.aim({ x: this.pad.x + this.keys.x * 0.45, y: this.pad.y + this.keys.y * 0.45 });
    if (this.satAt !== null) { if (t >= this.satAt + SITS) { this.satAt = null; this.events.push('washer-up'); } }
    else if (this.fellAt !== null) this.fall(dt);
    else if (this.thereAt === Infinity) this.move(dt);
    this.burn(dt);
    if (this.open) {
      if (this.satAt === null && this.fellAt === null) this.wash(dt);
      this.visitors();
      if (this.panes === this.total && !this.visit && !this.comes()) this.finish('wash-done');
      else if (this.timed && t >= OPENS + this.seconds) { this.late = true; this.finish('wash-late'); }
    } else this.scrubbing = 0;
    this.dry(dt);
    const v = this.visits.at(-1);
    if (v && passed(v.at + NOSES.on)) this.events.push('noses-on');
    if (v && passed(v.at + NOSES.off)) { if (this.open) this.print(); v.printed = true; this.events.push('noses-off'); }
    if (passed(this.doneAt + YELLS)) this.events.push('wash-yell');
    if (this.wanted && this.fellAt === null && this.satAt === null) {
      if (this.timed && t > this.doneAt + POD_UP + PATIENCE) this.aim({ x: SPOT.x, y: 1.5 });
      if (t > this.doneAt + POD_UP + 0.5 && this.feet < 0.05 && Math.abs(this.pad.x - SPOT.x) < SPOT.near) { this.thereAt = t; this.target = null; this.events.push('wash-there'); }
    }
    for (const [at, e] of [[LOOSE, 'wash-loose'], [IN, 'wash-in'], [SHUT, 'wash-shut'], [LEAVES, 'hover-away'], [TOLD, 'wash-told']] as const) if (passed(this.thereAt + at)) this.events.push(e);
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private finish(how: WashEvent): void { this.doneAt = this.time; this.fuel = 1; this.resting = false; this.events.push(how); }

  private move(dt: number): void {
    const { pad, speed, target } = this, to = target && this.time >= OPENS ? (this.resting ? { x: target.x, y: Math.min(ARMS, target.y) } : target) : null;
    let x = 0, y = 0;
    if (to) { x = (to.x - pad.x) * PULL; y = (to.y - pad.y) * PULL; const v = Math.hypot(x, y); if (v > FAST) { x *= FAST / v; y *= FAST / v; } }
    else if (this.feet > 0) y = -Math.min(SINKS, 0.5 + this.feet * 5);
    const dx = x - speed.x, dy = y - speed.y, d = Math.hypot(dx, dy), k = d > QUICK * dt ? (QUICK * dt) / d : 1;
    speed.x += dx * k; speed.y += dy * k; pad.x += speed.x * dt; pad.y += speed.y * dt;
    // Between two people with their noses on the glass there is only room in the middle.
    const v = this.visit; if (v && this.time > v.at + 0.3 && this.feet < 1.95 && Math.abs(pad.x) > NOSES.room) { pad.x += Math.sign(-pad.x) * Math.min(Math.abs(pad.x) - NOSES.room, 6 * dt); speed.x = 0; }
    // And where the pod comes up there is none at all.
    if (this.time > this.doneAt + POD_UP - 0.9 && this.feet < 2.1 && pad.x > 0.5) { pad.x = Math.max(0.5, pad.x - Math.max(0, speed.x) * dt - 5 * dt); speed.x = Math.min(0, speed.x); }
    pad.x = Math.max(-SIDE, Math.min(SIDE, pad.x)); pad.y = Math.max(LOWEST, Math.min(TOP, pad.y));
  }
  private fall(dt: number): void {
    const { pad, speed } = this; speed.x *= 0.96; speed.y -= FALLS * dt; pad.x = Math.max(-SIDE, Math.min(SIDE, pad.x + speed.x * dt)); pad.y += speed.y * dt;
    if (pad.y > ARMS) return;
    pad.y = ARMS; speed.x = speed.y = 0; this.fellAt = null; this.satAt = this.time; this.fuel = 0.25; this.events.push('washer-lands');
  }

  private burn(dt: number): void {
    const { flying } = this;
    if (flying !== this.flew && this.fellAt === null) { this.flew = flying; if (this.satAt === null && this.time > OPENS) this.events.push(flying ? 'pack-up' : 'pack-down'); }
    if (!this.open) return;
    if (!flying) { if (this.fuel < 1 && this.fellAt === null) { this.fuel = Math.min(1, this.fuel + dt / FILLS); if (this.fuel === 1) { this.resting = false; this.events.push('pack-filled'); } } this.beeped = false; return; }
    const was = this.fuel; this.fuel = Math.max(0, was - dt / (HOVERS * this.rules.tank));
    if (!this.beeped && this.fuel < LOW) { this.beeped = true; this.events.push('pack-low'); }
    if (was && !this.fuel) { this.resting = true; this.events.push('pack-empty'); if (this.rules.drops && this.feet > 0.5) { this.fellAt = this.time; this.falls++; this.target = null; } }
  }

  private wash(dt: number): void {
    const { pad, speed } = this, far = Math.hypot(speed.x, speed.y) * dt; let off = 0, touched = false;
    this.around(pad.x, pad.y, PAD, (i, d) => {
      const take = ((far / (PAD * 2)) * SCRUB + STAYS * dt) * Math.min(1, (1 - d / PAD) * 3 + 0.25), had = this.dirt[i] + this.prints[i]; this.wet[i] = 1; touched = true;
      if (!had) return;
      this.dirt[i] = Math.max(0, this.dirt[i] - take); this.prints[i] = Math.max(0, this.prints[i] - take * 1.5); off += had - this.dirt[i] - this.prints[i];
    });
    if (touched) this.changes++;
    this.scrubbing += (Math.min(1, off / 14) - this.scrubbing) * Math.min(1, dt * 14);
    if (off) this.clean.forEach((done, p) => { if (done || this.left(p) > this.full[p] * NEARLY) return; this.each(p, (i) => { this.dirt[i] = this.prints[i] = 0; }); this.clean[p] = true; this.cleanAt[p] = this.time; this.events.push('pane-clean'); });
  }
  private dry(dt: number): void { let any = false; for (let i = 0; i < this.wet.length; i++) if (this.wet[i] > 0) { this.wet[i] = Math.max(0, this.wet[i] - dt / 1.6); any = true; } if (any) this.changes++; }

  /** Whether somebody still has to come and look, once all of it is clean. */
  private comes(): boolean {
    if (this.visits.length >= this.rules.visits) return false;
    this.visits.push({ at: this.time, printed: false }); this.events.push('eagle-by'); return true;
  }
  /** Eagle-1 comes past, and everybody has to see her. They like the clean panes, and wait until nobody is in the way. */
  private visitors(): void {
    if (this.visits.length || this.visits.length >= this.rules.visits || this.panes < 2 || !(this.clean[0] && this.clean[1]) || this.feet < 1.2) return;
    this.comes();
  }
  private print(): void {
    for (const s of [-1, 1]) {
      const cx = s * NOSES.x;
      for (let i = 0; i < this.prints.length; i++) { const { x, y } = this.middle(i), d = Math.max(Math.abs(x - cx) / PRINT.w, Math.abs(y - PRINT.y) / PRINT.h); if (d < 1) this.prints[i] = 1; }
      const p = s < 0 ? 0 : 1; this.clean[p] = false;
    }
    this.changes++;
  }
}
