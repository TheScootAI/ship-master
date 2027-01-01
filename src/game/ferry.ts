import { FERRY, SHARED, type DifficultyId } from './config';
import { Rng } from './rng';

export type FerryEvent = 'ferry-open' | 'ferry-send' | 'ferry-crew' | 'gun-fires' | 'foe-down' | 'big-hit' | 'big-down' | 'round-bang' | 'ferry-wake' | 'ferry-aboard' | 'ferry-full' | 'ferry-late' | 'ferry-shut' | 'ferry-off' | 'ferry-leg' | 'ferry-ahead' | 'flak-lock' | 'flak-burst' | 'ferry-hit' | 'hover-on' | 'hover-kick' | 'trooper-jumps' | 'hover-lost' | 'hover-empty' | 'hover-late' | 'ferry-down' | 'ferry-ramp' | 'samples-in' | 'ramp-shuts' | 'ramp-again' | 'ferry-home' | 'gear-up' | 'gear-down' | 'ferry-told' | 'radio';

/** How far the Pelican can go from the middle, how low and how high, and half of it, in meters. */
export const VALLEY = { side: 21, low: 6, high: 28 }, HALF = { w: 4.7, h: 1.9 };
/** Meters a second, on the way. */
export const FAST = 32;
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
const SPEED = { x: 25, y: 16 }, QUICK = 8, CHASE = 4.5; // how fast it can go, how fast it changes its mind, and how closely it follows the sight
interface Spot { x: number; y: number; /** Meters in front of the Pelican. */ ahead: number }
/** The sight is a place on the screen and not in the valley: how far to the right and up from the middle, for one unit straight ahead. So only the thumb ever moves it. This is as far as it goes. */
export const SCREEN = { side: 0.4, low: 0, high: 0.4 };
/** The Pelican flies after it, lower and nearer to the middle, so that it never hides what you aim at. */
export const trail = (aim: { x: number; y: number }) => ({ x: aim.x * 35, y: 8 + aim.y * 42 });
const sightFor = (ship: { x: number; y: number }) => ({ x: clamp(ship.x / 35, -SCREEN.side, SCREEN.side), y: clamp((ship.y - 8) / 42, SCREEN.low, SCREEN.high) });
/** The camera in flight: where it is, what it looks at, and how far it leans over. The rules have it, because a round goes to what is under the sight. */
export interface View { x: number; y: number; z: number; tx: number; ty: number; tz: number; lean: number }
const SHAKEN = 1.7; // after a hit nothing else counts for a moment
/** At the end, in seconds after it has touched down: the ramp, the samples, the ramp again, and then the squad. */
export const RAMP = 0.7, SAMPLES = 2.5, SLAM = 3.1, AGAIN = 4.4, HOME = 6, TOLD = 6.4, OVER = 9.4;

/** A gunship of the bots, or an anti-air gun on the valley floor (`base`). One round from the autocannon is enough for either. */
export interface Foe {
  /** An anti-air gun: when it would go by. A gunship: when it is gone again by itself. */
  at: number; downAt: number; seed: number; base?: boolean;
  /** A dropship: big and slow, and it takes this many more rounds. How many it took at first, and when the last one hit. */
  left?: number; tough?: number; hurtAt?: number;
  /** A gun: where it stands. A gunship: the place it holds in front of the Pelican. */
  x: number; y: number;
  /** For a gunship: when it comes in, when it has had enough, how far ahead it stays, how its group moves, and its place in the group. */
  from: number; till: number; hold: number; way: Way; turn: number;
}
/** How a group flies: side by side, around each other, or from one side to the other. */
export type Way = 'row' | 'ring' | 'sweep';
/** A round of the autocannon: it always ends where the sight was when it was fired. With `foe`, that is what was under the sight, and the round stays on it. */
export interface Round { at: number; /** When it is there. */ hits: number; foe: Foe | null; to: Spot; /** Ground or rock, and not just air. */ solid: boolean }
/** The autocannon: meters a second, how far it reaches, and the seconds to load. Slow and heavy enough to see every round. */
export const CANNON = { speed: 170, reach: 165, loads: 0.4 };
/** Half of a gunship, side engines included, and what the sight adds all around, for each meter away. */
const SHIP = { w: 7.4, h: 3.8 }, BIG = { w: 21, h: 8 }, SLACK = 0.022;
/** The anti-air guns stand in the valley, this far from the middle at most: how wide and how high they are for the Pelican, how big for a round, and where their turret is. */
export const BASE = { side: 13, half: 5.5, top: 12.5, w: 7, h: 7, middle: 7, turret: 10.5 };
/** How long a gunship takes to come in, and to go. */
export const COMES = 1.4, GOES = 1.5;
/** A shell that goes off where the Pelican was when the gun took aim. */
export interface Flak { from: number; at: number; x: number; y: number; hit: boolean; /** Who shot it. */ by: Foe | null }
export interface Trooper { /** Works in the hangar and is no soldier at all. */ crew: boolean; /** When he was sent, and when he sits. */ sentAt: number; inAt: number; /** Has to be woken first. */ asleep: boolean; wokenAt: number }
export interface Jump { at: number; /** Where he lets go. */ x: number; y: number; stop: number; seat: number; /** Which of those in the hangar. */ who: number; crew: boolean }
/** How the valley winds: two waves on top of each other, each with its width in meters, how often it turns, and where it starts. */
export type Bends = readonly [number, number, number][];
export type Flavor = 'peaks' | 'flak' | 'canyon';
export interface FerryResult { diver: string; level: DifficultyId; total: number; /** Soldiers, not counting those who only work there. */ boarded: number; dropped: number; /** People of the crew who went along. */ crew: number; /** Gunships shot down, and how many there were. */ downed: number; foes: number; /** Still there when the divers got in. */ kept: number; dents: number; samples: number; seconds: number; score: number }

/**
 * Why a pick-up takes so long: no Pelican leaves General Brasch's hangar empty. Tap the troopers to get them on board, fly
 * them down past gunships and guns, hold still over two spots while they jump, and then there are four divers with samples.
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
  /** From side to side, up and down, and how fast. In flight the thumb moves `aim`, the sight, and over a circle `hand`, where the Pelican should be. */
  x = 0; y = 15; vx = 0; vy = 0;
  hand = { x: 0, y: 15 };
  aim = { x: 0, y: 0.16 };
  /** Where the Pelican is on its way to. */
  private goal = { x: 0, y: 15 };
  /** Keyboard, -1 to 1. */
  push = { x: 0, y: 0 };
  speed = 0; far = 0;
  foes: Foe[] = []; flak: Flak[] = []; jumps: Jump[] = [];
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
  private nextFlak = 0; private nextWave = 0; private wave: Foe[] = []; private bigOn = 0; private lastWay: Way | null = null; private bend = 0; private sway = 0; private kicks: number[] = [];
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
  get down(): number { return this.phase === 'land' ? this.q : -1; }
  get ended(): boolean { return this.down >= TOLD; }
  get over(): boolean { return this.down >= OVER; }
  get result(): FerryResult {
    const { dropped, inside, dents, downed, met: foes } = this, crew = this.troopers.filter((p) => p.crew && p.sentAt < Infinity).length, boarded = this.boarded - crew;
    return { diver: this.diver, level: this.level, total: TROOPERS, boarded, dropped, crew, downed, foes, kept: inside, dents, samples: this.samples, seconds: this.time, score: Math.max(0, Math.min(1, (0.1 * boarded + 0.3 * dropped) / TROOPERS + 0.2 * Math.max(0, 1 - dents / 14) + 0.4 * Math.min(1, downed / this.rules.kills))) };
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
  /** Where the thumb wants the Pelican to be, over a circle. */
  steer(x: number, y = this.hand.y): void { this.hand.x = clamp(x, -VALLEY.side, VALLEY.side); this.hand.y = clamp(y, VALLEY.low, VALLEY.high); }
  /** Where the thumb puts the sight, in flight. */
  point(x: number, y: number): void { this.aim.x = clamp(x, -SCREEN.side, SCREEN.side); this.aim.y = clamp(y, SCREEN.low, SCREEN.high); }

  /** One fixed tick. Returns what happened in it. */
  step(): FerryEvent[] {
    const dt = SHARED.tickSeconds, was = this.time, late = dt * (1 - this.pace); this.before = this.q;
    this.time += dt;
    if (late > 0) { this.since += late; this.nextFlak += late; for (const o of this.foes) if (o.base && o.at > was) o.at += late; }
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
    if (phase === 'fly') {
      this.nextWave = this.time + (leg ? FROM + CLIMB - 0.7 : 1); this.wave = []; this.nextFlak = this.time + this.dives + 0.3; this.bases();
      this.goal = { x: this.x, y: Math.max(this.y, leg ? 13 : 15) }; this.aim = sightFor(this.goal); if (!leg) this.y = this.goal.y; this.events.push('ferry-leg');
    }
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

  private fly(dt: number, passed: (at: number) => boolean): void {
    const { rules, time: t } = this, end = this.since + this.long;
    const gone = (at: number) => this.before < at && this.q >= at; // after a hit the leg itself takes longer
    if (gone(this.long - ARRIVES)) this.events.push('ferry-ahead');
    if (this.leg && gone(0.35)) this.events.push('gear-up'); if (gone(this.long - ARRIVES + 0.25)) this.events.push('gear-down');
    for (const at of [0.9, 5.9, 11.9]) if (gone(at)) this.events.push('radio');
    this.trouble(end - ARRIVES - 0.35);
    this.bend += (this.turning * Math.min(1, this.speed / FAST) - this.bend) * Math.min(1, dt * 5); this.sway += (-this.vx * 0.026 - this.bend * 0.42 - this.sway) * Math.min(1, dt * 8);
    // Steering, not faster than it can go. Over the spot it takes itself there.
    const own = this.arriving || (this.leg > 0 && this.q < LIFTS), k = own ? 2.6 : QUICK;
    if (this.arriving) this.goal = { x: this.goal.x * Math.exp(-dt * 3), y: this.goal.y + (HOVERS - this.goal.y) * (1 - Math.exp(-dt * 2.6)) };
    else {
      if (this.push.x || this.push.y) this.point(this.aim.x + this.push.x * 0.55 * dt, this.aim.y + this.push.y * 0.45 * dt);
      this.goal = trail(this.aim); if (this.q > this.low) this.goal.x -= this.turning * rules.swing * 0.3; // a turn carries it to the outside, but never the sight
    }
    this.glide(dt, k, own ? 6 : CHASE);
    for (const f of this.flak) {
      if (passed(f.from)) this.events.push('flak-lock');
      if (passed(f.at)) { this.events.push('flak-burst'); if (Math.hypot((f.x - this.x) * 0.8, (f.y - this.y) * 1.15) < rules.blast && !this.shaken) { f.hit = true; this.bump(Math.sign(this.x - f.x) || 1, 0.4); } }
    }
    this.shoot(passed);
    this.flak = this.flak.filter((f) => t < f.at + 1.6);
    if (t < end) return;
    this.flak = []; this.foes = []; this.rounds = []; this.asked = false;
    if (this.leg < STOPS && this.inside) this.enter('hover'); else if (this.leg < STOPS) this.enter('fly', this.leg + 1); else this.enter('land');
  }

  private glide(dt: number, k: number, pull = 6): void {
    for (const a of ['x', 'y'] as const) {
      const v = a === 'x' ? 'vx' : 'vy', most = SPEED[a], want = clamp((this.goal[a] - this[a]) * pull, -most, most);
      this[v] += (want - this[v]) * Math.min(1, dt * k);
      this[a] = a === 'x' ? clamp(this.x + this.vx * dt, -VALLEY.side, VALLEY.side) : clamp(this.y + this.vy * dt, 3, VALLEY.high);
    }
  }

  /** The shields take it. `hard` is how far it goes to the side: away from a gun it flew into, and hardly from a shell. */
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

  /** The camera, in meters from the Pelican's place in the valley. */
  get view(): View {
    const rise = this.phase === 'fly' && !this.leg ? 1 - soft((this.q - 0.3) / 2.1) : 0;
    return { x: this.x * 0.35 - this.bend * 2.6, y: this.y * 0.35 + 15 + rise * 7, z: 39, tx: this.x * 0.42 + this.aside(75) * 0.75, ty: this.y * 0.4 + 7.4 + rise * 8, tz: -34, lean: this.sway * 0.22 };
  }
  /** From the camera through the sight: where that is, this many meters in front of the Pelican. */
  private under(): (ahead: number) => { x: number; y: number } {
    const v = this.view, f = unit([v.tx - v.x, v.ty - v.y, v.tz - v.z]), r = unit([-f[2], 0, f[0]]), up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], c = Math.cos(v.lean), s = Math.sin(v.lean), a = this.aim.x * c - this.aim.y * s, b = this.aim.x * s + this.aim.y * c;
    const d = f.map((n, i) => n + a * r[i] + b * up[i]);
    return (ahead) => { const k = (-ahead - v.z) / d[2]; return { x: v.x + d[0] * k, y: v.y + d[1] * k }; };
  }
  /** Where one of them is, seen from the Pelican. A gun stays where it stands, and the valley bends. A gunship flies along and holds its place on the screen, more or less. */
  foeAt(f: Foe, t = this.time): Spot {
    if (f.base) { const ahead = (f.at - t) * FAST; return { x: f.x + this.aside(ahead), y: BASE.middle, ahead }; }
    const s = t - f.from, { lively } = this.rules, come = (1 - clamp(s / COMES, 0, 1)) ** 2.2, go = clamp((t - f.till) / GOES, 0, 1), side = Math.sign(f.x + 0.01), a = s * lively + f.turn;
    const [dx, dy] = f.tough ? [5 * Math.sin(s * 0.55 + f.seed), 1.6 * Math.sin(s * 0.9)] : f.way === 'ring' ? [11.5 * Math.cos(a * 0.9), 7 * Math.sin(a * 0.9)] : f.way === 'sweep' ? [17 * Math.sin(a * 0.8), 3 * Math.sin(a * 1.7)] : [3.4 * Math.sin(s * lively * 0.9 + f.seed), 2 * Math.sin(s * lively * 1.3 + f.seed * 2)];
    const ahead = f.hold + 170 * come - (f.hold + 70) * go * go, yaw = (this.aside(75) * 0.75 + this.bend * 2.6) / 73;
    return { x: f.x + dx + side * (34 * come + 20 * go * go) + yaw * (39 + ahead) - this.bend * 2.6, y: f.y + dy + 26 * come + 34 * go * go, ahead };
  }
  /** A group of gunships. They come down from ahead, stay for a while, and leave over your head. */
  private group(until: number): void {
    if (this.leg > this.bigOn && this.q > this.low && until - this.time > this.rules.tough * CANNON.loads + 4) { // once in the second valley and once in the third: a dropship, all alone
      const { rng, time: t, rules } = this, left = rules.tough; this.bigOn = this.leg; this.met++;
      this.wave = [{ at: until + GOES, downAt: Infinity, seed: rng.next() * 6, from: t, till: until, hold: 72, way: 'row', turn: 0, x: (rng.next() - 0.5) * 8, y: 33, left, tough: left }]; this.foes.push(...this.wave); return;
    }
    if (this.leg > this.bigOn) { until = Math.min(until, this.since + this.low + 0.3); if (until - this.time < COMES + 0.9) return; } // the sky is clear when it comes
    const { rng, rules, time: t } = this, many = Math.max(1, rules.ships + (this.leg ? 1 : 0) - rng.int(2)), ways = (['row', 'ring', 'sweep'] as const).filter((w) => w !== this.lastWay), way = this.lastWay = ways[rng.int(ways.length)];
    const x = (rng.next() - 0.5) * (way === 'row' ? 12 : 22), y = 25 + rng.next() * 7, slope = (rng.next() - 0.5) * 7, hold = 44 + rng.next() * 12;
    this.wave = Array.from({ length: many }, (_, i) => {
      const k = i - (many - 1) / 2, two = way === 'row' && many > 3, from = t + i * 0.22, till = Math.min(from + COMES + rules.stays, until);
      return { at: till + GOES, downAt: Infinity, seed: rng.next() * 6, from, till, hold, way, turn: way === 'ring' ? (i / many) * Math.PI * 2 : i * 1.15,
        x: x + (way !== 'row' ? 0 : two ? (i % 2 ? 9.5 : -9.5) : k * 17.5), y: y + (way === 'sweep' ? 2 + k * 8.5 : way !== 'row' ? 0 : two ? (i < 2 ? -5 : 5) : k * slope) };
    });
    this.met += many; this.foes.push(...this.wave);
  }
  /** Anti-air guns down in the valley, now on this side and now on that one, near enough to the middle to shoot at. */
  private bases(): void {
    const { rng, rules } = this, until = this.long - ARRIVES - 0.6, many = Math.max(1, Math.floor((until - this.low - 3) / rules.bases) + 1); let side = rng.next() < 0.5 ? -1 : 1;
    for (let i = 0; i < many; i++) { this.met++; this.foes.push({ at: this.since + this.low + 3 + i * rules.bases + rng.next() * 0.5, x: side * (5 + rng.next() * (BASE.side - 5)), y: BASE.turret, downAt: Infinity, seed: rng.next() * 6, base: true, from: 0, till: 0, hold: 0, way: 'row', turn: 0 }); side = -side; }
  }
  /** Who shoots right now: the nearest gun ahead that still stands, or else one of the gunships. Nobody, and it is quiet. */
  get gunner(): Foe | null {
    const t = this.time, up = this.foes.filter((f) => f.downAt === Infinity), gun = up.filter((f) => f.base && f.at > t + 0.9 && f.at < t + 6).sort((a, b) => a.at - b.at)[0];
    return gun ?? up.find((f) => !f.base && t > f.from + COMES && t < f.till - 0.3) ?? null;
  }
  /** A finger on the fire button, or off it. A short tap counts too, and a tap while it loads is the next round. */
  hold(on: boolean): void { this.trigger = on; if (on && this.armed) this.asked = true; }
  get armed(): boolean { return this.phase === 'fly' && !this.arriving && (!this.leg || this.q > 1.3); }
  /** What is under the sight right now. A round fired now hits it. */
  get aimed(): Foe | null {
    if (!this.armed) return null;
    const at = this.under(), low = this.height() < 6, t = this.time; let best: Foe | null = null, least = 1;
    for (const f of this.foes) {
      if (f.downAt < Infinity || t < f.from || (f.base && !low)) continue;
      const p = this.foeAt(f); if (p.ahead < 14 || p.ahead > CANNON.reach) continue;
      const size = f.base ? BASE : f.tough ? BIG : SHIP, { x, y } = at(p.ahead), more = SLACK * (p.ahead + 39), k = Math.max(Math.abs(x - p.x) / (size.w + more), Math.abs(y - p.y) / (size.h + more));
      if (k < least) { least = k; best = f; }
    }
    return best;
  }
  /** What the sight lies on when nobody is under it: the valley floor, a wall, or nothing as far as a round goes. */
  private lands(): { to: Spot; solid: boolean } {
    const at = this.under(), h = this.height();
    if (h < 3) for (let ahead = 16; ahead < CANNON.reach; ahead += 3) { const { x, y } = at(ahead), up = soft((Math.abs(x - this.aside(ahead)) - 23) / 55); if (y < 0.5 + up * up * 50 + up * 8) return { to: { x, y, ahead }, solid: true }; }
    return { to: { ...at(CANNON.reach), ahead: CANNON.reach }, solid: false };
  }
  private shoot(passed: (at: number) => boolean): void {
    const t = this.time;
    if (this.armed && (this.trigger || this.asked) && t >= this.firedAt + CANNON.loads) {
      const foe = this.aimed, { to, solid } = foe ? { to: this.foeAt(foe), solid: false } : this.lands(), far = Math.hypot(to.x - this.x, to.y - this.y, to.ahead);
      this.asked = false; this.firedAt = t; this.rounds.push({ at: t, hits: t + clamp(far / CANNON.speed, 0.14, 1), foe, to, solid }); this.events.push('gun-fires');
    }
    for (const r of this.rounds) if (passed(r.hits)) {
      if (r.foe?.left && r.foe.left > 1) { r.foe.left--; r.foe.hurtAt = t; this.events.push('big-hit'); }
      else if (r.foe && r.foe.downAt === Infinity) { if (r.foe.tough) { r.foe.left = 0; this.events.push('big-down'); } r.foe.downAt = t; this.downed++; this.events.push('foe-down'); } else if (r.solid) this.events.push('round-bang');
    }
    this.rounds = this.rounds.filter((r) => t < r.hits + 0.2);
    for (const f of this.foes) if (f.base && f.downAt === Infinity && passed(f.at) && !this.shaken && Math.abs(f.x - this.x) < HALF.w + BASE.half && this.y < BASE.top + HALF.h) { f.downAt = t; this.bump(Math.sign(this.x - f.x) || 1); }
    this.foes = this.foes.filter((f) => (f.base ? t < f.at + 1.5 : t < Math.min(f.at, f.downAt + 0.5)));
  }

  /** One group after the other: the next one comes as soon as the last one is shot down or gone. And somebody shoots at where the Pelican is, so staying put never works. */
  private trouble(until: number): void {
    const { rng, rules, time: t } = this;
    const left = this.wave.filter((f) => f.downAt === Infinity && t <= f.till).length; // the last one of a group does not keep the next group waiting
    if (this.wave.length && left <= (this.wave.length > 2 ? 1 : 0)) { this.wave = []; this.nextWave = Math.max(this.nextWave, t + rules.rest); }
    if (!this.wave.length && t >= this.nextWave && t < until - COMES - 0.9) this.group(until);
    if (t < this.nextFlak) return;
    const by = this.gunner;
    if (!by) this.nextFlak = t + 0.3; // it is quiet until somebody is near
    else if (t + rules.aim < until) {
      this.flak.push({ from: t + 0.001, at: t + rules.aim, x: this.x, y: this.y, hit: false, by });
      this.nextFlak = t + rules.flak * (by.base ? (this.flavors[this.leg] === 'flak' ? 1 : 1.3) : 1.6) * (0.8 + rng.next() * 0.5);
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
const unit = (v: number[]) => { const l = Math.hypot(...v); return v.map((n) => n / l); };
