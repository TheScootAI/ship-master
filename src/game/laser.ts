import { LASER, SHARED, type DifficultyId } from './config';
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

export type RunEvent = 'laser-on' | 'laser-off' | 'kill' | 'big-kill' | 'diver-burned';

export interface RunResult { diver: string; destroyed: number; total: number; diverBurned: boolean; score: number }

const INTRO = 1.5;
const OUTRO = 2.2;
const LASER_SPEED = 16;
const LASER_GRIP = 5; // how quickly it answers the thumb
const HOLD_RANGE = 10;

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
  readonly diverAt: { x: number; y: number; face: number; burnedAt: number | null };
  laser: { x: number; y: number; vx: number; vy: number };
  aim: { x: number; y: number };
  /** Keyboard steering, -1 to 1 each way. */
  push = { x: 0, y: 0 };
  time = 0;
  /** Something is burning right now. */
  biting = false;
  private offAt: number;
  private diverHeat = 0;
  private events: RunEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false) {
    this.rules = LASER[level];
    this.offAt = INTRO + this.rules.seconds;
    [this.width, this.height] = wide ? [66, 38] : [40, 62];
    const { width: w, height: h } = this;
    const rng = new Rng(seed);
    this.diverAt = wide
      ? { x: w * (0.12 + rng.next() * 0.1), y: h * (0.35 + rng.next() * 0.3), face: 0, burnedAt: null }
      : { x: w * (0.35 + rng.next() * 0.3), y: h * (0.86 + rng.next() * 0.05), face: 0, burnedAt: null };
    // Three groups, kept apart, all well away from the diver.
    const groups: { x: number; y: number }[] = [];
    for (let tries = 0; groups.length < 3; tries++) {
      const p = { x: w * (0.14 + rng.next() * 0.72), y: h * (0.12 + rng.next() * 0.7) };
      const apart = tries < 200 ? 17 : 8;
      if (Math.hypot(p.x - this.diverAt.x, p.y - this.diverAt.y) > apart && groups.every((g) => Math.hypot(p.x - g.x, p.y - g.y) > apart)) groups.push(p);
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
    const diverBurned = this.diverAt.burnedAt !== null;
    return {
      diver: this.diver, destroyed: dead.length, total: this.bots.length, diverBurned,
      score: Math.max(0, worth(dead) / worth(this.bots) - (diverBurned ? 0.25 : 0)),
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
    this.moveDiver(dt);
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
    const { laser, diverAt } = this;
    for (const b of this.bots) {
      const { speed, scatters } = BOTS[b.kind];
      if (b.diedAt !== null || !speed) continue;
      let dx = diverAt.x - b.x, dy = diverAt.y - b.y, pace = speed;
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

  private moveDiver(dt: number): void {
    const d = this.diverAt, { laser } = this;
    if (d.burnedAt !== null) return;
    const dx = d.x - laser.x, dy = d.y - laser.y, far = Math.hypot(dx, dy) || 1;
    if (this.firing && far < 7) {
      d.face = Math.atan2(dx, -dy);
      Object.assign(d, this.inside(d.x + (dx / far) * 4.5 * dt, d.y + (dy / far) * 4.5 * dt, 1));
    } else {
      const b = this.bots.filter((q) => q.diedAt === null).sort((p, q) => Math.hypot(p.x - d.x, p.y - d.y) - Math.hypot(q.x - d.x, q.y - d.y))[0];
      if (b) d.face = Math.atan2(b.x - d.x, d.y - b.y);
    }
  }

  private burn(dt: number): void {
    const { laser, rules, diverAt } = this;
    for (const b of this.bots) {
      const { size, burn } = BOTS[b.kind];
      if (b.diedAt !== null || Math.hypot(b.x - laser.x, b.y - laser.y) > rules.radius + size * 0.6) continue;
      this.biting = true;
      b.heat += dt;
      if (b.heat < burn) continue;
      b.diedAt = this.time;
      this.events.push(size > 1.5 ? 'big-kill' : 'kill');
    }
    if (diverAt.burnedAt === null && Math.hypot(diverAt.x - laser.x, diverAt.y - laser.y) < rules.radius) {
      this.diverHeat += dt;
      if (this.diverHeat > 0.12) { diverAt.burnedAt = this.time; this.events.push('diver-burned'); }
    }
    // Nothing left to burn: switch off early.
    if (this.bots.every((b) => b.diedAt !== null)) this.offAt = Math.min(this.offAt, this.time + 0.3);
  }

  private inside(x: number, y: number, edge: number): { x: number; y: number } {
    return { x: Math.max(edge, Math.min(this.width - edge, x)), y: Math.max(edge, Math.min(this.height - edge, y)) };
  }
}
