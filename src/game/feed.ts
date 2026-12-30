import { FEED, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type FeedEvent = 'feed-go' | 'feed-faster' | 'link-in' | 'link-tug' | 'link-dud' | 'feed-dud' | 'link-out' | 'link-junk' | 'link-miss' | 'feed-gap' | 'feed-junk' | 'feed-waits' | 'feed-last' | 'feed-lid' | 'feed-shut' | 'feed-told' | 'belt-away';

export interface Link {
  /** What is in it now. A dud is a grenade that has lost its top. */
  holds: 'grenade' | 'junk' | 'dud' | null;
  /** Which piece of junk was in it, or is. */
  what: number;
  /** Whoever was here last night did this one. */
  early: boolean;
  /** When you put a grenade in. */
  at: number;
  /** How far something that is stuck in it has been pulled out, in tugs, and when the last tug was. */
  tugs: number; tugAt: number;
}
/** What was knocked out of a link: when, where the link was, and what. */
export interface Toss { link: number; at: number; s: number; what: 'grenade' | 'dud' | number }

export interface FeedResult {
  diver: string;
  /** Grenades in the drum, of so many. */
  grenades: number; total: number;
  gaps: number;
  /** Which other things went in, by their number. */
  junk: number[];
  /** Grenades without a top that went in. */
  duds: number;
  /** Grenades that were knocked out again. */
  knocked: number;
  score: number;
}

/** The drum holds this many, as in Helldivers 2. The night shift did the first half, and some of the rest. */
export const DRUM = 120, LINKS = 60;
/** How many different things there are that are not grenades. */
export const ODDS = 3;
export const OPENS = 1.7;
/** The way of the belt, in links: from where it comes in to where the drum swallows it. And where the first link is at the start. */
export const MOUTH = 11.4, START = 5;
/** A second tap on the same link right after the first is a mistake, and not a change of mind. */
export const GRACE = 0.45;
const LID = 0.5, SHUT = 1.35, LEAVES = 2, TOLD = 2.9, OVER = 5.4; // seconds after the last link
/** What does not belong in the belt is wedged in: so many tugs, and it is out. */
export const TUGS = { junk: 4, dud: 2 };
const HOLDS = 0.7, SINKS = 1.2; // leave it alone for so many seconds and it slides back in, so many tugs a second
/** How much faster it goes every time Almo asks. */
export const PACE = [1, 1.4, 1.85];
/** After this many links Almo calls for the first time. */
export const ASKS = 8;
const WAY = MOUTH + LINKS - 1 - START; // links until the last one is in
const CLUMSY = 5, SWIFT = 0.5; // so many knocked out and it was not neat, and this much of the way left when a link is filled is as quick as it gets

/** How fast it goes after this many links, against the start. It does not change all at once. */
const pace = (moved: number): number => { const k = (moved / WAY) * 3, i = Math.min(2, Math.floor(k)), into = Math.min(1, ((k - i) * WAY) / 3 / 2); return i ? PACE[i - 1] + (PACE[i] - PACE[i - 1]) * into : PACE[0]; };
/** How long the whole belt takes when it starts at one link a second. */
const LONG = (() => { let sum = 0; for (let m = 0.005; m < WAY; m += 0.01) sum += 0.01 / pace(m); return sum; })();

/**
 * The belt of a Belt-Fed Grenade Launcher runs past on its way into the drum, and the night shift left holes in it. A tap puts a
 * grenade into an empty link, and knocks a good grenade out again. A banana, or a grenade without a top, is wedged in and takes a few tugs. Almo keeps
 * asking whether it is ready, and every time it goes faster. Same seed and same input, same run.
 */
export class FeedRun {
  readonly kind = 'feed';
  readonly seconds: number;
  readonly rules;
  readonly links: Link[];
  time = 0;
  /** How far the belt has come, in links, and how fast it goes. */
  moved = 0; speed = 0;
  /** It has been made faster this often. */
  gear = 0;
  tosses: Toss[] = [];
  /** How many links the drum has swallowed. */
  eaten = 0;
  gaps = 0; duds = 0; junk: number[] = []; knocked = 0; filled = 0;
  /** Links filled in a row without a mistake. */
  streak = 0;
  /** When the last hole went into the drum. */
  gapAt = -9;
  /** The belt has stopped for a hole. Only on Recruit. */
  waits = false;
  doneAt = Infinity;
  private quick = 0;
  /** Links that were not done when the shift began. */
  private holes: number;
  private events: FeedEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = FEED[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    const links: Link[] = this.links = Array.from({ length: LINKS }, () => ({ holds: null, what: -1, early: false, at: -9, tugs: 0, tugAt: -9 }));
    // The first few are plain holes. After that come the ones that are done, in groups, and now and then something else.
    const free = (i: number, n: number) => links.slice(Math.max(0, i - 1), i + n + 1).every((l) => l.holds === null);
    for (let left = rules.done, tries = 0; left > 0 && tries < 400; tries++) {
      const n = Math.min(left, 1 + rng.int(3)), i = 4 + rng.int(LINKS - 5 - n);
      if (!free(i, n)) continue;
      for (let k = i; k < i + n; k++) { links[k].holds = 'grenade'; links[k].early = true; }
      left -= n;
    }
    const kinds = rng.shuffle(Array.from({ length: ODDS }, (_, i) => i));
    for (let n = 0; n < rules.junk; n++) { // one in every stretch of the belt
      const from = 9 + ((LINKS - 11) * n) / rules.junk, span = (LINKS - 11) / rules.junk - 2;
      let i = Math.floor(from + rng.next() * span); while (links[i].holds) i++;
      links[i].holds = 'junk'; links[i].what = kinds[n % ODDS];
    }
    // The night shift lost some tops as well. Those hide next to good ones wherever there is room.
    const good = (i: number) => links[i]?.holds === 'grenade';
    for (let left = rules.topless; left > 0;) {
      const room = links.map((_, i) => i).filter((i) => i > 6 && i < LINKS - 2 && !links[i].holds && links[i - 1].holds !== 'dud' && links[i + 1].holds !== 'dud'), near = room.filter((i) => good(i - 1) || good(i + 1)), from = near.length ? near : room;
      links[from[rng.int(from.length)]].holds = 'dud'; left--;
    }
    this.holes = links.filter((l) => !l.early).length;
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.doneAt === Infinity; }
  get total(): number { return DRUM; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  /** Grenades in the drum by now. */
  get grenades(): number { return DRUM - LINKS + this.eaten - this.bad; }
  /** Links that went into the drum without a good grenade in them. */
  get bad(): number { return this.gaps + this.junk.length + this.duds; }
  /** How far along a link is: 0 where the belt comes in, MOUTH where the drum begins, and further on it is inside. */
  at(i: number): number { return this.moved + START - i; }
  /** Seconds since the last link went in. */
  get called(): number { return this.time - this.doneAt; }
  get leaving(): number { return this.called - LEAVES; }
  get ended(): boolean { return this.called >= TOLD; }
  get over(): boolean { return this.called >= OVER; }
  /** The link that needs a hand first. */
  get next(): number { for (let i = this.eaten; i < LINKS && this.at(i) >= 0; i++) if (this.links[i].holds !== 'grenade') return i; return -1; }

  get result(): FeedResult {
    const { gaps, junk, duds, knocked, holes, bad } = this, done = Math.max(0, 1 - (bad + (LINKS - this.eaten)) / holes);
    const quick = this.timed ? Math.min(1, this.quick / Math.max(1, this.filled) / SWIFT) : UNTIMED;
    return { diver: this.diver, grenades: this.grenades, total: DRUM, gaps, junk: [...junk], duds, knocked, score: 0.7 * done ** 1.5 + 0.2 * done * quick + 0.1 * done * Math.max(0, 1 - knocked / CLUMSY) };
  }

  /** A finger on a link. What is stuck in it only moves a bit. Pulling the finger away is one more tug: call it again for that. */
  tap(i: number): void {
    const l = this.links[i], s = this.at(i);
    if (!this.open || !l || s < 0 || s > MOUTH) return;
    if (!l.holds) {
      l.holds = 'grenade'; l.at = this.time; this.filled++; this.streak++; this.quick += (MOUTH - s) / MOUTH;
      this.events.push('link-in'); return;
    }
    if (l.holds === 'grenade' && this.time - l.at < GRACE) return;
    if (l.holds !== 'grenade') {
      l.tugs = Math.floor(l.tugs + 1.001); l.tugAt = this.time;
      if (l.tugs < TUGS[l.holds]) { this.events.push('link-tug'); return; }
    }
    this.tosses.push({ link: i, at: this.time, s, what: l.holds === 'junk' ? l.what : l.holds });
    if (l.holds !== 'grenade') this.events.push(l.holds === 'junk' ? 'link-junk' : 'link-dud'); else { this.knocked++; this.streak = 0; this.events.push('link-out'); }
    l.holds = null;
  }
  /** A finger next to all of them. */
  miss(): void { if (this.open) this.events.push('link-miss'); }

  /** One fixed tick. Returns what happened in it. */
  step(): FeedEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (passed(OPENS)) this.events.push('feed-go');
    if (this.open) this.run(dt); else this.speed = 0;
    if (this.timed && passed(OPENS + this.seconds - 5) && this.doneAt === Infinity) this.events.push('feed-last');
    if (passed(this.doneAt + LID)) this.events.push('feed-lid');
    if (passed(this.doneAt + SHUT)) this.events.push('feed-shut');
    if (passed(this.doneAt + LEAVES)) this.events.push('belt-away');
    if (passed(this.doneAt + TOLD)) this.events.push('feed-told');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private run(dt: number): void {
    const first = this.timed ? LONG / this.seconds : this.rules.pace;
    let v = first * pace(this.moved);
    if (!this.timed) { // nothing goes into the drum with a hole in it: the belt slows down, and waits
      const { next } = this, room = next < 0 ? 9 : MOUTH - 0.7 - this.at(next), k = Math.max(0, Math.min(1, room / 1.6));
      v *= k;
      const stuck = k < 0.06;
      if (stuck && !this.waits) this.events.push('feed-waits');
      if (stuck) v = 0;
      this.waits = stuck;
      v = this.speed + (v - this.speed) * Math.min(1, dt * (v < this.speed ? 60 : 7)); // off again, but not with a jerk
    }
    this.speed = v; this.moved += v * dt;
    for (const l of this.links) if (l.tugs > 0 && this.time - l.tugAt > HOLDS) l.tugs = Math.max(0, l.tugs - SINKS * dt);
    const gear = Math.min(2, Math.floor((this.moved / WAY) * 3));
    if (gear > this.gear) { this.gear = gear; this.events.push('feed-faster'); }
    while (this.eaten < LINKS && this.at(this.eaten) >= MOUTH) {
      const l = this.links[this.eaten++];
      if (l.holds === 'junk') { this.junk.push(l.what); this.streak = 0; this.gapAt = this.time; this.events.push('feed-junk'); }
      if (l.holds === 'dud') { this.duds++; this.streak = 0; this.gapAt = this.time; this.events.push('feed-dud'); }
      if (!l.holds) { this.gaps++; this.streak = 0; this.gapAt = this.time; this.events.push('feed-gap'); }
    }
    if (this.eaten >= LINKS) { this.doneAt = this.time; this.waits = false; }
  }
}
