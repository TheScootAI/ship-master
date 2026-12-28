import { SHARED, SQUAD, type DifficultyId } from './config';
import { Rng } from './rng';

export type BotKind = 'trooper' | 'berserker' | 'devastator' | 'strider' | 'hulk' | 'tank' | 'fabricator' | 'factory';

/** Sizes in meters, speed in meters per second, `burn` in seconds under the laser. `tough` ones survive the edge of a blast. */
export const BOTS: Record<BotKind, { name: string; size: number; speed: number; burn: number; tough?: boolean; worth: number; scatters?: boolean }> = {
  trooper: { name: 'Trooper', size: 0.9, speed: 2, burn: 0.1, worth: 1, scatters: true },
  berserker: { name: 'Berserker', size: 1.1, speed: 4, burn: 0.3, worth: 2 },
  devastator: { name: 'Devastator', size: 1.3, speed: 1.5, burn: 0.45, worth: 2 },
  strider: { name: 'Scout Strider', size: 1.4, speed: 2.4, burn: 0.35, worth: 2 },
  hulk: { name: 'Hulk', tough: true, size: 1.9, speed: 1.8, burn: 0.8, worth: 4 },
  tank: { name: 'Tank', tough: true, size: 2.8, speed: 1.1, burn: 1.2, worth: 5 },
  fabricator: { name: 'Fabricator', tough: true, size: 3.2, speed: 0, burn: 1.5, worth: 5 },
  factory: { name: 'Factory Strider', tough: true, size: 4.4, speed: 1.3, burn: 2.5, worth: 8 },
};

export interface Bot {
  kind: BotKind;
  x: number; y: number;
  /** Direction it faces, in radians. 0 is up the screen. */
  face: number;
  /** Meters walked, for the legs. */
  walked: number;
  /** How big this one is for its kind. */
  scale: number;
  /** 0 is untouched, 1 is finished. */
  hurt: number;
  diedAt: number | null;
}

export interface Diver {
  name: string;
  /** First letter and place in the squad, as the game shows it: A1. */
  tag: string;
  x: number; y: number; face: number; walked: number;
  heat: number;
  burnedAt: number | null;
  /** Has climbed into a vehicle, and is out of sight. */
  aboard?: boolean;
  /** Their corner of the map. They fight around it. */
  home: { x: number; y: number };
  /** Where they are running to, and when they think again. */
  goal: { x: number; y: number }; thinkAt: number;
}

/** What a Pelican brings. */
export type VehicleKind = 'mech' | 'emancipator' | 'lumberer' | 'breakthrough' | 'frv' | 'supplyfrv' | 'incinerator' | 'bastion' | 'maelstrom';
export type StrikeKind = 'laser' | 'salvo' | 'salvo120' | 'napalm' | 'rail' | 'rhythm' | 'gatling' | 'eagle' | 'precision' | 'heavy' | 'cluster' | 'smoke' | 'gas' | 'rockets' | 'strafe' | VehicleKind | 'ems';
/** The guns on those, by the noise they make. */
export type Gun = 'minigun' | 'autocannon' | 'tank-gun' | 'flamer' | 'flak' | 'rifle' | 'missile';
export type RunEvent = 'laser-on' | 'laser-off' | 'loaded' | 'shell-away' | 'shell-hit' | 'light-away' | 'light-hit' | 'napalm-away' | 'napalm-hit' | 'ablaze' | 'out-of-reach' | 'not-ready' | 'rail-ready' | 'rail-fire' | 'rail-hit' | 'sighted' | 'precision-fire' | 'precision-hit' | 'beat' | 'note-hit' | 'airburst' | 'airburst-weak' | 'volley' | 'volley-weak' | 'stray' | 'note-missed' | 'lined-up' | 'over-mark' | 'bombs-away' | 'bomb-hit' | 'bomb-stuck' | 'warn' | 'pulled' | 'punched' | 'scraped' | 'big-blast' | 'wave-hit' | 'wave-past' | 'canister' | 'canister-open' | 'bomblet' | 'mind-divers' | 'smoke-hit' | 'dash' | 'across' | 'gas-hit' | 'gone-mad' | 'diver-gassed' | 'lock' | 'lock-junk' | 'rocket-hit' | 'junk-hit' | 'guns-on' | 'burst' | 'brushed' | 'tree-hit' | 'kill' | 'big-kill' | 'diver-burned' | 'verdict' | 'hovering' | 'winch-on' | 'winch-off' | 'cargo-down' | 'cargo-up' | 'cargo-free' | 'cargo-cut' | 'cargo-crash' | 'cannon' | 'hull-hit' | 'climbed-in' | 'aboard' | Gun | 'deflect' | 'wave-locked' | 'wave-loose' | 'wave-next' | 'ems-away' | 'ems-hit';

export interface RunResult {
  strike: StrikeKind; diver: string; destroyed: number; total: number;
  /** Divers who were in the way. */
  burned: string[];
  score: number;
  /** Airburst and Gatling only: taps on the beat, and the longest run of them. */
  rhythm?: { hits: number; notes: number; streak: number };
  /** Napalm only: how much of the circle was on fire at the end, 0 to 1. */
  napalm?: { covered: number };
  /** Eagle only: meters from the beacon to the middle of the bombs. Nothing if they were never let go. */
  eagle?: { off: number | null };
  /** Precision Strike only: what it was meant for, how many meters off the shell landed, and whether anyone said when. */
  precision?: { target: string; off: number; hit: boolean; byItself: boolean };
  /** Cluster only: how many canisters it let go of. */
  cluster?: { used: number };
  /** Smoke only: who made it to the other wall, and whether anyone saw them on the way. */
  smoke?: { across: number; squad: number; unseen: boolean };
  /** Gas only: how many bots breathed it, and how many of those were shot by their own side. */
  gas?: { gassed: number; friendly: number };
  /** Rocket Pods only: how many of the big ones it got, salvos fired, and what else was the largest thing around. */
  rockets?: { got: number; marks: number; used: number; junk: ('rock' | 'wreck' | 'mech')[] };
  /** Strafing Run only: rounds fired, taps a second, whether the big ones at the end are down too, and what Eagle-1 brought home. */
  strafe?: { rounds: number; rate: number; big: boolean; home: 'clean' | 'leaves' | 'tree' };
  /** 500kg only: how Eagle-1 got away from the blast. */
  escape?: 'clean' | 'singed' | 'caught';
  /** Pelican only: which vehicle, meters from the beacon to where it stands, how much of the Pelican is left, and whether it was dropped. */
  delivery?: { vehicle: VehicleKind; off: number; hull: number; smashed: boolean; cut: boolean; shotDown: boolean };
  /** EMS only: how many bots stopped, how well each wave fitted (0 to 1), the kinds that kept going, and the divers that stopped instead. */
  ems?: { matched: number; stopped: number; matches: number[]; missed: string[]; caught: string[]; byItself: boolean };
  /** Railcannon only: what it hit, what it should have hit, and how long the choice took. No seconds: nobody chose. */
  rail?: { hit: string; largest: string; right: boolean; seconds: number | null };
}

/** What a kind of strike asks of the map. `after` is the quiet time between the last shot and the verdict. With a `reach`, everything happens in a circle that wide around some spot, and if it `evacuates`, the divers have already left that. */
export interface Setup { seconds: number; bots: Partial<Record<BotKind, number>>; groups: number; after?: number; reach?: number; evacuates?: boolean;
  /** Meters across and down, where the usual map leaves no room for a console. */
  size?: [number, number] }

export const INTRO = 1.5;
const OUTRO = 2.2;
const AIM_SPEED = 19;
const HOLD_RANGE = 6.5; // meters bots stop short of a diver
const DIVER_SPEED = 5;
const DIVER_ROAM = 8; // meters they stray from where they landed
const DIVER_GAP = 4.6; // meters they keep from each other
const BURNED_COST = 0.2;

export const nearest = <P extends { x: number; y: number }>(list: P[], to: { x: number; y: number }): P | null =>
  list.reduce<P | null>((best, p) => (!best || Math.hypot(p.x - to.x, p.y - to.y) < Math.hypot(best.x - to.x, best.y - to.y) ? p : best), null);

/**
 * The map every red strike is played on: bots walking in on a squad of four,
 * seen from above. Each strike adds what the player does about it. Plain
 * rules, no browser code. Same seed and same input give the same run.
 */
export abstract class Skirmish {
  abstract readonly kind: StrikeKind;
  readonly width: number;
  readonly height: number;
  readonly bots: Bot[] = [];
  readonly divers: Diver[] = [];
  aim: { x: number; y: number };
  /** Keyboard steering, -1 to 1 each way. */
  push = { x: 0, y: 0 };
  time = 0;
  /** The only part of the map this gun can hit, if it has one. */
  readonly circle: { x: number; y: number; reach: number } | null = null;
  readonly seconds: number;
  /** Places to run away from right now. */
  protected dangers: { x: number; y: number; reach: number }[] = [];
  /** The middle of each group of bots. */
  protected groups: { x: number; y: number }[] = [];
  protected offAt: number;
  /** Killing every bot ends the run. */
  protected readonly sweeps: boolean = true;
  protected rng: Rng;
  protected events: RunEvent[] = [];
  protected after: number;

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide: boolean, setup: Setup) {
    this.seconds = setup.seconds;
    this.after = setup.after ?? 0;
    this.offAt = INTRO + setup.seconds;
    [this.width, this.height] = setup.size ?? (wide ? [66, 38] : [40, 62]);
    const { width: w, height: h } = this;
    const rng = this.rng = new Rng(seed);
    // Four to a squad. When someone else calls, they have taken the last place.
    const squad = SQUAD.slice(0, 4);
    if (diver && !squad.includes(diver)) squad[3] = diver;
    // One in each quarter of the map, so there is nowhere safe to shoot without looking.
    const quarters = rng.shuffle([[0, 0], [1, 0], [0, 1], [1, 1]]);
    squad.forEach((name, i) => {
      const [qx, qy] = quarters[i], home = { x: w * (0.13 + qx * 0.52 + rng.next() * 0.22), y: h * (0.1 + qy * 0.6 + rng.next() * 0.2) };
      this.divers.push({ name, tag: `${name[0]}${i + 1}`, ...home, face: rng.next() * 6.28, walked: rng.next() * 3, heat: 0, burnedAt: null, home, goal: home, thinkAt: 0 });
    });
    const { reach } = setup, within = (size: number) => reach! + 1 + rng.next() * Math.max(0, size - 2 * reach! - 2);
    if (reach) this.circle = { x: within(w), y: within(h), reach };
    if (setup.evacuates) this.evacuate();
    // The bots come in groups, kept apart, and never on top of a diver.
    const { groups } = this;
    for (let tries = 0; groups.length < setup.groups; tries++) {
      const p = { x: w * (0.14 + rng.next() * 0.72), y: h * (0.12 + rng.next() * 0.76) };
      const apart = tries < 200 ? 17 : tries < 400 ? 12 : tries < 900 ? 8 : 5, clear = tries < 600 ? 11 : tries < 900 ? 9 : tries < 1500 ? 6 : 0; // a small circle can be a tight fit
      if (this.circle && Math.hypot(p.x - this.circle.x, p.y - this.circle.y) > this.circle.reach - 2) continue;
      if (this.divers.every((d) => Math.hypot(p.x - d.x, p.y - d.y) > clear) && groups.every((g) => Math.hypot(p.x - g.x, p.y - g.y) > apart)) groups.push(p);
    }
    let n = 0;
    for (const kind of ['factory', 'fabricator', 'tank', 'hulk', 'devastator', 'strider', 'berserker', 'trooper'] as const) {
      for (let i = 0; i < (setup.bots[kind] ?? 0); i++) {
        const g = groups[n++ % groups.length], a = rng.next() * Math.PI * 2, out = kind === 'fabricator' ? 0 : 2.5 + rng.next() * (reach ? Math.min(6, reach - Math.hypot(g.x - this.circle!.x, g.y - this.circle!.y)) : 6);
        this.bots.push({ kind, ...this.inside(g.x + Math.cos(a) * out, g.y + Math.sin(a) * out, 2), face: rng.next() * 6.28, walked: rng.next() * 3, scale: 1, hurt: 0, diedAt: null });
      }
    }
    for (let i = 0; i < 40; i++) this.shoulder();
    this.aim = { x: w / 2, y: h * 0.45 };
  }

  get firing(): boolean { return this.time >= INTRO && this.time < this.offAt; }
  /** All done, and the verdict is up. */
  get ended(): boolean { return this.time >= this.offAt + this.after; }
  get endedAt(): number { return this.offAt + this.after; }
  get over(): boolean { return this.time >= this.offAt + this.after + OUTRO; }
  /** Whether there is a clock to show. */
  get timed(): boolean { return this.seconds < Infinity; }
  get secondsLeft(): number { return Math.max(0, Math.min(this.seconds, this.offAt - this.time)); }

  get result(): RunResult {
    const dead = this.bots.filter((b) => b.diedAt !== null);
    const worth = (list: Bot[]) => list.reduce((sum, b) => sum + BOTS[b.kind].worth, 0);
    const burned = this.divers.filter((d) => d.burnedAt !== null).map((d) => d.name);
    return {
      strike: this.kind, diver: this.diver, destroyed: dead.length, total: this.bots.length, burned,
      score: Math.max(0, worth(dead) / worth(this.bots) - burned.length * BURNED_COST),
    };
  }

  /** Move the aim point by this many meters. */
  slide(dx: number, dy: number): void { this.aimAt(this.aim.x + dx, this.aim.y + dy); }
  aimAt(x: number, y: number): void { this.aim = this.inside(x, y, 0); }

  /** One fixed tick. Returns what happened in it. */
  step(): RunEvent[] {
    const dt = SHARED.tickSeconds;
    const wasEnded = this.ended;
    this.time += dt;
    if (this.push.x || this.push.y) this.slide(this.push.x * AIM_SPEED * dt, this.push.y * AIM_SPEED * dt);
    this.strike(dt);
    if (this.time > INTRO * 0.6) { this.moveBots(dt); this.shoulder(); }
    for (const d of this.divers) if (d.burnedAt === null && !d.aboard && !this.stunned(d)) this.moveDiver(d, dt);
    if (this.ended && !wasEnded) this.events.push('verdict');
    const happened = this.events; // including what a tap did since the last tick
    this.events = [];
    return happened;
  }

  /** The player's side of one tick: move the weapon, do the damage, keep `dangers` up to date. */
  protected abstract strike(dt: number): void;

  /** True for a bot that has not set out yet. */
  protected waits(_bot: number): boolean { return false; }

  /** What this bot shoots at, if it is not simply the closest diver. Null holds its fire. */
  shotAt(_b: Bot): { x: number; y: number } | null | undefined { return undefined; }
  /** Where this bot is going, if not to the closest diver. */
  protected heads(_b: Bot): { x: number; y: number } | null { return null; }
  /** Ground that has to be free of rocks and trees, besides where the bots walk. */
  get clearings(): { x: number; y: number; radius: number }[] { return []; }

  /** Cannot move or shoot right now. */
  stunned(_who: Bot | Diver): boolean { return false; }

  protected kill(b: Bot): void {
    b.hurt = 1;
    b.diedAt = this.time;
    this.events.push(BOTS[b.kind].size > 1.5 ? 'big-kill' : 'kill');
    // Nothing left to hit: finish early.
    if (this.sweeps && this.bots.every((q) => q.diedAt !== null)) this.offAt = Math.min(this.offAt, this.time + 0.3);
  }

  protected burnDiver(d: Diver): void {
    d.burnedAt = this.time;
    this.events.push('diver-burned');
  }

  /** Everyone's corner moves to the closest free spot outside the circle. */
  private evacuate(): void {
    const { x, y, reach } = this.circle!, taken: { x: number; y: number }[] = [];
    for (const d of this.divers) {
      let best = d.home, least = Infinity;
      for (let i = 3; i <= this.width - 3; i++) for (let j = 3; j <= this.height - 3; j++) {
        if (Math.hypot(i - x, j - y) < reach + 2.5) continue;
        const cost = Math.hypot(i - d.home.x, j - d.home.y) + taken.reduce((sum, q) => sum + Math.max(0, 14 - Math.hypot(i - q.x, j - q.y)) * 3, 0);
        if (cost < least) { best = { x: i, y: j }; least = cost; }
      }
      taken.push(best);
      Object.assign(d, best, { home: best, goal: best });
    }
  }

  /** How much a diver would rather not run to this spot. */
  protected shy(_p: { x: number; y: number }): number { return 0; }
  /** Whether something stops a diver from taking this step. */
  protected blocks(_from: { x: number; y: number }, _to: { x: number; y: number }): boolean { return false; }

  /** The danger closest to swallowing this spot, if it is in reach of any. */
  private scare(p: { x: number; y: number }): { x: number; y: number } | null {
    return nearest(this.dangers.filter((q) => Math.hypot(p.x - q.x, p.y - q.y) < q.reach), p);
  }

  private moveBots(dt: number): void {
    const targets = this.divers.filter((d) => d.burnedAt === null && !d.aboard);
    for (const [i, b] of this.bots.entries()) {
      const { speed, scatters } = BOTS[b.kind];
      if (b.diedAt !== null || !speed || this.waits(i) || this.stunned(b)) continue;
      const lost = !!this.circle && this.strays(b, -1.5);
      const target = this.heads(b) || (!lost && nearest(targets, b)) || this.circle || { x: this.width / 2, y: this.height / 2 };
      let dx = target.x - b.x, dy = target.y - b.y, pace = speed;
      const range = Math.hypot(dx, dy);
      if (!this.onMap(b)) pace = Math.max(3.4, speed * 1.5);
      if (range < HOLD_RANGE) pace = 0;
      const from = scatters ? this.scare(b) : null;
      if (from) { dx = b.x - from.x; dy = b.y - from.y; pace = speed * 1.6; }
      const want = Math.atan2(dx, -dy);
      const turn = Math.atan2(Math.sin(want - b.face), Math.cos(want - b.face));
      b.face += turn * Math.min(1, dt * (b.kind === 'tank' || b.kind === 'factory' ? 1.2 : 5));
      const to = { x: b.x + Math.sin(b.face) * pace * dt, y: b.y - Math.cos(b.face) * pace * dt };
      if (this.circle && this.strays(to) && !this.strays(b)) continue; // they hold their ground and shoot from there
      Object.assign(b, this.onMap(b) ? this.inside(to.x, to.y, 1) : to); // late arrivals walk in from outside
      b.walked += pace * dt;
    }
  }

  /** Outside the circle, where no shell can reach. */
  private strays(p: { x: number; y: number }, by = 0.5): boolean { return Math.hypot(p.x - this.circle!.x, p.y - this.circle!.y) > this.circle!.reach - by; }

  /** Nobody is shoved further out than a shell on the edge can hit. */
  private held(p: { x: number; y: number }): { x: number; y: number } {
    if (!this.circle || !this.strays(p, -2.5)) return p;
    const { x, y, reach } = this.circle, k = (reach + 2.5) / Math.hypot(p.x - x, p.y - y);
    return { x: x + (p.x - x) * k, y: y + (p.y - y) * k };
  }

  /** Bots push past each other instead of standing in one spot. */
  private shoulder(): void {
    const live = this.bots.filter((b) => b.diedAt === null);
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j], gap = (BOTS[a.kind].size * a.scale + BOTS[b.kind].size * b.scale) * 1.2;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
      if (d >= gap || !this.onMap(a) || !this.onMap(b)) continue;
      const move = (gap - d) * 0.25, still = (q: Bot) => BOTS[q.kind].speed === 0 || this.stunned(q);
      if (!still(a)) Object.assign(a, this.held(this.inside(a.x - (dx / d) * move, a.y - (dy / d) * move, 1)));
      if (!still(b)) Object.assign(b, this.held(this.inside(b.x + (dx / d) * move, b.y + (dy / d) * move, 1)));
    }
  }

  /** Divers never stand still for long: they run from spot to spot, shooting, and clear out when something is about to land on them. */
  protected moveDiver(d: Diver, dt: number): void {
    const scared = !!this.scare(d);
    if (scared) d.thinkAt = Math.min(d.thinkAt, this.time + 0.2);
    if (this.time >= d.thinkAt) {
      d.goal = this.nextSpot(d, scared);
      d.thinkAt = this.time + (scared ? 0.35 : 1.1 + this.rng.next() * 1.4);
    }
    const dx = d.goal.x - d.x, dy = d.goal.y - d.y, left = Math.hypot(dx, dy);
    const threat = nearest(this.bots.filter((b) => b.diedAt === null), d);
    const running = left > 0.4;
    const want = running ? Math.atan2(dx, -dy) : threat ? Math.atan2(threat.x - d.x, d.y - threat.y) : d.face;
    d.face += Math.atan2(Math.sin(want - d.face), Math.cos(want - d.face)) * Math.min(1, dt * 11);
    if (!running) { d.thinkAt = Math.min(d.thinkAt, this.time + 0.3); return; }
    const step = Math.min(left, DIVER_SPEED * (scared ? 1.15 : 1) * dt);
    const to = { x: d.x + (dx / left) * step, y: d.y + (dy / left) * step };
    if (this.blocks(d, to)) { d.thinkAt = this.time; return; }
    d.x = to.x; d.y = to.y;
    d.walked += step;
  }

  /** Looks at a few places it could run to and takes the best one. */
  private nextSpot(d: Diver, scared: boolean): { x: number; y: number } {
    const { home } = d, bots = this.bots.filter((b) => b.diedAt === null);
    let best = { x: d.x, y: d.y }, bestCost = Infinity;
    for (let i = 0; i < 12; i++) {
      const a = this.rng.next() * 6.283, far = 3.5 + this.rng.next() * 6.5;
      const p = this.inside(d.x + Math.cos(a) * far, d.y + Math.sin(a) * far, 2.5);
      const threat = nearest(bots, p);
      let cost = this.rng.next() * 2 + Math.max(0, Math.hypot(p.x - home.x, p.y - home.y) - DIVER_ROAM) * 3 + this.shy(p);
      if (threat) cost += Math.max(0, 5.5 - Math.hypot(p.x - threat.x, p.y - threat.y)) * 1.2;
      for (const q of this.dangers) cost += Math.max(0, q.reach + 3 - Math.hypot(p.x - q.x, p.y - q.y)) * (scared ? 5 : 2);
      for (const o of this.divers) if (o !== d && o.burnedAt === null) cost += Math.max(0, DIVER_GAP - Math.min(Math.hypot(p.x - o.x, p.y - o.y), Math.hypot(p.x - o.goal.x, p.y - o.goal.y))) * 2;
      if (cost < bestCost) { best = p; bestCost = cost; }
    }
    return best;
  }

  protected onMap(p: { x: number; y: number }): boolean { return p.x >= 1 && p.y >= 1 && p.x <= this.width - 1 && p.y <= this.height - 1; }

  protected inside(x: number, y: number, edge: number): { x: number; y: number } {
    return { x: Math.max(edge, Math.min(this.width - edge, x)), y: Math.max(edge, Math.min(this.height - edge, y)) };
  }
}
