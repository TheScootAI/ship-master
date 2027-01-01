import { FERRY, SHARED, type DifficultyId } from './config';
import { Rng } from './rng';

export type FerryEvent = 'ferry-open' | 'ferry-send' | 'ferry-crew' | 'gun-fires' | 'foe-down' | 'round-bang' | 'ferry-wake' | 'ferry-aboard' | 'ferry-full' | 'ferry-late' | 'ferry-shut' | 'ferry-off' | 'ferry-leg' | 'ferry-ahead' | 'flak-lock' | 'flak-burst' | 'rock-past' | 'ferry-hit' | 'hover-on' | 'hover-kick' | 'trooper-jumps' | 'hover-lost' | 'hover-empty' | 'hover-late' | 'ferry-down' | 'ferry-ramp' | 'samples-in' | 'ramp-shuts' | 'ramp-again' | 'ferry-home' | 'gear-up' | 'gear-down' | 'ferry-told' | 'radio';

/** How far the Pelican can go from the middle, how low and how high, and half of it, in meters. */
export const VALLEY = { side: 21, low: 6, high: 28 }, HALF = { w: 4.7, h: 1.9 };
/** Meters a second, on the way. */
export const FAST = 44;
/** Seats, and the people in the hangar: as many soldiers as seats, and the rest works there. */
export const TROOPERS = 12, CROWD = 20, STOPS = 2;
/** The hangar: when they listen, and when the clock starts. */
export const LISTENS = 0.7, CLOCK = 1.8;
/** From where they stand to their seat, and what happens once the last one sits. */
export const BOARDS = 1.25, SHUTS = 1.9, LEAVES = 1.7;
/** The last part of a leg flies by itself: it slows down over the spot. */
export const ARRIVES = 2.2;
/** How high it hangs while they jump, and how long one of them is in the air. */
export const HOVERS = 7.2, FALL = 1.05;
/** Between two stops it goes back up over the clouds: how high in meters, and the seconds it takes to climb, stay there, and come down. */
export const SKY = 190, CLIMB = 3.4, DIVE = 3.2;
const STAYS = [5.6, 2.9], FROM = 0.5; // in the sky before the first dive and before the others, and hanging there before a climb
const LIFTS = 1.1; // back up, before the thumb counts again
const SEEN = 3.6; // seconds a rock is in sight before it is there
const SPEED = { x: 25, y: 16 }, QUICK = 8, CHASE = 4.5; // how fast it can go, how fast it changes its mind, and how closely it follows the sight
/** The thumb moves the sight, and the Pelican flies after it: a little lower and nearer to the middle, so that the sight is always in front of it and never on it. */
const TRAIL = { x: 0.86, y: 0.72 };
export const trail = (sight: { x: number; y: number }) => ({ x: sight.x * TRAIL.x, y: VALLEY.low + (sight.y - VALLEY.low) * TRAIL.y });
/** Where the sight has to be for the Pelican to come here. */
export const lead = (ship: { x: number; y: number }) => ({ x: clamp(ship.x / TRAIL.x, -VALLEY.side, VALLEY.side), y: clamp(VALLEY.low + (ship.y - VALLEY.low) / TRAIL.y, VALLEY.low, VALLEY.high) });
const SHAKEN = 1.7; // after a hit nothing else counts for a moment
/** At the end, in seconds after it has touched down: the ramp, the samples, the ramp again, and then the squad. */
export const RAMP = 0.7, SAMPLES = 2.5, SLAM = 3.1, AGAIN = 4.4, HOME = 6, TOLD = 6.4, OVER = 9.4;

/** Stone in the way, all the way up. */
export interface Rock { at: number; x: number; half: number; shape: number; hit: boolean }
/** A gunship of the bots. One round from the autocannon is enough. */
export interface Foe { /** When it would go by. */ at: number; x: number; y: number; /** Over the valley, like the Pelican's. */ over: number; downAt: number; seed: number; /** An anti-air gun on the valley floor: it shoots back until it is hit. */ base?: boolean }
/** A round of the autocannon in the nose: where it left, where the sight was, how high over the valley, and when it is gone. */
export interface Round { at: number; x: number; y: number; to: { x: number; y: number }; over: number; goneAt: number }
/** Where a round is, this many meters ahead: from this far on it is exactly where the sight was. */
const MEETS = 45;
export const along = (r: Pick<Round, 'x' | 'y' | 'to'>, far: number) => { const k = 1 - (1 - clamp((far - 5) / (MEETS - 5), 0, 1)) ** 2; return { x: r.x + (r.to.x - r.x) * k, y: r.y + (r.to.y - r.y) * k }; };
/** The autocannon: meters a second away from the Pelican, where the muzzle is, how far it reaches, how far off the middle of a gunship still hits it (its engines end 7.2 meters out, and a round is thick), and the seconds to load. Slow and heavy, so aim ahead of time. */
export const CANNON = { speed: 125, nose: 5, reach: 150, x: 8.2, y: 4.8, loads: 0.4 };
/** The anti-air guns stand in the valley, this far from the middle at most: how wide and how high they are for the Pelican, and for a round, and where their turret is. */
export const BASE = { side: 13, half: 5.5, top: 12.5, x: 7.5, reach: 18, turret: 10.5 };
const ALONE = [1.9, 0.75]; // no rock this long before one of them or after it: it has to be in sight, and there has to be time to get away
/** A shell that goes off where the Pelican was when the gun took aim. */
export interface Flak { from: number; at: number; x: number; y: number; hit: boolean }
export interface Trooper { /** Works in the hangar and is no soldier at all. */ crew: boolean; /** When he was sent, and when he sits. */ sentAt: number; inAt: number; /** Has to be woken first. */ asleep: boolean; wokenAt: number }
export interface Jump { at: number; /** Where he lets go. */ x: number; y: number; stop: number; seat: number; /** Which of those in the hangar. */ who: number; crew: boolean }
/** How the valley winds: two waves on top of each other, each with its width in meters, how often it turns, and where it starts. */
export type Bends = readonly [number, number, number][];
export type Flavor = 'peaks' | 'flak' | 'canyon';
export interface FerryResult { diver: string; level: DifficultyId; total: number; /** Soldiers, not counting those who only work there. */ boarded: number; dropped: number; /** People of the crew who went along. */ crew: number; /** Gunships shot down, and how many there were. */ downed: number; foes: number; /** Still there when the divers got in. */ kept: number; dents: number; samples: number; seconds: number; score: number }

/**
 * Why a pick-up takes so long: no Pelican leaves General Brasch's hangar empty. Tap the troopers to get them on board, fly
 * them down past rocks and guns, hold still over two spots while they jump, and then there are four divers with samples.
 * Same seed and same input, same run.
 */
export class FerryRun {
  readonly kind = 'ferry';
  readonly rules;
  phase: 'board' | 'shut' | 'fly' | 'hover' | 'land' = 'board';
  time = 0;
  /** When this phase began, and which leg or stop it is, from 0. */
  since = 0; leg = 0;
  troopers: Trooper[];
  /** From side to side, up and down, and how fast. `hand` is what the thumb moves: the sight in flight, and over a circle the Pelican itself. */
  x = 0; y = 15; vx = 0; vy = 0;
  hand = { x: 0, y: 15 };
  /** Where the Pelican is on its way to. */
  private goal = { x: 0, y: 15 };
  /** Keyboard, -1 to 1. */
  push = { x: 0, y: 0 };
  speed = 0; far = 0;
  rocks: Rock[] = []; foes: Foe[] = []; flak: Flak[] = []; jumps: Jump[] = [];
  readonly bends: Bends;
  /** How the three legs are, in a different order every time. */
  readonly flavors: Flavor[];
  /** Gunships so far, and those shot down. */
  met = 0; downed = 0;
  /** The rounds in the air, when the last one left, and whether a finger is on the button. */
  rounds: Round[] = []; firedAt = -9; trigger = false; private asked = false;
  dents = 0; hitAt = -9; kickAt = -9;
  /** Seats that are taken. */
  inside = 0; boarded = 0;
  late = false;
  readonly samples: number;
  private before = 0;
  private wind = 0; private windAt = 0; private nextJump = 0; private quota = 0; private wasOver = false;
  private nextRock = 0; private nextFlak = 0; private nextFoe = 0; private kicks: number[] = [];
  private rng: Rng; private events: FerryEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    this.rules = FERRY[level];
    const rng = this.rng = new Rng(seed), all = rng.shuffle(Array.from({ length: CROWD }, (_, i) => i)), soldiers = all.slice(0, TROOPERS), sleepers = soldiers.slice(0, this.rules.asleep);
    this.troopers = Array.from({ length: CROWD }, (_, i) => ({ crew: !soldiers.includes(i), sentAt: Infinity, inAt: Infinity, asleep: sleepers.includes(i), wokenAt: -9 }));
    this.flavors = rng.shuffle<Flavor>(['peaks', 'flak', 'canyon']);
    this.samples = 3 + rng.int(8);
    this.bends = [[36 + rng.next() * 6, 0.0088, rng.next() * 6.28], [8, 0.0155, rng.next() * 6.28]];
  }

  get q(): number { return this.time - this.since; }
  get open(): boolean { return this.phase === 'board' && this.time >= LISTENS && !this.late; }
  /** How long a phase with a clock takes, and what is left of it. Infinity where nobody counts. */
  get limit(): number { return this.phase === 'board' ? this.rules.board : this.phase === 'hover' ? this.rules.hover : Infinity; }
  get secondsLeft(): number { return this.phase === 'board' ? Math.max(0, Math.min(this.limit, this.limit + CLOCK - this.time)) : this.phase === 'hover' ? Math.max(0, this.limit - this.q) : Infinity; }
  get sent(): number { return this.troopers.filter((p) => p.sentAt < Infinity).length; }
  get dropped(): number { return this.jumps.filter((j) => !j.crew).length; }
  /** Those who still have to go here. */
  get toGo(): number { return this.phase === 'hover' ? Math.max(0, this.inside - this.quota) : 0; }
  /** When it starts to come down, when it is down in the valley, and when the leg is over, in seconds from its start. */
  get dives(): number { return this.leg ? FROM + CLIMB + STAYS[1] : STAYS[0]; }
  get low(): number { return this.dives + DIVE; }
  get long(): number { return this.low + this.rules.low; }
  /** How high over the valley it is at a moment of this leg, on top of `y`. */
  height(q = this.q): number {
    if (this.phase !== 'fly') return 0;
    return SKY * (this.leg ? soft((q - FROM) / CLIMB) : 1) * (1 - soft((q - this.dives) / DIVE));
  }
  /** Up or down, in radians: what the nose does on the way between the sky and the valley. */
  get tilt(): number { return 0.62 * Math.atan2(this.height(this.q + 0.05) - this.height(this.q - 0.05), 0.1 * FAST); }
  get diving(): boolean { return this.phase === 'fly' && this.q >= this.dives && this.q < this.low; }
  /** How far the valley has gone to the side, this many meters ahead. Zero where it is, whatever comes. */
  aside(ahead: number): number { return this.bends.reduce((sum, [wide, k, p]) => { const a = k * this.far + p; return sum + wide * (Math.sin(a + k * ahead) - Math.sin(a) - k * ahead * Math.cos(a)); }, 0); }
  /** How sharp the turn is right now, about -1 to 1, to the right above zero. */
  get turning(): number { return this.bends.reduce((sum, [wide, k, p]) => sum - wide * k * k * Math.sin(k * this.far + p), 0) / 0.005; }
  /** The last seconds of a leg, when it slows down over the spot by itself. */
  get arriving(): boolean { return this.phase === 'fly' && this.q >= this.long - ARRIVES; }
  /** Meters to the next spot. */
  get toSpot(): number {
    if (this.phase === 'hover' || this.phase === 'land') return 0;
    const left = this.long - (this.phase === 'fly' ? this.q : 0);
    return left > ARRIVES ? FAST * (left - ARRIVES / 2) : (FAST * Math.max(0, left) ** 2) / (2 * ARRIVES);
  }
  /** Whether it hangs right over the spot. */
  get onSpot(): boolean { return this.phase === 'hover' && Math.abs(this.x) <= this.rules.spot; }
  /** The shields take every hit, but it throws the Pelican back: this is how much of its speed is left, 0 to 1. The land and all on it come that much later. */
  get pace(): number { return this.phase === 'fly' ? 0.6 + 0.4 * soft((this.time - this.hitAt - 0.1) / 0.8) : 1; }
  get shaken(): boolean { return this.time < this.hitAt + SHAKEN; }
  /** What it is about to run into, and in how many seconds. */
  get danger(): { rock: Rock; eta: number } | null { const rock = this.rocks.find((r) => r.at > this.time && this.touches(r)); return rock ? { rock, eta: rock.at - this.time } : null; }
  get down(): number { return this.phase === 'land' ? this.q : -1; }
  get ended(): boolean { return this.down >= TOLD; }
  get over(): boolean { return this.down >= OVER; }
  get result(): FerryResult {
    const { dropped, inside, dents, downed, met: foes } = this, crew = this.troopers.filter((p) => p.crew && p.sentAt < Infinity).length, boarded = this.boarded - crew;
    return { diver: this.diver, level: this.level, total: TROOPERS, boarded, dropped, crew, downed, foes, kept: inside, dents, samples: this.samples, seconds: this.time, score: Math.max(0, Math.min(1, (0.15 * boarded + 0.4 * dropped) / TROOPERS + 0.35 * Math.max(0, 1 - dents / 14) + 0.1 * Math.min(1, downed / Math.max(1, foes * 0.6)))) };
  }

  /** A tap on one of them. Somebody of the crew goes too when he is told to, and sits where a soldier should. Returns whether that did something. */
  send(i: number): boolean {
    const p = this.troopers[i];
    if (!this.open || !p || p.sentAt < Infinity || this.sent >= TROOPERS) return false;
    if (p.asleep) { p.asleep = false; p.wokenAt = this.time; this.events.push('ferry-wake'); return true; }
    if (this.time < p.wokenAt + 0.18) return false; // a thumb that rests on him does not count twice
    p.sentAt = this.time; p.inAt = this.time + BOARDS;
    this.events.push('ferry-send'); if (p.crew) this.events.push('ferry-crew');
    return true;
  }
  /** Where the thumb wants the sight to be. */
  steer(x: number, y: number): void { this.hand.x = clamp(x, -VALLEY.side, VALLEY.side); this.hand.y = clamp(y, VALLEY.low, VALLEY.high); }

  /** One fixed tick. Returns what happened in it. */
  step(): FerryEvent[] {
    const dt = SHARED.tickSeconds, was = this.time, late = dt * (1 - this.pace); this.before = this.q;
    this.time += dt;
    if (late > 0) { this.since += late; this.nextRock += late; this.nextFlak += late; this.nextFoe += late; for (const o of [...this.rocks, ...this.foes]) if (o.at > was) o.at += late; }
    const passed = (at: number) => was < at && this.time >= at, q = (at: number) => passed(this.since + at);
    if (this.phase === 'board') this.board(passed);
    else if (this.phase === 'shut') {
      if (q(SHUTS)) this.events.push('ferry-off'); if (q(SHUTS + 0.25)) this.events.push('gear-up');
      if (q(SHUTS + LEAVES)) this.enter('fly', 0);
    } else if (this.phase === 'fly') this.fly(dt, passed);
    else if (this.phase === 'hover') this.hover(dt, passed);
    else for (const [at, e] of [[RAMP, 'ferry-ramp'], [SAMPLES, 'samples-in'], [SLAM, 'ramp-shuts'], [AGAIN, 'ramp-again'], [HOME, 'ferry-home'], [TOLD, 'ferry-told']] as const) if (q(at)) this.events.push(e);
    const pace = this.phase !== 'fly' ? 0 : this.arriving ? FAST * Math.max(0, this.long - this.q) / ARRIVES : FAST * Math.min(1, 0.35 + this.q * (this.leg ? 0.55 : 9));
    this.speed = pace * this.pace; this.far += this.speed * dt;
    const out = this.events;
    this.events = [];
    return out;
  }

  private enter(phase: FerryRun['phase'], leg = this.leg): void {
    this.phase = phase; this.since = this.time; this.leg = leg;
    if (phase === 'fly') { this.nextRock = this.flavors[leg] === 'flak' ? Infinity : this.time + this.low + 1 + this.rng.next() * 4; this.nextFoe = this.time + this.low + 0.4; this.nextFlak = this.time + this.dives + 0.3; this.sky(); this.bases(); this.goal = { x: this.x, y: Math.max(this.y, leg ? 13 : 15) }; this.hand = lead(this.goal); if (!leg) this.y = this.goal.y; this.events.push('ferry-leg'); }
    if (phase === 'hover') { // half of them here, and the rest at the next one
      this.quota = leg === STOPS - 1 ? 0 : Math.floor(this.inside / 2);
      this.nextJump = this.time + 0.75; this.windAt = this.time + 0.5; this.wind = 0; this.wasOver = true;
      this.kicks = this.rules.kicks ? Array.from({ length: this.rules.kicks }, (_, i) => this.time + 1.5 + i * 2.1 + this.rng.next() * 0.9) : [];
      this.hand = { x: this.x, y: HOVERS };
      this.events.push('hover-on');
    }
    if (phase === 'land') this.events.push('ferry-down');
  }

  private board(passed: (at: number) => boolean): void {
    const { troopers, rules, time } = this;
    if (passed(LISTENS)) this.events.push('ferry-open');
    for (const [i, p] of troopers.entries()) if (passed(p.inAt)) { this.seats.push(i); this.inside++; this.boarded++; this.events.push('ferry-aboard'); }
    if (!this.late && passed(rules.board + CLOCK)) {
      this.late = true;
      if (this.sent < TROOPERS) this.events.push('ferry-late');
      let extra = 4 - this.sent; // the general sees to it that it is never empty
      for (const p of troopers) if (extra > 0 && !p.crew && p.sentAt === Infinity) { p.asleep = false; p.sentAt = time + 0.12 * extra--; p.inAt = p.sentAt + BOARDS; }
    }
    const going = troopers.filter((p) => p.sentAt < Infinity);
    if ((this.late || going.length === TROOPERS) && going.every((p) => time >= p.inAt)) { if (going.length === TROOPERS) this.events.push('ferry-full'); this.events.push('ferry-shut'); this.enter('shut'); }
  }

  private touches(r: Rock): boolean { return Math.abs(r.x - this.x) < r.half + HALF.w; }

  private fly(dt: number, passed: (at: number) => boolean): void {
    const { rules, time: t } = this, end = this.since + this.long;
    const gone = (at: number) => this.before < at && this.q >= at; // after a hit the leg itself takes longer
    if (gone(this.long - ARRIVES)) this.events.push('ferry-ahead');
    if (this.leg && gone(0.35)) this.events.push('gear-up'); if (gone(this.long - ARRIVES + 0.25)) this.events.push('gear-down');
    for (const at of [0.9, 5.9, 11.9]) if (gone(at)) this.events.push('radio');
    this.trouble(end - ARRIVES - 0.35);
    // Steering, not faster than it can go. Over the spot it takes itself there.
    const own = this.arriving || (this.leg > 0 && this.q < LIFTS), k = own ? 2.6 : QUICK;
    if (this.arriving) { const g = this.goal = { x: this.goal.x * Math.exp(-dt * 3), y: this.goal.y + (HOVERS - this.goal.y) * (1 - Math.exp(-dt * 2.6)) }; this.hand = lead(g); }
    else if (this.push.x || this.push.y) this.steer(this.hand.x + this.push.x * SPEED.x * 0.8 * dt, this.hand.y + this.push.y * SPEED.y * 0.8 * dt);
    if (!this.arriving) { this.goal = trail(this.hand); if (this.q > this.low) this.goal.x -= this.turning * rules.swing * 0.3; } // a turn carries it to the outside, but never the sight
    this.glide(dt, k, own ? 6 : CHASE);
    for (const r of this.rocks) if (passed(r.at)) { if (this.touches(r) && !this.shaken) { r.hit = true; this.bump(Math.sign(this.x - r.x) || 1); } else this.events.push('rock-past'); }
    for (const f of this.flak) {
      if (passed(f.from)) this.events.push('flak-lock');
      if (passed(f.at)) { this.events.push('flak-burst'); if (Math.hypot((f.x - this.x) * 0.8, (f.y - this.y) * 1.15) < rules.blast && !this.shaken) { f.hit = true; this.bump(Math.sign(this.x - f.x) || 1, 0.4); } }
    }
    this.shoot(dt, passed);
    this.rocks = this.rocks.filter((r) => t < r.at + 1.2); this.flak = this.flak.filter((f) => t < f.at + 1.6);
    if (t < end) return;
    this.rocks = []; this.flak = []; this.foes = []; this.rounds = []; this.asked = false;
    if (this.leg < STOPS && this.inside) this.enter('hover'); else if (this.leg < STOPS) this.enter('fly', this.leg + 1); else this.enter('land');
  }

  private glide(dt: number, k: number, pull = 6): void {
    for (const a of ['x', 'y'] as const) {
      const v = a === 'x' ? 'vx' : 'vy', most = SPEED[a], want = clamp((this.goal[a] - this[a]) * pull, -most, most);
      this[v] += (want - this[v]) * Math.min(1, dt * k);
      this[a] = a === 'x' ? clamp(this.x + this.vx * dt, -VALLEY.side, VALLEY.side) : clamp(this.y + this.vy * dt, 3, VALLEY.high);
    }
  }

  /** The shields take it. `hard` is how far it goes to the side: away from a rock, and hardly from a shell. */
  private bump(side: number, hard = 1): void {
    this.dents++; this.hitAt = this.time; this.vx += side * SPEED.x * 0.5 * hard; // the sight stays where the thumb has it
    this.events.push('ferry-hit');
  }
  private leave(): void {
    const who = this.seats[this.jumps.length], { crew } = this.troopers[who];
    this.inside--; this.jumps.push({ at: this.time, x: this.x, y: this.y, stop: this.leg, seat: this.jumps.length, who, crew });
  }
  /** Who sits where, in the order in which they came. They leave in the same order. */
  private seats: number[] = [];

  /** Where a gunship is: they never hang quite still. */
  foeAt(f: Foe, t = this.time): { x: number; y: number } { return f.base ? { x: f.x, y: f.y } : { x: f.x + 1.6 * Math.sin(t * 1.5 + f.seed), y: f.y + 0.9 * Math.sin(t * 2.1 + f.seed * 2) }; }
  private foe(at: number, x: number, y: number, over: number): void { this.met++; this.foes.push({ at, x: clamp(x, 2 - VALLEY.side, VALLEY.side - 2), y: clamp(y, VALLEY.low + 2, VALLEY.high - 2), over, downAt: Infinity, seed: this.rng.next() * 6 }); }
  /** Up over the clouds nobody shoots: two gunships, one after the other, before it goes down again. */
  private sky(): void {
    const { rng } = this; let side = rng.next() < 0.5 ? -1 : 1;
    for (const before of this.leg ? [1.45, 0.05] : [2, 0.05]) { this.foe(this.since + this.dives - before, side * (4 + rng.next() * 8), 11 + rng.next() * 11, SKY); side = -side; }
  }
  /** Anti-air guns down in the valley, now on this side and now on that one, near enough to the middle to shoot at. */
  private bases(): void {
    const { rng, rules } = this, until = this.long - ARRIVES - 0.6, many = Math.max(1, Math.floor((until - this.low - 2.6) / rules.bases) + 1); let side = rng.next() < 0.5 ? -1 : 1;
    for (let i = 0; i < many; i++) { this.met++; this.foes.push({ at: this.since + this.low + 2.6 + i * rules.bases + rng.next() * 0.5, x: side * (5 + rng.next() * (BASE.side - 5)), y: BASE.turret, over: 0, downAt: Infinity, seed: rng.next() * 6, base: true }); side = -side; }
  }
  /** The gun that shoots right now: the nearest one ahead that still stands. None, and it is quiet. */
  get gunner(): Foe | null { return this.foes.filter((f) => f.base && f.downAt === Infinity && f.at > this.time + 0.9).sort((a, b) => a.at - b.at)[0] ?? null; }
  /** A finger on the fire button, or off it. A short tap counts too, and a tap while it loads is the next round. */
  hold(on: boolean): void { this.trigger = on; if (on && this.armed) this.asked = true; }
  get armed(): boolean { return this.phase === 'fly' && !this.arriving; }
  /** The gunship that a round fired right now would hit. */
  get aimed(): Foe | null {
    const t = this.time, h = this.height();
    return this.foes.find((f) => { const far = (f.at - t) * FAST, hit = t + (far - CANNON.nose) / (CANNON.speed + FAST); if (f.downAt < Infinity || hit <= t || far >= CANNON.reach) return false; const p = along({ x: this.x, y: this.y, to: this.hand }, (hit - t) * CANNON.speed + CANNON.nose); return this.meets(f, p.x, p.y, h, hit); }) ?? null;
  }
  private meets(f: Foe, x: number, y: number, over: number, t: number): boolean { const p = this.foeAt(f, t); return f.base ? over < 6 && Math.abs(f.x - x) < BASE.x && y + over < BASE.reach : Math.abs(f.over - over) < 6 && Math.abs(p.x - x) < CANNON.x && Math.abs(p.y - y) < CANNON.y; }
  private shoot(dt: number, passed: (at: number) => boolean): void {
    const t = this.time, h = this.height();
    if (this.armed && (this.trigger || this.asked) && t >= this.firedAt + CANNON.loads) { this.asked = false; this.firedAt = t; this.rounds.push({ at: t, x: this.x, y: this.y, to: { ...this.hand }, over: h, goneAt: Infinity }); this.events.push('gun-fires'); }
    for (const r of this.rounds) {
      if (r.goneAt < t) continue;
      const far = CANNON.nose + CANNON.speed * (t - r.at), p = along(r, far), was = far - CANNON.speed * dt, crossed = (at: number) => { const d = (at - t) * FAST; return d <= far && d + FAST * dt > was; };
      const foe = this.foes.find((f) => f.downAt === Infinity && crossed(f.at) && this.meets(f, p.x, p.y, r.over, t));
      if (foe) { foe.downAt = t; r.goneAt = t; this.downed++; this.events.push('foe-down'); }
      else if (r.over < 3 && this.rocks.some((o) => crossed(o.at) && Math.abs(o.x - p.x) < o.half)) { r.goneAt = t; this.events.push('round-bang'); }
      else if (far > CANNON.reach) r.goneAt = t;
    }
    this.rounds = this.rounds.filter((r) => t < r.goneAt + 0.2);
    for (const f of this.foes) if (passed(f.at) && f.downAt === Infinity && Math.abs(f.over - h) < 3) { const p = this.foeAt(f); if (!this.shaken && (f.base ? Math.abs(p.x - this.x) < HALF.w + BASE.half && this.y < BASE.top + HALF.h : Math.abs(p.x - this.x) < HALF.w + 1.5 && Math.abs(p.y - this.y) < HALF.h + 1)) { f.downAt = t; this.bump(Math.sign(this.x - p.x) || 1); } }
    this.foes = this.foes.filter((f) => t < (f.base ? f.at : Math.min(f.at, f.downAt)) + 1.5);
  }

  /** Gunships keep coming, now and then two side by side. A rock is rare, none at all in the valley with the most guns, but it comes right at it, give or take, and the guns shoot at where it is. So staying put never works. */
  private trouble(until: number): void {
    const { rng, rules, time: t } = this, flavor = this.flavors[this.leg];
    const near = this.foes.find((f) => f.base && this.nextRock > f.at - ALONE[0] && this.nextRock < f.at + ALONE[1]); if (near) this.nextRock = near.at + ALONE[1];
    if (t + SEEN >= this.nextRock && this.nextRock < until) {
      const at = Math.max(this.nextRock, t + 0.9), shape = rng.int(1000), gap = rules.gap * (0.9 + rng.next() * 0.35);
      const half = rules.wide * (0.75 + rng.next() * 0.5), x = clamp(this.goal.x + (rng.next() - 0.5) * 7, -VALLEY.side + 3, VALLEY.side - 3), side = x > 0 ? -1 : 1;
      this.rocks.push({ at, x, half, shape, hit: false });
      const gate = rng.next() < rules.pairs * (flavor === 'canyon' ? 1 : 0), wide = half + rules.wide + 2 * HALF.w + 8.5;
      if (gate) this.rocks.push({ at: at + 0.05, x: x + side * wide, half: rules.wide, shape: shape + 1, hit: false });
      this.nextRock = at + gap;
    }
    if (t + SEEN >= this.nextFoe && this.nextFoe < until) {
      const at = Math.max(this.nextFoe, t + 1.6), side = this.hand.x > 6 ? -1 : this.hand.x < -6 ? 1 : rng.next() < 0.5 ? -1 : 1, rock = this.rocks.find((r) => Math.abs(r.at - at) < 0.7);
      if (rock) this.nextFoe = rock.at + 0.75; // past the rock there is room again
      else {
        const x = this.hand.x + side * (3 + rng.next() * 9), y = 11 + rng.next() * 12; this.foe(at, x, y, 0);
        if (rng.next() < 0.3) this.foe(at + 0.25, x + (x > 0 ? -1 : 1) * 16, y + (rng.next() - 0.5) * 6, 0);
        this.nextFoe = at + rules.foes * (0.8 + rng.next() * 0.4);
      }
    }
    if (t >= this.nextFlak && !this.gunner) this.nextFlak = t + 0.3; // shot down, it is quiet until the next one is near
    else if (t >= this.nextFlak && t + rules.aim < until) {
      const above = t < this.since + this.low, at = t + rules.aim;
      this.flak.push({ from: t + 0.001, at, x: this.x, y: this.y, hit: false });
      // On the way down there are two at once, so there is a right way and a wrong way out.
      if (this.diving && rules.pairs) this.flak.push({ from: t + 0.001, at: at + 0.12, x: this.x + (this.x > 3 ? 1 : this.x < -3 ? -1 : rng.next() < 0.5 ? 1 : -1) * rules.blast * 2, y: this.y, hit: false });
      this.nextFlak = t + rules.flak * (above ? 1.05 : flavor === 'flak' ? 1.1 : 2.6) * (0.8 + rng.next() * 0.5);
    }
  }

  private hover(dt: number, passed: (at: number) => boolean): void {
    const { rules, rng, time: t } = this;
    for (const at of [1.5, 4.6]) if (passed(this.since + at)) this.events.push('radio');
    // The wind takes it along, thumb and all.
    if (t >= this.windAt) { this.wind = (this.x > 0 === rng.next() < 0.7 ? -1 : 1) * rules.wind * (0.6 + rng.next() * 0.5); this.windAt = t + 1.1 + rng.next() * 0.9; }
    const gust = this.wind * Math.min(1, this.q);
    if (passed(this.kicks[0] ?? Infinity)) { this.kicks.shift(); this.kickAt = t; this.vx += (rng.next() < 0.5 ? -1 : 1) * 11; this.hand.x = clamp(this.hand.x + Math.sign(this.vx) * 2.4, -VALLEY.side, VALLEY.side); this.events.push('hover-kick'); }
    if (this.push.x) this.hand.x += this.push.x * 9 * dt;
    this.hand.x = clamp(this.hand.x + gust * dt, -11, 11); this.hand.y = HOVERS; this.goal = { ...this.hand };
    this.glide(dt, 9);
    if (this.onSpot !== this.wasOver) { this.wasOver = this.onSpot; if (!this.onSpot) this.events.push('hover-lost'); }
    if (this.onSpot && this.toGo && t >= this.nextJump) { this.nextJump = t + rules.jump; this.leave(); this.events.push('trooper-jumps'); }
    const last = this.jumps.at(-1)?.at ?? -9;
    if (!this.toGo && t >= last + 0.8) { this.events.push('hover-empty'); this.enter('fly', this.leg + 1); }
    else if (this.toGo && this.q >= Math.min(rules.hover, 30)) { this.events.push('hover-late'); this.enter('fly', this.leg + 1); }
  }
}
const soft = (k: number) => { const u = clamp(k, 0, 1); return u * u * (3 - 2 * u); };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
