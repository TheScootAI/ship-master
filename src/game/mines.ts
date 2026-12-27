import { MINE_PODS, SHARED, type DifficultyId, type MineKind } from './config';
import { packed } from './load';
import { Rng } from './rng';

export type MinesEvent = 'mine-away' | 'mine-in' | 'mine-dropped' | 'panel-full' | 'spin-back' | 'last-seconds' | 'mines-shut' | 'pod-away';

/** The real thing: six panels around a column. */
export const PANELS = 6;

export interface Hole {
  id: number;
  panel: number;
  /** 0 is the left one, seen from outside. */
  column: number;
  /** 0 is at the top. */
  row: number;
  /** When its mine left the belt. Below zero: it was in before you came. */
  sentAt: number | null;
  /** When the mine clicked in. */
  inAt: number | null;
}
/** A mine that hit the steel and not a hole. `at` is wherever the view says that was. */
export interface Dropped<At = unknown> { at: At; time: number }

export interface MinesResult {
  what: MineKind;
  diver: string;
  /** Mines in the pod, and holes for them. */
  placed: number; total: number;
  /** Mines that went somewhere else. */
  dropped: number;
  /** Null if the pod had to close by itself. */
  seconds: number | null;
  /** 0 to 1, for the pay: the holes you filled and the time left over, less a bit for every drop. */
  score: number;
}

const TURN = Math.PI * 2;
const OPENS = 1.1; // the camera has arrived and the panels are out
const FLIGHT = 0.17; // seconds from the belt to a hole
const JAM = 0.35; // and before the belt has another one, after a drop
const FOLDS = 0.42, SINKS = 0.75, LEAVES = 1.5; // the panels shut, the column goes down and the lid lands, and the pod is gone
const DROP_COST = 0.04, QUICK = 0.3; // what a mine on the floor takes off the score, and the share of the time a quick hand needs
const HURRY = 3.6; // how much faster it turns while there is nothing to fill in front of you
/** How far from the front a panel can still be reached, in radians. */
export const REACH = 1.12;
const wrap = (a: number) => a - TURN * Math.round(a / TURN);

/**
 * Loading a mine pod: it stands open on a turntable, and every hole in its
 * panels wants a mine before it closes. A full panel folds shut by itself.
 * Same seed and same input, same run.
 */
export class MinesRun {
  readonly kind = 'mines';
  readonly holes: Hole[] = [];
  readonly seconds: number;
  readonly dropped: Dropped[] = [];
  /** How far it has turned. */
  angle: number;
  /** Radians a second. */
  spin = 0;
  time = 0;
  /** When everything starts to close. */
  shutAt = Infinity;
  /** When each panel started to fold shut. */
  readonly folded: number[] = Array<number>(PANELS).fill(Infinity);
  /** Mines taken off the belt so far. */
  used = 0;
  /** How many the panel that got the last one has now. */
  fresh = 0;
  /** The hole the keyboard is on. */
  eye: Hole | null = null;
  private eyeRow = 1;
  private rows: number;
  private turning: number; // seconds for once around
  private way: 1 | -1;
  private backs: number[];
  private fickle = false; // about to turn back, as soon as there is something in front of you
  private busy = 0;
  private yours: number;
  private events: MinesEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false, readonly what: MineKind = 'mines') {
    const { columns, rows, rules: levels } = MINE_PODS[what], rules = levels[level], rng = new Rng(seed);
    this.rows = rows; this.turning = rules.turn;
    this.seconds = rules.seconds;
    this.angle = rng.next() * TURN;
    this.way = rng.int(2) ? 1 : -1;
    this.backs = Array.from({ length: rules.backs }, (_, i) => OPENS + rules.seconds * (0.25 + (0.5 * (i + 0.2 + 0.6 * rng.next())) / rules.backs));
    for (let panel = 0; panel < PANELS; panel++) {
      const empty = new Set(rng.shuffle(Array.from({ length: columns * rows }, (_, i) => i)).slice(0, rules.empty));
      for (let i = 0; i < columns * rows; i++) {
        const at = empty.has(i) ? null : -1;
        this.holes.push({ id: this.holes.length, panel, column: i % columns, row: Math.floor(i / columns), sentAt: at, inAt: at });
      }
    }
    this.yours = rules.empty * PANELS;
  }

  get open(): boolean { return this.time >= OPENS && this.time < this.shutAt; }
  get ended(): boolean { return this.time >= this.shutAt + FOLDS + SINKS; }
  get over(): boolean { return this.time >= this.shutAt + FOLDS + SINKS + LEAVES; }
  get secondsLeft(): number { return Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.shutAt))); }
  /** Seconds since the pod dropped out of the ship. Below zero: not yet. */
  get leaving(): number { return this.time - this.shutAt - FOLDS - SINKS - 0.35; }
  /** 0 up, 1 all the way down in the pod with the lid on. */
  get sunk(): number { return Math.max(0, Math.min(1, (this.time - this.shutAt - FOLDS) / SINKS)); }

  /** Where a panel is on its way around, in radians. 0 is right in front of you, and more is to the right. */
  faces(panel: number): number { return wrap(this.angle + (panel * TURN) / PANELS); }
  /** How far a panel stands out, 0 to 1. */
  out(panel: number): number {
    const start = Math.max(0, Math.min(1, (this.time - 0.45) / 0.55)), left = 1 - Math.max(0, Math.min(1, (this.time - Math.min(this.folded[panel], this.shutAt)) / FOLDS));
    return start * start * (3 - 2 * start) * left ** 0.6;
  }
  /** Seconds a mine has been on its way to this hole, as 0 to 1. */
  flown(h: Hole): number { return h.sentAt === null ? 0 : Math.min(1, (this.time - h.sentAt) / FLIGHT); }

  get result(): MinesResult {
    const placed = this.holes.filter((h) => h.sentAt !== null).length, { length: total } = this.holes;
    const seconds = placed < total ? null : this.shutAt - OPENS, yours = placed - (total - this.yours);
    return { what: this.what, diver: this.diver, placed, total, dropped: this.dropped.length, seconds, score: Math.max(0, packed(yours, this.yours, seconds, this.seconds, QUICK) - this.dropped.length * DROP_COST) };
  }
  /** Holes that were empty when you came. */
  get toFill(): number { return this.yours; }

  /** Holes that want a mine and that you can get at. */
  get reachable(): Hole[] { return this.open ? this.holes.filter((h) => h.sentAt === null && Math.abs(this.faces(h.panel)) < REACH) : []; }

  /** Sends the next mine into this hole. */
  place(h: Hole): void {
    if (!this.open || this.time < this.busy || h.sentAt !== null) return;
    h.sentAt = this.time;
    this.used++;
    if (this.eye === h) this.eye = null;
    this.events.push('mine-away');
  }

  /** Sends it into solid steel. */
  fumble(at: unknown): void {
    if (!this.open || this.time < this.busy) return;
    this.busy = this.time + JAM;
    this.used++;
    this.dropped.push({ at, time: this.time });
    this.events.push('mine-dropped');
  }

  /** The keyboard: up and down choose a row. The panel is whichever is in front. */
  look(down: number): void { this.eyeRow = Math.max(0, Math.min(this.rows - 1, (this.eye?.row ?? this.eyeRow) + down)); this.focus(); }
  private focus(): void {
    const off = (h: Hole) => Math.abs(this.faces(h.panel)) + 0.8 * Math.abs(h.row - this.eyeRow) + 0.05 * h.column;
    this.eye = this.reachable.sort((a, b) => off(a) - off(b))[0] ?? null;
  }
  /** Puts one in where the keyboard is. */
  press(): void { this.focus(); if (this.eye) this.place(this.eye); }

  /** One fixed tick. Returns what happened in it. */
  step(): MinesEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const passed = (t: number) => was < t && this.time >= t;
    if (this.backs.some(passed)) this.fickle = true;
    if (this.fickle && this.reachable.length) { this.fickle = false; this.way = this.way > 0 ? -1 : 1; this.events.push('spin-back'); }
    this.turn(dt);

    for (const h of this.holes) if (h.sentAt !== null && h.inAt === null && this.time >= h.sentAt + FLIGHT) {
      h.inAt = this.time;
      this.fresh = this.holes.filter((q) => q.panel === h.panel && q.inAt !== null).length;
      this.events.push('mine-in');
      if (this.folded[h.panel] === Infinity && this.holes.every((q) => q.panel !== h.panel || q.inAt !== null)) { this.folded[h.panel] = this.time + 0.12; this.events.push('panel-full'); }
    }
    if (this.eye && (this.eye.sentAt !== null || Math.abs(this.faces(this.eye.panel)) > REACH)) this.focus();
    if (passed(OPENS + this.seconds - 3) && this.shutAt === Infinity) this.events.push('last-seconds');
    if (this.shutAt === Infinity && (this.holes.every((h) => h.inAt !== null) || this.time >= OPENS + this.seconds)) { this.shutAt = this.time; this.eye = null; }
    if (passed(this.shutAt + FOLDS + SINKS)) this.events.push('mines-shut');
    if (passed(this.shutAt + FOLDS + SINKS + 0.35)) this.events.push('pod-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private turn(dt: number): void {
    const pace = TURN / this.turning, idle = this.open && !this.reachable.length;
    const want = this.time < 0.6 || this.ended ? 0 : this.time > this.shutAt ? pace * 2.4 : pace * (idle ? HURRY : 1); // it winds itself back down
    this.spin += (want * this.way - this.spin) * Math.min(1, dt * (this.ended ? 12 : 5));
    this.angle += this.spin * dt;
  }
}
