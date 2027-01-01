import { SEW, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type SewEvent = 'sew-stitch' | 'sew-wild' | 'sew-pin' | 'sew-pinned' | 'sew-snap' | 'sew-needle' | 'sew-turn' | 'seam-done' | 'seam-clean' | 'patch-on' | 'sew-last' | 'sew-late' | 'flag-up' | 'flag-ready' | 'flag-salute' | 'sew-told' | 'flag-away';

/** The flag lies in meters: x from the pole outward, y up along the pole with zero in the middle. */
export const FLAG = { long: 2.4, high: 1.42 };
/** The big star in its row, the middle of the gap between the yellow lines, and the edge of the globe, as they are on the emblem. */
const STAR = { x: 1.283, y: -0.6396, tip: 0.052, notch: 0.0275 }, LAUREL = { x: 1.26, y: 0.042, r: 0.504, from: Math.PI * 1.02, to: Math.PI * 1.98, passes: 3 }, GLOBE = { x: 1.26, y: 0.03, r: 0.415, passes: 6 };
/** What is sewn on, in this order: the sleeve for the pole, the big star, the laurels (between their two yellow lines) and the globe. */
export const PIECES = ['sleeve', 'star', 'laurels', 'globe'] as const;
export type Piece = (typeof PIECES)[number];
/** How much larger than it is a piece lies under the needle. The star is small, so everybody bends over it. */
export const ZOOM = [1, 3, 1, 1] as const;
/** Which way it goes is in radians. */
export interface Spot { x: number; y: number; a: number }
/**
 * One straight run of the cloth through the machine. A round piece takes a few of them, and in between the needle stays down and the cloth is
 * turned around it, as with a real one. During a run nothing but the hand on the cloth moves it sideways. `from` and `long` are meters under the
 * needle, and `line` says how far to the left of straight ahead the shape is.
 */
interface Pass extends Spot { from: number; long: number; line: (s: number) => number }
const around = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/** The runs from corner to corner. `line` gets where it is in the run, from -1 to 1, and half of its length. */
function runs(corners: { x: number; y: number }[], zoom: number, line: (k: number, half: number) => number): Pass[] {
  let from = 0;
  return corners.slice(1).map((q, i) => { const p = corners[i], long = Math.hypot(q.x - p.x, q.y - p.y) * zoom, pass = { ...p, a: Math.atan2(q.y - p.y, q.x - p.x), from, long, line: (s: number) => line((2 * s) / long - 1, long / 2) }; from += long; return pass; });
}
/** Along a circle, counterclockwise. */
function circle(c: { x: number; y: number; r: number }, start: number, turn: number, passes: number): Pass[] {
  const corners = Array.from({ length: passes + 1 }, (_, i) => { const a = start + (turn * i) / passes; return { x: c.x + c.r * Math.cos(a), y: c.y + c.r * Math.sin(a) }; });
  return runs(corners, 1, (k, half) => -(Math.sqrt(c.r * c.r - k * k * half * half) - Math.sqrt(c.r * c.r - half * half)));
}
/** From tip to tip around the star, with the notch between them. */
function star(first: number): Pass[] {
  const corners = Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 2 + ((first + i) * 2 * Math.PI) / 5; return { x: STAR.x + STAR.tip * Math.cos(a), y: STAR.y + STAR.tip * Math.sin(a) }; });
  return runs(corners, ZOOM[1], (k) => (1 - Math.abs(k)) * (STAR.tip * Math.cos(Math.PI / 5) - STAR.notch) * ZOOM[1]);
}
const LONG = [FLAG.high - 0.04, 10 * STAR.tip * Math.sin(Math.PI / 5) * ZOOM[1], LAUREL.passes * 2 * LAUREL.r * Math.sin((LAUREL.to - LAUREL.from) / LAUREL.passes / 2), GLOBE.passes * 2 * GLOBE.r * Math.sin(Math.PI / GLOBE.passes)];
/** How many meters go through under the needle for a piece. */
export const lengthOf = (seam: number): number => LONG[seam];

export interface Pin { seam: number; at: number; /** Which side its head is on, 1 is left. */ side: number; outAt: number; hitAt: number }
/** Where the needle went in, which way the thread goes, and how far beside the line that is. */
export interface Stitch { x: number; y: number; a: number; off: number; seam: number }
export interface SewResult { diver: string; pieces: number; total: number; /** 0 to 1, over what is sewn. */ straight: number; each: number[]; snapped: number; score: number }

export const STITCH = 0.023;
/** As good as on the line, and nowhere near it. */
export const NEAT = 0.015, WILD = 0.06;
const EDGE = 0.012; // meters
const MOST = 0.2; // the cloth goes no further to either side than this
/** Seconds it takes to turn the cloth at a corner. */
export const TURN = 0.45;
export const OPENS = 1.6, SWAP = 1.35, SNAPPED = 1.3;
/** Seconds: from the last stitch until the flag goes up and until you can salute, and from the salute until it is said how it went, until the flag leaves, and to the end. */
const RAISES = 0.5, READY = 2; export const TOLD = 1.5, LEAVES = 3.8, OVER = 4.4;
/** Whoever drew the line on the sleeve had a different day each time: how many meters one wave takes, and what it looks like, for an angle `q` and `k`, how far along the piece it is from 0 to 1. */
const HANDS: readonly { long: number; draws: (q: number, k: number) => number }[] = [
  { long: 1.15, draws: (q) => 1.1 * Math.sin(q) }, // one lazy bend
  { long: 0.72, draws: (q) => 0.82 * Math.sin(q) + 0.3 * Math.sin(q * 1.63) }, // waves, no two alike
  { long: 0.46, draws: (q) => 0.72 * Math.sin(q) }, // a nervous wiggle
  { long: 0.8, draws: (q) => 1.1 * Math.sin(q) ** 3 }, // nearly straight, and then a detour
  { long: 0.6, draws: (q, k) => (0.3 + 0.75 * k) * Math.sin(q) }, // worse and worse
  { long: 1, draws: (q) => 0.95 * Math.tanh(2 * Math.sin(q)) }, // from one side to the other
];
/** A piece below this hangs loose, and one above that was sewn well. */
export const LOOSE = 0.5, CLEAN = 0.85;
/** How much of the time somebody quick needs. */
const QUICK = 0.7;

/**
 * The One True Flag comes in pieces, and somebody has to sew them together. Hold and the machine runs, faster and faster. It
 * pulls the cloth straight ahead and never sideways, but the shapes on the flag bend, so the cloth has to be moved from side to side all the time. At a corner it stops by itself, and the cloth is turned. Pins have to
 * come out before the needle gets there. In the end the flag goes up and waits for a salute.
 */
export class SewRun {
  readonly kind = 'sew';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'sew' | 'swap' | 'done' = 'sew';
  seam = 0;
  /** How far along the piece the needle is, how far to the left the hand has brought it, and how fast it goes, in meters. */
  s = 0; at = 0; v = 0;
  pressed = false;
  /** Arrow keys that are held. */
  push = 0;
  pins: Pin[] = [];
  stitches: Stitch[] = [];
  /** How straight each finished piece is on. */
  each: number[] = [];
  snapped = 0; snapAt = -9; swapAt = -9; startAt = OPENS;
  doneAt = Infinity; salutedAt = Infinity; late = false;
  private owed = 0; private heldFor = 0; private sum = 0; private count = 0; private next = 0; private wild = false;
  private events: SewEvent[] = [];
  /** Who drew the line on the sleeve, and which side it goes to first, 1 is left. */
  readonly hand: number; readonly opens: number;
  private passes: Pass[][]; private turnAt = -9; private turned: Spot = { x: 0, y: 0, a: 0 };

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = SEW[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    this.hand = rng.int(HANDS.length); this.opens = rng.next() < 0.5 ? 1 : -1;
    const phase = (this.opens > 0 ? 0 : Math.PI) + rng.next() * 0.8 - 0.4, { long, draws } = HANDS[this.hand];
    this.passes = [
      [{ x: 0.095, y: -FLAG.high / 2 + 0.02, a: Math.PI / 2, from: 0, long: LONG[0], line: (s) => { const k = Math.min(1, s / 0.25); return rules.weave * k * k * (3 - 2 * k) * draws((s / long) * 2 * Math.PI + phase, s / LONG[0]); } }],
      // All of them counterclockwise, so the line bends away from the machine, which would hide it.
      star(rng.int(5)),
      circle(LAUREL, LAUREL.from, LAUREL.to - LAUREL.from, LAUREL.passes),
      circle(GLOBE, rng.next() * 2 * Math.PI, 2 * Math.PI, GLOBE.passes),
    ];
    // The first pin comes early, on the straight seam. The others are spread over all that is left, but the star is too small for them.
    const room = PIECES.map((_, i) => (i === 1 ? 0 : lengthOf(i))), all = room.reduce((a, b) => a + b, 0), spread = (all - 0.8) / rules.pins;
    for (let i = 0; i < rules.pins; i++) {
      let far = i ? 0.95 + spread * (i + 0.5 * rng.next()) - spread * 0.25 : 0.75, seam = 0;
      while (seam < room.length - 1 && far > room[seam]) far -= room[seam++];
      this.pins.push({ seam, at: Math.max(0.36, Math.min(room[seam] - 0.14, far)), side: rng.next() < 0.5 ? 1 : -1, outAt: Infinity, hitAt: Infinity });
    }
    this.pins.forEach((p, i) => { const q = this.pins[i - 1]; if (q?.seam === p.seam && p.at < q.at + 0.2) { p.at = Math.min(room[p.seam] - 0.1, q.at + 0.2); q.at = p.at - 0.2; } }); // time for one after the other
    for (const p of this.pins) for (const { from } of this.passes[p.seam]) if (from && Math.abs(p.at - from) < 0.08) p.at = from + 0.08; // not on a corner
  }

  /** How far to the left of the chalk line the needle is. */
  get off(): number { return this.at - this.way(this.s); }
  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get broken(): boolean { return this.time < this.snapAt + SNAPPED; }
  /** The machine can run. */
  get open(): boolean { return this.phase === 'sew' && this.time >= OPENS && !this.broken && this.turning === 1; }
  get called(): number { return this.time - this.doneAt; }
  /** Since when the flag goes up. */
  get raised(): number { return this.time - this.doneAt - RAISES; }
  /** It hangs there, and now it is your turn. */
  get ready(): boolean { return this.called >= READY && this.salutedAt === Infinity; }
  salute(): void { if (this.ready) { this.salutedAt = this.time; this.events.push('flag-salute'); } }
  get ended(): boolean { return this.time >= this.salutedAt + TOLD; }
  get over(): boolean { return this.time >= this.salutedAt + OVER; }
  /** How straight it is so far, 0 to 1: every stitch counts. */
  get straight(): number { return this.stitches.length ? this.stitches.reduce((n, q) => n + worth(q.off), 0) / this.stitches.length : 1; }
  /** How far everything is, 0 to 1. */
  get share(): number { const all = PIECES.reduce((n, _, i) => n + lengthOf(i), 0); let far = 0; for (let i = 0; i < this.each.length; i++) far += lengthOf(i); return Math.min(1, (far + (this.each.length < PIECES.length ? this.s * +(this.phase !== 'swap') : 0)) / all); }
  /** How far ahead of the needle the next pin is that is still in, or nothing. */
  get nextPin(): Pin | undefined { return this.pins.filter((p) => p.seam === this.seam && p.outAt === Infinity && p.hitAt === Infinity && p.at > this.s - 0.001).sort((a, b) => a.at - b.at)[0]; }

  get result(): SewResult {
    const { diver, each, snapped, straight, share } = this, pieces = each.length, whole = pieces === PIECES.length, used = Math.min(this.time, this.doneAt) - OPENS;
    const spare = !whole ? 0 : !this.timed ? UNTIMED : Math.max(0, Math.min(1, (1 - used / this.seconds) / (1 - QUICK)));
    return { diver, pieces, total: PIECES.length, straight: this.stitches.length ? straight : 0, each: [...each], snapped, score: this.stitches.length ? share * (0.68 * straight + 0.1 * Math.max(0, 1 - snapped / 3)) + 0.22 * spare * straight : 0 };
  }

  private passAt(seam: number, s: number): Pass { const all = this.passes[seam]; let i = all.length - 1; while (i && s < all[i].from - 1e-9) i--; return all[i]; }
  /** Where the chalk line is: how far to the left of straight ahead, in meters under the needle, after `s` meters of a piece. */
  way(s: number, seam = this.seam): number { const p = this.passAt(seam, s); return p.line(Math.max(0, Math.min(p.long, s - p.from))); }
  /** A spot of the flag: `s` meters along that piece, and `left` meters beside straight ahead. */
  spot(seam: number, s: number, left = 0): Spot { const p = this.passAt(seam, s), c = Math.cos(p.a), n = Math.sin(p.a), v = Math.max(0, Math.min(p.long, s - p.from)) / ZOOM[seam], l = left / ZOOM[seam]; return { x: p.x + c * v - n * l, y: p.y + n * v + c * l, a: p.a }; }
  /** The needle is down and the cloth is turned around it: 0 to 1. */
  get turning(): number { return Math.min(1, Math.max(0, (this.time - this.turnAt) / TURN)); }

  /** Where the needle is on the flag, which way that lies, and how large. While the next piece is put down, it glides there. */
  get pose(): Spot & { zoom: number } {
    const here = this.spot(this.seam, this.s, this.at), zoom = ZOOM[this.seam], ease = (v: number) => v * v * (3 - 2 * v), mix = (p: Spot, q: Spot, k: number) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, a: p.a + around(q.a - p.a) * k });
    if (this.phase !== 'swap') return { ...(this.turning < 1 ? mix(this.turned, here, ease(this.turning)) : here), zoom };
    const k = ease(Math.max(0, Math.min(1, (this.time - this.swapAt - 0.25) / (SWAP - 0.45))));
    return { ...mix(here, this.spot(this.seam + 1, 0), k), zoom: zoom + (ZOOM[this.seam + 1] - zoom) * k };
  }

  /** The cloth goes this far to the right, in meters, so the needle ends up further left on it. */
  slide(by: number): void { if (this.phase === 'sew' && this.time >= OPENS - 0.2 && this.turning === 1) this.owed += by; }
  hold(on: boolean): void { this.pressed = on; }
  /** Takes a pin out, if it is still in. */
  pull(p: Pin | undefined): boolean {
    if (!p || p.outAt < Infinity || p.hitAt < Infinity || p.seam !== this.seam || this.phase !== 'sew') return false;
    p.outAt = this.time; this.events.push('sew-pin'); return true;
  }

  /** One fixed tick. Returns what happened in it. */
  step(): SewEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (passed(this.snapAt + SNAPPED)) this.events.push('sew-needle');
    if (this.phase === 'sew') this.sew(dt);
    else if (this.phase === 'swap') {
      if (passed(this.swapAt + SWAP - 0.35)) this.events.push('patch-on');
      if (t >= this.swapAt + SWAP) { this.seam++; this.s = this.at = this.owed = this.sum = this.count = this.next = 0; this.startAt = t; this.phase = 'sew'; }
    }
    if (this.doneAt === Infinity && passed(OPENS + this.seconds - 5)) this.events.push('sew-last');
    if (this.doneAt === Infinity && passed(OPENS + this.seconds)) { this.late = true; this.v = 0; this.finish(); this.events.push('sew-late'); }
    if (passed(this.doneAt + RAISES)) this.events.push('flag-up');
    if (passed(this.doneAt + READY)) this.events.push('flag-ready');
    if (passed(this.salutedAt + TOLD)) this.events.push('sew-told');
    if (passed(this.salutedAt + LEAVES)) this.events.push('flag-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private sew(dt: number): void {
    const { rules, time: t } = this, runs = this.pressed && this.open;
    if (this.push) this.slide(this.push * dt * 0.32);
    // It starts at once, and gets faster for as long as it is held. Letting go brakes.
    if (this.turning < 1) { this.v = this.owed = 0; return; }
    this.heldFor = runs ? this.heldFor + dt : 0;
    const want = runs ? rules.speed * (0.72 + 0.28 * Math.min(1, this.heldFor / 2.5)) : 0;
    this.v += (want - this.v) * Math.min(1, dt * (runs ? 6 : 14)); if (!runs && this.v < 0.004) this.v = 0;
    const move = this.owed * Math.min(1, dt * 26); this.owed -= move; this.at += move; // the only thing that moves it sideways
    const gone = this.v * dt;
    // The needle never leaves the cloth: there is not much of it beside the sleeve and the stars.
    const out = (v: number) => { const { x, y } = this.spot(this.seam, this.s, v); return Math.max(EDGE - x, Math.abs(y) - FLAG.high / 2 + EDGE) * ZOOM[this.seam]; }, over = out(this.at);
    if (over > 0 && over > out(0)) this.at -= Math.sign(this.at) * Math.min(Math.abs(this.at), over);
    this.at = Math.max(-MOST, Math.min(MOST, this.at));
    const { from, long } = this.passAt(this.seam, this.s), end = from + long;
    this.s += gone;
    const pin = this.nextPin;
    if (pin && this.s > pin.at - 0.012) {
      if (rules.waits) { this.s = Math.min(this.s, pin.at - 0.012); if (this.v > 0.01) this.events.push('sew-pinned'); this.v = 0; this.heldFor = 0; return; }
      pin.hitAt = this.snapAt = t; this.snapped++; this.v = 0; this.events.push('sew-snap'); return;
    }
    while (this.s >= this.next && gone > 0) {
      const { x, y, a } = this.spot(this.seam, Math.min(this.next, end - 1e-6), this.at), last = this.stitches.at(-1);
      this.stitches.push({ x, y, a: last?.seam === this.seam ? Math.atan2(y - last.y, x - last.x) : a, off: this.off, seam: this.seam });
      this.sum += worth(this.off); this.count++; this.next += STITCH; this.events.push('sew-stitch');
    }
    const wild = Math.abs(this.off) > 0.045; if (wild && !this.wild) this.events.push('sew-wild'); this.wild = wild || (this.wild && Math.abs(this.off) > NEAT);
    if (this.s >= end && end < lengthOf(this.seam) - 1e-6) { // a corner: the needle stays where it is in the cloth
      this.turned = this.spot(this.seam, end - 1e-6, this.at); this.s = end; this.turnAt = t; this.v = 0; this.events.push('sew-turn');
      const q = this.spot(this.seam, end), z = ZOOM[this.seam]; this.at = ((this.turned.y - q.y) * Math.cos(q.a) - (this.turned.x - q.x) * Math.sin(q.a)) * z; return;
    }
    if (this.s < lengthOf(this.seam)) return;
    this.s = lengthOf(this.seam); this.v = 0; this.heldFor = 0; this.owed = 0;
    const good = this.sum / Math.max(1, this.count); this.each.push(good);
    this.events.push('seam-done'); if (good >= CLEAN) this.events.push('seam-clean');
    if (this.each.length === PIECES.length) this.finish(); else { this.phase = 'swap'; this.swapAt = t; }
  }
  private finish(): void { this.phase = 'done'; this.doneAt = this.time; this.pressed = false; }
}
/** What one stitch is worth, 0 to 1. */
export const worth = (off: number): number => Math.max(0, Math.min(1, 1 - (Math.abs(off) - NEAT) / (WILD - NEAT)));
