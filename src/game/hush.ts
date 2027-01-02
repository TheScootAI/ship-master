import { HUSH, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type HushEvent = 'hush-pass' | 'hush-grab' | 'hush-breathe-in' | 'hush-breathe-out' | 'hush-upset' | 'hush-out' | 'hush-in' | 'hush-half' | 'hush-last' | 'hush-bang' | 'hush-zap' | 'hush-tickle' | 'hush-sneeze' | 'hush-alarm' | 'hush-guns' | 'hush-done' | 'hush-late' | 'hush-stun' | 'hush-told' | 'deescalator-away';
/** What happens to the grenade: it is handed over, the death comes out, that goes in the bin and the peace is handed over, the peace goes in, it is done, or it has gone off. */
export type Stage = 'pass' | 'out' | 'swap' | 'in' | 'rest' | 'shock';
export interface HushResult { diver: string; peace: number; total: number; /** How often one went off, either way. */ upsets: number; /** 0 to 1, for the pay. */ score: number }

export const OPENS = 1.6; // the camera has arrived
/** One for each color of the rainbow, and one for each chamber of the launcher. */
export const GRENADES = 6;
export const PASS = 0.6, SWAP = 0.55, REST = 0.4, BANG = 1.5, ZAP = 1.05;
/** After the last one: somebody asks whether they work. Seconds since then. */
export const STUN = 3.1, SLUMP = 4.1;
const TOLD = 5.1, LEAVES = 5.9, OVER = 8.1;
const GASP = 1.05, SPARE = 0.35;
/** How far a thumb has to go to pull as hard as it can, and how little does nothing, in pixels. */
export const REACH = 46, SLACK = 9;
const LENGTH: Record<Stage, number> = { pass: PASS, swap: SWAP, rest: REST, shock: BANG, out: Infinity, in: Infinity };

/**
 * Six grenades in a peaceful circle: the death comes out, the peace goes in. That only works while the circle breathes out. Whoever goes on while
 * it breathes in upsets the grenade. Same seed and same input, same run.
 */
export class HushRun {
  readonly kind = 'hush';
  readonly rules;
  readonly seconds: number;
  readonly total = GRENADES;
  time = 0;
  /** How many are at peace. */
  peace = 0;
  upsets = 0;
  stage: Stage = 'pass';
  stageAt = OPENS - PASS;
  /** What went off last: the death, or the peace. And when. */
  last: { kind: 'bang' | 'zap'; at: number } = { kind: 'bang', at: -9 };
  /** How far the charge is out, or the other one in. 0 to 1. */
  moved = 0;
  /** How upset the grenade is, 0 to 1. At 1 it goes off. */
  upset = 0;
  /** Whether the circle breathes out, since when, and for how long it will. */
  out = false; breathAt = 0; breathFor = 1.5;
  /** How calm they all are, 0 to 1: calm people breathe out for longer. */
  calm = 0.55;
  /** What is about to make everybody gasp, and when that will be. */
  omen: { kind: 'sneeze' | 'guns'; from: number; at: number } | null = null;
  gaspAt = -9; gaspKind: 'sneeze' | 'guns' = 'sneeze';
  /** How hard the thumb pulls, -1 down to 1 up. */
  private thumb: { from: number; at: number } | null = null;
  /** For the arrow keys: 1 up, -1 down. */
  push = 0;
  doneAt = Infinity;
  late = false;
  private cross = 0; private gasped = -1;
  private events: HushEvent[] = [];
  private rng: Rng;

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) { this.rules = HUSH[level]; this.seconds = this.rules.seconds; this.rng = new Rng(seed); }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.doneAt === Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  /** Seconds since it was done. Below zero: not yet. */
  get since(): number { return this.time - this.doneAt; }
  get leaving(): number { return this.since - LEAVES; }
  get ended(): boolean { return this.since >= TOLD; }
  get over(): boolean { return this.since >= OVER; }
  get good(): boolean { return this.peace === this.total; }
  get held(): boolean { return !!this.thumb; }
  /** Which way the charge has to go now: 1 up, -1 down, 0 not at all. */
  get way(): number { return this.stage === 'out' ? 1 : this.stage === 'in' ? -1 : 0; }
  /** 0 to 1: how hard it is pulled the right way. */
  get effort(): number {
    if (!this.open || !this.way) return 0;
    if (this.push) return this.push === this.way ? 1 : 0;
    return this.thumb ? Math.max(0, Math.min(1, ((this.thumb.from - this.thumb.at) * this.way - SLACK) / (REACH - SLACK))) : 0;
  }
  /** How much air the circle has, 0 to 1. */
  get air(): number { const k = Math.min(1, (this.time - this.breathAt) / this.breathFor), s = k * k * (3 - 2 * k); return this.out ? 1 - s : s; }
  /** Seconds in this stage. */
  get staged(): number { return this.time - this.stageAt; }

  get result(): HushResult {
    const { peace, total, upsets } = this, share = peace / total, used = Math.min(this.time, this.doneAt) - OPENS;
    const spare = !this.timed ? UNTIMED : this.good ? Math.max(0, Math.min(1, (1 - used / this.seconds) / SPARE)) : 0;
    return { diver: this.diver, peace, total, upsets, score: 0.64 * share + 0.18 * share * Math.max(0, 1 - upsets / 6) + 0.18 * spare };
  }

  /** A thumb comes down, moves and goes, `y` in pixels from the top. */
  grab(y: number): boolean { if (!this.open || this.thumb) return false; this.thumb = { from: y, at: y }; if (this.way) this.events.push('hush-grab'); return true; }
  /** A thumb that turns around does not have to go all the way back first. */
  pull(y: number): void {
    const { thumb } = this; if (!thumb) return;
    thumb.at = y; const far = (thumb.from - y) * (this.way || 1);
    if (far > REACH) thumb.from = y + REACH * (this.way || 1); else if (far < 0) thumb.from = y;
  }
  letGo(): void { this.thumb = null; }

  /** One fixed tick. Returns what happened in it. */
  step(): HushEvent[] {
    const dt = SHARED.tickSeconds, was = this.since;
    this.time += dt;
    this.breathe();
    if (this.open) {
      if (this.stage === 'out' || this.stage === 'in') this.work(dt); else if (this.staged >= (this.stage === 'shock' && this.last.kind === 'zap' ? ZAP : LENGTH[this.stage])) this.next();
      if (this.open && this.timed && this.time >= OPENS + this.seconds) { this.late = true; this.finish(); this.events.push('hush-late'); }
    }
    const passed = (at: number) => was < at && this.since >= at;
    if (passed(STUN)) this.events.push('hush-stun');
    if (passed(TOLD)) this.events.push('hush-told');
    if (passed(LEAVES)) this.events.push('deescalator-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private go(stage: Stage): void { this.stage = stage; this.stageAt = this.time; if (this.thumb) this.thumb.from = this.thumb.at; if (stage === 'pass') this.events.push('hush-pass'); }
  private next(): void {
    const { stage } = this;
    if (stage === 'shock' && this.last.kind === 'zap') this.go('in'); // only the peace got out, and there is more of that
    else if (stage === 'rest' || stage === 'shock') { this.moved = this.upset = 0; this.go('pass'); }
    else { this.moved = this.upset = 0; this.go(stage === 'pass' ? 'out' : 'in'); }
  }

  /** In and out, all of them together. Calm people take longer to breathe out, and some things take everybody's breath away. */
  private breathe(): void {
    const { rules, time } = this, turn = (out: boolean, long: number) => { this.out = out; this.breathAt = time; this.breathFor = long; if (this.doneAt === Infinity && time > OPENS - 0.8) this.events.push(out ? 'hush-breathe-out' : 'hush-breathe-in'); };
    if (this.omen && time >= this.omen.at) {
      const { kind } = this.omen; this.omen = null; if (this.doneAt < Infinity) return;
      this.gaspAt = time; this.gaspKind = kind; this.events.push(kind === 'sneeze' ? 'hush-sneeze' : 'hush-guns'); turn(false, GASP); return;
    }
    if (time < this.breathAt + this.breathFor) return;
    if (this.out) { turn(false, rules.in); return; }
    let long = rules.out[0] + (rules.out[1] - rules.out[0]) * this.calm;
    if (this.open && this.way && this.gasped < this.peace && rules.gasps.includes(this.peace) && this.rng.next() < 0.6) {
      this.gasped = this.peace; const from = time + 0.25 + 0.4 * this.rng.next(), at = from + rules.warn; long = Math.max(long, at - time + 0.1);
      this.omen = { kind: this.peace % 2 ? 'guns' : 'sneeze', from, at };
    }
    turn(true, long);
  }

  private work(dt: number): void {
    const { effort, rules } = this;
    if (this.omen && this.time >= this.omen.from && this.time - dt < this.omen.from) this.events.push(this.omen.kind === 'sneeze' ? 'hush-tickle' : 'hush-alarm');
    if (effort > 0 && this.out) this.moved += (effort * dt) / rules.work;
    // Nobody stops in no time at all, so the first moment of a breath is free.
    if (effort > 0 && !this.out) { if (this.time - this.breathAt > rules.grace) { const before = this.upset; this.upset += ((0.35 + 0.65 * effort) * dt) / rules.temper; if (before < 0.12 && this.upset >= 0.12 && this.time > this.cross) { this.cross = this.time + 0.5; this.events.push('hush-upset'); } } }
    else this.upset = Math.max(0, this.upset - dt * 0.55);
    if (this.upset >= 1) { this.goesOff(); return; }
    if (this.moved < 1) return;
    this.moved = 1; this.upset = 0; this.calm = Math.min(1, this.calm + 0.12);
    if (this.stage === 'out') { this.go('swap'); this.events.push('hush-out'); return; }
    this.peace++; this.go('rest'); this.events.push('hush-in');
    if (this.good) { this.finish(); this.events.push('hush-done'); } else if (this.peace === this.total - 1) this.events.push('hush-last'); else if (this.peace === this.total / 2) this.events.push('hush-half');
  }
  private goesOff(): void {
    const kind = this.stage === 'out' ? 'bang' : 'zap'; this.last = { kind, at: this.time }; this.upsets++; this.upset = this.moved = 0; this.calm = kind === 'bang' ? 0 : Math.min(this.calm, 0.3); this.omen = null; this.thumb = null;
    this.go('shock'); this.events.push(kind === 'bang' ? 'hush-bang' : 'hush-zap');
  }
  private finish(): void { this.doneAt = this.time; this.thumb = null; this.push = 0; this.omen = null; }
}
