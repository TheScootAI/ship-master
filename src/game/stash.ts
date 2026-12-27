import { SHARED, STASH, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type StashEvent = 'web-rub' | 'web-off' | 'gary-up' | 'shelf-open' | 'shell-take' | 'shell-back' | 'dust' | 'label-cloud' | 'label-read' | 'label-bare' | 'shell-shake' | 'shell-load' | 'misfire' | 'right-one' | 'last-seconds' | 'no-time' | 'smoke-fired' | 'smoke-lands' | 'smoke-told' | 'gary-sleeps';

/** What is in a shell. Every one of them has a label that starts with a cloud. */
export type Filling = 'smoke' | 'sheep' | 'soup' | 'popcorn' | 'laundry' | 'party' | 'candy';
export const FILLINGS: Filling[] = ['smoke', 'sheep', 'soup', 'popcorn', 'laundry', 'party', 'candy'];
export const WRONG: Exclude<Filling, 'smoke'>[] = ['sheep', 'soup', 'popcorn', 'laundry', 'party', 'candy'];

/** A label is a rectangle on the side of the shell: `u` runs along it and `v` up it, both in meters from its middle. */
export const LABEL = { w: 1.24, h: 0.6, cols: 40, rows: 20 };
const THUMB = 0.15; // meters of label a thumb cleans on either side
/** How much of a label has to be clean before it can be read. */
export const LEGIBLE = 0.72;

export interface Shell {
  id: number;
  /** Its place on the shelves: four across, two up. */
  spot: number;
  /** Nobody knows until it is picked up. */
  filling: Filling | null;
  /** Its paint has come off, so the only way to know is to shake it. */
  worn: boolean;
  /** 1 is thick dust and 0 is clean, for every little square of the label, row by row from the bottom. */
  dust: Float32Array;
  clean: number;
  read: boolean;
  shaken: boolean;
  /** Where it is, and since when. */
  is: 'shelf' | 'held' | 'gun' | 'gone';
  at: number;
}

/** A cobweb on the smoke officer, in meters from the middle of his chest. `left` goes from 1 to 0. */
export interface Web { id: number; x: number; y: number; r: number; left: number; goneAt: number | null }
const WEBS: [x: number, y: number, r: number][] = [[-0.3, 0.42, 0.3], [0.31, 0.5, 0.29], [0.02, 0.12, 0.3], [-0.52, -0.02, 0.26], [0.52, 0.02, 0.26]];
const TEARS = 0.62; // meters of rubbing that one web takes

export interface StashResult {
  diver: string;
  /** What went down to the squad, or null if he slept through it. */
  fired: Filling | null;
  /** Wrong ones that you loaded, in order. The one that he loads himself is not your fault. */
  misfires: Filling[];
  /** How many shells were looked at. */
  looked: number;
  /** Nobody pressed the button, so something else did. */
  byItself: boolean;
  /** Seconds until the smoke was on its way, or null if it never was. */
  seconds: number | null;
  /** 0 to 1, for the pay. */
  score: number;
}

export const OPENS = 1.1; // the camera has arrived
export const RISES = 2.6; // seconds he needs to get used to the idea
export const COMES = 0.42; // seconds from the shelf to the tray, or back
export const LOADS = 0.8, BANG = 2.7; // seconds until a shell is in the gun, and that everybody needs after the wrong one
export const LANDS = 2.3, TOLD = 4.4, OVER = 8.8; // seconds after the shot: it comes down, the verdict, and it is all over
const SHAKES = 0.7;
const QUICK = 0.42; // the share of the time a good player needs

/**
 * Nobody has ever ordered smoke. The smoke officer is asleep under his cobwebs: rub them off. Then find the shell:
 * take one off the shelf, rub the dust off its label, and load it or put it back. Every label shows a cloud, and what
 * hangs under the cloud is the difference. He does not know that yet, so the first one he loads himself. Where the paint
 * is gone, shaking helps. The wrong one goes off in the room.
 * What is in a shell is only decided when it is picked up, so the smoke is never the first one. Same seed and same
 * input, same run.
 */
export class StashRun {
  readonly kind = 'stash';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'wake' | 'rise' | 'hunt' | 'load' | 'bang' | 'ready' | 'away' = 'wake';
  phaseAt = 0;
  webs: Web[] = WEBS.map(([x, y, r], id) => ({ id, x, y, r, left: 1, goneAt: null }));
  shells: Shell[];
  held: Shell | null = null;
  /** The last one that was loaded. */
  loaded: Shell | null = null;
  /** Everything that has gone off in here, in order, and how much of that was his own fault: he gets carried away once. */
  went: Filling[] = [];
  carried = 0;
  /** He took it out of your hands, and it is on its way into the gun. */
  grabbed = false;
  shookAt = -9;
  /** What the last shake sounded like. */
  shook: Filling | null = null;
  /** The last time a thumb took some dust off, and where. */
  rubbed = { at: -9, x: 0, y: 0 };
  /** When the button was pressed. */
  firedAt = Infinity;
  fired: Filling | null = null;
  byItself = false;
  late = false;
  /** The shell the keyboard points at. */
  eye: number | null = null;
  private smokeAt: number;
  private wornAt: Set<number>;
  private rest: Filling[];
  private looked = 0;
  private clouded = false; // he has seen one
  private sweepRow = 0;
  private rng: Rng;
  private events: StashEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false) {
    this.rules = STASH[level];
    this.seconds = this.rules.seconds;
    this.rng = new Rng(seed);
    const { rng, rules } = this, spots = rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7]).slice(0, rules.shells).sort((a, b) => a - b);
    this.shells = spots.map((spot, id) => ({ id, spot, filling: null, worn: false, dust: new Float32Array(LABEL.cols * LABEL.rows).fill(1), clean: 0, read: false, shaken: false, is: 'shelf', at: -9 }));
    this.smokeAt = rules.smokeAt[rng.int(rules.smokeAt.length)];
    this.rest = rng.shuffle<Filling>([...WRONG]);
    while (this.rest.length < rules.shells) this.rest.push(WRONG[rng.int(WRONG.length)]);
    this.wornAt = new Set(rng.shuffle(Array.from({ length: this.smokeAt - 1 }, (_, i) => i + 2)).slice(0, rules.worn));
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.phase !== 'away'; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.firedAt))) : Infinity; }
  /** The shell in the tray has stopped moving. */
  get settled(): boolean { return !!this.held && this.phase === 'hunt' && this.time >= this.held.at + COMES; }
  get asleep(): boolean { return this.phase === 'wake' || (this.phase === 'away' && this.fired === null); }
  /** Seconds since the shot. Below zero: not yet. */
  get flown(): number { return this.time - this.firedAt; }
  get ended(): boolean { return this.flown >= (this.fired ? TOLD : 1.2); }
  get over(): boolean { return this.flown >= (this.fired ? OVER : 4); }

  get result(): StashResult {
    const right = this.fired === 'smoke', seconds = right ? this.firedAt - OPENS : null, n = this.went.length - this.carried;
    const spare = seconds === null || this.byItself ? 0 : this.timed ? Math.max(0, Math.min(1, (1 - seconds / this.seconds) / (1 - QUICK))) : UNTIMED;
    return { diver: this.diver, fired: this.fired, misfires: this.went.slice(this.carried), looked: this.looked, byItself: this.byItself, seconds, score: right ? 0.45 + 0.35 * Math.max(0, 1 - n / 2) + 0.2 * spare : this.fired ? 0.1 : 0 };
  }

  private go(phase: StashRun['phase']): void { this.phase = phase; this.phaseAt = this.time; }

  /** A thumb slides over the smoke officer, in meters from the middle of his chest. */
  brush(x0: number, y0: number, x1: number, y1: number): void {
    if (this.phase !== 'wake' || !this.open) return;
    const long = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(1, Math.ceil(long / 0.05));
    for (const w of this.webs) {
      if (w.goneAt !== null) continue;
      let inside = 0;
      for (let i = 1; i <= steps; i++) if (Math.hypot(x0 + ((x1 - x0) * i) / steps - w.x, y0 + ((y1 - y0) * i) / steps - w.y) < w.r) inside++;
      if (!inside) continue;
      w.left = Math.max(0, w.left - (inside / steps) * long / TEARS);
      if (this.time > this.rubbed.at + 0.07) this.events.push('web-rub');
      this.rubbed = { at: this.time, x: x1, y: y1 };
      if (w.left > 0) continue;
      w.goneAt = this.time;
      this.events.push('web-off');
    }
    if (this.webs.every((w) => w.goneAt !== null)) { this.go('rise'); this.events.push('gary-up'); }
  }

  /** Takes a shell off the shelf. The one in the tray goes back first. */
  take(s: Shell): void {
    if (this.phase !== 'hunt' || s.is !== 'shelf' || this.time < s.at + COMES) return;
    if (this.held) this.putBack();
    if (!s.filling) {
      this.looked++;
      s.filling = this.looked === this.smokeAt ? 'smoke' : this.rest.shift()!;
      s.worn = this.wornAt.has(this.looked);
    }
    s.is = 'held'; s.at = this.time; this.held = s; this.eye = null;
    this.events.push('shell-take');
  }
  putBack(): void {
    const { held: s } = this;
    if (!s || this.phase !== 'hunt') return;
    s.is = 'shelf'; s.at = this.time; this.held = null;
    this.events.push('shell-back');
  }

  /** A thumb slides over the label. */
  rub(u0: number, v0: number, u1: number, v1: number): void {
    const { held: s } = this;
    if (!s || !this.settled) return;
    const { w, h, cols, rows } = LABEL, du = u1 - u0, dv = v1 - v0, long2 = du * du + dv * dv;
    let took = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (!s.dust[i]) continue;
      const u = ((c + 0.5) / cols - 0.5) * w, v = ((r + 0.5) / rows - 0.5) * h, k = long2 ? Math.max(0, Math.min(1, ((u - u0) * du + (v - v0) * dv) / long2)) : 0;
      const off = Math.hypot(u - u0 - du * k, v - v0 - dv * k) / THUMB;
      if (off >= 1) continue;
      const left = Math.max(0, Math.min(s.dust[i], (off - 0.62) / 0.38)); // clean in the middle, smeared at the edges
      took += s.dust[i] - left; s.dust[i] = left;
    }
    if (!took) return;
    s.clean += took / s.dust.length;
    if (this.time > this.rubbed.at + 0.07) this.events.push('dust');
    this.rubbed = { at: this.time, x: u1, y: v1 };
    if (s.read) return;
    if (s.clean >= LEGIBLE && this.clouded) { s.read = true; this.events.push(s.worn ? 'label-bare' : 'label-read'); }
    else if (!this.clouded && s.clean > 0.36) { // a cloud! That is all he needs to see
      this.clouded = true; this.events.push('label-cloud');
      this.grabbed = true; this.carried = 1; this.load();
    }
  }
  /** For the keyboard: one swipe across the label, from one side to the other. */
  sweep(way: -1 | 1): void {
    if (this.phase === 'wake') { const w = this.webs.find((q) => q.goneAt === null); if (w) this.brush(w.x - 0.2 * way, w.y, w.x + 0.2 * way, w.y); return; }
    const v = [0.2, 0, -0.2][this.sweepRow++ % 3], u = LABEL.w / 2;
    this.rub(-u * way, v, u * way, v);
  }

  shake(): void {
    const { held: s } = this;
    if (!s || !this.settled || this.time < this.shookAt + SHAKES) return;
    this.shookAt = this.time; this.shook = s.filling; s.shaken = true;
    this.events.push('shell-shake');
  }

  /** Into the gun with it. */
  load(): void {
    const { held: s } = this;
    if (!s || !this.settled) return;
    s.is = 'gun'; s.at = this.time; this.held = null; this.loaded = s; this.clouded = true;
    this.go('load');
    this.events.push('shell-load');
  }

  /** The button that he has waited for, all these years. */
  press(): void { if (this.phase === 'ready' && this.time > this.phaseAt + 0.35) this.fire(false); }

  private fire(byItself: boolean): void {
    this.fired = this.loaded!.filling; this.firedAt = this.time; this.byItself = byItself;
    this.loaded!.is = 'gone';
    this.go('away');
    this.events.push('smoke-fired');
  }

  /** The keyboard looks along the shelves. */
  look(dx: number, dy: number): void {
    if (this.phase !== 'hunt' || this.held) return;
    const here = this.shells.filter((s) => s.is === 'shelf'), now = here.find((s) => s.id === this.eye);
    if (!now) { this.eye = here[0]?.id ?? null; return; }
    const x = now.spot % 4, y = Math.floor(now.spot / 4);
    const next = here.map((s) => ({ s, x: (s.spot % 4) - x, y: Math.floor(s.spot / 4) - y })).filter((q) => (dx ? q.x * dx > 0 && q.y === 0 : q.y * dy > 0)).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
    if (next) this.eye = next.s.id;
  }

  /** One fixed tick. Returns what happened in it. */
  step(): StashEvent[] {
    const was = this.time;
    this.time += SHARED.tickSeconds;
    const { time: t } = this, passed = (at: number) => was < at && t >= at, since = t - this.phaseAt;
    if (this.phase === 'rise' && since >= RISES) { this.go('hunt'); this.events.push('shelf-open'); }
    if (this.phase === 'load' && since >= LOADS) {
      const s = this.loaded!;
      if (this.late) this.fire(true); // no time to find out here
      else if (s.filling === 'smoke') { this.go('ready'); this.events.push('right-one'); }
      else { s.is = 'gone'; this.went.push(s.filling!); this.go('bang'); this.events.push('misfire'); }
    }
    if (this.phase === 'bang' && t - this.phaseAt >= BANG) { this.go('hunt'); this.grabbed = false; }
    if (this.timed && this.phase !== 'away') {
      if (passed(OPENS + this.seconds - 5)) this.events.push('last-seconds');
      if (t >= OPENS + this.seconds) this.runOut();
    }
    if (this.fired) { if (passed(this.firedAt + LANDS)) this.events.push('smoke-lands'); if (passed(this.firedAt + TOLD)) this.events.push('smoke-told'); }
    const happened = this.events;
    this.events = [];
    return happened;
  }

  /** The time is up, and something has to go down there. */
  private runOut(): void {
    if (this.phase === 'wake') { this.firedAt = this.time; this.byItself = true; this.go('away'); this.events.push('gary-sleeps'); return; }
    if (this.phase === 'ready') return this.fire(true);
    if (!this.late) { this.late = true; if (this.phase !== 'load') this.events.push('no-time'); }
    if (this.phase === 'rise') this.go('hunt');
    if (this.phase !== 'hunt') return;
    if (!this.held) { const left = this.shells.filter((s) => s.is === 'shelf'); this.take(left.find((s) => s.filling !== null && !s.read) ?? left[0]); }
    if (this.settled) this.load();
  }
}
