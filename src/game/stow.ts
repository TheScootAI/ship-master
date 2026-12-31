import { SHARED, STOW, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type StowEvent = 'stow-go' | 'stow-lay' | 'stow-layer' | 'stow-twist' | 'stow-flick' | 'stow-free' | 'stow-tight' | 'stow-full' | 'stow-cut' | 'stow-miscut' | 'stow-lid' | 'stow-next' | 'stow-last' | 'stow-late' | 'stow-told' | 'guns-away';

/** The machine guns that divers carry, by their stratagem. */
export type StowGun = 'machinegun' | 'stalwart' | 'heavygun';

/**
 * What goes with each gun, as in Helldivers 2: so many rounds in a can, folded into `layers` of `per` links each. The Stalwart's belt is
 * light and the heavy one is not: `speed` is how fast a hand can take it along, in half cans a second, and `turns` more flicks for a twist.
 */
export const GUNS: Record<StowGun, { rounds: number; layers: number; per: number; speed: number; turns: number }> = {
  machinegun: { rounds: 175, layers: 7, per: 14, speed: 6, turns: 0 },
  stalwart: { rounds: 250, layers: 8, per: 18, speed: 7, turns: 0 },
  heavygun: { rounds: 100, layers: 5, per: 10, speed: 4.2, turns: 1 },
};
/** One can on the gun, and two to go with it. */
export const CANS = 3;
export const OPENS = 1.7;
/** So many links beside the mark is still as good as on it. */
export const CLEAN = 2;
/** Up and down this far is one flick, in half cans. */
export const FLICK = 0.36;
/** From the cut to the lid, and to the next can. */
export const LID = 0.62, NEXT = 1.35;
const TIRED = 0.45, TUG = 1.2; // a finger may still be on its way sideways this long after a twist turns up, and pulling this far makes it worse
const LEAVES = 2.3, TOLD = 3, OVER = 5.6; // seconds after the last can
const SWIFT = 0.25; // whoever has this much of the time left is as quick as it gets

/** A cut: when, how many links over the can, and how many links too long (or, below 0, too short) that was. */
export interface Cut { at: number; up: number; off: number }
export interface Can {
  /** Which way its first layer goes: 1 to the right. */
  way: 1 | -1;
  /** After how many layers there is a twist in the belt. */
  twists: number[];
  /** How many links over the last layer the mark is. */
  mark: number;
  cut: Cut | null;
  /** How much of the belt for it is in there, 0 to 1. */
  share: number;
}

export interface StowResult {
  diver: string;
  gun: StowGun;
  /** Rounds in all the cans together, of so many. */
  loaded: number; total: number;
  /** Cans that were filled and cut. */
  cans: number;
  /** Cans with a belt that is too short, and with one that hangs out. */
  short: number; long: number;
  /** Twists that were pulled tight instead of flicked out. */
  tight: number;
  score: number;
}

/**
 * Belts for the machine guns come off the reel in one long strip, and somebody has to fold them into cans (Scott, 2026-12-31): back and forth, a layer
 * for every trip from wall to wall. Now and then the strip is twisted. Then nothing goes in until it is flicked up and down. When the can is
 * full, it is cut at the mark, and the next one comes. Same seed and same input, same run.
 */
export class StowRun {
  readonly kind = 'stow';
  readonly seconds: number;
  readonly rules;
  readonly belt;
  readonly cans: Can[];
  time = 0;
  /** Which can is under the belt. */
  can = 0;
  /** Layers that are in it, and how much of the next one, 0 to 1. */
  layer = 0; front = 0;
  /** Links that slid in on top while it waited for the cut. */
  crept = 0;
  /** Where the hand with the belt is: -1 is the left wall, 1 the right one. */
  x = -1;
  /** While there is a twist: how high the hand is, and how many flicks are left of how many. */
  y = 0; turns = 0; knot = 0;
  phase: 'fold' | 'twist' | 'cut' | 'shut' = 'fold';
  /** When this phase began. */
  since = 0;
  /** When the belt was flicked last, and when it was last pulled tighter. */
  flickAt = -9; tightAt = -9;
  /** Flicks so far. */
  flicks = 0; tight = 0;
  doneAt = Infinity;
  late = false;
  private aim = -1; private owed = 0;
  private going = 0; private high = 0; private low = 0; private tug = 0;
  private spent = 0; // the clock when the last can was cut
  private lays = 0;
  private events: StowEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly gun: StowGun = 'machinegun') {
    const rules = this.rules = STOW[level], belt = this.belt = GUNS[gun], rng = new Rng(seed);
    this.seconds = rules.seconds;
    let way: 1 | -1 = 1;
    this.cans = Array.from({ length: CANS }, (_, n) => {
      const many = rules.twists[n], from = n ? 0.7 : 1.5, span = (belt.layers - 0.4 - from) / many; // the first one leaves time to get the hang of it
      const can: Can = { way, twists: Array.from({ length: many }, (_, k) => from + span * (k + 0.15 + 0.6 * rng.next())), mark: 5 + rng.int(6), cut: null, share: 0 };
      if (belt.layers % 2) way = -way as 1 | -1; // the hand stays where the last one was full
      return can;
    });
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.doneAt === Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get now(): Can { return this.cans[this.can]; }
  /** Which way this layer goes. */
  get way(): number { return this.wayOf(this.layer); }
  private wayOf(layer: number): number { return this.now.way * (layer % 2 ? -1 : 1); }
  /** Links in the can under the belt. */
  get laid(): number { return (this.layer + this.front) * this.belt.per + this.crept; }
  /** How many twists have come by so far. */
  knots = 0;
  /** How many links over the hand the mark is. */
  get mark(): number { return this.belt.layers * this.belt.per + this.now.mark - this.laid; }
  /** How many links over the hand the next twist is, or Infinity. */
  get twist(): number { const p = this.now.twists[0]; return p === undefined ? Infinity : (p - this.layer - this.front) * this.belt.per; }
  /** Rounds in this can. */
  get inside(): number { return this.roundsIn(this.now); }
  private roundsIn(c: Can): number { return Math.round(this.belt.rounds * (c === this.now && !c.cut ? Math.min(1, this.laid / (this.belt.layers * this.belt.per + c.mark)) : Math.min(1, c.share))); }
  get loaded(): number { return this.cans.reduce((sum, c, n) => sum + (n > this.can ? 0 : this.roundsIn(c)), 0); }
  get total(): number { return this.belt.rounds * CANS; }
  get filled(): number { return this.cans.filter((c) => c.cut).length; }
  /** Seconds since the last can. */
  get called(): number { return this.time - this.doneAt; }
  get leaving(): number { return this.called - LEAVES; }
  get ended(): boolean { return this.called >= TOLD; }
  get over(): boolean { return this.called >= OVER; }

  get result(): StowResult {
    const { cans, tight, filled, loaded, total } = this, off = cans.map((c) => c.cut?.off ?? 0), short = off.filter((n) => n < 0).length, long = off.filter((n) => n > 0).length;
    const done = (loaded / total) ** 1.4, quick = this.timed ? Math.min(1, filled ? (1 - this.spent / this.seconds) / SWIFT : 0) : UNTIMED;
    const neat = Math.max(0, 1 - off.reduce((sum, n) => sum + Math.min(0.34, Math.abs(n) * 0.09), 0) - tight * 0.12);
    return { diver: this.diver, gun: this.gun, loaded, total, cans: filled, short, long, tight, score: 0.62 * done + 0.2 * (filled / CANS) * neat + 0.18 * (filled / CANS) * quick };
  }

  /** The finger went this far, in half cans, `dy` up. From anywhere on the screen. */
  drag(dx: number, dy: number): void {
    if (!this.open) return;
    if (this.phase === 'twist') return this.shake(dx, dy);
    if (this.phase !== 'fold') return;
    this.aim = Math.max(-1, Math.min(1, this.aim + dx));
    // A quick hand turns around before the belt is there. It still gets all of its layer.
    if (this.owed < 2 && this.aim * this.wayOf(this.layer + this.owed) > 0.92) this.owed++;
  }

  private shake(dx: number, dy: number): void {
    const at = this.y = Math.max(-0.8, Math.min(0.8, this.y + dy));
    if (this.rules.tightens && Math.abs(dx) > 1.6 * Math.abs(dy) && this.time - this.since > TIRED) this.tug += Math.abs(dx);
    if (this.tug > TUG) {
      this.tug = 0; this.tight++; this.tightAt = this.time;
      if (this.turns < this.knot + 2) this.turns++;
      this.events.push('stow-tight');
    }
    if (this.going !== 1) { this.low = Math.min(this.low, at); if (at > this.low + FLICK) { this.going = 1; this.high = at; return this.flick(); } }
    if (this.going !== -1) { this.high = Math.max(this.high, at); if (at < this.high - FLICK) { this.going = -1; this.low = at; this.flick(); } }
  }
  /** Once up, or once down. */
  private flick(): void {
    this.turns--; this.flicks++; this.flickAt = this.time; this.tug = 0;
    if (this.turns > 0) { this.events.push('stow-flick'); return; }
    this.now.twists.shift(); this.y = 0; this.aim = this.way; this.owed = 1; // it springs loose, and takes the rest of this layer along: the finger is often at that side already
    this.enter('fold'); this.events.push('stow-free');
  }
  /** The same with a key. */
  press(up: boolean): void { if (this.open && this.phase === 'twist') { this.y = up ? 0.7 : -0.7; this.flick(); } }

  /** Cuts the belt, so many links over the hand. */
  snip(up: number): void {
    if (!this.open || this.phase !== 'cut' || up < 0) return;
    const { now } = this, far = Math.round(up - this.mark), off = Math.abs(far) <= CLEAN ? 0 : far, all = this.belt.layers * this.belt.per + now.mark;
    now.cut = { at: this.time, up, off }; now.share = (all + off) / all;
    this.spent = this.time - OPENS;
    this.enter('shut'); this.events.push(off ? 'stow-miscut' : 'stow-cut');
  }

  private enter(phase: StowRun['phase']): void { this.phase = phase; this.since = this.time; }

  /** One fixed tick. Returns what happened in it. */
  step(): StowEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (passed(OPENS)) this.events.push('stow-go');
    if (this.open) this.run(dt, passed);
    if (this.timed && this.doneAt === Infinity) {
      if (passed(OPENS + this.seconds - 5)) this.events.push('stow-last');
      if (t >= OPENS + this.seconds) { this.now.share ||= this.laid / (this.belt.layers * this.belt.per + this.now.mark); this.late = true; this.doneAt = t; this.events.push('stow-late'); }
    }
    if (this.late && passed(this.doneAt + LID)) this.events.push('stow-lid');
    if (passed(this.doneAt + LEAVES)) this.events.push('guns-away');
    if (passed(this.doneAt + TOLD)) this.events.push('stow-told');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private run(dt: number, passed: (at: number) => boolean): void {
    if (this.phase === 'fold') this.fold(dt);
    else if (this.phase === 'cut') this.crept += Math.min(this.rules.creep * dt, Math.max(0, this.mark - 2.5)); // the reel upstairs does not wait
    else if (this.phase === 'shut') {
      if (passed(this.since + LID)) this.events.push('stow-lid');
      if (!passed(this.since + NEXT)) return;
      if (this.can === CANS - 1) { this.doneAt = this.time; return; }
      this.can++; this.layer = this.front = this.crept = this.owed = this.lays = 0; this.x = this.aim = -this.now.way;
      this.enter('fold'); this.events.push('stow-next');
    }
  }

  private fold(dt: number): void {
    const { belt, now, way } = this, goal = this.owed ? way : this.aim, most = belt.speed * dt;
    let x = this.x + Math.max(-most, Math.min(most, (goal - this.x) * Math.min(1, dt * 26)));
    const knot = now.twists.length ? (now.twists[0] - this.layer) * 2 - 1 : Infinity; // where it is, on the way
    if (x * way >= knot) x = knot * way;
    x = Math.max(this.front * 2 - 1.12, x * way) * way; // what is in stays in
    this.x = Math.max(-1, Math.min(1, x));
    this.front = Math.max(this.front, (this.x * way + 1) / 2);
    const lays = Math.floor(this.laid / 2); if (lays > this.lays) { this.lays = lays; this.events.push('stow-lay'); }
    if (this.x * way >= knot - 1e-6) {
      this.turns = this.knot = this.rules.turns + belt.turns; this.going = this.high = this.low = this.tug = this.y = 0; this.owed = 0;
      this.enter('twist'); this.knots++; this.events.push('stow-twist'); return;
    }
    if (this.front < 0.985) return;
    this.x = way; this.front = 0; this.layer++; this.owed = Math.max(0, this.owed - 1);
    if (this.layer < belt.layers) { this.events.push('stow-layer'); return; }
    this.enter('cut'); this.events.push('stow-full');
  }
}
