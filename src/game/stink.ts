import { CANISTERS, SHARED, STINK, UNTIMED, type DifficultyId } from './config';
import type { Point } from './parts';
import { Rng } from './rng';

export type StinkEvent = 'sac-swells' | 'sac-blows' | 'gas-caught' | 'gas-missed' | 'shell-full' | 'ram-coming' | 'ram-bars' | 'hood-hit' | 'hood-safe' | 'hood-back' | 'room-fouls' | 'fans-on' | 'fans-off' | 'big-coming' | 'big-blows' | 'big-over' | 'cap-on' | 'cap-turn' | 'cap-shut' | 'last-seconds' | 'gas-away' | 'can-full' | 'can-next';

/** Where he lets it out, seen from the front of the cage: meters, x to the right and y up from the deck. */
export const SACS = {
  rump: { x: -1.42, y: 4.4 }, thigh: { x: -0.3, y: 4.1 }, belly: { x: 0.36, y: 3.94 }, back: { x: -0.62, y: 5.16 },
  ridge: { x: 0.06, y: 5.4 }, neck: { x: 0.94, y: 5.08 }, elbow: { x: 1.0, y: 4.22 }, mouth: { x: 1.78, y: 4.3 },
} satisfies Record<string, Point>;
export type SacId = keyof typeof SACS;

export interface Puff {
  id: number;
  sac: SacId;
  /** How much gas, next to an ordinary one. */
  size: number;
  swellsAt: number; blowsAt: number; endsAt: number;
  /** The share of it that went up the hose so far, and the share that did not. */
  caught: number; lost: number;
}
export interface Ram { warnsAt: number; hitsAt: number; /** Whether he hit the hood. Null until then. */ hit: boolean | null }

/** What gets filled: one big shell for the Orbital Gas Strike, or canisters for the Sterilizer, one after the other. */
export type StinkInto = 'shell' | 'canisters';
export interface StinkResult {
  diver: string;
  into: StinkInto;
  /** Canisters that are full, and how many there are. One shell counts as one. */
  packed: number; cans: number;
  /** How full the shell is, 0 to 1, how many seconds of cloud that makes, and how many a full one does. */
  fill: number; lasts: number; full: number;
  puffs: number;
  /** Times he hit the hood, and times the room had to be aired. */
  knocks: number; fouled: number;
  /** 0 to 1, for the pay. */
  score: number;
}

export const OPENS = 1.2; // the camera has arrived, and the hose is yours
/** How long the gas of a full shell stays on the ground, as in the real one. */
export const LASTS = 15;
/** How many canisters go with a Sterilizer, and how many seconds one of them sprays, as in the real one. */
export const CANS = 4, SPRAYS = 16;
/** What counts as a full canister at the end: a little always gets out while the lid goes on. */
export const PACKED = 0.9;
/** The cage floor. Below it the hood is safe from him. */
export const FLOOR = 2.95;
/** Where the hood can go, and where it hangs at the start. */
export const REACH = { x: 2.3, low: 2.25, high: 6 };
export const HANGS: Point = { x: 0.1, y: 3.05 };
/** The hood gets all of a puff from this close, and nothing from this far. */
export const SNUG = 0.36, MISSES = 0.9;
/** He turns about here when his rear goes up and down. */
export const PIVOT: Point = { x: 1.2, y: 3.7 };
const SAFE = 0.12; // how far under the floor the middle of the hood has to be
const DAZED = 1.35; // seconds the hood swings about after a hit
const RESTS_AFTER_RAM = 0.55;
const FOULS = 3.3, CLEARS = 0.055, FANS = 2.4; // missed gas until nobody can see a thing, how much of the haze goes a second by itself, and seconds the fans take
const BIG_COMES = 2.1; // seconds the big one takes to come up
const READY = 0.66; // on Recruit: how full the shell is before he does the big one
const LIDS = 0.55, TWIST = 0.09; // seconds until the lid is on the thread, and the least between two turns
const LEAVES = 1.0, OVER = 3.6; // seconds after the lid is shut until the shell goes, and until it is all over
const SEALS = 3.4; // seconds of the clock left for the lid
const BACKFIRE = 1.7; // what a hit on the bars shakes out of him

const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };

/**
 * Orbital Gas comes from somewhere: the stinky charger, in a cage on the lower deck. A sac swells and glows, then it
 * blows, and the hood of the hose has to be there. What it gets goes into the shell, what it does not get goes into the
 * room. Now and then he has had enough and rams the bars, and then the hood has to be under the cage floor. He ends
 * with the big one, and then the lid has to go on before it all gets out again. Same seed and same input, same run.
 *
 * For the Sterilizer it is the same, only that the gas goes into canisters. A full one takes no more, so what he lets
 * out then goes into the room, until a tap turns the next one under the hose.
 */
export class StinkRun {
  readonly kind = 'stink';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'catch' | 'big' | 'seal' | 'done' = 'catch';
  hood: Point = { ...HANGS };
  /** How full each of them is, 0 to 1, and which one is under the hose. */
  readonly cans: number[];
  can = 0;
  /** When the last one came, and when this one was full. */
  swappedAt = -9;
  brimAt: number | null = null;
  /** 0 to 1: how bad the air in the room is. */
  haze = 0;
  /** What goes up the hose now: 0 nothing, 1 an ordinary puff, all of it. */
  drawing = 0;
  puffs: Puff[] = [];
  rams: Ram[] = [];
  /** The last time he hit the hood. */
  hitAt = -9;
  fansAt = -9;
  knocks = 0;
  fouled = 0;
  /** When the lid came down, and turns it has had. */
  lidAt = Infinity;
  turned = 0;
  turnedAt = -9;
  /** The lid is shut. */
  doneAt = Infinity;
  /** The shell has been full, even if some of it got out again. */
  fullAt: number | null = null;
  /** Which way the arrow keys pull the hood, -1 to 1. */
  push: Point = { x: 0, y: 0 };
  private goal: Point = { ...HANGS };
  private nextAt = OPENS + 0.5;
  private last: SacId | null = null;
  private atLid = 0;
  private fouling = false;
  private fed = false; // up with it: the next thing he does is ram the bars
  private rng: Rng;
  private events: StinkEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly into: StinkInto = 'shell') {
    this.rules = (into === 'shell' ? STINK : CANISTERS)[level];
    this.cans = Array.from({ length: into === 'shell' ? 1 : CANS }, () => 0);
    this.seconds = this.rules.seconds;
    this.rng = new Rng(seed);
  }

  /** 0 to 1: how full all of it is together. */
  get fill(): number { return this.cans.reduce((a, b) => a + b, 0) / this.cans.length; }
  /** Seconds of gas in all of it, if it is full. */
  get lasts(): number { return this.into === 'shell' ? LASTS : CANS * SPRAYS; }
  /** This canister takes no more, and there is another one. */
  get brim(): boolean { return this.cans[this.can] >= 1 && this.can < this.cans.length - 1; }
  /** It can be swapped now. */
  get swappable(): boolean { return this.open && this.phase !== 'seal' && this.brim; }
  /** How much of a sac's gas goes up the hose, 0 to 1. */
  pull(sac: SacId): number { return this.brim ? 0 : this.near(sac); }
  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.phase !== 'done'; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  /** The hood swings about, and nobody can hold it. */
  get dazed(): boolean { return this.time < this.hitAt + DAZED; }
  get fans(): boolean { return this.time < this.fansAt + FANS; }
  /** You have the hood in your hand. */
  get free(): boolean { return this.open && this.phase !== 'seal' && !this.dazed && !this.fans; }
  /** He is about to ram the bars, or just did. */
  get ram(): Ram | null { const r = this.rams.at(-1); return r && this.time < r.hitsAt + 0.5 ? r : null; }
  get big(): Puff | null { return this.phase === 'big' ? this.puffs.at(-1)! : null; }
  /** Sacs that are swelling or blowing now. */
  get live(): Puff[] { return this.puffs.filter((p) => this.time < p.endsAt); }
  get lidOn(): boolean { return this.phase === 'seal' && this.time >= this.lidAt + LIDS; }
  /** Seconds since the shell went down its tube. Below zero: not yet. */
  get leaving(): number { return this.time - this.doneAt - LEAVES; }
  get ended(): boolean { return this.time >= this.doneAt + LEAVES + 0.35; } // when the shell is on its way, and there is something to say about it
  get over(): boolean { return this.time >= this.doneAt + OVER; }

  /** How he stands: how far his rear is up (radians) and how far he has shifted (meters). He is never quite still, and before the big one much less so. */
  sway(at = this.time): { up: number; x: number } {
    const b = this.phase === 'catch' ? null : this.puffs.at(-1)!, s = this.rules.swing;
    const idle = { up: 0.014 * Math.sin(at * 0.9), x: 0.07 * Math.sin(at * 0.53 + this.seed % 7) };
    if (!b) return idle;
    const k = smooth((at - b.swellsAt) / BIG_COMES) * (1 - smooth((at - b.endsAt) / 0.6)), swing = smooth((at - b.blowsAt) / 0.5) * (1 - smooth((at - b.endsAt) / 0.4)), since = Math.max(0, at - b.blowsAt);
    return { up: idle.up * (1 - k) + 0.11 * k + swing * s * 0.17 * Math.sin(since * 3.1), x: idle.x * (1 - k) + 0.22 * k + swing * s * 0.42 * Math.sin(since * 1.9 + 0.4) };
  }
  /** Where a sac is now. */
  place(sac: SacId, at = this.time): Point {
    const { up, x } = this.sway(at), dx = SACS[sac].x - PIVOT.x, dy = SACS[sac].y - PIVOT.y, c = Math.cos(up), s = Math.sin(up);
    return { x: PIVOT.x + x + dx * c + dy * s, y: PIVOT.y - dx * s + dy * c };
  }
  /** How well the hood is over a sac, 0 to 1. */
  near(sac: SacId): number {
    if (this.dazed || this.fans) return 0;
    const p = this.place(sac), d = Math.hypot(p.x - this.hood.x, p.y - this.hood.y);
    return 1 - smooth((d - SNUG) / (MISSES - SNUG));
  }

  get result(): StinkResult {
    return {
      diver: this.diver, into: this.into, packed: this.cans.filter((c) => c >= PACKED).length, cans: this.cans.length, fill: this.fill, lasts: Math.round(this.fill * this.lasts), full: this.lasts, puffs: this.puffs.length, knocks: this.knocks, fouled: this.fouled,
      score: this.fill * 0.7 + (Math.max(0, 1 - this.knocks / 2) * 0.1 + Math.max(0, 1 - this.fouled / 2) * 0.1 + (this.timed ? Math.max(0, 1 - (this.doneAt - this.lidAt - 1.4) / 2) : UNTIMED) * 0.1) * Math.min(1, this.fill * 2),
    };
  }

  /** Takes the hood along: how far the finger went, in meters. */
  drag(dx: number, dy: number): void { if (this.free) this.reach({ x: this.goal.x + dx, y: this.goal.y + dy }); }
  /** Sends the hood to a place. */
  moveTo(p: Point): void { if (this.free) this.reach(p); }
  private reach(p: Point): void { this.goal = { x: Math.max(-REACH.x, Math.min(REACH.x, p.x)), y: Math.max(REACH.low, Math.min(REACH.high, p.y)) }; }
  /** Turns the next canister under the hose. Only a full one goes. */
  swap(): void {
    if (!this.swappable) return;
    this.can++; this.swappedAt = this.time; this.brimAt = null; this.events.push('can-next');
  }
  /** One turn of the lid. */
  twist(): void {
    if (!this.lidOn || this.time < this.turnedAt + TWIST) return;
    this.turned++; this.turnedAt = this.time; this.events.push('cap-turn');
    if (this.turned >= this.rules.turns) this.shut();
  }

  /** One fixed tick. Returns what happened in it. */
  step(): StinkEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (this.push.x || this.push.y) this.drag(this.push.x * dt * 4.6, this.push.y * dt * 4.6);
    this.hang(dt);
    if (this.open) {
      if (this.phase === 'catch') { this.anger(passed); this.plan(); }
      this.blow(dt, passed);
      if (this.phase === 'seal') this.leak(dt, passed);
      if (this.timed && passed(OPENS + this.seconds)) this.shut(); // the crew slams it
    }
    this.air(dt, passed);
    if (passed(this.doneAt + LEAVES)) this.events.push('gas-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  /** The hood follows the hand. After a hit it swings about under the cage. */
  private hang(dt: number): void {
    const { hood, goal, time: t } = this;
    if (this.dazed) { const s = t - this.hitAt, k = Math.exp(-s * 1.6); this.goal = { x: Math.max(-REACH.x, Math.min(REACH.x, hood.x)), y: 2.7 }; hood.x += dt * 5.5 * k * Math.sin(s * 7 + (this.knocks % 2) * Math.PI); hood.y += (2.7 - hood.y) * (1 - Math.exp(-dt * 5)); return; }
    if (this.phase === 'seal' || this.phase === 'done' || this.fans) this.goal = { x: HANGS.x, y: 2.55 };
    const k = 1 - Math.exp(-dt * (this.free ? 26 : 5));
    hood.x += (goal.x - hood.x) * k; hood.y += (goal.y - hood.y) * k;
  }

  /** He has had enough of it. */
  private anger(passed: (at: number) => boolean): void {
    const { time: t, rules } = this, n = this.rams.length, r = this.rams.at(-1);
    if (r && passed(r.hitsAt)) {
      r.hit = this.hood.y > FLOOR - SAFE && !this.fans; this.events.push('ram-bars');
      if (r.hit) { this.hitAt = t; this.knocks++; this.events.push('hood-hit'); } else this.events.push('hood-safe');
      this.nextAt = t + (r.hit ? DAZED * 0.8 : RESTS_AFTER_RAM); this.last = null;
      this.puff('rump', BACKFIRE, this.nextAt, 0.7); // it shakes something loose
    }
    if (passed(this.hitAt + DAZED)) this.events.push('hood-back');
    if (n >= rules.rams.length || r && t < r.hitsAt || this.fans) return;
    const due = this.timed ? t >= OPENS + rules.rams[n] : this.puffs.length >= rules.rams[n];
    this.fed = due;
    if (!due || this.live.length) return; // he finishes what he is doing first
    this.fed = false;
    this.rams.push({ warnsAt: t, hitsAt: t + rules.warns, hit: null }); this.events.push('ram-coming');
  }

  private plan(): void {
    const { time: t, rules, rng } = this, bigAt = OPENS + this.seconds - SEALS - rules.bigBlows - BIG_COMES;
    if (this.timed ? t >= bigAt : this.fill >= READY && !this.live.length && this.rams.every((r) => t > r.hitsAt) && this.nextAt < t + 1) {
      for (const p of this.live) p.endsAt = Math.min(p.endsAt, t);
      this.phase = 'big'; this.events.push('big-coming');
      this.puffs.push({ id: this.puffs.length, sac: 'rump', size: rules.big, swellsAt: t, blowsAt: t + BIG_COMES, endsAt: t + BIG_COMES + rules.bigBlows, caught: 0, lost: 0 });
      return;
    }
    const ram = this.rams.at(-1);
    if (this.fed || (ram && t < ram.hitsAt) || t < this.nextAt || (this.timed && t + rules.swells + rules.blows * 0.6 > bigAt)) return;
    // Never the same one twice, and far enough away that the hood has to go.
    const from = this.last ? SACS[this.last] : HANGS, far = (Object.keys(SACS) as SacId[]).filter((s) => s !== this.last && Math.hypot(SACS[s].x - from.x, SACS[s].y - from.y) > 1.05);
    const sac = this.puffs.length ? far[rng.int(far.length)] : 'rump', p = this.puff(sac, 1, t);
    if (this.puffs.length > 3 && rng.next() < rules.pairs) { // two close together: hold the hood between them
      const by = (Object.keys(SACS) as SacId[]).filter((s) => s !== sac && Math.hypot(SACS[s].x - SACS[sac].x, SACS[s].y - SACS[sac].y) < 1.1);
      if (by.length) this.puff(by[rng.int(by.length)], 0.8, t + 0.12);
    }
    this.nextAt = p.endsAt + rules.rests;
  }
  private puff(sac: SacId, size: number, at: number, swells = 1): Puff {
    const { rules } = this, blowsAt = at + rules.swells * swells, p = { id: this.puffs.length, sac, size, swellsAt: at, blowsAt, endsAt: blowsAt + rules.blows * (size > 1 ? 1.25 : 1), caught: 0, lost: 0 };
    this.puffs.push(p); this.last = sac; this.nextAt = p.endsAt + rules.rests;
    return p;
  }

  /** The gas comes out, and goes into the hood or into the room. */
  private blow(dt: number, passed: (at: number) => boolean): void {
    const { time: t } = this;
    let draws = 0;
    for (const p of this.puffs) {
      const big = p.size === this.rules.big && this.phase !== 'catch';
      if (passed(p.swellsAt) && !big) this.events.push('sac-swells');
      if (passed(p.blowsAt)) this.events.push(big ? 'big-blows' : 'sac-blows');
      if (t >= p.blowsAt && t < p.endsAt) {
        const share = dt / (p.endsAt - p.blowsAt), got = this.pull(p.sac);
        p.caught += share * got; p.lost += share * (1 - got);
        this.cans[this.can] = Math.min(1, this.cans[this.can] + (share * got * p.size * this.cans.length) / this.rules.takes);
        this.haze = Math.min(1, this.haze + (share * (1 - got) * p.size) / FOULS);
        draws += got * p.size;
      }
      if (passed(p.endsAt)) this.events.push(big ? 'big-over' : p.caught > 0.5 ? 'gas-caught' : 'gas-missed');
    }
    if (this.brim && this.brimAt === null) { this.brimAt = t; this.events.push('can-full'); }
    this.drawing += (draws - this.drawing) * (1 - Math.exp(-dt * 12));
    if (this.fill >= 1 && this.fullAt === null) { this.fullAt = t; this.events.push('shell-full'); }
    if (this.phase === 'big' && t >= this.puffs.at(-1)!.endsAt) { this.phase = 'seal'; this.lidAt = t; this.atLid = this.cans[this.can]; }
  }

  private leak(dt: number, passed: (at: number) => boolean): void {
    if (passed(this.lidAt + LIDS)) this.events.push('cap-on');
    if (this.time < this.lidAt + LIDS) return;
    // The more it is shut, the less gets out. With no clock it stops by itself in the end.
    this.cans[this.can] = Math.max(this.atLid * (this.timed ? 0.6 : 0.9), this.cans[this.can] - dt * this.rules.leaks * this.atLid * (1 - this.turned / this.rules.turns));
    if (this.timed && passed(OPENS + this.seconds - 2)) this.events.push('last-seconds');
  }
  private shut(): void { if (this.phase === 'done') return; this.phase = 'done'; this.doneAt = this.time; this.turned = this.rules.turns; this.events.push('cap-shut'); }

  /** The room gets worse until the crew cannot see any more, and then the fans go on. */
  private air(dt: number, passed: (at: number) => boolean): void {
    if (this.fans || this.phase === 'done') { this.haze = Math.max(0, this.haze - dt * (this.fans ? 1.15 / FANS : 0.5)); }
    else this.haze = Math.max(0, this.haze - dt * CLEARS * (this.haze < 1 ? 1 : 0));
    if (passed(this.fansAt + FANS)) this.events.push('fans-off');
    if (this.haze > 0.6 !== this.fouling && (this.haze > 0.6 || this.haze < 0.4)) { this.fouling = this.haze > 0.6; if (this.fouling) this.events.push('room-fouls'); }
    if (this.haze >= 1 && this.phase === 'catch' && !this.fans) { this.fansAt = this.time; this.fouled++; this.events.push('fans-on'); }
  }
}
