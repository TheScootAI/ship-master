import { SEW, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type SewEvent = 'sew-stitch' | 'sew-wild' | 'sew-pin' | 'sew-pinned' | 'sew-snap' | 'sew-needle' | 'seam-done' | 'seam-clean' | 'patch-on' | 'sew-last' | 'sew-late' | 'flag-up' | 'flag-ready' | 'flag-salute' | 'sew-told' | 'flag-away';

/** The flag lies in meters: x from the pole outward, y up along the pole with zero in the middle. */
export const FLAG = { long: 2.4, high: 1.42 };
/** The globe on it, and how far around it the laurels are sewn on. */
export const GLOBE = { x: 1.26, y: 0.027, r: 0.428, laurel: 0.495 };
const STARS = { from: 0.8, to: 1.76, y: -0.633, wave: 0.032, every: 0.4 };
/** What is sewn on, in this order: the sleeve for the pole, the stars, the laurels and the globe. */
export const PIECES = ['sleeve', 'stars', 'laurels', 'globe'] as const;
export type Piece = (typeof PIECES)[number];
export interface Spot { x: number; y: number; /** Which way it goes, in radians. */ a: number; /** How hard it bends, to the left. */ bend: number }
const GRAIN = 0.005; // meters between two spots of a seam

function trace(at: (k: number) => { x: number; y: number }): Spot[] {
  // Many small steps first, and from those spots that are equally far apart.
  const N = 4000, raw = Array.from({ length: N + 1 }, (_, i) => at(i / N)), out: { x: number; y: number }[] = [raw[0]];
  let gone = 0;
  for (let i = 1; i <= N; i++) { gone += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y); if (gone >= GRAIN * out.length) out.push(raw[i]); }
  const turn = (i: number) => { const p = out[Math.max(0, i - 1)], q = out[Math.min(out.length - 1, i + 1)]; return Math.atan2(q.y - p.y, q.x - p.x); };
  const spots = out.map((p, i) => ({ ...p, a: turn(i), bend: 0 }));
  for (let i = 1; i < spots.length; i++) spots[i].a = spots[i - 1].a + around(spots[i].a - spots[i - 1].a); // on and on, without a jump at half a turn
  spots.forEach((s, i) => { const p = spots[Math.max(0, i - 4)], q = spots[Math.min(spots.length - 1, i + 4)]; s.bend = (q.a - p.a) / (GRAIN * Math.max(1, Math.min(spots.length - 1, i + 4) - Math.max(0, i - 4))); });
  return spots;
}
const around = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
const arc = (r: number, from: number, to: number) => (k: number) => ({ x: GLOBE.x + r * Math.cos(from + (to - from) * k), y: GLOBE.y + r * Math.sin(from + (to - from) * k) });
/** The chalk lines, one for each piece. */
export const SEAMS: readonly Spot[][] = [
  trace((k) => ({ x: 0.075 + 0.009 * Math.sin(k * 7), y: -FLAG.high / 2 + 0.02 + k * (FLAG.high - 0.04) })),
  trace((k) => { const x = STARS.from + k * (STARS.to - STARS.from); return { x, y: STARS.y + STARS.wave * Math.sin(((x - STARS.from) / STARS.every) * 2 * Math.PI) }; }),
  trace(arc(GLOBE.laurel, Math.PI * 1.01, Math.PI * 2.02)),
  trace(arc(GLOBE.r, Math.PI * 0.6, Math.PI * -1.4)),
];
export const lengthOf = (seam: number): number => (SEAMS[seam].length - 1) * GRAIN;
export function spotOn(seam: number, s: number): Spot {
  const line = SEAMS[seam], v = Math.max(0, Math.min(line.length - 1, s / GRAIN)), i = Math.min(line.length - 2, Math.floor(v)), k = v - i, p = line[i], q = line[i + 1], mix = (a: number, b: number) => a + (b - a) * k;
  return { x: mix(p.x, q.x), y: mix(p.y, q.y), a: mix(p.a, q.a), bend: mix(p.bend, q.bend) };
}

export interface Pin { seam: number; at: number; /** Which side its head is on, 1 is left. */ side: number; outAt: number; hitAt: number }
/** Where the needle went in, which way the thread goes, and how far beside the line that is. */
export interface Stitch { x: number; y: number; a: number; off: number; seam: number }
export interface SewResult { diver: string; pieces: number; total: number; /** 0 to 1, over what is sewn. */ straight: number; each: number[]; snapped: number; score: number }

export const STITCH = 0.023;
/** As good as on the line, and nowhere near it. */
export const NEAT = 0.011, WILD = 0.05;
const EDGE = 0.012; // meters
const MOST = 0.115; // no further from the line than this
export const OPENS = 1.6, SWAP = 1.35, SNAPPED = 1.3;
/** Seconds: from the last stitch until the flag goes up and until you can salute, and from the salute until it is said how it went, until the flag leaves, and to the end. */
const RAISES = 0.5, READY = 2; export const TOLD = 1.5, LEAVES = 3.8, OVER = 4.4;
/** Meters of seam from one bend of the machine's own way to the next, and how much of that way the cloth turns along with. */
const WEAVES = 0.72, TURNS = 0.5;
/** A piece below this hangs loose, and one above that was sewn well. */
export const LOOSE = 0.5, CLEAN = 0.85;
/** How much of the time somebody quick needs. */
const QUICK = 0.7;

/**
 * The One True Flag comes in pieces, and somebody has to sew them together. Hold and the machine runs, faster and faster. It
 * never goes straight: it weaves to the left and to the right of the line, so the cloth has to be moved from side to side all the time. Pins have to
 * come out before the needle gets there. In the end the flag goes up and waits for a salute.
 */
export class SewRun {
  readonly kind = 'sew';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'sew' | 'swap' | 'done' = 'sew';
  seam = 0;
  /** How far along the line the needle is, how far to the left of it, and how fast it goes, in meters. */
  s = 0; off = 0; v = 0;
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
  private phases: number[];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = SEW[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    this.phases = [0, 1].map(() => rng.next() * 6.28);
    // The first pin comes early, on the straight seam. The others are spread over all that is left.
    const room = PIECES.map((_, i) => lengthOf(i)), all = room.reduce((a, b) => a + b, 0), spread = (all - 1) / rules.pins;
    for (let i = 0; i < rules.pins; i++) {
      let far = i ? 0.95 + spread * (i + 0.7 * rng.next()) - spread * 0.35 : 0.75, seam = 0;
      while (seam < room.length - 1 && far > room[seam]) far -= room[seam++];
      this.pins.push({ seam, at: Math.max(0.36, Math.min(room[seam] - 0.14, far)), side: rng.next() < 0.5 ? 1 : -1, outAt: Infinity, hitAt: Infinity });
    }
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get broken(): boolean { return this.time < this.snapAt + SNAPPED; }
  /** The machine can run. */
  get open(): boolean { return this.phase === 'sew' && this.time >= OPENS && !this.broken; }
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

  /** Where the machine goes when nobody moves the cloth: how far to the left of the line, in meters, after `s` meters of this seam. */
  way(s: number): number {
    const [a, b] = this.phases, k = Math.min(1, s / 0.25), q = (s / WEAVES + this.seam * 0.37) * 2 * Math.PI;
    return this.rules.weave * k * k * (3 - 2 * k) * (0.82 * Math.sin(q + a) + 0.3 * Math.sin(q * 1.63 + b));
  }

  /** Where the needle is on the flag, and which way that lies. While the next piece is put down, it glides there. */
  get pose(): { x: number; y: number; a: number } {
    const on = (seam: number, s: number, off: number) => { const p = spotOn(seam, s), q = spotOn(seam, s + 0.02); return { x: p.x - Math.sin(p.a) * off, y: p.y + Math.cos(p.a) * off, a: q.a + (seam === this.seam ? TURNS * Math.atan2(this.way(s + 0.01) - this.way(s - 0.01), 0.02) : 0) }; };
    if (this.phase !== 'swap') return on(this.seam, this.s, this.off);
    const from = on(this.seam, this.s, this.off), to = on(this.seam + 1, 0, 0), v = Math.max(0, Math.min(1, (this.time - this.swapAt - 0.25) / (SWAP - 0.45))), k = v * v * (3 - 2 * v);
    return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, a: from.a + around(to.a - from.a) * k };
  }

  /** The cloth goes this far to the right, in meters, so the needle ends up further left on it. */
  slide(by: number): void { if (this.phase === 'sew' && this.time >= OPENS - 0.2) this.owed += by; }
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
      if (t >= this.swapAt + SWAP) { this.seam++; this.s = this.off = this.owed = this.sum = this.count = this.next = 0; this.startAt = t; this.phase = 'sew'; }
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
    this.heldFor = runs ? this.heldFor + dt : 0;
    const want = runs ? rules.speed * (0.72 + 0.28 * Math.min(1, this.heldFor / 2.5)) : 0;
    this.v += (want - this.v) * Math.min(1, dt * (runs ? 6 : 14)); if (!runs && this.v < 0.004) this.v = 0;
    const move = this.owed * Math.min(1, dt * 26); this.owed -= move; this.off += move;
    const gone = this.v * dt, here = spotOn(this.seam, this.s);
    this.off += this.way(this.s + gone) - this.way(this.s); // it goes its own way, and only a hand on the cloth brings it back
    // The needle never leaves the cloth: there is not much of it beside the sleeve and the stars.
    const out = (v: number) => { const x = here.x - Math.sin(here.a) * v, y = here.y + Math.cos(here.a) * v; return Math.max(EDGE - x, Math.abs(y) - FLAG.high / 2 + EDGE); }, over = out(this.off);
    if (over > 0 && over > out(0)) this.off -= Math.sign(this.off) * Math.min(Math.abs(this.off), over);
    this.off = Math.max(-MOST, Math.min(MOST, this.off));
    this.s += gone;
    const pin = this.nextPin;
    if (pin && this.s > pin.at - 0.012) {
      if (rules.waits) { this.s = Math.min(this.s, pin.at - 0.012); if (this.v > 0.01) this.events.push('sew-pinned'); this.v = 0; this.heldFor = 0; return; }
      pin.hitAt = this.snapAt = t; this.snapped++; this.v = 0; this.events.push('sew-snap'); return;
    }
    while (this.s >= this.next && gone > 0) {
      const p = spotOn(this.seam, this.next), last = this.stitches.at(-1), x = p.x - Math.sin(p.a) * this.off, y = p.y + Math.cos(p.a) * this.off;
      this.stitches.push({ x, y, a: last?.seam === this.seam ? Math.atan2(y - last.y, x - last.x) : p.a, off: this.off, seam: this.seam });
      this.sum += worth(this.off); this.count++; this.next += STITCH; this.events.push('sew-stitch');
    }
    const wild = Math.abs(this.off) > 0.032; if (wild && !this.wild) this.events.push('sew-wild'); this.wild = wild || (this.wild && Math.abs(this.off) > NEAT);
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
