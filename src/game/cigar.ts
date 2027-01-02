import { CIGAR, SHARED, UNTIMED, type DifficultyId } from './config';
import type { Point } from './parts';
import { Rng } from './rng';

export type CigarEvent = 'flame-on' | 'flame-off' | 'cigar-asks' | 'cigar-story' | 'cigar-warm' | 'draw-soon' | 'draw-in' | 'singe' | 'cigar-lit' | 'cigar-boom' | 'cigar-tea' | 'cigar-last' | 'cigar-late' | 'match-on' | 'foam-on' | 'flame-learned' | 'sentry-sorry' | 'sentry-sent' | 'cigar-told';
export interface CigarResult { diver: string; /** How often he got a light, of LIGHTS, and how often he got more than that. */ lit: number; singes: number; late: boolean; score: number }

/** How often he needs a light. */
export const LIGHTS = 3;
export const OPENS = 2.6;
/** Where the sentry turns, and how far its nozzle is from there. In meters, seen from the side: x to the right, y up from the floor. */
export const PIVOT: Point = { x: -0.6, y: 1.02 }, NOZZLE = 0.4;
/** How long his cigar is. */
export const LONG = 0.19;
/** The end of the cigar when it is between his teeth and he is thinking of nothing, and where his head is from there. */
export const REST: Point = { x: 0.15, y: 1.6 }, HEAD: Point = { x: 0.31, y: 0.07 };
/** His cup of Liber-tea: the top of it. */
export const CUP: Point = { x: 0.11, y: 0.86 };
/** After a light, in seconds: he enjoys it, and then it goes out, and then he is ready for the next one. */
export const ENJOYS = 0.75, OUT = 1.55, READY = 3;
/** After the last one: somebody puts him out, and the sentry does it by itself. Then it goes down to its pod. */
export const FOAM = 1.1, FOAMED = 2.2, TURNS = 2.7, LEARNED = 3.9;
/** When the time is up he has a match. */
export const MATCH = 1.3;
/** And when somebody says sorry to the general, because the sentry is needed down there. Times after the last light. */
const ENDS = { lit: { sorry: 7.8, leaves: 8.9, told: 11.1, over: 12.6 }, late: { sorry: 2.7, leaves: 3.8, told: 6, over: 7.5 } };
const R = { head: 0.125, hand: 0.045, chest: 0.19 }, HAND = 0.155; // how big he is, and how far from its end he holds it
const SINGES = 0.28, SPUTTERS = 0.9, SPARES = 1.3; // seconds of flame until it hurts, until the flame is back, and until it can hurt again
/**
 * How long his stories are, in seconds: the clips `brasch-story-0` to `-4`. Change these along with a new recording. He
 * begins as soon as the cigar is out of the cup (so long after the last light), and he always gets to finish one.
 */
export const TALES = [6.5, 4.4, 7.1, 6.9, 6.2], TELLS = OUT + 0.55;
const SHORT = 0.05, FAR = 1.25; // the flame
const QUICK = 0.5; // the part of the time a skilled player needs

/** One place the end of the cigar goes to: when it leaves for it, in how many seconds, and how far its tip hangs down, in radians. */
interface Spot extends Point { at: number; takes: number; dip: number }
interface Draw { at: number; until: number }
const ease = (k: number) => { const q = Math.max(0, Math.min(1, k)); return q * q * (3 - 2 * q); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** How far a point is from a line between two others. */
export const offLine = (p: Point, a: Point, b: Point): number => { const x = b.x - a.x, y = b.y - a.y, k = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1))); return Math.hypot(p.x - a.x - x * k, p.y - a.y - y * k); };

/**
 * The Flame Sentry learns to be careful: it gives General Brasch a light. The tip of the flame goes where the finger
 * is. On the end of the cigar it lights it, and further than that it lights him. He never stands still: first it is between his teeth,
 * then he tells a story with his hands, and in the end he draws on it, which pulls the flame toward him. Same seed and same
 * input, same run.
 */
export class CigarRun {
  readonly kind = 'cigar';
  readonly seconds: number;
  readonly rules;
  time = 0;
  /** The light he is waiting for, 0 to 2, when he was ready for it, how much of it he has, 0 to 1, and when he had the one before. */
  round = 0; since = OPENS; heat = 0; litAt = -Infinity;
  /** Where the finger wants the tip, whether it is down, and what the sentry makes of it: an angle, and how long the flame is. */
  target: Point = { x: -0.02, y: 1.38 }; pressed = false; angle = 0.35; reach = 0; burning = false;
  /** The arrow keys, -1 to 1 each. */
  push: Point = { x: 0, y: 0 };
  /** How often he has drawn on it, or is about to. */
  breaths = 0;
  singes = 0; singedAt = -Infinity;
  /** Seconds that were played. The clock stands still while he enjoys one. */
  used = 0;
  doneAt = Infinity; late = false;
  /** Which of his stories he tells, or told last, and when he began it. */
  tale: number; private began = -Infinity; private tales = 0;
  /** When he got the light that he has not noticed yet, because he is in the middle of a story. */
  full = Infinity;
  private hot = 0; private warm = false;
  private spots: Spot[][]; private draws: Draw[];
  private events: CigarEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, first = seed % TALES.length) {
    this.tale = first;
    const rules = this.rules = CIGAR[level], rng = new Rng(seed), between = (a: number, b: number) => a + (b - a) * rng.next();
    this.seconds = rules.seconds;
    this.spots = Array.from({ length: LIGHTS }, (_, round) => {
      const list: Spot[] = [{ ...REST, at: -9, takes: 1, dip: 0.08 }], [lo, hi] = round === 1 ? [{ x: -0.13, y: 1.32 }, { x: 0.05, y: 1.74 }] /* in front of him, where his arm can be seen */ : [{ x: REST.x - 0.1, y: REST.y - 0.05 }, { x: REST.x + 0.1, y: REST.y + 0.04 }], far = round === 1 ? 0.24 : 0.09;
      if (round === 1) list[0] = { x: -0.03, y: 1.52, at: -9, takes: 1, dip: 0.1 };
      for (let at = 1; list.length < 90;) {
        const was = list[list.length - 1]; let p: Point; do p = { x: between(lo.x, hi.x), y: between(lo.y, hi.y) }; while (Math.hypot(p.x - was.x, p.y - was.y) < far);
        const takes = (round === 1 ? 0.55 : 0.5) / rules.lively; list.push({ ...p, at, takes, dip: round === 1 ? between(-0.45, 0.45) : 0.08 }); at += takes + between(0.75, 1.35) / rules.lively;
      }
      return list;
    });
    this.draws = []; for (let at = between(1.3, 1.8); this.draws.length < 60;) { this.draws.push({ at, until: at + 0.95 }); at += 0.95 + between(1.5, 2.3); }
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, this.seconds - this.used) : Infinity; }
  /** He waits for a light. */
  get open(): boolean { return this.time >= this.since && this.doneAt === Infinity && this.full === Infinity; }
  /** He is telling a story. */
  get telling(): boolean { return this.round > 0 && this.doneAt === Infinity && this.time < this.began + TALES[this.tale]; }
  /** How many he has had. */
  get lit(): number { return this.late ? this.round : this.doneAt < Infinity ? LIGHTS : this.round + +(this.full < Infinity); }
  /** Since he had the last light, while it does not go out again. */
  get called(): number { return this.time - this.doneAt; }
  private get ends() { return this.late ? ENDS.late : ENDS.lit; }
  /** Since somebody began to say sorry to him. */
  get sorry(): number { return this.called - this.ends.sorry; }
  get leaving(): number { return this.called - this.ends.leaves; }
  get ended(): boolean { return this.called >= this.ends.told; }
  get over(): boolean { return this.called >= this.ends.over; }
  /** Since he got the light before this one, while he is not ready for the next. Infinity when he is. */
  get pause(): number { return this.round && this.time < this.since ? this.time - this.litAt : Infinity; }
  /** It is in his hand, or on its way there, and not between his teeth. */
  get inHand(): boolean { const p = this.pause; return this.round === 1 ? p >= ENJOYS : this.round === 2 && p < READY - 0.1; }

  /** Which draw it is, if he draws or is about to. */
  private get breath(): Draw | null { if (this.round < LIGHTS - 1 || !this.open) return null; const t = this.time - this.since; return this.draws.find((d) => t > d.at - this.rules.warns && t < d.until) ?? null; }
  /** 0 to 1: how hard he draws on it, which makes the flame longer. */
  get pull(): number { const d = this.breath, t = this.time - this.since; return d ? ease((t - d.at) / 0.18) * ease((d.until - t) / 0.15) : 0; }
  /** 0 to 1: he is about to. */
  get gasp(): number { const d = this.breath; return d ? ease((this.time - this.since - d.at + this.rules.warns) / this.rules.warns) : 0; }

  private along(list: Spot[], t: number): Spot {
    let i = list.length - 1; while (i > 0 && list[i].at > t) i--;
    const b = list[i], a = list[Math.max(0, i - 1)], k = ease((t - b.at) / b.takes);
    return { at: b.at, takes: b.takes, x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), dip: mix(a.dip, b.dip, k) };
  }
  /** The end of the cigar that wants to burn, and how far it hangs down. */
  get end(): Point & { dip: number } {
    const { round, time: t } = this, p = this.pause;
    if (this.doneAt < Infinity) { const q = this.along(this.spots[round], this.doneAt - this.since), k = ease(this.called / 0.9), hand = round === 1 ? 0 : k; return { x: mix(q.x, REST.x, hand), y: mix(q.y, REST.y, hand), dip: mix(q.dip, 0.08, hand) }; }
    if (p < Infinity) {
      const from = this.along(this.spots[round - 1], this.litAt - this.came), first = this.spots[round][0];
      const way: [number, number, number, number][] = round === 1 ? [[0, from.x, from.y, from.dip], [ENJOYS, from.x, from.y, from.dip], [OUT - 0.25, CUP.x - 0.02, CUP.y + 0.16, 1.25], [OUT, CUP.x, CUP.y - 0.03, 1.35], [OUT + 0.3, CUP.x, CUP.y - 0.03, 1.35], [OUT + 0.6, CUP.x - 0.02, CUP.y + 0.2, 1.2], [READY - 0.15, first.x, first.y, first.dip]]
        : [[0, from.x, from.y, from.dip], [ENJOYS, from.x, from.y, from.dip], [OUT - 0.1, -0.06, 1.84, -0.6], [OUT + 0.35, -0.08, 1.4, 0.4], [READY - 0.2, first.x, first.y, first.dip]];
      let i = 1; while (i < way.length - 1 && way[i][0] < p) i++;
      const [a, ax, ay, ad] = way[i - 1], [b, bx, by, bd] = way[i], k = ease((p - a) / (b - a)); return { x: mix(ax, bx, k), y: mix(ay, by, k), dip: mix(ad, bd, k) };
    }
    const q = this.along(this.spots[round], Math.max(0, t - this.since)), w = this.open ? 1 : 0.5;
    return { x: q.x + w * 0.006 * Math.sin(t * 5.1), y: q.y + w * 0.008 * Math.sin(t * 8.3), dip: q.dip + w * 0.05 * Math.sin(t * 8.3 + 0.6) };
  }
  private came = OPENS; // when he was ready for the light before this one
  /** Where his fingers are, or would be. */
  get hand(): Point { const { x, y, dip } = this.end; return { x: x + HAND * Math.cos(dip), y: y + HAND * Math.sin(dip) }; }
  /** The middle of his head. It goes along with the cigar for as long as that is between his teeth. */
  get head(): Point {
    const home = { x: REST.x + HEAD.x, y: REST.y + HEAD.y }, e = this.end, p = this.pause;
    if (this.round === 1) { if (p === Infinity || p < ENJOYS) return p === Infinity ? home : { x: e.x + HEAD.x, y: e.y + HEAD.y }; const from = this.along(this.spots[0], this.litAt - this.came), k = ease((p - ENJOYS) / 0.5); return { x: mix(from.x + HEAD.x, home.x, k), y: mix(from.y + HEAD.y, home.y, k) }; }
    return this.inHand ? home : { x: e.x + HEAD.x, y: e.y + HEAD.y };
  }

  get nozzle(): Point { return { x: PIVOT.x + NOZZLE * Math.cos(this.angle), y: PIVOT.y + NOZZLE * Math.sin(this.angle) }; }
  /** How long the flame is now, with what his lungs add to it. */
  get long(): number { return this.reach * (1 + 0.3 * this.pull) + (this.reach > SHORT ? 0.1 * this.pull : 0); }
  get tip(): Point { const l = NOZZLE + this.long, a = this.angle; return { x: PIVOT.x + l * Math.cos(a), y: PIVOT.y + l * Math.sin(a) }; }
  /** The flame is on the end of the cigar. */
  get touching(): boolean { return this.burning && this.reach > SHORT && offLine(this.end, this.nozzle, this.tip) < this.rules.near; }
  /** The flame is on him. */
  get onHim(): boolean {
    if (!this.burning) return false;
    const a = this.nozzle, b = this.tip, h = this.head, hits = (p: Point, r: number) => offLine(p, a, b) < r + 0.012;
    return hits(h, R.head) || hits({ x: h.x + 0.02, y: h.y - 0.42 }, R.chest) || (this.inHand && hits(this.hand, R.hand));
  }

  get result(): CigarResult {
    const { diver, lit, singes, late } = this, share = (lit + (late ? this.heat * 0.5 : 0)) / LIGHTS, spare = !this.timed ? UNTIMED : late ? 0 : Math.max(0, Math.min(1, (1 - this.used / this.seconds) / (1 - QUICK)));
    return { diver, lit, singes, late, score: Math.max(0, Math.min(1, share * (0.45 + 0.35 * Math.max(0, 1 - singes / 4)) + 0.2 * spare)) };
  }

  /** Where the tip of the flame has to go. */
  aim(x: number, y: number): void { this.target = { x: Math.max(-0.45, Math.min(0.85, x)), y: Math.max(0.8, Math.min(2.25, y)) }; }
  hold(on: boolean): void { this.pressed = on; }

  /** One fixed tick. Returns what happened in it. */
  step(): CigarEvent[] {
    const dt = SHARED.tickSeconds, was = this.time, before = this.gasp, drew = this.pull;
    this.time += dt;
    const { time: t, rules } = this, passed = (at: number) => was < at && t >= at;
    if (this.push.x || this.push.y) this.aim(this.target.x + this.push.x * dt * 0.8, this.target.y + this.push.y * dt * 0.8);
    if (passed(OPENS)) this.events.push('cigar-asks');
    if (this.round === 1 && this.doneAt === Infinity) {
      if (!this.tales ? passed(this.litAt + TELLS) : this.open && this.tales < TALES.length && this.heat < 0.5 && t > this.began + TALES[this.tale] + 1) { if (this.tales++) this.tale = (this.tale + 1) % TALES.length; this.began = t; this.events.push('cigar-story'); }
      if (this.full < Infinity && t > this.began + TALES[this.tale] - 0.9) { this.full = Infinity; this.next(t); }
    }
    this.blaze(dt);
    if (this.open) {
      this.used += dt;
      if (before === 0 && this.gasp > 0) { this.breaths++; this.events.push('draw-soon'); }
      if (drew === 0 && this.pull > 0) this.events.push('draw-in');
      if (this.touching) { if (!this.warm) { this.warm = true; this.events.push('cigar-warm'); } this.heat = Math.min(1, this.heat + (dt / rules.needs)); }
      else this.warm = false; // what is lit stays lit (Scott)
      this.hot = this.onHim && t > this.singedAt + SPARES ? this.hot + dt : Math.max(0, this.hot - dt * 2);
      if (this.hot > SINGES) { this.hot = 0; this.singes++; this.singedAt = t; this.events.push('singe'); }
      if (this.timed && this.used - dt < this.seconds - 6 && this.used >= this.seconds - 6) this.events.push('cigar-last');
      if (this.heat >= 1) this.light(t);
      else if (this.used >= this.seconds) { this.late = true; this.doneAt = t; this.pressed = false; this.events.push('cigar-late'); }
    }
    if (this.round && this.doneAt === Infinity && passed(this.litAt + OUT)) this.events.push(this.round === 1 ? 'cigar-tea' : 'cigar-boom');
    if (this.doneAt < Infinity) {
      const at = (s: number) => passed(this.doneAt + s);
      if (this.late) { if (at(MATCH)) this.events.push('match-on'); } else { if (at(FOAM)) this.events.push('foam-on'); if (at(LEARNED)) this.events.push('flame-learned'); }
      if (at(this.ends.sorry)) this.events.push('sentry-sorry');
      if (at(this.ends.leaves)) this.events.push('sentry-sent');
      if (at(this.ends.told)) this.events.push('cigar-told');
    }
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private light(t: number): void {
    this.events.push('cigar-lit'); this.warm = false; this.hot = 0;
    if (this.round === 1 && t < this.began + TALES[this.tale] - 0.9) { this.full = t; return; }
    this.next(t);
  }
  private next(t: number): void {
    this.litAt = t;
    if (this.round === LIGHTS - 1) { this.doneAt = t; this.pressed = false; return; }
    this.came = this.since; this.round++; this.heat = 0; this.since = t + READY;
  }

  /** The sentry turns after the finger, and the flame gets there a little later. At the end it does both by itself. */
  private blaze(dt: number): void {
    const { time: t } = this, alone = !this.late && this.called > TURNS, c = this.called, was = this.burning, to = alone ? this.end : this.target;
    const on = alone ? c > LEARNED - 0.65 && c < LEARNED + 0.15 : this.pressed && this.open && t > this.singedAt + SPUTTERS, idle = this.doneAt < Infinity && !alone;
    const dx = to.x - PIVOT.x, dy = to.y - PIVOT.y, angle = idle ? 0.25 : Math.atan2(dy, Math.max(0.05, dx));
    this.angle += (angle - this.angle) * (1 - Math.exp(-dt * (alone || idle ? 5 : 17)));
    const want = Math.max(SHORT, Math.min(FAR, Math.hypot(dx, dy) - NOZZLE)), step = dt * (alone ? 1 : this.rules.quick);
    this.reach = on ? this.reach + Math.max(-step * 1.6, Math.min(step, want - this.reach)) : Math.max(0, this.reach - dt * 5);
    this.burning = on;
    if (on !== was) this.events.push(on ? 'flame-on' : 'flame-off');
  }
}
