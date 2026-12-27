import { CONFETTI, SHARED, UNTIMED, type DifficultyId } from './config';
import type { Point } from './parts';
import { Rng } from './rng';

export type ConfettiEvent = 'card-in' | 'snip' | 'into-shell' | 'card-done' | 'vote-counted' | 'vote-twice' | 'vote-lost' | 'nose-on' | 'match-scrape' | 'match-lit' | 'match-out' | 'fuse-lit' | 'fuse-green' | 'fuse-dead' | 'party-away' | 'party-low' | 'party-burst' | 'party-room' | 'party-told' | 'last-seconds';

/** A voting card on the table, in meters, upright in front of you. Its middle is at zero, and y points away from you. */
export const CARD = { w: 1.24, h: 1.7 };
/** How many different cards have been printed. */
export const PRINTS = 8;
/** The matchbox: its middle, half its size, and the strip on it that a match is struck on. */
export const MATCHBOX = { x: 0.53, y: -0.38, w: 0.46, h: 0.3, strip: [-0.64, -0.44] as [number, number] };
/** Where the matches lie, and where the end of the fuse is. */
export const MATCH: Point = { x: 0.62, y: -0.85 }, FUSE_END: Point = { x: -0.66, y: -0.66 };

/** Something that was cut off a card: a convex outline on the card itself, and how far it has moved from where it was printed. */
export interface Piece { id: number; card: number; outline: Point[]; /** Its middle, on the card. */ mid: Point; area: number; x: number; y: number; toX: number; toY: number; turn: number; toTurn: number; /** When it flew off into the shell. */ goneAt: number | null; /** Cut small enough, and not just stuffed in. */ fine: boolean }
export interface Card { print: number; /** How crooked it lies. */ lean: number; /** How many stamps it had when it came in, and has now. */ had: number; stamps: number; stampedAt: number; inAt: number; /** Cut up before anyone had counted it. */ lost: boolean; cut: boolean }

/** Where the confetti came down: over their heads, on the ground among them, so high that they hardly saw it, or never. */
export type Burst = 'good' | 'low' | 'high' | 'room';
type Phase = 'cut' | 'nose' | 'match' | 'fuse' | 'fall' | 'party' | 'room';

export interface ConfettiResult {
  diver: string;
  /** Pieces of confetti, and pieces that went in uncut because there was no time. */
  pieces: number; chunks: number;
  cards: number;
  /** Votes that nobody had counted: how many were, and how many went into the shell without. */
  counted: number; lost: number;
  /** Cards that were counted once more than they should have been. */
  twice: number;
  burst: Burst;
  /** From the first card to a burning fuse. Null if somebody else had to light it. */
  seconds: number | null;
  /** 0 to 1, for the pay. */
  score: number;
}

export const OPENS = 1.15; // the camera has arrived, and the first card is on its way
export const SLIDE = 0.34, FLY = 0.62; // seconds for a card to come out of the box, and for a piece to get to the shell
export const NOSE = 1.05, DROP = 1, WHISTLE = 1.15, STUCK = 1.7; // until the nose is on, the shell is out of the ship, it is over the squad, and it goes off after all when it has landed on the ground
const LOOKS = 5.4, SWEEPS = 4.4, TELLS = 1.9; // how long the party and the mess in the room are shown, and when the words come up
const SPLIT = 0.022, CRUMB = 0.004; // how far a cut pushes its two halves apart, and the smallest bit (a share of the card) that scissors get hold of
const PAUSE = 0.16, AGAIN = 0.45; // before the next card, and before the same stamp works again
const QUICK = 0.55; // the share of the time that somebody quick needs
const RUB = 0.16; // meters along the strip until a match catches

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const areaOf = (o: Point[]) => Math.abs(o.reduce((s, p, i) => { const q = o[(i + 1) % o.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
const middle = (o: Point[]): Point => {
  let a = 0, x = 0, y = 0;
  o.forEach((p, i) => { const q = o[(i + 1) % o.length], k = p.x * q.y - q.x * p.y; a += k; x += (p.x + q.x) * k; y += (p.y + q.y) * k; });
  return { x: x / (3 * a), y: y / (3 * a) };
};
/** Splits a convex outline along the line through `a` and `b`. */
export function split(outline: Point[], a: Point, b: Point): [Point[], Point[]] {
  const side = (p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x), left: Point[] = [], right: Point[] = [];
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length], s = side(p), t = side(q);
    if (s >= 0) left.push(p);
    if (s <= 0) right.push(p);
    if (s * t < 0) { const k = s / (s - t), m = { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k }; left.push(m); right.push(m); }
  });
  return [left, right];
}
/** Which part of the way from `a` to `b` is inside a convex outline that runs counterclockwise. */
function inside(outline: Point[], a: Point, b: Point): [number, number] | null {
  let from = 0, to = 1;
  for (let i = 0; i < outline.length; i++) {
    const p = outline[i], q = outline[(i + 1) % outline.length], ex = q.x - p.x, ey = q.y - p.y;
    const at = ex * (a.y - p.y) - ey * (a.x - p.x), way = ex * (b.y - a.y) - ey * (b.x - a.x); // positive is inside
    if (Math.abs(way) < 1e-12) { if (at < 0) return null; continue; }
    const k = -at / way;
    if (way > 0) from = Math.max(from, k); else to = Math.min(to, k);
    if (from >= to) return null;
  }
  return [from, to];
}

/** The strip on the matchbox, with a little room around it for a thumb. */
const STRIP: Point[] = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([x, y]) => ({ x: MATCHBOX.x + x * (MATCHBOX.w + 0.06), y: MATCHBOX.strip[y] + (y ? 0.09 : -0.09) }));

/**
 * Orbital Confetti. Old voting cards come out of the box one after another; swipe across them with the scissors until
 * every piece is small enough to fly into the shell. A card without a stamp has never been counted, so stamp it first.
 * Then strike a match on its box, hold it to the fuse, and send the shell while the fire is in the green: too early and
 * it lands among the squad before it goes off, too late and it hardly gets there, and later than that it goes off right
 * here. Same seed and same input, same run.
 */
export class ConfettiRun {
  readonly kind = 'confetti';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: Phase = 'cut';
  phaseAt = 0;
  cards: Card[] = [];
  /** Which card is on the table. */
  at = -1;
  pieces: Piece[] = [];
  /** Where the scissors are, while a finger is on the table. */
  hand: Point | null = null;
  /** The head of the match, and since when it burns. */
  match: Point = { ...MATCH };
  holding = false;
  burnsSince: number | null = null;
  /** How far the match has been dragged along the strip. */
  rub = 0;
  /** When the fuse caught fire, and when the shell was let go. */
  fuseAt: number | null = null;
  sentAt: number | null = null;
  /** The clock ran out, and the clerk lit the fuse. */
  late = false;
  burst: Burst = 'good';
  /** How far down the fuse was, 0 to 1, when the shell was let go. */
  sentAtPart = 0;
  counted = 0;
  lost = 0;
  twice = 0;
  private total: number;
  private nextId = 0;
  private nextAt = OPENS - SLIDE;
  private entered = new Map<number, Point>(); // where the scissors went into each piece that they are in now, on the card
  private before: Point = { ...MATCH };
  private touches = 0; // seconds that the flame has been at the fuse
  private scraped = -9;
  private events: ConfettiEvent[] = [];
  private litIn: number | null = null;

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false) {
    const rules = this.rules = CONFETTI[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    this.total = rules.cards;
    // The first one has always been counted: that is what the others are compared with.
    const fresh = new Set(rng.shuffle(Array.from({ length: rules.cards - 1 }, (_, i) => i + 1)).slice(0, rules.uncounted)), prints = rng.shuffle(Array.from({ length: PRINTS }, (_, i) => i));
    this.cards = Array.from({ length: rules.cards }, (_, i) => { const had = fresh.has(i) ? 0 : 1; return { print: prints[i], lean: (rng.next() - 0.5) * 0.24, had, stamps: had, stampedAt: -9, inAt: Infinity, lost: false, cut: false }; });
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? clamp(OPENS + this.seconds - Math.min(this.time, this.fuseAt ?? Infinity), 0, this.seconds) : Infinity; }
  get card(): Card | null { return this.cards[this.at] ?? null; }
  /** The card lies still, so it can be cut and stamped. */
  get open(): boolean { return this.phase === 'cut' && !!this.card && this.time >= this.card.inAt + SLIDE * 0.8; }
  /** Pieces that are still on the table. */
  get left(): Piece[] { return this.pieces.filter((p) => p.goneAt === null); }
  /** How much of all the paper is in the shell, 0 to 1. */
  get filled(): number { return this.pieces.reduce((s, p) => s + (p.goneAt !== null && this.time > p.goneAt + FLY * 0.9 ? p.area : 0), 0) / (CARD.w * CARD.h * this.total); }
  get lit(): boolean { return this.burnsSince !== null; }
  /** How far the fuse has burned, 0 to 1. */
  get burned(): number { return this.fuseAt === null ? 0 : this.sentAt === null ? clamp((this.time - this.fuseAt) / this.rules.fuse) : this.sentAtPart; }
  get green(): boolean { return this.phase === 'fuse' && this.burned >= this.rules.green[0] && this.burned <= this.rules.green[1]; }
  /** Where the squad sees it: seconds since the shell came through the clouds. Below zero: not yet. */
  get party(): number { return this.phase === 'party' ? this.time - this.phaseAt : -1; }
  /** Seconds since the confetti went off, wherever that was. */
  get sinceBurst(): number { return this.phase === 'room' ? this.time - this.phaseAt : this.phase === 'party' ? this.party - this.burstsIn : -1; }
  /** Seconds from the clouds to the confetti. */
  get burstsIn(): number { return WHISTLE + (this.burst === 'low' ? STUCK : 0); }
  get told(): boolean { return this.sinceBurst >= TELLS; }
  get over(): boolean { return this.sinceBurst >= (this.phase === 'room' ? SWEEPS : LOOKS); }

  get result(): ConfettiResult {
    const gone = this.pieces.filter((p) => p.goneAt !== null), whole = CARD.w * CARD.h * this.total, cut = gone.reduce((s, p) => s + (p.fine ? p.area : 0), 0) / whole;
    const votes = clamp(1 - (this.lost + 0.5 * this.twice) / Math.max(1, this.rules.uncounted)), [low, high] = this.rules.green, off = Math.abs(this.sentAtPart - (low + high) / 2) / ((high - low) / 2);
    const sent = this.burst === 'good' ? 1 - 0.25 * off : this.burst === 'low' ? 0.35 * (this.sentAtPart / low) : this.burst === 'high' ? 0.35 : 0;
    const spare = this.litIn === null ? 0 : this.timed ? clamp((1 - this.litIn / this.seconds) / (1 - QUICK)) : UNTIMED;
    return {
      diver: this.diver, pieces: gone.filter((p) => p.fine).length, chunks: gone.filter((p) => !p.fine).length, cards: this.total, counted: this.counted, lost: this.lost, twice: this.twice, burst: this.burst, seconds: this.litIn,
      score: clamp(0.3 * cut + 0.2 * votes + 0.35 * sent + 0.15 * spare),
    };
  }

  /** From the table to the card a piece was printed on, and back. */
  private onCard(p: Piece, at: Point): Point { const c = Math.cos(p.turn), s = Math.sin(p.turn), x = at.x - p.x, y = at.y - p.y; return { x: c * x + s * y + p.mid.x, y: -s * x + c * y + p.mid.y }; }

  /** A finger goes down on the table. */
  touch(x: number, y: number): void {
    this.hand = { x, y }; this.entered.clear();
    if (this.phase === 'cut' && this.open) for (const p of this.left) { const q = this.onCard(p, this.hand); if (inside(p.outline, q, { x: q.x + 1e-6, y: q.y })) this.entered.set(p.id, q); }
    if (this.phase === 'match') { this.holding = true; this.before = { x, y }; this.match = { x, y }; }
  }

  /** And moves. With scissors in it, that cuts whatever it leaves on the other side. */
  drag(x: number, y: number): void {
    const from = this.hand, to = { x, y };
    if (!from) return this.touch(x, y);
    this.hand = to;
    if (this.phase === 'match') { if (this.holding) this.match = to; return; }
    if (!this.open) return;
    for (const p of this.left) {
      const a = this.onCard(p, from), b = this.onCard(p, to), k = inside(p.outline, a, b);
      if (!k) { const e = this.entered.get(p.id); if (e) { this.entered.delete(p.id); this.cut(p, e, a); } continue; }
      const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      if (!this.entered.has(p.id)) this.entered.set(p.id, at(k[0]));
      if (k[1] < 1) { const e = this.entered.get(p.id)!; this.entered.delete(p.id); this.cut(p, e, at(k[1])); }
    }
  }

  /** The finger is gone. A cut that is most of the way through goes through. */
  lift(): void {
    const { hand } = this;
    this.hand = null;
    if (this.phase === 'match') { this.holding = false; if (this.burnsSince === null) this.match = { ...MATCH }; return; }
    if (hand && this.open) for (const p of this.left) {
      const e = this.entered.get(p.id);
      if (!e) continue;
      const b = this.onCard(p, hand), long = Math.hypot(b.x - e.x, b.y - e.y), k = 10 / (long || 1), all = inside(p.outline, { x: e.x - (b.x - e.x) * k, y: e.y - (b.y - e.y) * k }, { x: b.x + (b.x - e.x) * k, y: b.y + (b.y - e.y) * k });
      if (all && long > 0.45 * (all[1] - all[0]) * (20 + long)) this.cut(p, e, b);
    }
    this.entered.clear();
  }

  /** Without a finger: straight through the middle of the largest piece, along it or across it. */
  chop(upright: boolean): void {
    if (!this.open) return;
    const p = this.left.sort((a, b) => b.area - a.area)[0];
    if (p) this.cut(p, p.mid, { x: p.mid.x + (upright ? 0 : 1), y: p.mid.y + (upright ? 1 : 0) });
  }

  private cut(p: Piece, a: Point, b: Point): void {
    if (p.goneAt !== null || Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) return;
    const halves = split(p.outline, a, b), all = CARD.w * CARD.h;
    if (halves.some((h) => h.length < 3 || areaOf(h) < CRUMB * all)) return;
    const card = this.cards[p.card], long = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / long, ny = (b.x - a.x) / long, c = Math.cos(p.turn), s = Math.sin(p.turn);
    this.pieces = this.pieces.filter((q) => q !== p);
    halves.forEach((outline, i) => {
      const mid = middle(outline), area = areaOf(outline), dx = mid.x - p.mid.x, dy = mid.y - p.mid.y, way = i ? -1 : 1, x = p.x + c * dx - s * dy, y = p.y + s * dx + c * dy;
      const fine = area <= this.rules.fine * all, id = this.nextId++;
      this.pieces.push({ id, card: p.card, outline, mid, area, x, y, toX: x + (c * nx - s * ny) * way * SPLIT + (p.toX - p.x), toY: y + (s * nx + c * ny) * way * SPLIT + (p.toY - p.y), turn: p.turn, toTurn: p.toTurn + way * 0.05 * Math.sin(id * 2.4), goneAt: fine ? this.time + 0.1 : null, fine });
    });
    this.events.push('snip');
    if (this.pieces.some((q) => q.goneAt === this.time + 0.1)) this.events.push('into-shell');
    if (!card.cut) { card.cut = true; if (!card.stamps) { card.lost = true; this.lost++; this.events.push('vote-lost'); } }
  }

  /** Counts the card on the table, with a stamp. */
  stamp(): void {
    const { card } = this;
    if (!this.open || !card || card.cut || this.time < card.stampedAt + AGAIN) return;
    card.stampedAt = this.time; card.stamps++;
    if (card.stamps === 1) { this.counted++; this.events.push('vote-counted'); return; }
    if (card.stamps === 2) this.twice++;
    this.events.push('vote-twice');
  }

  /** Without a finger: strikes the match, and then holds it to the fuse. */
  ignite(): void {
    if (this.phase !== 'match') return;
    if (this.burnsSince === null) this.catchFire(); else this.light();
  }
  private catchFire(): void { this.burnsSince = this.time; this.rub = 0; this.events.push('match-lit'); }
  private light(): void {
    this.fuseAt = this.time; this.phase = 'fuse'; this.phaseAt = this.time; this.holding = false; this.hand = null;
    if (!this.late && this.litIn === null) this.litIn = this.time - OPENS;
    this.events.push('fuse-lit');
  }

  /** Lets go of the shell. */
  send(): void {
    if (this.phase !== 'fuse') return;
    this.sentAtPart = this.burned; this.sentAt = this.time;
    const [low, high] = this.rules.green;
    this.burst = this.sentAtPart < low ? 'low' : this.sentAtPart > high ? 'high' : 'good';
    this.phase = 'fall'; this.phaseAt = this.time;
    this.events.push('party-away');
  }

  /** One fixed tick. Returns what happened in it. */
  step(): ConfettiEvent[] {
    const dt = SHARED.tickSeconds, was = this.time, t = this.time += dt, passed = (at: number) => was < at && t >= at;
    for (const p of this.pieces) { const k = 1 - Math.exp(-dt * 16); p.x += (p.toX - p.x) * k; p.y += (p.toY - p.y) * k; p.turn += (p.toTurn - p.turn) * k; }
    if (this.phase === 'cut') this.deal(t);
    else if (this.phase === 'nose') { if (t >= this.phaseAt + NOSE) { this.phase = 'match'; this.phaseAt = t; this.match = { ...MATCH }; if (this.late) this.light(); } }
    else if (this.phase === 'match') this.strike(t, dt);
    else if (this.phase === 'fuse') this.burn(t, passed);
    else if (this.phase === 'fall') { if (t >= this.phaseAt + DROP) { this.phase = 'party'; this.phaseAt = t; } }
    else if (this.phase === 'party') {
      if (this.burst === 'low' && passed(this.phaseAt + WHISTLE)) this.events.push('party-low');
      if (passed(this.phaseAt + this.burstsIn)) this.events.push('party-burst');
    }
    if (this.sinceBurst >= 0 && passed(t - this.sinceBurst + TELLS)) this.events.push('party-told');
    if (this.timed && this.fuseAt === null && !this.late) {
      if (passed(OPENS + this.seconds - 3)) this.events.push('last-seconds');
      if (t >= OPENS + this.seconds) this.hurry(t);
    }
    const happened = this.events;
    this.events = [];
    return happened;
  }

  /** The next card, once this one is all confetti. And after the last one, the nose. */
  private deal(t: number): void {
    if (this.at >= 0 && this.nextAt === Infinity && !this.left.length) { this.nextAt = t + PAUSE; this.events.push('card-done'); }
    if (t < this.nextAt) return;
    if (this.at === this.cards.length - 1) return this.close(t);
    this.at++;
    this.put(t);
  }
  private put(t: number): void {
    const card = this.cards[this.at], w = CARD.w / 2, h = CARD.h / 2;
    card.inAt = t; this.nextAt = Infinity; this.entered.clear();
    this.pieces.push({ id: this.nextId++, card: this.at, outline: [{ x: -w, y: -h }, { x: w, y: -h }, { x: w, y: h }, { x: -w, y: h }], mid: { x: 0, y: 0 }, area: CARD.w * CARD.h, x: 0, y: 0, toX: 0, toY: 0, turn: card.lean, toTurn: card.lean, goneAt: null, fine: false });
    this.events.push('card-in');
  }
  private close(t: number): void { this.phase = 'nose'; this.phaseAt = t + FLY * 0.8; this.hand = null; this.entered.clear(); this.events.push('nose-on'); }

  /** Out of time: whatever there is goes in as it is, and somebody else lights the fuse. */
  private hurry(t: number): void {
    this.late = true;
    if (this.phase === 'cut') {
      for (let i = this.at + 1; i < this.cards.length; i++) { this.at = i; this.put(t); }
      for (const p of this.left) p.goneAt = t + 0.05 * (p.id % 5);
      for (const c of this.cards) if (!c.stamps && !c.lost) { c.lost = true; this.lost++; }
      this.close(t);
    } else if (this.phase === 'match') this.light();
  }

  private strike(t: number, dt: number): void {
    const { match: m, before: b, rules } = this, far = Math.hypot(m.x - b.x, m.y - b.y), part = this.holding ? inside(STRIP, b, m) : null;
    this.before = { ...m };
    if (this.burnsSince === null) {
      if (part && far / dt > rules.strike) this.rub += far * (part[1] - part[0]); else this.rub = Math.max(0, this.rub - dt * 0.25);
      if (part && far / dt > 0.2 && t > this.scraped + 0.12) { this.scraped = t; this.events.push('match-scrape'); }
      if (this.rub > RUB) this.catchFire();
      return;
    }
    if (t > this.burnsSince + rules.match) { this.burnsSince = null; this.holding = false; this.match = { ...MATCH }; this.touches = 0; this.events.push('match-out'); return; }
    this.touches = Math.hypot(m.x - FUSE_END.x, m.y - FUSE_END.y) < 0.19 ? this.touches + dt : 0;
    if (this.touches > 0.12) { this.touches = 0; this.light(); }
  }

  private burn(t: number, passed: (at: number) => boolean): void {
    const { rules } = this, at = this.fuseAt!;
    if (passed(at + rules.fuse * rules.green[0])) this.events.push('fuse-green');
    if (t < at + rules.fuse) return;
    if (!this.timed) { // nothing goes wrong on Recruit because of the time: the fuse goes out, and there is another one
      this.fuseAt = null; this.phase = 'match'; this.phaseAt = t; this.burnsSince = null; this.match = { ...MATCH };
      this.events.push('fuse-dead');
      return;
    }
    this.sentAtPart = 1; this.burst = 'room'; this.phase = 'room'; this.phaseAt = t;
    this.events.push('party-room');
  }
}
