import { BULLETS, FEED, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type FeedEvent = 'feed-go' | 'feed-faster' | 'link-in' | 'link-dud' | 'feed-dud' | 'link-out' | 'link-junk' | 'link-miss' | 'feed-gap' | 'feed-junk' | 'feed-waits' | 'feed-last' | 'feed-lid' | 'feed-shut' | 'feed-told' | 'belt-away'
  /** Only in the Maxigun's belt: five rounds in, five good ones or five backwards ones out, a link gone into the hood, and the barrels turn for joy. */
  | 'rounds-in' | 'rounds-out' | 'rounds-back' | 'rounds-gone' | 'gun-spins';

/** Whose belt it is: the one with grenades, or the Maxigun's. */
export type BeltKind = 'beltlauncher' | 'maxigun';

export interface Link {
  /** What is in it now. A dud is a grenade that has lost its top, or five rounds that point the wrong way. */
  holds: 'good' | 'junk' | 'dud' | null;
  /** Which piece of junk was in it, or is. */
  what: number;
  /** Whoever was here last night did this one. */
  early: boolean;
  /** When you put a grenade in, and which one of the supply that was. */
  at: number; nth: number;
}
/** What was knocked out of a link: when, where the link was, and what. */
export interface Toss { link: number; at: number; s: number; what: 'good' | 'dud' | number }

export interface FeedResult {
  diver: string;
  belt: BeltKind;
  /** Grenades or rounds in the drum, of so many. */
  loaded: number; total: number;
  gaps: number;
  /** Which other things went in, by their number. */
  junk: number[];
  /** Links with a grenade without a top, or with rounds that are backwards, that went in. */
  duds: number;
  /** Good ones that were knocked out again. */
  knocked: number;
  score: number;
}

/** So many links run past. The night shift did everything before them, and some of these. */
export const LINKS = 60;
/**
 * The two belts. The drum holds `total`, as in Helldivers 2, and `each` of them go into one link. `mouth` is the way of the belt, in links:
 * from where it comes in to where the drum swallows it. The first link is at `start` when it begins.
 */
export const BELTS: Record<BeltKind, { total: number; each: number; mouth: number; start: number }> = {
  beltlauncher: { total: 120, each: 1, mouth: 11.4, start: 5 },
  maxigun: { total: 1000, each: 5, mouth: 9.4, start: 4 },
};
/** How many different things there are that do not belong in it. */
export const ODDS = 3;
export const OPENS = 1.7;
/** A second tap on the same link right after the first is a mistake, and not a change of mind. */
export const GRACE = 0.45;
const LID = 0.5, SPINS = 0.6, SHUT = 1.35, LEAVES = 2, TOLD = 2.9, OVER = 5.4; // seconds after the last link
/** How much faster it goes every time Almo asks. */
export const PACE = [1, 1.4, 1.85];
/** After this many links Almo calls for the first time. */
export const ASKS = 8;
const CLUMSY = 5, SWIFT = 0.5; // so many knocked out and it was not neat, and this much of the way left when a link is filled is as quick as it gets

/** How fast it goes after this many links, against the start. It does not change all at once. */
const pace = (moved: number, way: number): number => { const k = (moved / way) * 3, i = Math.min(2, Math.floor(k)), into = Math.min(1, ((k - i) * way) / 3 / 2); return i ? PACE[i - 1] + (PACE[i] - PACE[i - 1]) * into : PACE[0]; };
/** How long the whole belt takes when it starts at one link a second. */
const long = (way: number): number => { let sum = 0; for (let m = 0.005; m < way; m += 0.01) sum += 0.01 / pace(m, way); return sum; };

/**
 * The belt of a Belt-Fed Grenade Launcher runs past on its way into the drum, and the night shift left holes in it. A tap puts a
 * grenade into an empty link, and takes out whatever is in a full one: a banana, a grenade without a top, or a good one by mistake. Almo keeps
 * asking whether it is ready, and every time it goes faster. The Maxigun's belt is the same with bullets, five to a link, and some of
 * those are in backwards. Same seed and same input, same run.
 */
export class FeedRun {
  readonly kind = 'feed';
  readonly seconds: number;
  readonly rules;
  /** Its way to the drum, in links. */
  readonly mouth: number;
  /** How many go into one link, and into the drum. */
  readonly each: number; readonly total: number;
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
  /** When each grenade was taken from the supply. */
  readonly takes: number[] = [];
  /** Links filled in a row without a mistake. */
  streak = 0;
  /** When the last hole went into the drum. */
  gapAt = -9;
  /** The belt has stopped for a hole. Only on Recruit. */
  waits = false;
  doneAt = Infinity;
  private quick = 0;
  /** Links until the last one is in, how long that takes when it starts at one a second, and where the first one is at the start. */
  private way: number; private long: number; private from: number;
  /** Links that were not done when the shift began. */
  private holes: number;
  private events: FeedEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly belt: BeltKind = 'beltlauncher') {
    const rules = this.rules = (belt === 'maxigun' ? BULLETS : FEED)[level], rng = new Rng(seed), { total, each, mouth, start } = BELTS[belt];
    this.seconds = rules.seconds; this.total = total; this.each = each; this.mouth = mouth; this.from = start;
    this.way = mouth + LINKS - 1 - start; this.long = long(this.way);
    const links: Link[] = this.links = Array.from({ length: LINKS }, () => ({ holds: null, what: -1, early: false, at: -9, nth: -1 }));
    // The first few are plain holes. After that come the ones that are done, in groups, and now and then something else.
    const free = (i: number, n: number) => links.slice(Math.max(0, i - 1), i + n + 1).every((l) => l.holds === null);
    for (let left = rules.done, tries = 0; left > 0 && tries < 400; tries++) {
      const n = Math.min(left, 1 + rng.int(3)), i = 4 + rng.int(LINKS - 5 - n);
      if (!free(i, n)) continue;
      for (let k = i; k < i + n; k++) { links[k].holds = 'good'; links[k].early = true; }
      left -= n;
    }
    const kinds = rng.shuffle(Array.from({ length: ODDS }, (_, i) => i));
    for (let n = 0; n < rules.junk; n++) { // one in every stretch of the belt
      const from = 9 + ((LINKS - 11) * n) / rules.junk, span = (LINKS - 11) / rules.junk - 2;
      let i = Math.floor(from + rng.next() * span); while (links[i].holds) i++;
      links[i].holds = 'junk'; links[i].what = kinds[n % ODDS];
    }
    // The night shift lost some tops as well. Those hide next to good ones wherever there is room.
    const good = (i: number) => links[i]?.holds === 'good';
    for (let left = rules.topless; left > 0;) {
      const room = links.map((_, i) => i).filter((i) => i > 6 && i < LINKS - 2 && !links[i].holds && links[i - 1].holds !== 'dud' && links[i + 1].holds !== 'dud'), near = room.filter((i) => good(i - 1) || good(i + 1)), from = near.length ? near : room;
      links[from[rng.int(from.length)]].holds = 'dud'; left--;
    }
    this.holes = links.filter((l) => !l.early).length;
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.doneAt === Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  /** Grenades or rounds in the drum by now. */
  get loaded(): number { return this.total - (LINKS - this.eaten + this.bad) * this.each; }
  /** Links that went into the drum with nothing good in them. */
  get bad(): number { return this.gaps + this.junk.length + this.duds; }
  /** How far along a link is: 0 where the belt comes in, `mouth` where the drum begins, and further on it is inside. */
  at(i: number): number { return this.moved + this.from - i; }
  /** Seconds since the last link went in. */
  get called(): number { return this.time - this.doneAt; }
  get leaving(): number { return this.called - LEAVES; }
  get ended(): boolean { return this.called >= TOLD; }
  get over(): boolean { return this.called >= OVER; }
  /** The link that needs a hand first. */
  get next(): number { for (let i = this.eaten; i < LINKS && this.at(i) >= 0; i++) if (this.links[i].holds !== 'good') return i; return -1; }

  get result(): FeedResult {
    const { gaps, junk, duds, knocked, holes, bad } = this, done = Math.max(0, 1 - (bad + (LINKS - this.eaten)) / holes);
    const quick = this.timed ? Math.min(1, this.quick / Math.max(1, this.filled) / SWIFT) : UNTIMED;
    return { diver: this.diver, belt: this.belt, loaded: this.loaded, total: this.total, gaps, junk: [...junk], duds, knocked, score: 0.7 * done ** 1.5 + 0.2 * done * quick + 0.1 * done * Math.max(0, 1 - knocked / CLUMSY) };
  }

  /** A finger on a link. One tap is enough, whatever is in it (Scott, 2026-12-30). */
  tap(i: number): void {
    const l = this.links[i], s = this.at(i);
    if (!this.open || !l || s < 0 || s > this.mouth) return;
    if (!l.holds) {
      l.holds = 'good'; l.at = this.time; l.nth = this.takes.push(this.time) - 1; this.filled++; this.streak++; this.quick += (this.mouth - s) / this.mouth;
      this.events.push(this.belt === 'maxigun' ? 'rounds-in' : 'link-in'); return;
    }
    if (l.holds === 'good' && this.time - l.at < GRACE) return;
    this.tosses.push({ link: i, at: this.time, s, what: l.holds === 'junk' ? l.what : l.holds });
    const gun = this.belt === 'maxigun';
    if (l.holds !== 'good') this.events.push(l.holds === 'junk' ? 'link-junk' : gun ? 'rounds-back' : 'link-dud'); else { this.knocked++; this.streak = 0; this.events.push(gun ? 'rounds-out' : 'link-out'); }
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
    if (passed(this.doneAt + SPINS) && this.belt === 'maxigun' && !this.bad) this.events.push('gun-spins');
    if (passed(this.doneAt + SHUT)) this.events.push('feed-shut');
    if (passed(this.doneAt + LEAVES)) this.events.push('belt-away');
    if (passed(this.doneAt + TOLD)) this.events.push('feed-told');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private run(dt: number): void {
    const first = this.timed ? this.long / this.seconds : this.rules.pace;
    let v = first * pace(this.moved, this.way);
    if (!this.timed) { // nothing goes into the drum with a hole in it: the belt slows down, and waits
      const { next } = this, room = next < 0 ? 9 : this.mouth - 0.7 - this.at(next), k = Math.max(0, Math.min(1, room / 1.6));
      v *= k;
      const stuck = k < 0.06;
      if (stuck && !this.waits) this.events.push('feed-waits');
      if (stuck) v = 0;
      this.waits = stuck;
      v = this.speed + (v - this.speed) * Math.min(1, dt * (v < this.speed ? 60 : 7)); // off again, but not with a jerk
    }
    this.speed = v; this.moved += v * dt;
    const gear = Math.min(2, Math.floor((this.moved / this.way) * 3));
    if (gear > this.gear) { this.gear = gear; this.events.push('feed-faster'); }
    while (this.eaten < LINKS && this.at(this.eaten) >= this.mouth) {
      const l = this.links[this.eaten++];
      if (l.holds === 'junk') { this.junk.push(l.what); this.streak = 0; this.gapAt = this.time; this.events.push('feed-junk'); }
      if (l.holds === 'dud') { this.duds++; this.streak = 0; this.gapAt = this.time; this.events.push('feed-dud'); }
      if (l.holds === 'good' && this.belt === 'maxigun') this.events.push('rounds-gone');
      if (!l.holds) { this.gaps++; this.streak = 0; this.gapAt = this.time; this.events.push('feed-gap'); }
    }
    if (this.eaten >= LINKS) { this.doneAt = this.time; this.waits = false; }
  }
}
