import { CATCH, SHARED, UNTIMED, type DifficultyId, type MortarKind } from './config';
import { Rng } from './rng';

export type CatchEvent = 'shell-throw' | 'junk-throw' | 'shell-bounce' | 'shell-swish' | 'shell-corner' | 'shell-in' | 'shell-clonk' | 'shell-bang' | 'shell-zap' | 'shell-gas' | 'gas-gone' | 'junk-in' | 'junk-floor' | 'crew-up' | 'sheet-last' | 'chief-leans' | 'chief-falls' | 'chief-saved' | 'chief-splat' | 'sheet-told' | 'mortar-away';

/** One way through the air, from where it was let go to where it meets the sheet or the pod. Meters: x to the right, y up. */
export interface Leg { at: number; lands: number; x: number; y: number; vx: number; vy: number; to: number; /** Where it is going. */ goal: 'sheet' | 'pod' | 'top' }
export interface Thing {
  id: number;
  kind: 'shell' | 'junk' | 'chief';
  /** Which piece of junk. */
  what: number;
  /** Who throws it, or -1. */
  by: number;
  /** When the arm starts to go back. */
  seenAt: number;
  spot: number;
  leg: Leg;
  /** How often it has been on the sheet. */
  bounces: number;
  /** Nobody caught it, and it is on its way to the floor. */
  missed: boolean;
  /** Where it ended up, and when. */
  end: 'pod' | 'floor' | 'top' | null;
  endAt: number;
}

export interface CatchResult {
  diver: string;
  what: MortarKind;
  shells: number; total: number;
  dropped: number;
  /** Things in the pod that are not shells. */
  junk: number;
  swishes: number;
  saved: boolean;
  score: number;
}

export const OPENS = 1.7;
/** Where the sheet is held, where things leave a hand upstairs, and where the pod swallows them. */
export const SHEET_UP = 1.02, HANDS_UP = 7.15, FLOOR = 0.14;
export const POD = { x: 2.12, up: 2.3 };
/** Where shells come down, and how far they are off that. */
export const SPOTS = [-1.75, -0.6, 0.55];
const STRAYS = 0.14;
/** Where the two upstairs stand, and the one who only watches. */
export const THROWERS = [-1.5, 0.75], CHIEF = -0.4;
/** How far the sheet can go, and how far from its middle it still catches: well, and with a corner. */
export const REACH = [-1.95, 0.85], GOOD = 0.42, CORNER = 0.68;
/** Shells next to each other on a shelf of the pod, and how many shelves there are. */
export const ABREAST = 4, SHELVES = 4;
/** Every so many shells on the floor, one of them goes off. */
export const LUCK = 3;
const DUCKS = 0.55, FLAT = 1.35, STIFF = 1.5, COUGHS = 0.6; // seconds: a clonk, a bang, a shock, and a lungful
/**
 * How long gas mixes them up once they have coughed, in seconds. One shell on the floor must not lead to the next: upstairs
 * they wait, so that nothing new comes down until `SETTLE` after that, and for `USED_TO_IT` after that it only makes them cough.
 */
export const MUDDLED = 1.5, SETTLE = 1.5, USED_TO_IT = 3;
/** The other way around, as seen by somebody full of gas. */
export const mirrored = (x: number): number => REACH[0] + REACH[1] - x;
const HOP = 4.5, SHORT = 4.1, HIGH = 5.5, LOW = 2.7; // how high it goes to the next spot, into the pod from close by, into the pod in one go, and off a corner
const LEANS = 1.7; // seconds the chief looks over the edge before there is too much of him over it
const LEAVES = 1.7, TOLD = 2.6, OVER = 5; // seconds after the end until the pod goes, until it says how it went, and until it is all over
const FASTER = 0.55;
const CLUMSY = 4, SHARP = 0.45; // so many on the floor and it was not a good job, and this part of them from the very middle is as good as it gets

/** Up from `y` to `top` and down to `end`, with this much gravity. */
function hop(at: number, g: number, x: number, y: number, top: number, to: number, end: number, goal: Leg['goal']): Leg {
  const up = Math.sqrt((2 * Math.max(0, top - y)) / g), down = Math.sqrt((2 * (top - end)) / g);
  return { at, lands: at + up + down, x, y, vx: (to - x) / (up + down), vy: g * up, to, goal };
}

/**
 * The lift that brings shells to a Mortar Sentry is broken, so the crew upstairs throws them down the shaft, and two
 * of them stand below with a sheet. Every bounce brings a shell one step closer to the pod, and one from the very
 * middle of the sheet goes there at once. Nobody fires anything. Same seed and same input, same run.
 */
export class CatchRun {
  readonly kind = 'catch';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'catch' | 'chief' | 'done' = 'catch';
  /** The middle of the sheet, how fast it goes, and where the finger wants it. */
  x = -1.17; vx = 0; target = -1.17;
  things: Thing[] = [];
  /** What happened to the two below, and until when they cannot walk. */
  hurt: { by: 'clonk' | 'bang' | 'zap' | 'gas'; at: number; until: number } | null = null;
  /** Gas in their heads: from when until when left is right to them. */
  fumes: { at: number; until: number } | null = null;
  shells = 0; dropped = 0; junk = 0; swishes = 0;
  /** When the sheet was last hit, where on it, and how hard. */
  dip = { at: -9, off: 0, hard: 0 };
  chief: Thing | null = null;
  leansAt = Infinity;
  saved = false;
  /** When there was nothing left to throw. */
  fullAt = Infinity;
  doneAt = Infinity;
  /** Arrow keys that are held. */
  push = 0;
  /** Where the finger was last, or nothing if it is the keys. */
  private finger: number | null = null;
  private nextAt = 1.1;
  private nextId = 0;
  private junkAt: number[];
  private bag: number[] = [];
  private oddments: number[];
  private rng: Rng;
  private events: CatchEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly what: MortarKind = 'mortar') {
    const rules = this.rules = CATCH[level], rng = this.rng = new Rng(seed);
    this.seconds = rules.seconds;
    this.oddments = rng.shuffle(Array.from({ length: JUNK }, (_, i) => i));
    // Junk comes once they are well on their way, and never twice in a row.
    this.junkAt = Array.from({ length: rules.junk }, (_, i) => Math.round(rules.total * (0.3 + (0.6 * (i + rng.next() * 0.6)) / rules.junk)));
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.phase !== 'done'; }
  get total(): number { return this.rules.total; }
  /** How many shelves of the pod they fill. */
  get shelves(): number { return Math.ceil(this.total / ABREAST); }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.fullAt))) : Infinity; }
  get stunned(): boolean { return !!this.hurt && this.time < this.hurt.until; }
  /** Full of gas: they carry the sheet the wrong way. */
  get muddled(): boolean { return !!this.fumes && this.time >= this.fumes.at && this.time < this.fumes.until; }
  /** After a bang nobody holds the sheet. Anything else they do with it in their hands. */
  get holding(): boolean { return !(this.stunned && this.hurt!.by === 'bang'); }
  /** What is in the air, or about to be. */
  get flying(): Thing[] { return this.things.filter((q) => q.end === null); }
  get called(): number { return this.time - this.doneAt; }
  get leaving(): number { return this.time - this.doneAt - LEAVES; }
  get ended(): boolean { return this.time >= this.doneAt + TOLD; }
  get over(): boolean { return this.time >= this.doneAt + OVER; }

  get result(): CatchResult {
    const { shells, total, dropped, junk, swishes, saved } = this, used = Math.min(this.time, this.fullAt) - OPENS;
    const spare = !this.timed ? UNTIMED : shells === total ? Math.max(0, Math.min(1, (1 - used / this.seconds) / (1 - FASTER))) : 0;
    return { diver: this.diver, what: this.what, shells, total, dropped, junk, swishes, saved, score: 0.5 * (shells / total) + 0.2 * (shells / total) * Math.max(0, 1 - (dropped + junk) / CLUMSY) + 0.2 * Math.min(1, swishes / (total * SHARP)) + 0.05 * spare + 0.05 * +saved };
  }

  /** Where a thing is. */
  where(q: Thing, t = this.time): { x: number; y: number } {
    const { leg } = q, s = Math.max(0, t - leg.at);
    return { x: leg.x + leg.vx * s, y: Math.max(FLOOR, leg.y + leg.vy * s - (this.rules.g * s * s) / 2) };
  }

  /** Bring the middle of the sheet here. With gas in their heads they go to the other side. */
  aim(x: number): void { this.finger = Math.max(REACH[0], Math.min(REACH[1], x)); this.target = this.muddled ? mirrored(this.finger) : this.finger; }

  /** One fixed tick. Returns what happened in it. */
  step(): CatchEvent[] {
    const dt = SHARED.tickSeconds, was = this.time, { rules } = this;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (this.hurt && passed(this.hurt.until)) this.events.push('crew-up');
    if (this.fumes && passed(this.fumes.until)) this.events.push('gas-gone');
    if (this.fumes && this.finger !== null && (passed(this.hurt!.until) || passed(this.fumes.until))) this.aim(this.finger); // the finger is still where it was, and they are not
    if (this.push) { this.finger = null; this.target = Math.max(REACH[0], Math.min(REACH[1], this.target + (this.muddled ? -1 : 1) * this.push * dt * rules.speed)); }
    if (this.stunned || !this.open) { this.vx = 0; if (this.stunned) this.target = this.x; } else {
      const want = Math.max(-rules.speed, Math.min(rules.speed, (this.target - this.x) * 16));
      this.vx += (want - this.vx) * Math.min(1, dt * 22); this.x = Math.max(REACH[0], Math.min(REACH[1], this.x + this.vx * dt));
    }
    if (this.phase === 'catch') this.throwMore();
    for (const q of this.flying) {
      if (passed(q.leg.at) && !q.bounces) this.events.push(q.kind === 'shell' ? 'shell-throw' : 'junk-throw');
      if (!q.missed && passed(q.leg.lands)) this.arrive(q);
      if (q.missed && this.where(q).y <= FLOOR) this.hitFloor(q);
    }
    if (this.timed && passed(OPENS + this.seconds - 5) && this.fullAt === Infinity) this.events.push('sheet-last');
    if (this.phase === 'catch' && (this.shells >= this.total || this.late) && !this.flying.length) {
      this.phase = 'chief'; this.fullAt = Math.min(this.fullAt, t); this.leansAt = Math.max(t + 0.5, this.hurt?.until ?? 0, this.fumes?.until ?? 0);
    }
    if (passed(this.leansAt)) this.events.push('chief-leans');
    if (this.phase === 'chief' && !this.chief && t >= this.leansAt + LEANS) { this.chief = this.add('chief', 0, -1, CHIEF, t, SPOTS[1] + 0.25 * (this.rng.next() - 0.5)); this.events.push('chief-falls'); }
    if (this.phase === 'chief' && this.chief?.end && t >= this.chief.endAt + (this.saved ? 0.5 : 1.3)) { this.phase = 'done'; this.doneAt = t; }
    if (passed(this.doneAt + LEAVES)) this.events.push('mortar-away');
    if (passed(this.doneAt + TOLD)) this.events.push('sheet-told');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private get late(): boolean { return this.timed && this.time >= OPENS + this.seconds; }

  private add(kind: Thing['kind'], what: number, by: number, x: number, at: number, to: number, spot = 1): Thing {
    const top = kind === 'chief' ? HANDS_UP - 0.1 : HANDS_UP + 0.35, y = kind === 'chief' ? HANDS_UP - 0.35 : HANDS_UP;
    const q: Thing = { id: this.nextId++, kind, what, by, seenAt: kind === 'chief' ? this.leansAt : at - this.rules.wind, spot, leg: hop(at, this.rules.g, x, y, top, to, SHEET_UP, 'sheet'), bounces: 0, missed: false, end: null, endAt: Infinity };
    this.things.push(q);
    return q;
  }

  private throwMore(): void {
    const { rules, time: t } = this, air = this.flying, shells = air.filter((q) => q.kind === 'shell').length;
    if (!shells && t < this.nextAt && t > 3) this.nextAt = Math.min(this.nextAt, t + rules.gap[1] * 0.4); // nobody likes to wait
    if (t < this.nextAt || this.late || this.shells + shells >= this.total || air.length >= rules.most || this.stunned) return;
    const thrown = this.things.filter((q) => q.kind === 'shell').length, odd = this.junkAt.length > 0 && thrown >= this.junkAt[0] && this.things.at(-1)?.kind === 'shell';
    const free = THROWERS.map((_, i) => i).filter((i) => !air.some((q) => q.by === i && t < q.leg.at + 0.35)), by = this.rng.shuffle(free)[0];
    if (by === undefined) return;
    if (!this.bag.length) this.bag = this.rng.shuffle([0, 1, 2]);
    const at = t + rules.wind, tried = odd ? this.rng.shuffle([0, 1, 2]) : [...this.bag];
    for (const spot of tried) {
      const to = SPOTS[spot] + (this.rng.next() * 2 - 1) * STRAYS, leg = hop(at, rules.g, THROWERS[by], HANDS_UP, HANDS_UP + 0.35, to, SHEET_UP, 'sheet');
      if (leg.lands < (this.fumes?.until ?? -9) + SETTLE || !this.fair(odd ? 'junk' : 'shell', leg, spot)) continue;
      if (odd) this.junkAt.shift(); else this.bag.splice(this.bag.indexOf(spot), 1);
      this.add(odd ? 'junk' : 'shell', odd ? this.oddments[(rules.junk - this.junkAt.length) % this.oddments.length] : 0, by, THROWERS[by], at, to, spot);
      const [first, last] = rules.gap, k = Math.min(1, thrown / this.total);
      this.nextAt = t + first + (last - first) * k;
      return;
    }
    this.nextAt = t + 0.1; // nowhere that two people could get to
  }

  /** Where a thing will need the sheet from here on, if it is caught neither very well nor badly. */
  private visits(leg: Leg, spot: number, kind: Thing['kind']): { t: number; x: number }[] {
    if (leg.goal !== 'sheet') return [];
    const all = [{ t: leg.lands, x: leg.to }];
    if (kind !== 'shell') return all;
    for (let s = spot + 1, l = leg; s < SPOTS.length; s++) { l = hop(l.lands, this.rules.g, l.to, SHEET_UP, HOP, SPOTS[s], SHEET_UP, 'sheet'); all.push({ t: l.lands, x: SPOTS[s] }); }
    return all;
  }
  /** Whether two people can still be everywhere they have to be. */
  private fair(kind: Thing['kind'], leg: Leg, spot: number): boolean {
    const mine = this.visits(leg, spot, kind);
    return this.flying.every((q) => this.visits(q.leg, q.spot, q.kind).every((a) => mine.every((b) => {
      const time = Math.abs(a.t - b.t), far = Math.abs(a.x - b.x);
      if (kind === 'junk' || q.kind === 'junk') return far > 1.05 || time > 0.55;
      return far < 0.4 || time > 0.16 + (far - 0.3) / (this.rules.speed * 0.6);
    })));
  }

  private arrive(q: Thing): void {
    const { time: t, rules } = this, { g } = rules, { leg } = q;
    if (leg.goal === 'pod') { this.finish(q, 'pod'); if (q.kind === 'shell') { this.shells++; this.events.push('shell-in'); } else { this.junk++; this.events.push('junk-in'); } return; }
    if (leg.goal === 'top') { this.finish(q, 'top'); return; }
    const off = leg.to - this.x, far = Math.abs(off);
    if (!this.holding || far > CORNER) { q.missed = true; return; }
    q.bounces++;
    this.dip = { at: t, off, hard: q.kind === 'chief' ? 1.7 : 1 };
    const send = (to: number, top: number, goal: Leg['goal'], end = goal === 'pod' ? POD.up : SHEET_UP) => { q.leg = hop(leg.lands, g, leg.to, SHEET_UP, top, to, end, goal); };
    if (q.kind === 'chief') { this.saved = true; this.events.push('chief-saved'); return send(CHIEF, HANDS_UP + 0.9, 'top', HANDS_UP - 0.95); }
    if (q.kind === 'junk') { this.events.push('shell-bounce'); return send(POD.x, SHORT, 'pod'); }
    if (far <= rules.perfect) { this.swishes++; this.events.push('shell-swish'); return send(POD.x, HIGH, 'pod'); }
    if (far > GOOD) { this.events.push('shell-corner'); return send(Math.max(REACH[0] - 0.2, Math.min(REACH[1], leg.to + Math.sign(off) * 0.3)), LOW, 'sheet'); }
    this.events.push('shell-bounce');
    q.spot++;
    if (q.spot >= SPOTS.length) send(POD.x, SHORT, 'pod'); else send(SPOTS[q.spot] + (this.rng.next() * 2 - 1) * STRAYS, HOP, 'sheet');
  }

  /** What they have in their hands upstairs goes back on the pile. */
  private putBack(): void {
    for (const q of this.things.filter((a) => a.by >= 0 && this.time < a.leg.at)) {
      this.things.splice(this.things.indexOf(q), 1);
      if (q.kind === 'junk') this.junkAt.unshift(0); else this.bag.push(q.spot);
    }
  }

  private finish(q: Thing, end: NonNullable<Thing['end']>): void { q.end = end; q.endAt = this.time; }

  private hitFloor(q: Thing): void {
    this.finish(q, 'floor');
    if (q.kind === 'junk') { this.events.push('junk-floor'); return; }
    if (q.kind === 'chief') { this.events.push('chief-splat'); return; }
    this.dropped++;
    const by = this.what === 'emsmortar' ? 'zap' : this.what === 'gasmortar' ? 'gas' : this.dropped % LUCK === 0 ? 'bang' : 'clonk', lasts = { clonk: DUCKS, bang: FLAT, zap: STIFF, gas: COUGHS }[by];
    this.hurt = { by, at: this.time, until: Math.max(this.time + lasts, this.hurt?.until ?? 0) };
    if (by === 'gas' && !(this.fumes && this.time < this.fumes.until + USED_TO_IT)) { this.fumes = { at: this.hurt.until, until: this.hurt.until + MUDDLED }; this.putBack(); }
    this.nextAt = Math.max(this.nextAt, this.time) + lasts * 0.6; // they do look first, upstairs
    this.events.push(`shell-${by}`);
  }
}
/** How many different things there are up there that are not shells. */
export const JUNK = 3;
