import { CRANKED, SHARED, UNTIMED, ZERO, type DifficultyId } from './config';
import type { Point } from './parts';
import { Rng } from './rng';

export type PropKind = 'bulb' | 'mug' | 'extinguisher' | 'bell' | 'pipe' | 'duck';
/** What a bullet can end up in. `shield` is what the one who looks at the holes hides behind, `wall` the boards behind the target, and what is `gone` hits nothing that anybody can see. */
export type Struck = 'bull' | 'fluke' | 'plate' | 'shield' | 'wall' | 'gone' | PropKind;
export type ZeroEvent = 'amr-fire' | `amr-${Struck}` | 'amr-dry' | 'amr-reload' | 'scope-click' | 'scope-stop' | 'range-next' | 'zero-last' | 'zero-late' | 'rifle-away' | 'zero-told' | 'crank-tick' | 'crank-set';

/** Which rifle has the new scope: the Anti-Materiel Rifle, or the Apex, which has to be wound up before every shot. */
export type RifleKind = 'antimateriel' | 'apex';
/** How many rounds are in each, as in Helldivers 2. */
export const ROUNDS: Record<RifleKind, number> = { antimateriel: 7, apex: 5 };

/** Everything on the range is measured in clicks of the scope, from the middle of the bull: x to the right, y up. */
export interface Prop { kind: PropKind; x: number; y: number; /** Half its width and half its height. */ w: number; h: number }
export interface Station {
  /** How far away it is, in meters, and how many meters one click is there. */
  far: number; unit: number;
  /** The steel behind the paper: boxes that are close enough to its shape. */
  steel: readonly (readonly [x: number, y: number, w: number, h: number])[];
  shield: { x: number; y: number; w: number; h: number };
  props: readonly Prop[];
}
export const STATIONS: readonly Station[] = [
  { far: 50, unit: 0.07, steel: [[0, 0, 5.2, 5], [0, 7.6, 2.4, 3.4], [0, -12, 4.6, 7.5], [-6.6, -0.5, 2.6, 4], [6.6, -0.5, 2.6, 4]], shield: { x: 13.6, y: -10.5, w: 3.6, h: 8.5 }, props: [{ kind: 'bulb', x: -7.6, y: 6.2, w: 1.5, h: 1.9 }, { kind: 'mug', x: 8.4, y: -5, w: 1.6, h: 1.4 }] },
  { far: 100, unit: 0.1, steel: [[0, 0, 5.8, 5.4], [0, 6.6, 2.6, 2.6], [0, -11.5, 5.6, 7], [-8, 3.2, 3.4, 3], [8, 3.2, 3.4, 3]], shield: { x: 13.4, y: -11, w: 3, h: 7 }, props: [{ kind: 'bell', x: 6.8, y: 7.2, w: 2.1, h: 2 }, { kind: 'extinguisher', x: -8.6, y: -4.6, w: 1.5, h: 3.4 }] },
  { far: 200, unit: 0.16, steel: [[0, 0, 5, 6], [0, 7.4, 3, 2.4], [0, -8, 6.4, 5], [-8, 3.4, 3, 3], [8, 3.4, 3, 3]], shield: { x: 12.6, y: -8.6, w: 2.3, h: 4.8 }, props: [{ kind: 'pipe', x: 0, y: 9.6, w: 12.6, h: 0.9 }, { kind: 'duck', x: -7.6, y: -5.4, w: 1.9, h: 1.7 }] },
];
export const DISTANCES = STATIONS.length;
/** How far the glass reaches, and how far the cross and the rifle go. */
export const GLASS = 16, REACH = 12, AIMS = 15;
export const PAPER = 5;
/** The boards behind every target. */
export const BOARDS = { x: 0, y: -4.2, w: 12.8, h: 16 };
export const OPENS = 2.6; // a look at the rifle first
export const NEXT = 1.9, SWINGS = 0.95; // seconds from a good hit until the next one can be aimed at, and when the glass starts to go there
export const RELOADS = 1.7, COOLS = 0.75;
const LEAVES = 1.9, TOLD = 2.5, OVER = 5.2; // seconds after the last shot has been looked at
const STEADY = 0.35; // until the rifle lies still again
const BEST = 2; // rounds that each distance takes: one to see how far off it is, and one to show that it no longer is
const QUICK = 0.4;

/** For how many seconds a bright mark shows where a bullet went. Nothing else does, except what it broke. */
export const MARKS = 0.1;
export interface Shot { at: number; /** When it gets there. */ lands: number; landed: boolean; station: number; x: number; y: number; struck: Struck; /** Where the cross was. */ cross: Point; /** And how the wheels stood. */ set: Point }
export interface ZeroResult { rifle: RifleKind; diver: string; dialed: number; distances: number; shots: number; /** Lamps, mugs and so on. */ broken: number; score: number }

const inside = (p: Point, b: { x: number; y: number; w: number; h: number }) => Math.abs(p.x - b.x) <= b.w && Math.abs(p.y - b.y) <= b.h;
const within = (v: number, most: number) => Math.max(-most, Math.min(most, v));

/**
 * A new scope never points where the rifle does. Aim, fire, and see how far off the hole is. The rifle lies where it lay, so
 * the wheels only have to bring the cross onto that hole. Then aim again: 50, 100 and 200 meters. Same seed and same input, same run.
 */
export class ZeroRun {
  readonly kind = 'zero';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'aim' | 'next' | 'done' = 'aim';
  station = 0;
  /** What the middle of the glass is on, without the sway. */
  look: Point = { x: 0, y: 0 };
  /** How far the wheels have been turned, and where that has the cross in the glass: whole clicks. */
  wheel: Point = { x: 0, y: 0 };
  /** Where bullets go, seen from the middle of the glass. This is what they have to find out. */
  off: Point;
  shots: Shot[] = [];
  left: number;
  /** How far the crank has gone since the last shot, in turns, and where its handle is, in radians, clockwise from the top. */
  wound = 0; handle = 0; winding = false;
  /** When somebody last pulled the trigger of one that is not wound up: its handle flashes. Winding it ends that. */
  nagged = -9;
  broken: { station: number; kind: PropKind; at: number }[] = [];
  /** When each distance was done, when the last magazine ran out, and when it was over. */
  clearedAt: number[] = [];
  reloadAt = -9; doneAt = Infinity; lateAt = Infinity;
  /** Seconds of the clock that have gone. It stands still while the glass goes to the next target. */
  used = 0;
  /** Arrow keys that are held: they aim, or turn the wheels. */
  push: Point = { x: 0, y: 0 }; wheels = false;
  /** Where the cross was when this distance began. */
  private began: Point = { x: 0, y: 0 };
  private rest: Point | null = null; private free = 1; private home = false; private slid = 0;
  private nextAt = Infinity;
  private events: ZeroEvent[] = [];
  private rng: Rng; private phases: number[];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly rifle: RifleKind = 'antimateriel') {
    this.rules = ZERO[level]; this.rng = new Rng(seed); this.seconds = this.rules.seconds + (rifle === 'apex' ? CRANKED[level].seconds : 0); this.left = ROUNDS[rifle];
    this.phases = Array.from({ length: 4 }, () => this.rng.next() * Math.PI * 2);
    this.off = this.stray(); this.look = this.away();
  }

  /** Somewhere else than where the cross is now: not too near, and off in both directions, so both wheels are needed. */
  private stray(): Point {
    const [least, most] = this.rules.off, { cross } = this, r = this.rng;
    // Every other time, the first shot at the bull ends up in something that somebody will miss.
    const side = r.next() * 2 - 1, spots = this.place.props.map((p) => ({ x: Math.round(cross.x + (p.w > 5 ? 5 * side : p.x)), y: Math.round(cross.y + p.y) })).filter((p) => Math.hypot(p.x, p.y) <= REACH - 1);
    if (r.next() < 0.6 && spots.length) return spots[r.int(spots.length)];
    for (let i = 0; i < 200; i++) {
      const a = r.next() * Math.PI * 2, far = least + r.next() * (most - least), x = Math.round(cross.x + Math.cos(a) * far), y = Math.round(cross.y + Math.sin(a) * far), d = Math.hypot(x - cross.x, y - cross.y);
      if (Math.abs(x - cross.x) >= 2 && Math.abs(y - cross.y) >= 2 && d >= least - 0.5 && d <= most + 0.5 && Math.hypot(x, y) <= REACH - 2) return { x, y };
    }
    return { x: cross.x > 0 ? cross.x - 5 : cross.x + 5, y: cross.y > 0 ? cross.y - 4 : cross.y + 4 };
  }
  private away(): Point { const a = this.rng.next() * Math.PI * 2, { cross } = this; return { x: within(Math.cos(a) * 7 - cross.x, AIMS), y: within(Math.sin(a) * 5 - cross.y, AIMS) }; }

  get cross(): Point { return { x: Math.round(this.wheel.x), y: Math.round(this.wheel.y) }; }
  /** Nobody holds a rifle this heavy quite still. In its rest, after a shot, it does lie still. */
  get sway(): Point {
    const { time: t, phases: p } = this, k = this.free * this.rules.sway * (0.32 + 0.16 * this.station);
    return { x: k * (Math.sin(t * 1.25 + p[0]) + 0.4 * Math.sin(t * 2.7 + p[1])), y: k * (Math.sin(t * 1.02 + p[2]) + 0.4 * Math.sin(t * 2.3 + p[3])) };
  }
  /** What the middle of the glass is on, and what the cross is on. */
  get eye(): Point { const s = this.sway; return { x: this.look.x + s.x, y: this.look.y + s.y }; }
  get mark(): Point { const e = this.eye, c = this.cross; return { x: e.x + c.x, y: e.y + c.y }; }
  get place(): Station { return STATIONS[this.station]; }
  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, this.seconds - this.used) : Infinity; }
  get late(): boolean { return this.lateAt < Infinity; }
  get open(): boolean { return this.phase === 'aim' && this.time >= OPENS && !this.late; }
  get reloading(): boolean { return this.time < this.reloadAt + RELOADS; }
  get last(): Shot | undefined { return this.shots.at(-1); }
  /** The shot that says what to do. The target shows it only for a moment (`MARKS`): the last one, once it is there, as long as it is on this target. */
  get hole(): Shot | null { const s = this.last; return s && s.landed && s.station === this.station && this.phase === 'aim' ? s : null; }
  /** How many turns it takes, and whether that has been done. */
  get turns(): number { return this.rifle === 'apex' ? CRANKED[this.level].turns : 0; }
  get cocked(): boolean { return this.wound >= this.turns; }
  get ready(): boolean { return this.open && this.cocked && !this.reloading && this.left > 0 && this.time >= (this.last?.at ?? -9) + COOLS; }
  /** How far the cross still is from where bullets go. */
  get wrong(): number { const c = this.cross; return Math.hypot(this.off.x - c.x, this.off.y - c.y); }
  /** Somebody has turned the wheels at this distance. */
  get turned(): boolean { return this.cross.x !== this.began.x || this.cross.y !== this.began.y; }
  /** The rifle still lies the way it lay for the last shot. */
  get rests(): boolean { return !!this.rest && Math.hypot(this.look.x - this.rest.x, this.look.y - this.rest.y) < 0.3; }
  get dialed(): number { return this.clearedAt.length; }
  get called(): number { return this.time - this.doneAt; }
  get leaving(): number { return this.time - this.doneAt - LEAVES; }
  get ended(): boolean { return this.time >= this.doneAt + TOLD; }
  get over(): boolean { return this.time >= this.doneAt + OVER; }

  get result(): ZeroResult {
    const { dialed, diver, timed, rifle } = this, shots = this.shots.length, share = dialed / DISTANCES;
    const thrifty = Math.max(0, 1 - Math.max(0, shots - BEST * DISTANCES) / 8), spare = !timed ? UNTIMED : dialed === DISTANCES ? Math.min(1, this.secondsLeft / this.seconds / QUICK) : 0;
    return { rifle, diver, dialed, distances: DISTANCES, shots, broken: this.broken.filter((b) => b.kind !== 'bell' && b.kind !== 'duck').length, score: 0.55 * share + 0.25 * share * thrifty + 0.2 * spare };
  }

  /** Moves the rifle, in clicks. */
  aim(dx: number, dy: number): void {
    if (!this.open || this.time < (this.last?.at ?? -9) + STEADY) return;
    this.home = false; if (dx || dy) this.free = Math.max(this.free, 0.02); this.slid += Math.hypot(dx, dy);
    this.look = { x: within(this.look.x + dx, AIMS), y: within(this.look.y + dy, AIMS) };
  }
  /** Turns the wheels, in clicks: the cross goes that way in the glass. The rifle goes back to where it lay for the last shot, if somebody helps with that. */
  turn(dx: number, dy: number): void {
    if (!this.open) return;
    const { cross: was } = this, x = this.wheel.x + dx, y = this.wheel.y + dy;
    this.wheel = { x: within(x, REACH), y: within(y, REACH) };
    if (this.rest && this.rules.helped) this.home = true;
    const { cross: now } = this;
    if (now.x !== was.x || now.y !== was.y) this.events.push('scope-click'); else if (Math.abs(x) > REACH + 0.4 || Math.abs(y) > REACH + 0.4) this.events.push('scope-stop');
  }
  /** Lets go of a wheel: it falls into the nearest click. */
  settle(): void { this.wheel = this.cross; }

  /** Turns the crank, in radians. It only goes one way, and a wound one stays wound. */
  crank(by: number): void {
    if (!this.open || this.reloading || !this.left || this.cocked || by <= 0 || this.time < (this.last?.at ?? -9) + STEADY) return;
    const was = Math.floor(this.wound * 8); this.wound = Math.min(this.turns, this.wound + by / (Math.PI * 2)); this.handle += by;
    this.nagged = -9;
    if (this.cocked) this.events.push('crank-set'); else if (Math.floor(this.wound * 8) > was) this.events.push('crank-tick');
  }

  /** Says whether it went off. */
  fire(): boolean {
    if (!this.ready) { if (this.open && (this.reloading || !this.cocked)) this.events.push('amr-dry'); if (this.open && !this.reloading && this.left && !this.cocked) this.nagged = this.time; return false; }
    const { time: t, station, eye, off } = this, spot = { x: eye.x + off.x, y: eye.y + off.y }, cross = this.mark;
    this.look = eye; this.free = 0; this.slid = 0; this.home = false;
    this.rest = { ...eye };
    this.shots.push({ at: t, lands: t + 0.07 + STATIONS[station].far / 1000, landed: false, station, ...spot, struck: this.strikes(spot, cross), cross, set: this.cross });
    this.left--; this.wound = 0; this.events.push('amr-fire');
    return true;
  }
  private strikes(p: Point, cross: Point): Struck {
    const { steel, shield, props } = this.place, { bull } = this.rules;
    // It counts when the cross was on the red (half a click over its edge is fine), even if the wheels are a click or two out: nobody can see that. It is only luck when they aimed beside it, or never touched the wheels.
    if (Math.hypot(p.x, p.y) <= bull) return this.turned && Math.hypot(cross.x, cross.y) <= bull + 0.5 ? 'bull' : 'fluke';
    const prop = props.find((q) => !this.isBroken(q.kind) && inside(p, q));
    if (prop) return prop.kind;
    if (inside(p, shield)) return 'shield';
    return Math.hypot(p.x, p.y) <= PAPER || steel.some(([x, y, w, h]) => inside(p, { x, y, w, h })) ? 'plate' : inside(p, BOARDS) ? 'wall' : 'gone';
  }
  isBroken(kind: PropKind, station = this.station): boolean { return kind !== 'bell' && kind !== 'duck' && this.broken.some((b) => b.kind === kind && b.station === station); }

  /** One fixed tick. Returns what happened in it. */
  step(): ZeroEvent[] {
    const dt = SHARED.tickSeconds, was = this.time, t = (this.time += dt), passed = (at: number) => was < at && t >= at;
    if (this.push.x || this.push.y) { const k = dt * (this.wheels ? 7 : 11); if (this.wheels) this.turn(this.push.x * k, this.push.y * k); else this.aim(this.push.x * k, this.push.y * k); }
    if (this.winding) this.crank(dt * 8);
    if (this.open) this.used += dt;
    // It starts to sway again once somebody moves it.
    if (this.free > 0) this.free = Math.min(1, this.free + dt * 0.8);
    if (this.home && this.rest) { const k = Math.min(1, dt * 14); this.free = Math.max(0, this.free - dt * 6); this.look = { x: this.look.x + (this.rest.x - this.look.x) * k, y: this.look.y + (this.rest.y - this.look.y) * k }; if (this.free === 0 && this.rests) { this.look = { ...this.rest }; this.home = false; } }
    const s = this.last;
    if (s && !s.landed && t >= s.lands) this.land(s);
    if (passed(this.reloadAt + RELOADS)) this.left = ROUNDS[this.rifle];
    if (this.left === 0 && this.phase === 'aim' && !this.reloading && s && s.landed && t > s.lands + 0.5) { this.reloadAt = t; this.events.push('amr-reload'); }
    if (this.phase === 'next') {
      if (passed(this.nextAt + SWINGS)) {
        this.station++; this.rest = null; this.home = false; this.free = 1; this.began = this.cross; this.off = this.stray(); this.look = this.away(); this.left = ROUNDS[this.rifle]; this.reloadAt = -9; this.events.push('range-next');
      }
      if (t >= this.nextAt + NEXT) this.phase = 'aim';
    }
    if (this.timed && this.phase === 'aim' && !this.late) {
      const before = this.used - (this.open ? dt : 0), at = (v: number) => before < v && this.used >= v;
      if (at(this.seconds - 5)) this.events.push('zero-last');
      if (at(this.seconds) && (!s || s.landed)) this.runOut(); else if (this.used >= this.seconds && s?.landed) this.runOut(); // a bullet in the air still counts
    }
    if (passed(this.doneAt + LEAVES)) this.events.push('rifle-away');
    if (passed(this.doneAt + TOLD)) this.events.push('zero-told');
    const happened = this.events; this.events = [];
    return happened;
  }
  private runOut(): void { this.lateAt = this.time; this.phase = 'done'; this.doneAt = this.time + 0.9; this.events.push('zero-late'); }

  private land(s: Shot): void {
    s.landed = true; this.events.push(`amr-${s.struck}`);
    const { struck } = s;
    if (this.place.props.some((p) => p.kind === struck)) this.broken.push({ station: s.station, kind: struck as PropKind, at: this.time });
    if (struck === 'bull') {
      this.clearedAt.push(this.time); this.rest = null;
      if (this.station === DISTANCES - 1) { this.phase = 'done'; this.doneAt = this.time + 1.5; } else { this.phase = 'next'; this.nextAt = this.time; }
    } else if (this.rules.slip) { // nobody puts it back for them
      const a = this.rng.next() * Math.PI * 2, far = this.rules.slip * (0.6 + 0.4 * this.rng.next());
      this.look = { x: within(this.look.x + Math.cos(a) * far, AIMS), y: within(this.look.y + Math.sin(a) * far, AIMS) };
    }
  }
}
