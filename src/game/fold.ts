import { FOLD, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type FoldEvent = 'wall-out' | 'wing-click' | 'wing-in' | 'wing-shakes' | 'wing-held' | 'wing-caught' | 'wing-boing' | 'both-in' | 'belt-tick' | 'belt-jams' | 'belt-end' | 'wall-sinks' | 'lid-shut' | 'lid-dong' | 'shaft-folds' | 'fold-told' | 'fold-away';

/** The left wing is folded in to the right, and the other way around. */
export type Way = 0 | 1;
export interface Wing {
  /** How many of its panels have clicked in, 0 to 4. */
  clicks: number;
  /** How far the next one is, 0 to 1. The spring takes it back when nobody pushes. */
  push: number;
  /** When it was last pushed. */
  pushedAt: number;
  /** When it starts to shake, or did. */
  shakesAt: number;
  /** When it last sprang open, and how many panels that were. */
  boingAt: number; lost: number;
  /** When it last clicked or was held, and whether that was at the very last moment. */
  heldAt: number; caught: boolean;
  /** How much of a push to keep it shut has been made, 0 to 1. */
  hold: number;
  /** It jerks: less warning, and only one panel. */
  sudden: boolean;
}

export interface FoldResult {
  diver: string;
  /** Panels folded in, of eight. */
  folded: number;
  grenades: number;
  /** How often a wing sprang open and took somebody along. */
  boings: number;
  /** How often one was caught just before it did. */
  caught: number;
  /** The shaft had to fold the rest. */
  crushed: boolean;
  score: number;
}

/** The wall shoots up out of the pod and opens, all by itself. That is what it is good at. */
export const RISES = 0.95, OUT = 1.5, OPENS = 2.6;
export const PANELS = 4, GRENADES = 60;
/** How much of the screen's width it takes to push each panel in. The spring gets harder and harder. */
const STIFF = [0.3, 0.4, 0.52, 0.66];
/** Lift the finger for the next swipe and the spring waits this long, then takes the panel back this fast (panels a second). Any quicker, and short or unhurried swipes never got the last panels in. */
const LIFTS = 0.25, GIVES = 1.2;
/** And to keep one shut. */
const HOLD = 0.12;
const LATE = 0.6; // from here on it counts as the very last moment
const DOWN = 0.5; // seconds until a wing that sprang open can be pushed again
/** The belt: how much faster a pull over the whole width of the screen makes it, how fast it can get (grenades a second) and how quickly it slows down. */
const PULLS = 8.2, FAST = 10, DRAG = 1.1;
/** After the end, in seconds: somebody arrives with the end of the belt, the wall sinks, the lid shuts, something knocks from inside, it is told, the pod goes, it is all over. */
export const LANDS = 0.75, SHUTS = 1.1, DONGS = 2, TOLD = 2.5, AWAY = 3.5, OVER = 5.7;
/** And when time ran out with a wing still open: the shaft folds it, it is told, and it is all over. */
export const CRUNCH = 0.75, CRUSHED_TOLD = 2.1, CRUSHED_OVER = 5;
const FASTER = 0.5;

/**
 * A Grenadier Battlement opens in three seconds, and somebody has to fold it again. Swipe right and the left wing goes
 * in, swipe left and the right one does, panel by panel, while the springs want it out. A wing that is in stays in for
 * a while. Then it shakes: push it, or it springs open and takes whoever leans on it along. The later the push, the
 * longer it stays quiet. With both in, swipe down to haul in sixty grenades: the belt gets faster with every pull, and
 * stops when a wing opens. Same seed and same input, same run.
 */
export class FoldRun {
  readonly kind = 'fold';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'fold' | 'belt' | 'done' = 'fold';
  wings: [Wing, Wing] = [0, 1].map(() => ({ clicks: 0, push: 0, pushedAt: -9, shakesAt: Infinity, boingAt: OUT, lost: PANELS, heldAt: -9, caught: false, hold: 0, sudden: false })) as [Wing, Wing];
  /** How many grenades are in, and how fast they come. */
  loaded = 0;
  speed = 0;
  /** When somebody last pulled at the belt, or tried to. */
  pulledAt = -9;
  jamAt = -9;
  boings = 0;
  caught = 0;
  /** Both wings were in for the first time. */
  beltAt = Infinity;
  doneAt = Infinity;
  /** Time was up and a wing was still out. */
  crushed = false;
  /** After how many grenades a wing jerks. */
  private jerks: number[];
  private rng: Rng;
  private events: FoldEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    this.rules = FOLD[level];
    this.seconds = this.rules.seconds;
    this.rng = new Rng(seed);
    const { jerks: n } = this.rules, part = (GRENADES * 0.8) / n; // one in each part of the belt, but not with the last grenades
    this.jerks = Array.from({ length: n }, (_, i) => part * (i + 0.25 + 0.6 * this.rng.next()));
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.phase !== 'done'; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get folded(): number { return this.wings[0].clicks + this.wings[1].clicks; }
  get grenades(): number { return Math.min(GRENADES, Math.floor(this.loaded + 1e-6)); }
  get shut(): boolean { return this.folded === 2 * PANELS; }
  /** The belt is all in, so somebody comes down with its end. */
  get full(): boolean { return this.grenades === GRENADES; }
  /** When the wall goes down into the pod. */
  get sinksAt(): number { return this.doneAt + (this.crushed ? CRUNCH : this.full ? LANDS : 0.25); }
  private get toldAt(): number { return this.crushed ? this.doneAt + CRUSHED_TOLD : this.sinksAt + TOLD; }
  /** Seconds since the pod left the ship. Below zero: not yet. */
  get leaving(): number { return this.time - this.sinksAt - (this.crushed ? 0.12 : AWAY); }
  get ended(): boolean { return this.time >= this.toldAt; }
  get over(): boolean { return this.time >= (this.crushed ? this.doneAt + CRUSHED_OVER : this.sinksAt + OVER); }

  /** How far a wing is from springing open, 0 to 1. 0 is quiet. */
  shaking(w: Wing): number { return this.phase === 'done' ? 0 : Math.max(0, Math.min(1, (this.time - w.shakesAt) / this.warning(w))); }
  private warning(w: Wing): number { return w.sudden ? this.rules.sudden : this.rules.warns; }
  /** A wing that has just sprung open is out of reach for a moment. */
  wild(w: Wing): boolean { return this.time < w.boingAt + DOWN; }

  get result(): FoldResult {
    const used = Math.min(this.time, this.doneAt) - OPENS, finished = this.shut && this.full, spare = !finished ? 0 : !this.timed ? UNTIMED : Math.max(0, Math.min(1, (1 - used / this.seconds) / (1 - FASTER)));
    return { diver: this.diver, folded: this.folded, grenades: this.grenades, boings: this.boings, caught: this.caught, crushed: this.crushed, score: 0.3 * (this.beltAt < Infinity ? 1 : this.folded / 8) + 0.45 * (this.grenades / GRENADES) + 0.25 * spare };
  }

  /** Push a wing in: 0 is the left one. `by` is how far the finger went, in widths of the screen. */
  fold(way: Way, by: number): void {
    const w = this.wings[way];
    if (!this.open || by <= 0 || this.wild(w)) return;
    w.pushedAt = this.time;
    if (w.shakesAt <= this.time) { // hold it first
      const k = this.shaking(w); w.hold += by / HOLD;
      if (w.hold < 1) return;
      const late = k > LATE; w.hold = 0; w.heldAt = this.time; w.caught = late; if (late) this.caught++;
      this.quiet(w, late ? this.rules.calmer : 1); this.events.push(late ? 'wing-caught' : 'wing-held');
      return;
    }
    if (w.clicks === PANELS) return;
    w.push += by / STIFF[w.clicks];
    while (w.push >= 1 && w.clicks < PANELS) {
      const more = (w.push - 1) * STIFF[w.clicks]; w.clicks++; w.heldAt = this.time; w.caught = false; w.push = w.clicks < PANELS ? Math.min(0.95, more / STIFF[w.clicks]) : 0;
      this.quiet(w, 1); this.events.push(w.clicks < PANELS ? 'wing-click' : 'wing-in');
      // As with a tent: what goes in on this side wants out on the other one.
      const other = this.wings[1 - way]; if (this.phase === 'fold' && w.clicks > 1 && other.shakesAt > this.time + 0.5) other.shakesAt = Math.max(this.time + 0.5, other.shakesAt - this.rules.nudge);
    }
    if (this.shut && this.phase === 'fold') { this.phase = 'belt'; this.beltAt = this.time; this.events.push('both-in'); }
  }

  /** Haul at the belt. It is heavy: every pull makes it faster. */
  haul(by: number): void {
    if (!this.open || this.phase !== 'belt' || by <= 0) return;
    this.pulledAt = this.time;
    if (!this.shut) { if (this.time > this.jamAt + 0.6) { this.jamAt = this.time; this.events.push('belt-jams'); } return; }
    this.speed = Math.min(FAST, this.speed + by * PULLS);
  }

  /** One fixed tick. Returns what happened in it. */
  step(): FoldEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (passed(OUT)) this.events.push('wall-out');
    if (this.phase !== 'done') {
      if (this.loaded >= this.jerks[0] && this.shut && !this.wings.some((w) => this.shaking(w) > 0 || t < w.heldAt + 0.4)) { this.jerks.shift(); const w = this.wings[this.rng.int(2)]; w.shakesAt = t; w.sudden = true; }
      this.wings.forEach((w, i) => {
        if (t > w.pushedAt + LIFTS) w.push = Math.max(0, w.push - dt * GIVES);
        const other = this.wings[1 - i];
        if (passed(w.shakesAt)) {
          if (!this.rules.both && this.shaking(other) > 0) w.shakesAt = other.shakesAt + this.rules.warns + 0.9; else { w.hold = 0; this.events.push('wing-shakes'); }
        }
        if (t >= w.shakesAt + this.warning(w)) this.boing(w);
      });
      if (this.phase === 'belt') {
        if (!this.shut) this.speed = 0;
        const n = this.grenades; this.loaded = Math.min(GRENADES, this.loaded + this.speed * dt); this.speed *= Math.exp(-dt * DRAG); if (this.speed < 0.25 && t > this.pulledAt + 0.2) this.speed = 0;
        if (this.grenades > n) this.events.push('belt-tick');
        if (this.full) { this.events.push('belt-end'); this.finish(); }
      }
      if (this.timed && t >= OPENS + this.seconds && this.phase !== ('done' as string)) this.finish();
    } else {
      if (this.crushed) { if (passed(this.sinksAt)) this.events.push('shaft-folds', 'fold-away'); } else {
        if (passed(this.sinksAt)) this.events.push('wall-sinks');
        if (passed(this.sinksAt + SHUTS)) this.events.push('lid-shut');
        if (passed(this.sinksAt + DONGS)) this.events.push('lid-dong');
        if (passed(this.sinksAt + AWAY)) this.events.push('fold-away');
      }
      if (passed(this.toldAt)) this.events.push('fold-told');
    }
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private quiet(w: Wing, times: number): void {
    w.sudden = false;
    const [a, b] = this.rules.quiet;
    w.shakesAt = this.time + (a + (b - a) * this.rng.next()) * times * (this.phase === 'fold' ? 1.1 : 1.15 - (0.4 * this.loaded) / GRENADES); // the more ammunition, the more it creaks
    if (w.clicks < 2) w.shakesAt = Infinity; // one panel has no strength
  }
  private boing(w: Wing): void {
    const lost = Math.min(w.clicks, w.sudden ? 1 : this.rules.loses);
    w.clicks -= lost; w.lost = lost; w.push = 0; w.hold = 0; w.boingAt = this.time; this.boings++; this.speed = 0;
    this.quiet(w, 1); if (w.clicks) w.shakesAt += DOWN;
    this.events.push('wing-boing');
  }
  private finish(): void { this.phase = 'done'; this.doneAt = this.time; this.crushed = !this.shut; this.speed = 0; }
}
