import { DRILL, SHARED, type DifficultyId } from './config';
import { onGround } from './squad';
import { INTRO } from './skirmish';
import { Rng } from './rng';

export type DrillEvent = 'plates-up' | 'drill-hit' | 'drill-friend' | 'drill-missed' | 'drill-stray' | 'solo' | 'solo-hit' | 'solo-friend' | 'solo-unknown' | 'trained' | 'sentry-packed';

/** The bots it has to learn. A spy is a Trooper in a diver's cape. */
export type Foe = 'trooper' | 'spy' | 'devastator' | 'berserker' | 'hulk';
/** What is cut out of the plate. Divers come in two poses. */
export type Figure = Foe | 'diver' | 'salute';

/** One steel plate on the range. */
export interface Target {
  id: number;
  figure: Figure;
  /** Whose face is on it. Null: a bot. */
  diver: string | null;
  /** Which slot of the range it comes up in. */
  spot: number;
  upAt: number;
  /** When it goes back down by itself. */
  downAt: number;
  shotAt: number | null;
  /** Part of the line-up it shoots by itself, not of what you teach it. */
  alone: boolean;
}

/** What the sentry does about one plate when it shoots by itself. */
export interface Turn { target: Target; at: number; does: 'shoot' | 'spare' | 'wonder'; /** Seconds it looks before it does it. */ looks: number }

const GRUDGE_COST = 0.25;

export interface DrillResult {
  diver: string;
  /** Bots you pointed out, out of all that came up. */
  taught: number; total: number;
  /** Divers it now thinks are bots. */
  grudges: string[];
  /** Kinds of bot it let go, because you did. */
  unknown: Foe[];
  /** 0 to 1. */
  score: number;
}

/** The slots, in meters: across the range, and which of its steps they are on (0 is the nearest). */
export const RANGE = {
  tall: [0, 1, 2].flatMap((row) => [-3.1, 0, 3.1].map((x) => ({ x, row }))),
  wide: [0, 1].flatMap((row) => [-8, -4, 0, 4, 8].map((x) => ({ x, row }))),
};

const FIRST = INTRO + 0.35;
const GAP = 0.34; // seconds between one lot of plates and the next
/** A tap this late still counts: a bot for as long as there is anything of it to see, a diver hardly, or a quick finger costs you a friend. */
const GRACE = 0.2, SPARED = 0.09;
const AGAIN = 0.1; // seconds between two bursts at nothing
const BEFORE_SOLO = 1.25, AFTER_SOLO = 0.75, VERDICT = 2.6;

/**
 * Teaching a sentry who to shoot. Steel plates come up on the ship's range,
 * bots and divers. Whatever you tap, it learns to shoot. Then every plate
 * comes up at once and it shows what it has learned, without you.
 * Same seed and same input, same run.
 */
export class DrillRun {
  readonly kind = 'drill';
  readonly spots;
  readonly squad: string[];
  readonly targets: Target[] = [];
  readonly total: number;
  readonly waves: number;
  /** The lot of plates that is up, from 1. */
  wave = 0;
  time = 0;
  /** When it starts to shoot by itself, and what it will do. */
  soloAt = Infinity;
  solo: Turn[] = [];
  endAt = Infinity;
  /** Where the last burst went. Null: into the wall. */
  last: { target: Target | null; at: number } | null = null;
  /** The plate the keyboard is on. */
  eye: Target | null = null;
  private lots: { foe: Foe | null }[][];
  private nextAt = FIRST;
  private busy = 0;
  private rng: Rng;
  private divers: string[] = [];
  private events: DrillEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false) {
    const rules = DRILL[level], rng = this.rng = new Rng(seed);
    this.spots = wide ? RANGE.wide : RANGE.tall;
    this.squad = onGround(diver); // as on the map of a red strike
    // The first lot is always the same: one Trooper, so you see what this is about.
    const [first, ...rest] = rules.lots;
    let lots = rng.shuffle(rest);
    for (let i = 0; i < 20 && lots.some(([bots], k) => !bots && k > 0 && !lots[k - 1][0]); i++) lots = rng.shuffle(rest);
    const foes = [...rng.shuffle(rules.bots)];
    foes.splice(foes.indexOf('trooper'), 1);
    foes.unshift('trooper');
    this.lots = [first, ...lots].map(([bots, friends]) => rng.shuffle([...foes.splice(0, bots), ...Array<null>(friends).fill(null)]).map((foe) => ({ foe })));
    this.waves = this.lots.length;
    this.total = rules.bots.length;
  }

  /** Plates with bots on them stay until they are shot, so there is no clock to watch. */
  get waits(): boolean { return DRILL[this.level].waits; }
  get up(): Target[] { return this.targets.filter((t) => t.shotAt === null && this.time >= t.upAt && this.time < t.downAt + (t.diver ? SPARED : GRACE)); }
  /** You are teaching. After this it is on its own. */
  get teaching(): boolean { return this.soloAt === Infinity; }
  /** How much of its time the lot that is up still has, 1 to 0. */
  get left(): number {
    const now = this.targets.filter((t) => t.downAt > this.time);
    return this.teaching && now.length ? Math.max(0, Math.min(1, (now[0].downAt - this.time) / this.shows(now))) : 0;
  }
  get ended(): boolean { return this.time >= this.endAt; }
  get over(): boolean { return this.time >= this.endAt + VERDICT; }

  get result(): DrillResult {
    const bots = this.targets.filter((t) => !t.diver && !t.alone), taught = bots.filter((t) => t.shotAt !== null).length;
    const grudges = this.squad.filter((name) => this.targets.some((t) => t.diver === name && t.shotAt !== null && !t.alone));
    return {
      diver: this.diver, taught, total: this.total, grudges,
      unknown: [...new Set(bots.map((t) => t.figure as Foe))].filter((kind) => !this.knows(kind)),
      score: Math.max(0, taught / this.total - grudges.length * GRUDGE_COST),
    };
  }

  /** It takes to a kind of bot once you have pointed out at least half of those it saw. */
  private knows(kind: Foe): boolean {
    const seen = this.targets.filter((t) => t.figure === kind && !t.alone);
    return seen.filter((t) => t.shotAt !== null).length * 2 >= seen.length && seen.length > 0;
  }

  /** Tells it to shoot this. Null is nothing in particular. A plate that is up is never refused, however soon after the last tap. */
  shoot(target: Target | null): void {
    if (!this.teaching || this.time < INTRO || (target && target.shotAt !== null)) return; // the second half of a double tap
    if (target && !this.up.includes(target)) target = null;
    if (!target && this.time < this.busy) return;
    this.busy = this.time + AGAIN;
    this.last = { target, at: this.time };
    if (!target) { this.events.push('drill-stray'); return; }
    target.shotAt = this.time;
    this.events.push(target.diver ? 'drill-friend' : 'drill-hit');
    if (this.eye === target) this.eye = null;
    // All the bots are down: no need to wait.
    const lot = this.targets.filter((t) => t.downAt > this.time);
    if (!target.diver && lot.every((t) => t.diver || t.shotAt !== null)) for (const t of lot) t.downAt = Math.min(t.downAt, Math.max(this.time, t.upAt) + 0.22);
  }

  /** Keyboard: on to the next plate this way. `y` up is the farther step. */
  look(x: number, y: number): void {
    const { up, eye, spots } = this;
    const from = eye && up.includes(eye) ? spots[eye.spot] : null;
    if (!from) { this.eye = up[0] ?? null; return; }
    const way = (t: Target) => { const s = spots[t.spot], dx = (s.x - from.x) / 3.2, dy = s.row - from.row, along = dx * x + dy * y; return along > 0.1 ? Math.hypot(dx, dy) + 2 * Math.abs(dx * y - dy * x) : Infinity; };
    const next = up.filter((t) => t !== eye && way(t) < Infinity).sort((a, b) => way(a) - way(b))[0];
    if (next) this.eye = next;
  }

  step(): DrillEvent[] {
    const was = this.time;
    this.time += SHARED.tickSeconds;
    const passed = (t: number) => was < t && this.time >= t;
    if (this.teaching) {
      if (this.targets.some((t) => !t.diver && t.shotAt === null && passed(t.downAt + GRACE))) this.events.push('drill-missed');
      if (this.eye && !this.up.includes(this.eye)) this.eye = null;
      const busy = this.targets.reduce((m, t) => Math.max(m, t.downAt), 0);
      if (this.wave) this.nextAt = busy + GAP;
      if (this.time >= this.nextAt) { if (this.wave < this.waves) this.raise(); else this.letGo(); }
    }
    if (passed(this.soloAt - 0.62)) this.events.push('solo');
    for (const s of this.solo) if (s.does !== 'spare' && passed(s.at)) {
      if (s.does === 'shoot') { s.target.shotAt = this.time; this.last = { target: s.target, at: this.time }; }
      this.events.push(s.does === 'wonder' ? 'solo-unknown' : s.target.diver ? 'solo-friend' : 'solo-hit');
    }
    if (passed(this.endAt)) this.events.push('trained');
    if (passed(this.endAt + VERDICT - 0.55)) this.events.push('sentry-packed');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  /** Seconds a lot stays up. Later ones are quicker, and each bot past the first buys a little more. */
  private shows(lot: { figure: Figure; diver: string | null }[]): number {
    const { show, extra } = DRILL[this.level], k = (this.wave - 1) / (this.waves - 1);
    return show[0] + (show[1] - show[0]) * k + extra * Math.max(0, lot.filter((t) => !t.diver).length - 1);
  }

  private raise(): void {
    const { rng, spots } = this, lot = this.lots[this.wave++], before = new Set(this.targets.filter((t) => t.downAt > this.time - 1).map((t) => t.spot));
    const free = rng.shuffle(spots.map((_, i) => i)).sort((a, b) => +before.has(a) - +before.has(b));
    if (this.wave === 1) free.unshift(spots.findIndex((s) => s.x === 0)); // straight ahead
    const { late } = DRILL[this.level], added: Target[] = [];
    this.center(free, lot.map((l) => l.foe));
    lot.forEach(({ foe }, i) => {
      if (!this.divers.length) this.divers = rng.shuffle(this.squad);
      const diver = foe ? null : this.divers.splice(this.divers.findIndex((d) => added.every((t) => t.diver !== d)), 1)[0];
      added.push({ id: this.targets.length + i, figure: foe ?? this.pose(diver!), diver, spot: free[i], upAt: this.time + (i ? rng.next() * late : 0), downAt: 0, shotAt: null, alone: false });
    });
    // The first bot in a cape stays a little longer, so you get to read its sign.
    const trick = added.some((t) => t.figure === 'spy') && !this.targets.some((t) => t.figure === 'spy');
    const down = this.waits && added.some((t) => !t.diver) ? Infinity : Math.max(...added.map((t) => t.upAt)) + this.shows(added) + (trick ? 0.4 : 0);
    for (const t of added) t.downAt = down;
    this.targets.push(...added);
    this.events.push('plates-up');
  }

  /** A Hulk is too wide for the sides of a phone held upright, so it swaps places with whoever has the middle. */
  private center(places: number[], figures: (Figure | null)[]): void {
    if (this.spots === RANGE.wide) return;
    const middle = (i: number) => this.spots[places[i]].x === 0, hulk = (i: number) => figures[i] === 'hulk';
    figures.forEach((_, i) => {
      if (!hulk(i) || middle(i)) return;
      const k = places.findIndex((_, j) => middle(j) && !hulk(j));
      [places[i], places[k]] = [places[k], places[i]];
    });
  }

  /** Each diver always stands the same way. */
  private pose(name: string): Figure { return (this.squad.indexOf(name) + this.seed) % 2 ? 'salute' : 'diver'; }

  /** Everything comes up at once, and it works its way through on its own: along the near step, and back along the next. */
  private letGo(): void {
    const { rng, spots } = this, { grudges } = this.result, kinds = [...new Set(DRILL[this.level].bots)], places = rng.shuffle(spots.map((_, i) => i));
    this.soloAt = this.time + BEFORE_SOLO;
    const cast: Pick<Target, 'figure' | 'diver'>[] = [...this.squad.map((d) => ({ figure: this.pose(d), diver: d })), ...Array.from({ length: spots.length - 4 }, (_, i) => ({ figure: kinds[i % kinds.length], diver: null }))];
    this.center(places, cast.map((c) => c.figure));
    const all = cast.map((c, i): Target => ({ ...c, id: this.targets.length + i, spot: places[i], upAt: this.soloAt - 0.62 + spots[places[i]].row * 0.05, downAt: Infinity, shotAt: null, alone: true }));
    const order = (t: Target) => { const s = spots[t.spot]; return s.row * 100 + (s.row % 2 ? -s.x : s.x); };
    let at = this.soloAt;
    for (const target of all.slice().sort((a, b) => order(a) - order(b))) {
      const does = target.diver ? (grudges.includes(target.diver) ? 'shoot' : 'spare') : this.knows(target.figure as Foe) ? 'shoot' : 'wonder';
      // It thinks twice about a diver. Then it does it anyway.
      const looks = target.diver ? (does === 'shoot' ? 0.62 : 0.3) : does === 'wonder' ? 0.5 : 0.17;
      this.solo.push({ target, at: at + looks, does, looks });
      at += looks + (does === 'shoot' ? (target.diver ? 0.45 : 0.2) : does === 'wonder' ? 0.3 : 0.06);
    }
    this.targets.push(...all);
    this.endAt = at + AFTER_SOLO;
  }
}
