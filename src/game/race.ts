import { DOGS, RACE, SHARED, UNTIMED, type DifficultyId, type DogId } from './config';
import { DOCK, FINISH, START, deckAt, room, type DeckId } from './decks';
import { Rng } from './rng';

export type RaceEvent = 'race-lamp' | 'race-go' | 'hoop' | 'hoop-perfect' | 'hoop-missed' | 'dog-bump' | 'crew-duck' | 'laundry' | 'dog-fire' | 'bot-flat' | 'overtake' | 'overtaken' | 'race-done' | 'race-late' | 'dog-docked' | 'last-seconds' | 'dog-packed';

export interface Hoop { id: number; s: number; x: number; y: number; took: 'perfect' | 'clean' | 'missed' | null; at: number }
export type HazardKind = 'panel' | 'shutter' | 'stack' | 'crew' | 'crate' | 'fan' | 'laundry';
interface Box { x0: number; x1: number; y0: number; y1: number }
/** Something in the way. The way past it is at `x`, `y`. */
export interface Hazard {
  id: number; kind: HazardKind; deck: DeckId; s: number; x: number; y: number;
  /** Half of its size along the way. */
  deep: number;
  /** What it covers, before it moves. */
  box: Box;
  /** How far it swings or walks to either side, how fast (radians a second), and where it begins. */
  swing: number; pace: number; phase: number;
  hitAt: number | null;
  /** The side it was hit from: it goes the other way. */
  side: number;
}
/** A bot of cardboard, to be shot in passing. */
export interface Dummy { id: number; s: number; x: number; /** Its feet. */ y: number; /** From the ceiling, where there is no floor to stand on. */ hangs: boolean; kind: 'trooper' | 'berserker' | 'devastator'; flatAt: number | null; how: 'shot' | 'rammed' | null }
export interface Shot { at: number; to: Dummy[] }
export interface Rival {
  dog: DogId; s: number; x: number; y: number; speed: number;
  /** How fast it is next to the speed without wind. */
  skill: number;
  /** Where beside the best line it flies, and where in its mood it is. */
  off: { x: number; y: number }; phase: number;
  /** It hits something here, and when it did. */
  slips: number; slippedAt: number;
  doneAt: number | null;
}

export interface RaceResult {
  dog: DogId; diver: string;
  /** 1 is first of five. */
  place: number;
  hoops: number; total: number;
  shot: number; dummies: number;
  bumps: number;
  /** It came home in somebody's underpants. */
  dressed: boolean;
  /** Seconds for the race, or null if it never got there. */
  seconds: number | null;
  late: boolean;
  /** What the diver gets: one that does as it is told, or one that does not. */
  good: boolean;
  /** 0 to 1, for the pay. */
  score: number;
}

/** Three lamps, and off they go. */
export const LAMPS = [1.35, 2.05, 2.75], GO = 3.45;
/** Half of a drone, across and up, as far as walls are concerned. */
export const BODY = { x: 0.4, y: 0.26 };
const PULL = 58, DRAG = 13, GRIP = 62; // how it follows your thumb: nearly all the way across in half a second, and never past it
const FREE = 0.4; // this share of the hoops comes to anybody who just flies straight on, so it earns nothing
const RUSH = { most: 0.44, lasts: 2.5, clean: 0.42, perfect: 0.62, bot: 0.34 }; // the wind behind it: how much faster, for how long, and what earns it
const WEARS = 4.2; // seconds until laundry has blown off
const VERDICT = 2.7, LATE = 2.4; // seconds that the result is up
const DOCKS = 1.7; // seconds from the finish to the backpack
/** Meters around: a rotor blade. */
export const BLADE = { thick: 0.17, long: 1.6, middle: 2.15 };
/** What is in the way never takes more than this of a room, side to side or up and down. */
const ROOMY = 0.62;

/** What can be in the way on each deck. */
const KINDS: Record<DeckId, HazardKind[]> = {
  kennel: [], ready: [], hall: ['crew', 'panel', 'shutter', 'crew'], mess: ['crew', 'stack', 'crew', 'crate'], duct: ['fan', 'shutter', 'fan', 'panel'],
  hangar: ['crate', 'stack', 'crate', 'shutter'], bunks: ['laundry', 'crew', 'laundry', 'stack'], reactor: ['panel', 'shutter', 'stack', 'panel'],
};
/** How much of each deck is taken by what stands along its walls: beds, tables. */
const CLUTTER: Partial<Record<DeckId, { side: number; low: number }>> = { kennel: { side: 0.6, low: 0 }, hall: { side: 0.35, low: 0 }, mess: { side: 0.7, low: 0.3 }, bunks: { side: 0.7, low: 0 } };
/** Where the middle of a ring of that size can be. */
function fit(s: number, r: number): { x: number; low: number; high: number } {
  let x = 9, low = -9, high = 9;
  for (const d of [deckAt(s - 1.2), deckAt(s + 1.2)]) { const c = CLUTTER[d.id]; x = Math.min(x, d.half - (c?.side ?? 0) - r); low = Math.max(low, d.floor + (c?.low ?? 0) + r); high = Math.min(high, d.ceil - 0.25 - r); }
  const mid = (low + high) / 2;
  return { x: Math.max(0, x), low: Math.min(low, mid), high: Math.max(high, mid) };
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (k: number) => k * k * (3 - 2 * k);

/**
 * How a Guard Dog learns to do as it is told: the crew races all five of them through the ship. Steer yours
 * through the hoops for speed, around what is in the way, and in line with the cardboard bots, which it shoots by
 * itself. Same seed and same input, same race.
 */
export class RaceRun {
  readonly kind = 'race';
  readonly seconds: number;
  readonly hoops: Hoop[] = [];
  readonly hazards: Hazard[] = [];
  readonly dummies: Dummy[] = [];
  readonly rivals: Rival[];
  readonly shots: Shot[] = [];
  /** The best line, from point to point. */
  readonly line: { s: number; x: number; y: number }[] = [];
  phase: 'grid' | 'race' | 'dock' | 'done' = 'grid';
  time = 0;
  s = START; x = 0; y = 1.5;
  vx = 0; vy = 0; speed = 0;
  /** The wind behind it, 0 to 1. */
  rush = 0;
  /** Where your thumb wants it. */
  hand = { x: 0, y: 1.5 };
  /** Keyboard, -1 to 1 each way. */
  push = { x: 0, y: 0 };
  streak = 0;
  bumps = 0;
  bumpedAt = -9;
  /** Laundry over its eyes until then. */
  dressedUntil = -9;
  place = 5;
  late = false;
  /** The bot it is taking aim at, and for how long already. */
  mark: Dummy | null = null;
  aimed = 0;
  finishedAt: number | null = null;
  private dressed = false;
  private endsAt = Infinity;
  private events: RaceEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false, readonly dog: DogId = 'guarddog') {
    const rules = RACE[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    this.furnish(rng);
    const others = rng.shuffle((Object.keys(DOGS) as DogId[]).filter((d) => d !== dog)), skill = rng.shuffle(rules.rivals), lanes = rng.shuffle([-2.2, -1.1, 1.1, 2.2]);
    this.rivals = others.map((d, i) => ({
      dog: d, s: START, x: lanes[i], y: 1.5, speed: 0, skill: skill[i], off: { x: lanes[i] * 0.26, y: (rng.next() - 0.5) * 0.5 }, phase: rng.next() * 6, slips: 90 + rng.next() * 240, slippedAt: -9, doneAt: null,
    }));
  }

  get opened(): boolean { return this.phase !== 'grid'; }
  /** Yours to steer. */
  get flying(): boolean { return this.phase === 'race'; }
  get ended(): boolean { return this.phase === 'done'; }
  get over(): boolean { return this.phase === 'done' && this.time >= this.endsAt; }
  get secondsLeft(): number { return clamp(GO + this.seconds - (this.finishedAt ?? this.time), 0, this.seconds); }
  get undressed(): boolean { return this.time >= this.dressedUntil; }
  /** Seconds since it got to its backpack, or since the pods left without it. */
  get sinceEnd(): number { return this.phase === 'done' ? this.time - (this.endsAt - (this.late ? LATE : VERDICT)) : 0; }

  get result(): RaceResult {
    const total = this.hoops.length, hoops = this.hoops.filter((h) => h.took === 'clean' || h.took === 'perfect').length, shot = this.dummies.filter((d) => d.how === 'shot').length, dummies = this.dummies.length;
    const seconds = this.finishedAt === null ? null : this.finishedAt - GO, spare = seconds === null ? 0 : this.seconds === Infinity ? UNTIMED : clamp((this.seconds - seconds) / (this.seconds * 0.32), 0, 1);
    const podium = seconds === null ? 0 : [1, 0.8, 0.58, 0.34, 0.12][this.place - 1];
    const score = clamp(0.38 * Math.max(0, (hoops / total - FREE) / (1 - FREE)) + 0.27 * podium + 0.17 * Math.min(1, shot / (dummies * 0.75)) + 0.18 * spare - 0.025 * this.bumps, 0, 1);
    return { dog: this.dog, diver: this.diver, place: this.place, hoops, total, shot, dummies, bumps: this.bumps, dressed: this.dressed, seconds, late: this.late, good: !this.late && score >= 0.5, score };
  }

  /** Your thumb wants it here. */
  steer(x: number, y: number): void { const r = room(this.s); this.hand = { x: clamp(x, -r.x, r.x), y: clamp(y, r.low, r.high) }; }

  /** The best line at `s`. */
  lineAt(s: number): { x: number; y: number } {
    const { line } = this, i = line.findIndex((p) => p.s > s);
    if (i <= 0) return i ? line[line.length - 1] : line[0];
    const a = line[i - 1], b = line[i], k = ease((s - a.s) / (b.s - a.s));
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }
  /** What a hazard covers right now. A crate swings, and people walk. */
  boxOf(h: Hazard): Box { const d = this.shift(h); return { x0: h.box.x0 + d, x1: h.box.x1 + d, y0: h.box.y0, y1: h.box.y1 }; }
  shift(h: Hazard): number { return h.swing * Math.sin((h.hitAt ?? this.time) * h.pace + h.phase); }
  /** How a fan's one long blade lies at that time, in radians. */
  bladeAt(h: Hazard, time: number): number { return time * h.pace + h.phase; }

  /** One fixed tick. Returns what happened in it. */
  step(): RaceEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const passed = (t: number) => was < t && this.time >= t;
    if (this.phase === 'grid') {
      if (LAMPS.some(passed)) this.events.push('race-lamp');
      if (passed(GO)) { this.phase = 'race'; this.speed = RACE[this.level].speed * 0.6; this.events.push('race-go'); }
    } else if (this.phase === 'race') this.fly(dt);
    else if (this.phase === 'dock') this.dock(dt);
    if (this.phase !== 'grid') this.follow(dt);
    if (this.phase === 'race') {
      this.rank();
      if (passed(GO + this.seconds - 3)) this.events.push('last-seconds');
      if (this.time >= GO + this.seconds) { this.late = true; this.phase = 'done'; this.endsAt = this.time + LATE; this.speed = 0; this.events.push('race-late'); }
    }
    if (passed(this.endsAt - 0.55)) this.events.push('dog-packed');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private fly(dt: number): void {
    const rules = RACE[this.level], dog = DOGS[this.dog], r = room(this.s), from = this.s;
    if (this.push.x || this.push.y) this.steer(this.push.x ? this.x + this.push.x * 1.5 : this.hand.x, this.push.y ? this.y + this.push.y * 1.3 : this.hand.y);
    this.hand = { x: clamp(this.hand.x, -r.x, r.x), y: clamp(this.hand.y, r.low, r.high) };
    this.rush = Math.max(0, this.rush - dt / RUSH.lasts);
    const want = rules.speed * dog.pace * (1 + RUSH.most * this.rush), stunned = this.time < this.bumpedAt + 0.35;
    this.speed += (want - this.speed) * Math.min(1, dt * (this.speed > want ? 1.2 : stunned ? 0.6 : 3.2));
    const heavy = this.undressed ? 1 : 0.6, pull = (at: number, to: number, v: number) => clamp((to - at) * PULL * heavy - v * DRAG * Math.sqrt(heavy), -GRIP * dog.grip, GRIP * dog.grip);
    this.vx += pull(this.x, this.hand.x, this.vx) * dt; this.vy += pull(this.y, this.hand.y, this.vy) * dt;
    this.x = clamp(this.x + this.vx * dt, -r.x, r.x); this.y = clamp(this.y + this.vy * dt, r.low, r.high);
    this.s += this.speed * dt;
    for (const h of this.hazards) this.meet(h);
    for (const h of this.hoops) if (h.took === null && this.s >= h.s) this.jump(h, from);
    this.hunt(dt);
    if (this.s >= FINISH) { this.phase = 'dock'; this.finishedAt = this.time; this.rank(); this.events.push('race-done'); this.mark = null; }
  }

  /** Through a hoop, or not. */
  private jump(h: Hoop, from: number): void {
    const k = clamp((h.s - from) / Math.max(1e-6, this.s - from), 0, 1) - 1, dt = SHARED.tickSeconds; // where it was on the way past
    const off = Math.hypot(this.x + this.vx * dt * k - h.x, this.y + this.vy * dt * k - h.y), wide = RACE[this.level].hoop;
    h.at = this.time;
    h.took = off < wide * 0.42 ? 'perfect' : off < wide ? 'clean' : 'missed';
    if (h.took === 'missed') { this.streak = 0; this.events.push('hoop-missed'); return; }
    this.streak++;
    this.rush = Math.min(1, this.rush + (h.took === 'perfect' ? RUSH.perfect : RUSH.clean));
    this.events.push(h.took === 'perfect' ? 'hoop-perfect' : 'hoop');
  }

  private meet(h: Hazard): void {
    const ahead = h.s - this.s;
    if (Math.abs(ahead) > h.deep + 0.45) return;
    if (h.kind === 'fan') {
      const a = this.bladeAt(h, this.time), dx = this.x, dy = this.y - BLADE.middle, off = dx * Math.sin(a) - dy * Math.cos(a), out = Math.abs(dx * Math.cos(a) + dy * Math.sin(a));
      if (h.hitAt !== null || out > BLADE.long + 0.2 || Math.abs(off) > BLADE.thick + BODY.y) return;
      const side = Math.sign(off) || 1;
      this.bump(h, side);
      this.vx = side * Math.sin(a) * 5; this.vy = -side * Math.cos(a) * 5; // swatted
      return;
    }
    const b = this.boxOf(h), in_ = this.x + BODY.x > b.x0 && this.x - BODY.x < b.x1 && this.y + BODY.y > b.y0 && this.y - BODY.y < b.y1;
    if (!in_) return;
    if (h.kind === 'laundry') {
      if (h.hitAt !== null) return;
      h.hitAt = this.time; this.dressedUntil = this.time + WEARS; this.dressed = true;
      this.events.push('laundry');
      return;
    }
    const loose = h.kind === 'crew' || h.kind === 'crate';
    if (h.hitAt === null) this.bump(h, Math.sign(this.x - (b.x0 + b.x1) / 2) || 1);
    if (loose) return; // it gives way
    // Solid: it slides along it to the opening, and cannot go on before it is clear.
    const outs: [number, number, number][] = [[b.x0 - BODY.x - this.x, 0, -1], [b.x1 + BODY.x - this.x, 0, 1], [0, b.y0 - BODY.y - this.y, -1], [0, b.y1 + BODY.y - this.y, 1]], r = room(this.s);
    const [dx, dy] = outs.filter(([ox, oy]) => Math.abs(this.x + ox) <= r.x + 0.02 && this.y + oy >= r.low - 0.02 && this.y + oy <= r.high + 0.02).sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]))[0] ?? [h.x - this.x, h.y - this.y];
    const far = Math.hypot(dx, dy), go = Math.min(far + 0.01, 7.5 * SHARED.tickSeconds);
    if (far > 1e-6) { this.x += (dx / far) * go; this.y += (dy / far) * go; this.vx = (dx / far) * 3; this.vy = (dy / far) * 3; }
    this.hand = { x: dx ? this.x + dx : this.hand.x, y: dy ? this.y + dy : this.hand.y };
    if (ahead > 0) this.s = Math.min(this.s, h.s - h.deep - 0.2); // nose against it
  }

  private bump(h: Hazard, side: number): void {
    h.hitAt = this.time; h.side = side;
    this.bumps++; this.bumpedAt = this.time; this.streak = 0;
    this.rush = 0; this.speed *= h.kind === 'crew' || h.kind === 'crate' ? 0.4 : 0.22;
    this.events.push(h.kind === 'crew' ? 'crew-duck' : 'dog-bump');
  }

  /** It takes aim and shoots all by itself. That is what it is for. */
  private hunt(dt: number): void {
    const { reach, wide, aims, chain } = DOGS[this.dog], up = this.dummies.filter((d) => d.flatAt === null);
    for (const d of up) if (Math.abs(d.s - this.s) < 0.5 && Math.abs(d.x - this.x) < 0.42 + BODY.x && this.y > d.y - 0.2 && this.y < d.y + 2.1) {
      d.flatAt = this.time; d.how = 'rammed'; // cardboard: it hardly matters
      this.speed *= 0.72; this.rush *= 0.5; this.bumpedAt = this.time - 0.2;
      this.events.push('bot-flat');
    }
    const near = (d: Dummy) => d.s - this.s, seen = up.filter((d) => d.flatAt === null && near(d) > 0.8 && near(d) < reach && Math.abs(d.x - this.x) < wide && Math.abs(d.y + 1.15 - this.y) < wide + 1.1).sort((a, b) => near(a) - near(b));
    if (!seen.length) { this.mark = null; this.aimed = 0; return; }
    if (this.mark !== seen[0]) { this.mark = seen[0]; this.aimed = 0; }
    this.aimed += dt;
    if (this.aimed < aims) return;
    const to = [this.mark];
    for (let i = 0; i < chain; i++) { const last = to[to.length - 1], next = up.find((d) => d.flatAt === null && !to.includes(d) && Math.abs(d.s - last.s) < 16); if (next) to.push(next); }
    for (const d of to) { d.flatAt = this.time; d.how = 'shot'; }
    this.shots.push({ at: this.time, to });
    this.rush = Math.min(1, this.rush + RUSH.bot);
    this.mark = null; this.aimed = 0;
    this.events.push('dog-fire');
  }

  /** The other four. They know the way, and now and then one of them hits something. */
  private follow(dt: number): void {
    const { speed } = RACE[this.level], t = this.time;
    for (const r of this.rivals) {
      if (r.doneAt !== null) { // down onto its own backpack
        const slot = this.slotOf(r.dog), k = Math.min(1, dt * 3.4);
        r.s += (DOCK - r.s) * Math.min(1, dt * 2.6); r.x += (slot - r.x) * k; r.y += (DOCKED - r.y) * Math.min(1, dt * (DOCK - r.s < 1 ? 3.2 : 0.6));
        r.speed = Math.max(0, r.speed - dt * 14);
        continue;
      }
      if (r.s >= r.slips) { r.slippedAt = t; r.slips = Infinity; r.speed *= 0.3; }
      const chase = this.phase === 'race' ? clamp(1 + (this.s - r.s) * 0.0035, 0.93, 1.07) : 1;
      const want = speed * DOGS[r.dog].pace * (r.skill + 0.05 * Math.sin(t * 0.9 + r.phase)) * chase;
      r.speed += (want - r.speed) * Math.min(1, dt * (t < r.slippedAt + 0.4 ? 0.8 : 2.4));
      r.s += r.speed * dt;
      const p = this.lineAt(r.s + 1.5), q = room(r.s), wob = t < r.slippedAt + 0.9 ? Math.sin((t - r.slippedAt) * 21) * 0.5 : 0;
      let x = p.x + r.off.x * 2 + 0.18 * Math.sin(t * 1.7 + r.phase) + wob, y = p.y + r.off.y + 0.12 * Math.sin(t * 2.3 + r.phase * 2);
      // They leave each other some room, and you too.
      for (const o of [this, ...this.rivals]) if (o !== r && Math.abs(o.s - r.s) < 1.5) { const dx = r.x - o.x, dy = r.y - o.y, far = Math.hypot(dx, dy) || 0.01; if (far < 1.1) { x += (dx / far || 1) * (1.1 - far) * 1.6; y += (dy / far) * (1.1 - far); } }
      const k = Math.min(1, dt * 4.5);
      r.x += (clamp(x, -q.x, q.x) - r.x) * k; r.y += (clamp(y, q.low, q.high) - r.y) * k;
      if (r.s >= FINISH) r.doneAt = t;
    }
  }

  /** Which of the five backpacks belongs to which dog, from side to side. Yours is in the middle. */
  slotOf(dog: DogId): number { const all = this.rivals.map((r) => r.dog); return dog === this.dog ? 0 : [-2.3, -1.15, 1.15, 2.3][all.indexOf(dog)]; }

  private rank(): void {
    const place = 1 + this.rivals.filter((r) => (r.doneAt ?? Infinity) <= (this.finishedAt ?? this.time) || r.s > this.s).length;
    if (this.time > GO + 2.2 && place !== this.place) this.events.push(place < this.place ? 'overtake' : 'overtaken');
    this.place = place;
  }

  /** Home, and down onto its backpack, all by itself. */
  private dock(dt: number): void {
    const since = this.time - this.finishedAt!;
    this.s += (DOCK - this.s) * Math.min(1, dt * 2.6); this.speed *= 1 - Math.min(1, dt * 2.4);
    this.x += (0 - this.x) * Math.min(1, dt * 4); this.y += ((since < DOCKS * 0.55 ? DOCKED + 0.75 : DOCKED) - this.y) * Math.min(1, dt * 5.5);
    this.vx = this.vy = 0; this.rush *= 0.96;
    if (since >= DOCKS) { this.s = DOCK; this.phase = 'done'; this.endsAt = this.time + VERDICT; this.events.push('dog-docked'); }
  }

  /** Hoops, things in the way and cardboard bots, one after the other along a line that can be flown. */
  private furnish(rng: Rng): void {
    const { apart, full, spare, way, bots } = RACE[this.level], { line } = this;
    line.push({ s: START, x: 0, y: 1.5 });
    const bags = new Map<DeckId, HazardKind[]>();
    let id = 0, blocked = true, free: Box | null = null; // the first thing is a hoop; `free` is where a drone can be on its way past the last wall
    for (let s = 27; s < FINISH - 7; s += apart * (0.92 + rng.next() * 0.16)) {
      const last = line[line.length - 1], r = room(s), deck = deckAt(s), it = this.next(rng, s, last, blocked || rng.next() > full ? null : bags, deck.id, free), { kind } = it;
      let { x, y } = it; free = null;
      blocked = kind !== null;
      if (kind === null) { line.push({ s, x, y }); this.hoops.push({ id: id++, s, x, y, took: null, at: 0 }); continue; }
      const gx = BODY.x + spare, gy = BODY.y + spare, box: Box = { x0: -deck.half, x1: deck.half, y0: deck.floor, y1: deck.ceil }, one = { id: id++, kind, deck: deck.id, s, x, y, deep: 0.16, swing: 0, pace: 0, phase: rng.next() * 6.28, hitAt: null, side: 1 };
      // Beside, over or under it there is `way` to steer in, and the best line goes well inside of that.
      const q = x > 0 || (x === 0 && rng.int(2)) ? 1 : -1, wide = Math.min(way, 2 * r.x * ROOMY), tall = Math.min(way, (r.high - r.low) * ROOMY), edge = Math.min(q * x - gx, r.x - wide - BODY.x);
      if (kind === 'panel' || kind === 'laundry' || kind === 'crate') { x = q * clamp(q * x, edge + BODY.x + wide / 2, r.x - wide / 2); free = { x0: q > 0 ? edge + BODY.x : -r.x, x1: q > 0 ? r.x : -edge - BODY.x, y0: r.low, y1: r.high }; }
      if (kind === 'panel') { if (q > 0) box.x1 = edge; else box.x0 = -edge; }
      else if (kind === 'shutter') { box.y0 = Math.max(y + gy, r.low + tall + BODY.y); y = clamp(y, r.low + tall / 2, box.y0 - BODY.y - tall / 2); free = { x0: -r.x, x1: r.x, y0: r.low, y1: box.y0 - BODY.y }; }
      else if (kind === 'stack') { box.y1 = Math.min(y - gy, r.high - tall - BODY.y); one.deep = 0.45; y = clamp(y, box.y1 + BODY.y + tall / 2, r.high - tall / 2); free = { x0: -r.x, x1: r.x, y0: box.y1 + BODY.y, y1: r.high }; }
      else if (kind === 'laundry') { box.x0 = q > 0 ? -deck.half + 0.3 : -edge; box.x1 = q > 0 ? edge : deck.half - 0.3; box.y0 = 1; box.y1 = 2.75; one.deep = 0.05; }
      else if (kind === 'crew') { const c = clamp(x + (rng.next() - 0.5), -r.x + 0.8, r.x - 0.8); Object.assign(box, { x0: c - 0.3, x1: c + 0.3, y1: deck.floor + 1.86 }); one.deep = 0.25; one.swing = Math.min(1.2, deck.half - 0.6 - Math.abs(c)); one.pace = (0.75 + rng.next() * 0.4) * (this.level === 'recruit' ? 0.7 : 1); }
      else if (kind === 'crate') { const w = 0.62, swing = 0.35 + rng.next() * 0.3, c = q * (edge - w - swing); Object.assign(box, { x0: c - w, x1: c + w, y0: y - 0.55, y1: y + 0.6 }); one.deep = 0.5; one.swing = swing; one.pace = 1.3 + rng.next() * 0.5; }
      else { one.pace = (rng.int(2) ? 1 : -1) * { recruit: 0.7, standard: 1, veteran: 1.3 }[this.level]; one.deep = 0.12; }
      line.push({ s, x, y }); this.hazards.push({ ...one, x, y, box });
    }
    line.push({ s: FINISH, x: 0, y: 1.7 });
    // Cardboard bots stand between two of those, a little off the line.
    const gaps = rng.shuffle(line.slice(2, -2).map((p, i) => ({ s: p.s + (line[i + 3].s - p.s) * 0.55 })).filter(({ s }) => { const d = deckAt(s).id; return d !== 'duct' && Math.abs(s - deckAt(s).from) > 5 && Math.abs(deckAt(s).to - s) > 4; })).slice(0, bots).sort((a, b) => a.s - b.s);
    gaps.forEach(({ s }, i) => {
      const p = this.lineAt(s), r = room(s), { floor } = deckAt(s), side = p.x > r.x * 0.35 ? -1 : p.x < -r.x * 0.35 ? 1 : rng.int(2) * 2 - 1, hangs = floor < -1;
      this.dummies.push({ id: i, s, x: clamp(p.x + side * (1.05 + rng.next() * 0.55), -r.x, r.x), y: hangs ? p.y - 1.15 + (rng.next() - 0.5) * 0.6 : floor, hangs, kind: (['trooper', 'trooper', 'berserker', 'devastator'] as const)[rng.int(4)], flatAt: null, how: null });
    });
  }

  /** Somewhere else than the last one, but not so far that a drone could not get there. */
  private next(rng: Rng, s: number, last: { s: number; x: number; y: number }, bags: Map<DeckId, HazardKind[]> | null, deck: DeckId, free: Box | null): { kind: HazardKind | null; x: number; y: number } {
    const r = room(s), inside = { x: r.x - 0.35, low: r.low + 0.3, high: r.high - 0.3 };
    let kind: HazardKind | null = null;
    if (bags && KINDS[deck].length && Math.abs(s - deckAt(s).from) > 3 && Math.abs(deckAt(s).to - s) > 2.5) {
      const bag = bags.get(deck) ?? [];
      if (!bag.length) bag.push(...KINDS[deck]);
      kind = bag.splice(rng.int(Math.min(2, bag.length)), 1)[0];
      bags.set(deck, bag);
    }
    const mid = (r.low + r.high) / 2, dx = (1.1 + rng.next() * 1.4) * (last.x > inside.x * 0.4 ? -1 : last.x < -inside.x * 0.4 ? 1 : rng.int(2) * 2 - 1), dy = (0.35 + rng.next() * 1) * (last.y > mid + 0.7 ? -1 : last.y < mid - 0.7 ? 1 : rng.int(2) * 2 - 1);
    let x = clamp(last.x + dx, -inside.x, inside.x), y = clamp(last.y + dy, inside.low, inside.high);
    if (kind === 'crew') y = Math.max(y, 2.55);
    if (kind === 'shutter') y = Math.min(y, mid - 0.1);
    if (kind === 'stack') y = Math.max(y, mid + 0.1);
    if (kind === 'panel' || kind === 'laundry') { const side = Math.sign(x) || 1; x = side * Math.max(Math.abs(x), Math.min(inside.x, 0.55)); }
    if (kind === 'fan') { x = 0; y = BLADE.middle; }
    // A wall hides the hoop behind it, so that one is right behind the way past the wall, on the far side of it, in plain sight and a short slide away.
    if (kind === null && free) { const side = free.x0 + free.x1, over = free.y0 + free.y1 - r.low - r.high, out = (d: number, w: number) => (Math.abs(w) < 0.05 ? d : Math.sign(w) * Math.abs(d)) * 0.5; x = clamp(last.x + out(dx, side), free.x0, free.x1); y = clamp(last.y + out(dy, over), free.y0, free.y1); }
    if (kind === null) { const f = fit(s, RACE[this.level].hoop + 0.36); x = clamp(clamp(x, -f.x, f.x), -inside.x, inside.x); y = clamp(clamp(y, f.low, f.high), inside.low, inside.high); } // where a drone can get to, and the whole ring, and not half of it in a wall
    return { kind, x, y };
  }
}

/** How high a drone sits on its backpack. */
export const DOCKED = 1.88;
