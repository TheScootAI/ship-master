import { FLYBY, SQUAD, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

/** What Eagle-1 can do for an audience. */
export type Figure = 'roll' | 'loop' | 'eight' | 'climb' | 'buzz';
export const FIGURES: Figure[] = ['roll', 'loop', 'eight', 'climb', 'buzz'];
export type FlybyEvent = 'show-in' | 'show-open' | 'fig-roll' | 'fig-loop' | 'fig-eight' | 'fig-climb' | 'fig-buzz' | 'fig-again' | 'roll-start' | 'too-low' | 'request' | 'request-done' | 'show-full' | 'finale' | 'finale-in' | 'boom' | 'flare' | 'show-told';
export interface Point { x: number; y: number }

export interface FlybyResult {
  diver: string;
  /** 0 to 1. */
  morale: number;
  /** How many figures it took, and how many different ones there were. */
  figures: number; kinds: number;
  /** What the divers shouted for, and what they got of that. */
  asked: number; heard: number;
  /** Bots that came to fight, and stayed for the show. Nobody shot any. */
  bots: number;
  score: number;
}

/** What a figure is worth the first time, in points of morale. */
export const WORTH: Record<Figure, number> = { roll: 6, loop: 11, climb: 10, buzz: 13, eight: 18 };
const TIRED = 0.45; // what is left of that for every time they have just seen it
const RECENT = 3; // figures they remember
const LINK = 0.15; // more for each different figure in one go
const LINKS = 4;
const LINKED = 3; // seconds from one to the next that still count as one go
const WISHED = 1.6; // times as good if somebody asked for it

const ENTERS = 0.7, ENTRY = 1.45; // seconds until she comes over from behind you, and until she is out in front
/** She is yours from here on. */
export const INTRO = ENTERS + ENTRY;
export const ROLL = 0.75; // seconds for one barrel roll
export const FLOOR = 4.2, LOW = 8.5; // meters: as low as she goes, and low enough to be felt
const TURN = 6; // radians a second, as hard as she turns
const EASY = 2.4; // and when nobody asks her to
const SLOW = 0.5; // and as slow, for a tight corner
const SWOOP = 1.7;
const RUSH = 2.1; // times as fast, at most, when the line runs ahead of her
const STEP = 0.7; // meters from one point of the line to the next
const LONGEST = 170; // meters of line she keeps in mind
const CLOSED = 3.2; // radians around that make a closed line a loop
const NEARLY = 4.9, GAP = 4.2; // and a line that all but closes: radians around, and meters from its beginning
const OTHER = 3.4; // radians the other way that make a loop an eight
const AIMED = 3; // meters of a new line that show which way it goes
const SWEEP = 6; // meters: how wide she turns to get onto it
const UPRIGHT = 0.45; // radians off straight up that still count
const LEAVES = 1.5; // seconds she takes to get away before the finale
const HOVERS = 3.4; // seconds of flares
const BOWS = 1; // and then quiet until the verdict
const OUTRO = 2.8;
export const FLARES = 12;
/** Where the bots come to a stop, and look up. */
export const BOTS = 7;

/** The shortest way from one place and heading to another for something that can only turn so tight (Dubins): a turn, straight on, a turn. */
function approach(from: Point & { heading: number }, to: Point & { heading: number }, r: number, bad: (p: Point) => number): Point[] {
  let best: Point[] = [], least = Infinity;
  const full = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  for (const s of [1, -1]) for (const e of [1, -1]) { // 1 turns left
    const a = { x: from.x - s * r * Math.sin(from.heading), y: from.y + s * r * Math.cos(from.heading) }, b = { x: to.x - e * r * Math.sin(to.heading), y: to.y + e * r * Math.cos(to.heading) };
    const far = Math.hypot(b.x - a.x, b.y - a.y), cross = s === e ? 0 : (2 * r) / far;
    if (cross > 1 || far < 1e-6) continue;
    const way = Math.atan2(b.y - a.y, b.x - a.x) + s * Math.asin(cross), out = full(s * (way - from.heading)), into = full(e * (to.heading - way)), line = far * Math.sqrt(1 - cross * cross), path: Point[] = [];
    for (let k = STEP / r; k < out; k += STEP / r) path.push({ x: a.x + s * r * Math.sin(from.heading + s * k), y: a.y - s * r * Math.cos(from.heading + s * k) });
    const x = a.x + s * r * Math.sin(way), y = a.y - s * r * Math.cos(way);
    for (let k = 0; k < line; k += STEP) path.push({ x: x + Math.cos(way) * k, y: y + Math.sin(way) * k });
    for (let k = 0; k < into; k += STEP / r) path.push({ x: b.x + e * r * Math.sin(way + e * k), y: b.y - e * r * Math.cos(way + e * k) });
    const cost = path.length + path.reduce((sum, p) => sum + bad(p), 0);
    if (cost < least) { least = cost; best = path; }
  }
  return best;
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const crossing = (a: Point, b: Point, c: Point, d: Point): boolean => {
  const side = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
};

/**
 * Eagle Fly-By: no bombs. The sky over the squad is a sheet to draw on: put a line on it and
 * she flies that line, with smoke. `x` is meters to the right of the middle and `y` meters up,
 * at the distance she performs at. Loops, eights, climbs and low passes are told from the line she
 * really flew, and a roll is a button. All of it is for morale. Nothing is hit.
 */
export class FlybyRun {
  time = 0;
  readonly rules;
  /** From the middle of the sheet to its edge, and how high it goes. */
  readonly half: number;
  readonly top: number;
  readonly plane = { x: 0, y: 12, /** Radians; 0 is to the right and a quarter turn is straight up. */ heading: Math.PI / 2, /** Radians a second. */ turning: 0, speed: 0 };
  /** What is still to be flown of the line that was drawn. */
  route: Point[] = [];
  /** How she gets onto it, so that she flies all of it and in the direction it was drawn. */
  lead: Point[] = [];
  /** When she got to the beginning of the line she is on. */
  begunAt: number | null = null;
  private aiming = false; private fresh = false;
  holding = false;
  /** Keys: a stick instead of a line. */
  push: Point = { x: 0, y: 0 };
  rollAt: number | null = null;
  rollWay: 1 | -1 = 1;
  morale = 0;
  done: { is: Figure; at: number; gain: number; again: boolean; wished: boolean; links: number }[] = [];
  request: { is: Figure; diver: number; at: number } | null = null;
  asked = 0;
  heard = 0;
  finaleAt: number | null = null;
  boomAt: number | null = null;
  flares: number[] = [];
  told = false;
  readonly squad: string[];
  private events: FlybyEvent[] = [];
  private rng: Rng;
  private offAt: number;
  private side: 1 | -1 = 1;
  private track: (Point & { turned: number; at: number })[] = [];
  private turned = 0;
  private spunFrom = 0;
  private closedAt = -9; private closedWay = 0; private closedTurn = 0; /** Radians to the right and to the left. */ private spins = [0, 0];
  private mark: Point = { x: 0, y: 0 };
  private rise = 0; private skim = 0; private flownAt = -9;
  private askAt: number;
  private links = 0;
  private lastWish: Figure | null = null;

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false) {
    this.rules = FLYBY[level];
    this.rng = new Rng(seed);
    this.half = wide ? 46 : 17;
    this.top = wide ? 38 : 50;
    this.offAt = INTRO + this.rules.seconds;
    this.askAt = INTRO + 3.5;
    this.squad = SQUAD.slice(0, 4);
    if (diver && !this.squad.includes(diver)) this.squad[3] = diver;
  }

  get seconds(): number { return this.rules.seconds; }
  get timed(): boolean { return this.seconds < Infinity; }
  get secondsLeft(): number { return Math.max(0, Math.min(this.seconds, this.offAt - this.time)); }
  /** Whether she is yours to fly. */
  get open(): boolean { return this.time >= INTRO && this.finaleAt === null; }
  /** 1 while she is still behind you, down to 0 out in front. She comes in that way twice. */
  get behind(): number {
    const from = this.finaleAt === null ? ENTERS : this.finaleAt + LEAVES, k = Math.max(0, Math.min(1, (this.time - from) / ENTRY));
    return this.finaleAt !== null && k === 0 ? 0 : 1 - k;
  }
  /** Away, or not here yet. */
  get gone(): boolean { return this.time < ENTERS; }
  /** The button lets go of flares now. */
  get showers(): boolean { return this.finaleAt !== null && this.time > this.finaleAt + LEAVES + ENTRY && !this.told; }
  /** Radians around her own axis. */
  get rolled(): number { if (this.rollAt === null) return 0; const k = (this.time - this.rollAt) / ROLL; return this.rollWay * Math.PI * 2 * k * k * (3 - 2 * k); }
  get low(): boolean { return this.plane.y < LOW && this.open; }
  get last() { return this.done.at(-1) ?? null; }
  get over(): boolean { return this.told && this.time >= this.toldAt + OUTRO; }
  private toldAt = Infinity;

  private inside(p: Point): Point { return { x: Math.max(-this.half - 3, Math.min(this.half + 3, p.x)), y: Math.max(FLOOR, Math.min(this.top, p.y)) }; }

  /** A finger comes down: a new line begins there, and she heads for it. */
  touch(x: number, y: number): void {
    if (!this.open) return;
    this.holding = true;
    this.route = [this.inside({ x, y })];
    this.lead = [];
    this.aiming = this.fresh = true;
  }
  drag(x: number, y: number): void {
    if (!this.holding || !this.open) return;
    const p = this.inside({ x, y }), from = this.route.at(-1) ?? this.plane, far = Math.hypot(p.x - from.x, p.y - from.y);
    if (far < STEP || this.left > LONGEST) return;
    for (let i = 1, n = Math.ceil(far / 2); i <= n; i++) this.route.push({ x: from.x + ((p.x - from.x) * i) / n, y: from.y + ((p.y - from.y) * i) / n });
    if (!this.aiming) return;
    const [a] = this.route, b = this.route.at(-1)!;
    if (Math.hypot(b.x - a.x, b.y - a.y) < AIMED) return;
    this.aiming = false;
    this.lead = approach(this.plane, { ...a, heading: Math.atan2(b.y - a.y, b.x - a.x) }, SWEEP, (q) => (q.y < FLOOR ? 6 : q.y > this.top + 6 ? 1 : 0)).map((q) => ({ x: q.x, y: Math.max(FLOOR, q.y) }));
  }
  lift(): void { this.holding = false; }

  /** Once around her own axis, the way she is already leaning. */
  roll(): void {
    if (this.showers) return this.flare();
    if (!this.open || this.rollAt !== null) return;
    this.rollAt = this.time;
    this.rollWay = this.plane.turning > 0.3 ? -1 : 1;
    this.events.push('roll-start');
  }
  private flare(): void {
    if (this.flares.length >= FLARES || this.time - (this.flares.at(-1) ?? -9) < 0.09) return;
    this.flares.push(this.time);
    this.events.push('flare');
  }

  /** Meters of line that she has not flown yet. */
  get left(): number { let sum = 0, p: Point = this.plane; for (const q of [...this.lead, ...this.route]) { sum += Math.hypot(q.x - p.x, q.y - p.y); p = q; } return sum; }

  step(dt = 1 / 60): FlybyEvent[] {
    this.events = [];
    const was = this.time;
    this.time += dt;
    const passed = (at: number) => was < at && this.time >= at;
    if (passed(ENTERS)) this.events.push('show-in');
    if (passed(INTRO)) { this.events.push('show-open'); this.forget(); }
    if (this.open) {
      this.fly(dt);
      this.judge(dt);
      this.listen();
      if (this.morale >= 1) { this.morale = 1; this.events.push('show-full'); }
      if (this.morale === 1 || this.time >= this.offAt) this.end();
    } else if (this.finaleAt !== null) this.finish(dt, passed);
    else this.enter();
    return this.events;
  }

  /** Out from over your head, and straight up. */
  private enter(): void { Object.assign(this.plane, { x: 0, y: 12, heading: Math.PI / 2, turning: 0, speed: this.rules.speed }); }

  private fly(dt: number): void {
    const { plane: p, route } = this, { speed } = this.rules;
    const reach = 2.4 + p.speed * 0.02;
    const at = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y), off = (q: Point) => wrap(Math.atan2(q.y - p.y, q.x - p.x) - p.heading);
    // She looks a little ahead along the line, and lets go of what she could only circle around.
    const past = (q: Point) => { const far = at(q), a = Math.abs(off(q)); return far < reach || far < (2 * speed * SLOW / TURN) * (a > Math.PI / 2 ? 1 : Math.sin(a)); };
    if (this.lead.length) { while (this.lead.length && past(this.lead[0])) this.lead.shift(); }
    if (!this.lead.length && !(this.aiming && this.holding)) while (route.length && past(route[0])) { route.shift(); if (this.fresh) { this.fresh = false; this.begunAt = this.time; } }
    if (this.push.x || this.push.y) this.route.length = this.lead.length = 0;
    const next = this.lead[0] ?? route[0];
    let want: number, turn = TURN, fast = speed;
    if (this.push.x || this.push.y) { want = Math.atan2(this.push.y, this.push.x); turn = 3.4; this.flownAt = this.time; if (this.edge(want)) want = this.edge(want)!; }
    else if (next) {
      const aside = Math.sin(Math.min(Math.PI / 2, Math.abs(off(next))));
      this.flownAt = this.time;
      want = this.aiming && this.holding && at(next) < SWEEP ? p.heading : p.heading + off(next); // not before she knows which way
      fast = Math.max(speed * SLOW, Math.min(fast * Math.min(RUSH, 1 + Math.max(0, this.left - 9) / 26), (TURN * 0.8 * at(next)) / (2 * aside + 0.01), this.bend())); // and she brakes for a corner
    } else if (this.holding && this.time - this.flownAt < 0.6) { want = p.heading; fast *= 0.7; } // right behind the finger
    else { // on her own she goes from one side to the other, and turns around out of the picture
      turn = EASY;
      if (Math.abs(p.x) > this.half + 9) this.side = p.x > 0 ? -1 : 1;
      else if (Math.abs(p.x) < this.half && Math.abs(Math.cos(p.heading)) > 0.5) this.side = Math.cos(p.heading) > 0 ? 1 : -1;
      want = Math.atan2(this.top * 0.45 - p.y, this.side * (this.half + 26) - p.x);
      if (p.y < 6 && Math.sin(p.heading) < 0.1) turn = TURN;
    }
    if (p.y < LOW + 1 && Math.abs(p.turning) < 1.6) fast = Math.max(fast, speed * SWOOP); // low is for fast
    p.speed += (fast - p.speed) * Math.min(1, dt * 7);
    const rate = Math.max(-turn, Math.min(turn, wrap(want - p.heading) / 0.09));
    p.turning += (rate - p.turning) * Math.min(1, dt * 16);
    p.heading = wrap(p.heading + p.turning * dt);
    p.x += Math.cos(p.heading) * p.speed * dt;
    p.y = Math.max(FLOOR * 0.9, Math.min(this.top + 6, p.y + Math.sin(p.heading) * p.speed * dt));
    this.turned += p.turning * dt;
    if (this.rollAt !== null && this.time - this.rollAt >= ROLL) { this.rollAt = null; this.award('roll'); }
  }
  /** As fast as the next few meters of the line allow. */
  private bend(): number {
    const ahead = [...this.lead.slice(0, 14), ...this.route.slice(0, 14)].slice(0, 14);
    let long = 0, turns = 0, way = this.plane.heading, p: Point = this.plane;
    for (const q of ahead) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < 0.3) continue; const w = Math.atan2(q.y - p.y, q.x - p.x); turns += wrap(w - way); long += d; way = w; p = q; }
    return long < 3 ? Infinity : (TURN * 0.8 * long) / (Math.abs(turns) + 0.01);
  }
  /** With the keys, she does not leave the picture. Which way to go instead, if she would. */
  private edge(want: number): number | null {
    const { x, y } = this.plane, c = Math.cos(want), s = Math.sin(want);
    if ((x > this.half && c > 0) || (x < -this.half && c < 0)) return s < 0 ? -Math.PI / 2 : Math.PI / 2;
    if ((y > this.top && s > 0) || (y < FLOOR + 1.5 && s < 0)) return this.plane.x > 0 === (Math.abs(x) > this.half * 0.8) ? Math.PI : 0;
    return null;
  }

  private forget(): void { this.closedWay = 0; this.spins = [0, 0]; this.track = []; this.spunFrom = this.turned; this.mark = { ...this.plane }; }

  /** Tells what she is doing from where she has been. */
  private judge(dt: number): void {
    const { plane: p, track } = this;
    if (this.lead.length || this.time - this.flownAt > 0.5) { this.forget(); this.rise = this.skim = 0; if (p.y > LOW) this.wasLow = false; return; } // only what you drew counts, not her own turns nor how she gets there
    // Around: the line closes on itself, or she has turned all the way.
    if (Math.hypot(p.x - this.mark.x, p.y - this.mark.y) > STEP) {
      const here = { x: p.x, y: p.y, turned: this.turned, at: this.time };
      for (let i = track.length - 3; i > 0; i--) {
        const around = this.turned - track[i].turned;
        if (track[i].at < this.closedAt - 0.35) break;
        if (Math.abs(around) > CLOSED && (crossing(track[i - 1], track[i], this.mark, here) || (Math.abs(around) > NEARLY && Math.hypot(here.x - track[i].x, here.y - track[i].y) < GAP))) { this.close(Math.sign(around)); break; }
      }
      track.push(here);
      if (track.length > 260) track.shift();
      this.mark = here;
    }
    const spun = this.turned - this.spunFrom;
    if (Math.sign(p.turning) !== Math.sign(spun) && Math.abs(p.turning) > 0.8) this.spunFrom = this.turned;
    else if (Math.abs(spun) > Math.PI * 1.96) this.close(Math.sign(spun));
    this.eight(dt);
    // Straight up.
    if (Math.abs(wrap(p.heading - Math.PI / 2)) < UPRIGHT) {
      const before = this.rise; this.rise += p.speed * dt;
      const tall = this.wide ? 12 : 23;
      if (before < tall && this.rise >= tall) this.award('climb');
    } else this.rise = 0;
    // And right over their heads.
    if (p.y < LOW) {
      if (!this.wasLow) { this.wasLow = true; this.events.push('too-low'); }
      const before = this.skim; this.skim += Math.abs(Math.cos(p.heading)) * p.speed * dt;
      if (before < 13 && this.skim >= 13) this.award('buzz');
    } else if (p.y > LOW + 2) { this.skim = 0; this.wasLow = false; }
  }
  private wasLow = false;

  private close(way: number): void {
    if ((this.closedWay === way || (this.last?.is === 'eight' && this.time - this.last.at < 3)) && Math.abs(this.turned - this.closedTurn) < NEARLY) return; // still the same one
    if (this.closedWay === way) this.spins[way > 0 ? 0 : 1] = 0; // the same way twice is no eight
    this.closedAt = this.time; this.closedWay = way; this.closedTurn = this.spunFrom = this.turned;
    this.award('loop');
  }
  /** An eight is a loop with as good as another one the other way, before it, after it or half and half: it can be begun anywhere. */
  private eight(dt: number): void {
    const { turning } = this.plane;
    if (Math.abs(turning) > 0.5) this.spins[turning > 0 ? 1 : 0] += Math.abs(turning) * dt;
    if (!this.closedWay || this.spins[this.closedWay > 0 ? 0 : 1] < OTHER) return;
    if (this.time - this.closedAt < 6) this.award('eight');
    this.closedWay = 0; this.closedTurn = this.spunFrom = this.turned; this.spins = [0, 0];
  }

  private award(is: Figure): void {
    const last = this.last, seen = this.done.slice(-RECENT).filter((d) => d.is === is).length, wished = this.request?.is === is;
    this.links = last && last.is !== is && this.time - last.at < LINKED ? Math.min(LINKS, this.links + 1) : 0;
    const gain = WORTH[is] * (wished ? WISHED : TIRED ** seen) * (1 + LINK * this.links);
    this.done.push({ is, at: this.time, gain, again: seen > 0 && !wished, wished, links: this.links });
    this.morale = Math.min(1, this.morale + gain / this.rules.takes);
    this.events.push(`fig-${is}`);
    if (seen > 1 && !wished) this.events.push('fig-again');
    if (!wished) return;
    this.heard++;
    this.request = null;
    this.askAt = this.time + 1.8;
    this.events.push('request-done');
  }

  /** Every few seconds one of them shouts for something. */
  private listen(): void {
    if (this.request) { if (this.time > this.request.at + this.rules.waits) { this.request = null; this.askAt = this.time + 1.2; } return; }
    if (this.time < this.askAt || this.secondsLeft < 3) return;
    const fresh = FIGURES.filter((f) => f !== this.lastWish && !this.done.slice(-2).some((d) => d.is === f));
    const is = this.lastWish = fresh[this.rng.int(fresh.length)];
    this.request = { is, diver: this.rng.int(4), at: this.time };
    this.asked++;
    this.events.push('request');
  }

  private end(): void {
    if (this.request) { this.asked--; this.request = null; } // nobody can help that
    this.finaleAt = this.time;
    this.holding = false;
    this.route = [];
    this.lead = [];
    this.rollAt = null;
    this.events.push('finale');
  }

  /** Away, over your head once more, straight up, and then everything she has. */
  private finish(dt: number, passed: (at: number) => boolean): void {
    const { plane: p } = this, from = this.finaleAt!, since = this.time - from;
    if (since < LEAVES) { // out by the nearest side
      const way = Math.cos(p.heading) >= 0 ? 1 : -1, want = way > 0 ? 0.35 : Math.PI - 0.35;
      p.turning += (Math.max(-3.5, Math.min(3.5, wrap(want - p.heading) / 0.12)) - p.turning) * Math.min(1, dt * 12);
      p.heading = wrap(p.heading + p.turning * dt);
      p.speed += (this.rules.speed * 1.9 - p.speed) * Math.min(1, dt * 4);
      p.x += Math.cos(p.heading) * p.speed * dt; p.y += Math.sin(p.heading) * p.speed * dt;
      return;
    }
    if (passed(from + LEAVES)) this.events.push('finale-in');
    if (since < LEAVES + ENTRY) { this.enter(); return; }
    const stop = this.top * 0.8;
    p.speed = Math.max(2.4, Math.min(34, (stop - p.y) * 1.9));
    p.y += p.speed * dt;
    p.x = 0;
    if (this.boomAt === null && p.y > stop * 0.72) { this.boomAt = this.time; this.events.push('boom'); }
    // She lets go of a few by herself.
    const shower = since - LEAVES - ENTRY;
    if (this.boomAt !== null && !this.told && this.flares.length < 4 && this.time > this.boomAt + this.flares.length * 0.7) this.flare();
    if (shower >= HOVERS + BOWS && !this.told) { this.told = true; this.toldAt = this.time; this.events.push('show-told'); }
  }

  get result(): FlybyResult {
    const { done, morale } = this, spare = morale < 1 ? 0 : this.timed ? Math.max(0, Math.min(1, (this.offAt - (this.finaleAt ?? this.time)) / (this.seconds * 0.35))) : UNTIMED;
    return {
      diver: this.diver, morale, figures: done.length, kinds: new Set(done.map((d) => d.is)).size, asked: this.asked, heard: this.heard, bots: BOTS,
      score: Math.min(1, morale * 0.65 + (this.asked ? (this.heard / this.asked) * morale : morale * 0.7) * 0.2 + spare * 0.15),
    };
  }
}
