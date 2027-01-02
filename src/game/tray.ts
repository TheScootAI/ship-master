import { SHARED, TRAY, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type TrayEvent = 'rocket-warn' | 'rocket-fire' | 'rocket-hit' | 'food-fire' | 'food-hit' | 'tray-out' | 'tray-up' | 'tray-pick' | 'tray-in' | 'tray-dry' | 'blasted' | 'locker-in' | 'locker-out' | 'milk-gone' | 'trays-done' | 'late-bot' | 'trays-late' | 'trays-told' | 'rockets-away';

export interface Spot { x: number; z: number }
export type Board = 'trooper' | 'berserker' | 'devastator';
/** A cardboard bot in front of it. */
export interface Target { id: number; kind: Board; /** Which way it is, in radians: 0 is toward you, and more is to the right. */ angle: number; upAt: number; downAt: number | null; /** What brought it down was lunch. */ lunch: boolean }
/** Somebody stood behind it. */
export interface Blast { at: number; from: Spot; /** Which of the lockers it ends in. */ locker: number; /** What was in the hands, if anything. */ tray: boolean; lunch: boolean }

export interface TrayResult {
  diver: string;
  down: number; total: number;
  trays: number;
  /** How often somebody flew into the lockers. */
  blasts: number;
  /** 0 to 1, for the pay. */
  score: number;
}

// One meter is one unit. The sentry stands at 0, +z is toward you, and the lockers are on the far wall.
export const OPENS = 1.5; // the camera has arrived
/** Rockets in a tray, as in the real one, and how many leave at once, how many times in a row, and how long after each other. */
export const TUBES = 16, PAIR = 2, VOLLEY = 4, APART = 0.16;
/** How long the blast behind it lasts, and how long it takes to kick the empty tray out and swing the spare one up. */
export const FIRES = VOLLEY * APART + 0.16, SWAPS = 1.05;
/** Where whoever loads it stands, from its middle; how near is near enough; and how long it takes, and until the tray is in. */
export const BACK = 1.12, NEAR = 0.5, LOADS = 0.46, IN = 0.3;
/** Where the lifts with full trays come up. */
export const LIFTS: Spot[] = [{ x: -2.08, z: -0.45 }, { x: 2.08, z: -0.45 }];
export const LIFTED = 0.9, GRAB = 0.68; // seconds until the next tray is up, and from how far away one takes it
/** The floor there is to run on, the lockers on the far wall, and where one comes out of them. */
export const ROOM = { x: 2.42, back: -4.15, front: 1.5 }, LOCKERS = { many: 7, wide: 0.74, z: -4.95 }, OUT = -4.12;
/** What the blast reaches: this far back, this wide to each side at the sentry, and that much wider with every meter. */
export const REACH = 3.9, HALF = 0.62, WIDENS = 0.28;
/** Seconds in the air, until the door opens again, and until one is out of it. */
export const FLIES = 0.5, SITS = 1.45, CLIMBS = 2;
const FAST = 4.7, LADEN = 3.5, QUICK = 30; // meters a second, without and with a tray, and how fast one gets going
const BODY = 0.24, AROUND = 0.84; // how wide one is, and the sentry
/** The glass of milk, from the middle. */
const MILK = 3.45;
/** The joke at the end: how long they are pleased, when the last bot comes up, and when it is shot at. Then the seconds until the sentry goes, until the words, and until it is over. */
export const PLEASED = 1.9, LATE = 1.0;
const LEAVES = 2.5, LEFT = 1.2, TOLD = 0.5, OVER = 3.4;
const LUNCH = 1; // after this many trays, somebody in the kitchen mixes up the lifts
const SPARE = 0.3; // the share of the time a good one has left

/** The middle of a locker. */
export const lockerAt = (i: number): number => (i - (LOCKERS.many - 1) / 2) * LOCKERS.wide;

/**
 * A Rocket Sentry has a full tray up and a spare one in its lap. It empties the one, kicks it out and swings up the other, all by itself.
 * Somebody has to put the next one in its lap, from behind, and that is where the blast goes. Same seed and same input, same run.
 */
export class TrayRun {
  readonly kind = 'tray';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'turn' | 'warn' | 'fire' | 'swap' | 'dry' | 'done' = 'turn';
  /** When the phase began. */
  since = 0;
  /** Where the sentry points, in radians: 0 is toward you, and more is to the right. */
  aim = 0;
  /** Rockets in the tray that is up, and whether those are rockets. */
  rockets = TUBES;
  upLunch = false;
  /** What is in its lap. */
  lap: 'rockets' | 'lunch' | null = null;
  /** When the spare one came in, and when the last empty one went out. */
  lapAt = -9; outAt = -9;
  /** When it began to swing the spare one up. */
  swapAt = -9;
  /** Trays that went in. */
  loaded = 0;
  targets: Target[] = [];
  /** Rockets that have left, in all. */
  fired = 0;
  /** Whoever does the work: where, how fast, and which way they look. */
  man: Spot & { vx: number; vz: number; face: number } = { x: LIFTS[0].x + 0.72, z: -0.75, vx: 0, vz: 0, face: 0 };
  /** What they carry, and since when. */
  holds: 'rockets' | 'lunch' | null = null;
  heldAt = -9;
  /** Since when they have been putting one in. */
  loadingAt: number | null = null;
  /** When the last tray was taken from each lift. */
  taken = LIFTS.map(() => -9);
  /** What is on each lift, or on its way up. */
  stock: ('rockets' | 'lunch')[] = LIFTS.map(() => 'rockets');
  private picked = 0;
  blasts: Blast[] = [];
  /** The one at the end, which nobody has to pay for. */
  encore: Blast | null = null;
  /** The glass of milk right behind the sentry, and when it went. */
  readonly milk: Spot; milkAt = Infinity;
  doneAt = Infinity;
  /** When they are all behind it and pleased, at the end. */
  pleasedAt = Infinity;
  late = false;
  /** Where the finger wants to go: a way, up to 1 long, or a place. */
  push: Spot = { x: 0, z: 0 };
  goal: Spot | null = null;
  private plan: { kind: Board; angle: number }[] = [];
  private turnedFrom = 0;
  private volley = 0;
  private dried = false;
  private events: TrayEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = TRAY[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    // Mostly the other side than the last time, so the way in moves. Never straight at you, or nobody could see who stands behind it.
    let side = rng.int(2) ? 1 : -1;
    const kinds: Board[] = ['trooper', 'devastator', 'trooper', 'berserker'];
    for (let i = 0; i < rules.bots; i++) { this.plan.push({ kind: kinds[rng.int(kinds.length)], angle: side * (0.24 + rng.next() * 0.33) }); if (i % 4 !== 2 || rng.next() < 0.5) side = -side; }
    this.man.x = Math.sign(this.plan[0].angle) * 1.36; // beside the first blast, and not in it
    this.milk = { x: -Math.sin(this.plan[0].angle) * MILK, z: -Math.cos(this.plan[0].angle) * MILK };
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.phase !== 'done'; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get total(): number { return this.plan.length; }
  get down(): number { return Math.min(this.total, this.targets.filter((t) => t.downAt !== null).length); }
  /** Right behind it. */
  get spot(): Spot { return { x: -Math.sin(this.aim) * BACK, z: -Math.cos(this.aim) * BACK }; }
  /** How many more trays it can use, with what is in it and in its lap. One more than it needs, or it would stop with an empty lap. */
  get needs(): number { return Math.max(0, Math.ceil((this.total * VOLLEY * PAIR - this.fired - this.rockets) / TUBES) + 1 - +!!this.lap); }
  ready(lift: number): boolean { return this.time >= this.taken[lift] + LIFTED; }
  /** The blast that somebody is in the middle of, if any. */
  get hit(): Blast | null { const b = this.encore ?? this.blasts.at(-1); return b && this.time < b.at + CLIMBS ? b : null; }
  /** Seconds until it fires: below 0 while it does, and infinite when nobody knows yet. */
  get fuse(): number { return this.phase === 'warn' ? this.since + this.rules.warn - this.time : this.phase === 'fire' ? -1 : Infinity; }
  /** Whether the blast gets here, if it goes off now. */
  behind(x: number, z: number): boolean { const s = Math.sin(this.aim), c = Math.cos(this.aim), d = -(x * s + z * c), side = Math.abs(x * c - z * s); return d > 0.2 && d < REACH && side < HALF + d * WIDENS; }
  /** Seconds since it went down its shaft. Below zero: not yet. */
  get leaving(): number { return this.time - this.leavesAt; }
  private get leavesAt(): number { return this.encore ? this.encore.at + LEAVES : this.late ? this.doneAt + LEFT : Infinity; }
  get ended(): boolean { return this.time >= this.leavesAt + TOLD; }
  get over(): boolean { return this.time >= this.leavesAt + OVER; }

  get result(): TrayResult {
    const { down, total } = this, used = (this.doneAt === Infinity ? this.time : this.doneAt) - OPENS, n = this.blasts.length;
    const spare = !this.timed ? UNTIMED : down === total ? Math.max(0, Math.min(1, (1 - used / this.seconds) / SPARE)) : 0;
    return { diver: this.diver, down, total, trays: this.loaded, blasts: n, score: 0.62 * (down / total) + 0.2 * (down / total) * Math.max(0, 1 - n / 4) + 0.18 * spare };
  }

  /** A finger that slides: this way, and up to 1 long. */
  steer(x: number, z: number): void { const far = Math.hypot(x, z), k = far > 1 ? 1 / far : 1; this.push = { x: x * k, z: z * k }; if (far > 0) this.goal = null; }
  /** A tap on the floor, a lift or the sentry. */
  go(x: number, z: number): void {
    if (!this.open) return;
    if (Math.hypot(x, z) < AROUND) { this.goal = { ...this.spot }; return; }
    for (const l of LIFTS) if (Math.hypot(x - l.x, z - l.z) < 0.6) { x = l.x - Math.sign(l.x) * 0.58; z = l.z; } // beside it, on the side with room
    this.goal = { x: Math.max(-ROOM.x, Math.min(ROOM.x, x)), z: Math.max(ROOM.back, Math.min(ROOM.front, z)) };
  }

  /** One fixed tick. Returns what happened in it. */
  step(): TrayEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this;
    if (this.phase === 'done') this.encoreStep();
    else {
      if (t >= OPENS - 0.6) this.sentry();
      if (this.timed && t >= OPENS + this.seconds && this.doneAt === Infinity) { this.late = true; this.finish(); this.events.push('trays-late'); }
    }
    this.move(dt);
    const passed = (at: number) => was < at && t >= at, b = this.encore ?? this.blasts.at(-1);
    if (b && passed(b.at + FLIES)) this.events.push('locker-in');
    if (b && b !== this.encore && passed(b.at + SITS)) this.events.push('locker-out');
    if (passed(this.leavesAt)) this.events.push('rockets-away');
    if (passed(this.leavesAt + TOLD)) this.events.push('trays-told');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private be(phase: TrayRun['phase']): void { this.phase = phase; this.since = this.time; }
  private finish(): void { this.doneAt = this.time; this.loadingAt = null; this.goal = null; this.push = { x: 0, z: 0 }; this.be('done'); }

  private sentry(): void {
    const { time: t, rules } = this, age = t - this.since;
    const cur = this.targets.at(-1);
    if (this.phase === 'turn') {
      if (!cur || cur.downAt !== null) { const n = this.targets.length, { kind, angle } = this.plan[n]; this.targets.push({ id: n, kind, angle, upAt: t, downAt: null, lunch: false }); this.turnedFrom = this.aim; return; }
      const k = Math.min(1, age / rules.turn); this.aim = this.turnedFrom + (cur.angle - this.turnedFrom) * k * k * (3 - 2 * k);
      if (age >= rules.turn + rules.clear && t >= OPENS) { this.be('warn'); this.events.push('rocket-warn'); }
    } else if (this.phase === 'warn') {
      if (age >= rules.warn) { this.be('fire'); this.volley = 0; }
    }
    if (this.phase === 'fire') {
      const now = t - this.since;
      while (this.volley < VOLLEY && now >= this.volley * APART) { this.volley++; this.rockets -= PAIR; this.fired += PAIR; this.events.push(this.upLunch ? 'food-fire' : 'rocket-fire'); }
      this.burn();
      if (this.milkAt === Infinity && now > 0.1) { this.milkAt = t; this.events.push('milk-gone'); }
      if (now < FIRES) return;
      cur!.downAt = t; cur!.lunch = this.upLunch; this.events.push(this.upLunch ? 'food-hit' : 'rocket-hit');
      if (this.targets.length === this.total) { this.finish(); this.events.push('trays-done'); return; }
      if (this.rockets > 0) { this.be('turn'); return; }
      this.outAt = t; this.events.push('tray-out'); this.dried = false; if (this.lap) this.swap(); else this.be('dry');
    } else if (this.phase === 'dry') {
      if (this.lap && t > this.lapAt + 0.2) this.swap();
      else if (!this.dried && age > 0.5) { this.dried = true; this.events.push('tray-dry'); }
    } else if (this.phase === 'swap' && age >= SWAPS) {
      this.swapped(); this.be('turn');
    }
  }

  private swap(): void { this.swapAt = this.time; this.be('swap'); }
  private swapped(): void { this.upLunch = this.lap === 'lunch'; this.lap = null; this.rockets = TUBES; this.events.push('tray-up'); }

  /** Whoever stands behind it now flies. */
  private burn(): void {
    const { man } = this;
    if (this.hit || !this.behind(man.x, man.z)) return;
    this.blasts.push(this.fling()); this.events.push('blasted');
  }
  private fling(): Blast {
    const { man } = this, s = Math.sin(this.aim), c = Math.cos(this.aim), far = (man.z - LOCKERS.z) / c; // along the blast, and a little away from its middle
    const x = man.x - s * far + (man.x * c - man.z * s) * 0.3, locker = Math.max(0, Math.min(LOCKERS.many - 1, Math.round(x / LOCKERS.wide + (LOCKERS.many - 1) / 2)));
    const b = { at: this.time, from: { x: man.x, z: man.z }, locker, tray: !!this.holds, lunch: this.holds === 'lunch' };
    this.holds = null; this.loadingAt = null; this.goal = null; man.vx = man.vz = 0;
    return b;
  }

  private move(dt: number): void {
    const { man, time: t, hit } = this;
    if (hit) { man.x = lockerAt(hit.locker); man.x = Math.max(-ROOM.x, Math.min(ROOM.x, man.x)); man.z = OUT; man.vx = man.vz = 0; man.face = 0; this.goal = null; return; }
    if (this.loadingAt !== null) {
      const age = t - this.loadingAt, { spot } = this;
      man.x += (spot.x - man.x) * Math.min(1, dt * 14); man.z += (spot.z - man.z) * Math.min(1, dt * 14); man.face = this.aim; man.vx = man.vz = 0;
      if (this.holds && age >= IN) { this.lap = this.holds; this.holds = null; this.lapAt = t; this.loaded++; this.events.push('tray-in'); }
      if (age < LOADS) return;
      this.loadingAt = null; this.goal = null;
    }
    let { x, z } = this.push;
    if (this.goal) { const gx = this.goal.x - man.x, gz = this.goal.z - man.z, far = Math.hypot(gx, gz); if (far < 0.08) this.goal = null; else {
      const k = Math.min(1, far * 3) / far, r = Math.hypot(man.x, man.z), along = -(man.x * gx + man.z * gz) / far, off = (man.x * gz - man.z * gx) / far; x = gx * k; z = gz * k;
      if (along > 0 && along < far && Math.abs(off) < AROUND + BODY && r < 1.5) { const s = off > 0 ? 1 : -1; x = (-man.z / r) * s; z = (man.x / r) * s; } // the sentry is in between: around it
    } }
    if (t < OPENS) x = z = 0;
    const top = this.holds ? LADEN : FAST, dx = x * top - man.vx, dz = z * top - man.vz, d = Math.hypot(dx, dz), k = d > QUICK * dt ? (QUICK * dt) / d : 1;
    man.vx += dx * k; man.vz += dz * k; man.x += man.vx * dt; man.z += man.vz * dt;
    if (Math.hypot(man.vx, man.vz) > 0.25) man.face = Math.atan2(man.vx, man.vz);
    // Around the sentry and the lifts, and not through the walls.
    const around = (cx: number, cz: number, r: number) => { const ox = man.x - cx, oz = man.z - cz, far = Math.hypot(ox, oz); if (far < r && far > 1e-6) { man.x = cx + (ox / far) * r; man.z = cz + (oz / far) * r; } };
    around(0, 0, AROUND + BODY * 0.5); for (const l of LIFTS) around(l.x, l.z, 0.5); if (t < this.milkAt) around(this.milk.x, this.milk.z, 0.4);
    man.x = Math.max(-ROOM.x, Math.min(ROOM.x, man.x)); man.z = Math.max(ROOM.back, Math.min(ROOM.front, man.z));
    if (!this.open) return;
    if (!this.holds) LIFTS.forEach((l, i) => { if (this.holds || !this.needs || !this.ready(i) || Math.hypot(man.x - l.x, man.z - l.z) > GRAB) return; this.holds = this.stock[i]; this.heldAt = t; this.taken[i] = t; this.stock[i] = ++this.picked === LUNCH ? 'lunch' : 'rockets'; this.goal = null; this.events.push('tray-pick'); });
    else if (!this.lap && this.phase !== 'swap' && this.phase !== 'fire' && Math.hypot(man.x - this.spot.x, man.z - this.spot.z) < NEAR) this.loadingAt = t;
  }

  /** They have done it, and where do they celebrate? Right behind it. And there is one more bot. */
  private encoreStep(): void {
    const { time: t, man } = this;
    if (this.late || this.encore) return;
    // It does not know that it is done, and reloads itself once more.
    if (this.outAt < this.doneAt && this.lap && t >= this.doneAt + 0.35) { this.outAt = this.swapAt = t; this.events.push('tray-out'); }
    if (this.lap && this.swapAt > this.doneAt && t >= this.swapAt + SWAPS) this.swapped();
    if (this.pleasedAt === Infinity) {
      if (this.hit || t < this.doneAt + 0.5) return;
      const to = { x: -Math.sin(this.aim) * (BACK + 0.35), z: -Math.cos(this.aim) * (BACK + 0.35) }, far = Math.hypot(to.x - man.x, to.z - man.z); this.holds = null;
      if (far < 0.06) { this.goal = null; man.vx = man.vz = 0; this.pleasedAt = t; } else this.goal = to;
      return;
    }
    man.face = 0; this.goal = null;
    const age = t - this.pleasedAt, last = this.targets.length > this.total ? this.targets[this.total] : null;
    if (!last) { if (age >= LATE) { this.targets.push({ id: this.total, kind: 'trooper', angle: this.aim, upAt: t, downAt: null, lunch: false }); this.events.push('late-bot'); } return; }
    if (age < PLEASED) return;
    this.encore = this.fling(); last.downAt = t + 0.3; this.fired += 2 * PAIR; this.rockets = Math.max(0, this.rockets - 2 * PAIR); this.events.push('rocket-fire', 'blasted');
  }
}
