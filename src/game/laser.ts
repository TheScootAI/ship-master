import { LASER, SHARED, SQUAD, type DifficultyId } from './config';
import { Rng } from './rng';

export type BotKind = 'trooper' | 'berserker' | 'devastator' | 'strider' | 'hulk' | 'tank' | 'fabricator';

/** Sizes in meters, speed in meters per second, `burn` in seconds under the laser. */
export const BOTS: Record<BotKind, { size: number; speed: number; burn: number; worth: number; scatters?: boolean }> = {
  trooper: { size: 0.9, speed: 2, burn: 0.1, worth: 1, scatters: true },
  berserker: { size: 1.1, speed: 4, burn: 0.3, worth: 2 },
  devastator: { size: 1.3, speed: 1.5, burn: 0.45, worth: 2 },
  strider: { size: 1.4, speed: 2.4, burn: 0.35, worth: 2 },
  hulk: { size: 1.9, speed: 1.8, burn: 0.8, worth: 4 },
  tank: { size: 2.8, speed: 1.1, burn: 1.2, worth: 5 },
  fabricator: { size: 3.2, speed: 0, burn: 1.5, worth: 5 },
};

export interface Bot {
  kind: BotKind;
  x: number; y: number;
  /** Direction it faces, in radians. 0 is up the screen. */
  face: number;
  /** Meters walked, for the legs. */
  walked: number;
  /** Seconds under the laser so far. */
  heat: number;
  diedAt: number | null;
}

export interface Diver {
  name: string;
  /** First letter and place in the squad, as the game shows it: A1. */
  tag: string;
  x: number; y: number; face: number; walked: number;
  heat: number;
  burnedAt: number | null;
  /** Where they are running to, and when they think again. */
  goal: { x: number; y: number }; thinkAt: number;
}

export type RunEvent = 'laser-on' | 'laser-off' | 'kill' | 'big-kill' | 'diver-burned';

export interface RunResult { diver: string; destroyed: number; total: number; burned: string[]; score: number }

const INTRO = 1.5;
const OUTRO = 2.2;
const LASER_SPEED = 16;
const LASER_GRIP = 5; // how quickly it answers the thumb
const HOLD_RANGE = 10;
const DIVER_SPEED = 5;
const DIVER_FLEES = 7; // meters from the laser
const DIVER_ROAM = 11; // meters they stray from where they landed
const DIVER_GAP = 4.6; // meters they keep from each other
const BURNED_COST = 0.2;

const nearest = <P extends { x: number; y: number }>(list: P[], to: { x: number; y: number }): P | null =>
  list.reduce<P | null>((best, p) => (!best || Math.hypot(p.x - to.x, p.y - to.y) < Math.hypot(best.x - to.x, best.y - to.y) ? p : best), null);

/**
 * Orbital Laser: a beam from the ship burns whatever it touches while you
 * drag it over the map. Plain rules, no browser code. Same seed and same
 * steering give the same run.
 */
export class LaserRun {
  readonly rules;
  readonly width: number;
  readonly height: number;
  readonly bots: Bot[] = [];
  readonly divers: Diver[] = [];
  /** Where the squad landed. They fight around it. */
  readonly camp: { x: number; y: number };
  laser: { x: number; y: number; vx: number; vy: number };
  aim: { x: number; y: number };
  /** Keyboard steering, -1 to 1 each way. */
  push = { x: 0, y: 0 };
  time = 0;
  /** Something is burning right now. */
  biting = false;
  private offAt: number;
  private rng: Rng;
  private events: RunEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false) {
    this.rules = LASER[level];
    this.offAt = INTRO + this.rules.seconds;
    [this.width, this.height] = wide ? [66, 38] : [40, 62];
    const { width: w, height: h } = this;
    const rng = this.rng = new Rng(seed);
    this.camp = wide
      ? { x: w * (0.14 + rng.next() * 0.06), y: h * (0.35 + rng.next() * 0.3) }
      : { x: w * (0.4 + rng.next() * 0.2), y: h * (0.84 + rng.next() * 0.04) };
    // Four to a squad. When someone else calls, they have taken the last place.
    const squad = SQUAD.slice(0, 4);
    if (diver && !squad.includes(diver)) squad[3] = diver;
    const turn = rng.next() * 6.28;
    squad.forEach((name, i) => {
      const at = this.inside(this.camp.x + Math.cos(turn + i * 1.571) * 4, this.camp.y + Math.sin(turn + i * 1.571) * 4, 3);
      this.divers.push({ name, tag: `${name[0]}${i + 1}`, ...at, face: rng.next() * 6.28, walked: rng.next() * 3, heat: 0, burnedAt: null, goal: at, thinkAt: 0 });
    });
    // Three groups, kept apart, all well away from the squad.
    const groups: { x: number; y: number }[] = [];
    for (let tries = 0; groups.length < 3; tries++) {
      const p = { x: w * (0.14 + rng.next() * 0.72), y: h * (0.12 + rng.next() * 0.7) };
      const apart = tries < 200 ? 17 : 8;
      if (Math.hypot(p.x - this.camp.x, p.y - this.camp.y) > apart && groups.every((g) => Math.hypot(p.x - g.x, p.y - g.y) > apart)) groups.push(p);
    }
    let n = 0;
    for (const kind of ['fabricator', 'tank', 'hulk', 'devastator', 'strider', 'berserker', 'trooper'] as const) {
      for (let i = 0; i < this.rules.bots[kind]; i++) {
        const g = groups[n++ % 3], a = rng.next() * Math.PI * 2, out = kind === 'fabricator' ? 0 : 2.5 + rng.next() * 6;
        this.bots.push({ kind, ...this.inside(g.x + Math.cos(a) * out, g.y + Math.sin(a) * out, 2), face: rng.next() * 6.28, walked: rng.next() * 3, heat: 0, diedAt: null });
      }
    }
    for (let i = 0; i < 40; i++) this.shoulder();
    this.laser = { x: w / 2, y: h * 0.45, vx: 0, vy: 0 };
    this.aim = { x: w / 2, y: h * 0.45 };
  }

  get firing(): boolean { return this.time >= INTRO && this.time < this.offAt; }
  get ended(): boolean { return this.time >= this.offAt; }
  get over(): boolean { return this.time >= this.offAt + OUTRO; }
  get secondsLeft(): number { return Math.max(0, Math.min(this.rules.seconds, this.offAt - this.time)); }

  get result(): RunResult {
    const dead = this.bots.filter((b) => b.diedAt !== null);
    const worth = (list: Bot[]) => list.reduce((sum, b) => sum + BOTS[b.kind].worth, 0);
    const burned = this.divers.filter((d) => d.burnedAt !== null).map((d) => d.name);
    return {
      diver: this.diver, destroyed: dead.length, total: this.bots.length, burned,
      score: Math.max(0, worth(dead) / worth(this.bots) - burned.length * BURNED_COST),
    };
  }

  /** Move the aim point by this many meters. */
  slide(dx: number, dy: number): void { this.aimAt(this.aim.x + dx, this.aim.y + dy); }
  aimAt(x: number, y: number): void { this.aim = this.inside(x, y, 0); }

  /** One fixed tick. Returns what happened in it. */
  step(): RunEvent[] {
    const dt = SHARED.tickSeconds;
    this.events = [];
    const wasFiring = this.firing;
    this.time += dt;
    if (!wasFiring && this.firing) this.events.push('laser-on');
    if (this.push.x || this.push.y) this.slide(this.push.x * LASER_SPEED * 1.2 * dt, this.push.y * LASER_SPEED * 1.2 * dt);
    this.moveLaser(dt);
    if (this.time > INTRO * 0.6) { this.moveBots(dt); this.shoulder(); }
    for (const d of this.divers) if (d.burnedAt === null) this.moveDiver(d, dt);
    this.biting = false;
    if (this.firing) this.burn(dt);
    if (wasFiring && !this.firing) this.events.push('laser-off');
    return this.events;
  }

  private moveLaser(dt: number): void {
    const l = this.laser;
    const dx = this.aim.x - l.x, dy = this.aim.y - l.y, d = Math.hypot(dx, dy);
    const want = Math.min(LASER_SPEED, d * 6);
    const grip = Math.min(1, LASER_GRIP * dt * 2);
    l.vx += ((d ? (dx / d) * want : 0) - l.vx) * grip;
    l.vy += ((d ? (dy / d) * want : 0) - l.vy) * grip;
    l.x += l.vx * dt;
    l.y += l.vy * dt;
  }

  private moveBots(dt: number): void {
    const { laser } = this, targets = this.divers.filter((d) => d.burnedAt === null);
    for (const b of this.bots) {
      const { speed, scatters } = BOTS[b.kind];
      if (b.diedAt !== null || !speed) continue;
      const target = nearest(targets, b) ?? this.camp;
      let dx = target.x - b.x, dy = target.y - b.y, pace = speed;
      const range = Math.hypot(dx, dy);
      if (range < HOLD_RANGE) pace = 0;
      if (scatters && this.firing && Math.hypot(b.x - laser.x, b.y - laser.y) < 7) {
        dx = b.x - laser.x; dy = b.y - laser.y; pace = speed * 1.6;
      }
      const want = Math.atan2(dx, -dy);
      const turn = Math.atan2(Math.sin(want - b.face), Math.cos(want - b.face));
      b.face += turn * Math.min(1, dt * (b.kind === 'tank' ? 1.2 : 5));
      Object.assign(b, this.inside(b.x + Math.sin(b.face) * pace * dt, b.y - Math.cos(b.face) * pace * dt, 1));
      b.walked += pace * dt;
    }
  }

  /** Bots push past each other instead of standing in one spot. */
  private shoulder(): void {
    const live = this.bots.filter((b) => b.diedAt === null);
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j], gap = (BOTS[a.kind].size + BOTS[b.kind].size) * 1.2;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
      if (d >= gap) continue;
      const move = (gap - d) * 0.25, still = (k: BotKind) => BOTS[k].speed === 0;
      if (!still(a.kind)) Object.assign(a, this.inside(a.x - (dx / d) * move, a.y - (dy / d) * move, 1));
      if (!still(b.kind)) Object.assign(b, this.inside(b.x + (dx / d) * move, b.y + (dy / d) * move, 1));
    }
  }

  /** Divers never stand still for long: they run from spot to spot, shooting, and clear out when the laser comes close. */
  private moveDiver(d: Diver, dt: number): void {
    const { laser } = this, from = Math.hypot(d.x - laser.x, d.y - laser.y);
    const scared = this.firing && from < DIVER_FLEES;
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
    d.x += (dx / left) * step; d.y += (dy / left) * step;
    d.walked += step;
  }

  /** Looks at a few places it could run to and takes the best one. */
  private nextSpot(d: Diver, scared: boolean): { x: number; y: number } {
    const { laser, camp } = this, bots = this.bots.filter((b) => b.diedAt === null);
    let best = { x: d.x, y: d.y }, bestCost = Infinity;
    for (let i = 0; i < 12; i++) {
      const a = this.rng.next() * 6.283, far = 3.5 + this.rng.next() * 6.5;
      const p = this.inside(d.x + Math.cos(a) * far, d.y + Math.sin(a) * far, 2.5);
      const threat = nearest(bots, p);
      let cost = this.rng.next() * 2 + Math.max(0, Math.hypot(p.x - camp.x, p.y - camp.y) - DIVER_ROAM) * 1.5;
      if (threat) cost += Math.max(0, 8 - Math.hypot(p.x - threat.x, p.y - threat.y)) * 1.2;
      if (this.firing) cost += Math.max(0, DIVER_FLEES + 3 - Math.hypot(p.x - laser.x, p.y - laser.y)) * (scared ? 5 : 2);
      for (const o of this.divers) if (o !== d && o.burnedAt === null) cost += Math.max(0, DIVER_GAP - Math.min(Math.hypot(p.x - o.x, p.y - o.y), Math.hypot(p.x - o.goal.x, p.y - o.goal.y))) * 2;
      if (cost < bestCost) { best = p; bestCost = cost; }
    }
    return best;
  }

  private burn(dt: number): void {
    const { laser, rules } = this;
    for (const b of this.bots) {
      const { size, burn } = BOTS[b.kind];
      if (b.diedAt !== null || Math.hypot(b.x - laser.x, b.y - laser.y) > rules.radius + size * 0.6) continue;
      this.biting = true;
      b.heat += dt;
      if (b.heat < burn) continue;
      b.diedAt = this.time;
      this.events.push(size > 1.5 ? 'big-kill' : 'kill');
    }
    for (const d of this.divers) {
      if (d.burnedAt !== null || Math.hypot(d.x - laser.x, d.y - laser.y) >= rules.radius) continue;
      d.heat += dt;
      if (d.heat > 0.12) { d.burnedAt = this.time; this.events.push('diver-burned'); }
    }
    // Nothing left to burn: switch off early.
    if (this.bots.every((b) => b.diedAt !== null)) this.offAt = Math.min(this.offAt, this.time + 0.3);
  }

  private inside(x: number, y: number, edge: number): { x: number; y: number } {
    return { x: Math.max(edge, Math.min(this.width - edge, x)), y: Math.max(edge, Math.min(this.height - edge, y)) };
  }
}
