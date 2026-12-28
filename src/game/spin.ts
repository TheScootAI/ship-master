import { SHARED, SPIN, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type SpinEvent = 'cutout-up' | 'hmg-fire' | 'cutout-down' | 'cutout-paint' | 'dizzy' | 'dizzy-fall' | 'spin-looser' | 'spin-done' | 'gun-away';

export type CutOut = 'trooper' | 'devastator' | 'berserker' | 'hulk';
/** A cardboard bot on a cart that rolls in toward the gun. */
export interface Rolling {
  id: number;
  kind: CutOut;
  /** Which way it is from the gun, in radians: 0 is away from you, and clockwise from there. */
  angle: number;
  /** How fast it goes around, if it does. */
  circles: number;
  upAt: number;
  /** 0 at its hatch, 1 at the gun. */
  near: number;
  /** Seconds of fire it still takes. */
  left: number;
  hitAt: number;
  downAt: number | null;
  /** When it got to the gun and squirted. */
  paintAt: number | null;
}

export interface SpinResult {
  diver: string;
  down: number; total: number;
  /** Cut-outs that got to the gun. */
  painted: number;
  falls: number;
  /** Seconds a full turn takes, before and now. */
  was: number; turn: number;
  /** 0 to 1, for the pay. */
  score: number;
}

export const OPENS = 1.2; // the camera has arrived, and the brake is off
/** Seconds a cut-out takes to stand up out of the floor. */
export const RISES = 0.55;
/** How near the polite ones come. */
const POLITE = 0.62;
/** Rounds a second, and how many it has: the real one's. */
export const RATE = 11;
export const ROUNDS = 300;
const TOUGH: Record<CutOut, number> = { trooper: 0.28, berserker: 0.42, devastator: 0.7, hulk: 1.25 };
const QUICK: Record<CutOut, number> = { trooper: 1, berserker: 1.18, devastator: 0.95, hulk: 0.82 }; // how fast each one rolls
const LEAD = 1.5; // radians the finger can be ahead of the one who pushes
const HEAVY = 7; // radians a second, a second: what it takes to get it going, or to stop it
const STEADY = [0.03, 0.13]; // how much of the dizziness goes away in a second, while pushing and while standing still
const DOWN = 1.7, LEFT = 0.42; // seconds on the floor, and how dizzy one still is after it
const BLIND = 0.5; // seconds the gunner needs to wipe the goggles
const LEAVES = 1.9, OVER = 4.8; // seconds after the end until the gun goes down its shaft, and until it is all over
const FASTER = 0.75; // the share of the time a good pusher needs

const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * An HMG Emplacement turns very slowly, because the bearing is new and stiff. So somebody walks it around until it is
 * broken in. Circle a finger to push. The gunner fires at whatever is in front of the barrels. Around the same way too
 * often makes the one who pushes dizzy, and going back again helps. Same seed and same input, same run.
 */
export class SpinRun {
  readonly kind = 'spin';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'spin' | 'done' = 'spin';
  /** Where the barrels point, in radians, and how fast they turn. */
  aim = 0;
  speed = 0;
  /** How far the finger is ahead. */
  lead = 0;
  /** 0 to 1: how far the bearing is broken in. */
  loose = 0;
  /** -1 to 1: how dizzy, and from which way around. */
  spun = 0;
  fellAt = -9;
  falls = 0;
  /** All of the way ever walked, in radians. */
  walked = 0;
  cutouts: Rolling[] = [];
  /** What it fires at, if anything. */
  target: Rolling | null = null;
  fired = 0;
  paintedAt = -9;
  doneAt = Infinity;
  private plan: { kind: CutOut; angle: number; circles: number }[] = [];
  private freeAt = OPENS;
  private shotAt = 0;
  private warned = false;
  private events: SpinEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = SPIN[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    // Each one comes from well to the side of the one before it. The way around is the player's to choose.
    // But they do like to go around: mostly the same way as the last one, which is what makes one dizzy.
    let at = 0, way = rng.int(2) ? 1 : -1;
    const circling = new Set(rng.shuffle(rules.cutouts.map((_, i) => i).filter((i) => i > 1)).slice(0, rules.circle));
    rules.cutouts.forEach((kind, i) => {
      if (i % 5 === 4 || rng.next() < 0.12) way = -way;
      at = turn(at + way * (i ? 1.2 + rng.next() * 1.3 : 0.8 + rng.next() * 0.5));
      this.plan.push({ kind, angle: at, circles: circling.has(i) ? (rng.int(2) ? 1 : -1) * (0.16 + rng.next() * 0.12) : 0 });
    });
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.phase !== 'done'; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  /** Radians a second that it can do now. */
  get top(): number { const [stiff, loose] = this.rules.speed; return stiff + (loose - stiff) * this.loose; }
  /** Seconds a full turn takes now. */
  get around(): number { return (Math.PI * 2) / this.top; }
  get fallen(): boolean { return this.time < this.fellAt + DOWN; }
  /** 0 to 1 while on the floor. */
  get getsUp(): number { return Math.min(1, (this.time - this.fellAt) / DOWN); }
  get total(): number { return this.plan.length; }
  get down(): number { return this.cutouts.filter((c) => c.downAt !== null).length; }
  get painted(): number { return this.cutouts.filter((c) => c.paintAt !== null).length; }
  /** The ones that still stand. */
  get standing(): Rolling[] { return this.cutouts.filter((c) => c.downAt === null && c.paintAt === null); }
  /** Seconds since it went down its shaft. Below zero: not yet. */
  get leaving(): number { return this.time - this.doneAt - LEAVES; }
  get ended(): boolean { return this.time >= this.doneAt + LEAVES - 0.4; }
  get over(): boolean { return this.time >= this.doneAt + OVER; }

  get result(): SpinResult {
    const { down, total } = this, used = (this.doneAt === Infinity ? this.time : this.doneAt) - OPENS, all = down === total;
    const spare = !this.timed ? UNTIMED : all ? Math.max(0, Math.min(1, (1 - used / this.seconds) / (1 - FASTER))) : 0;
    return { diver: this.diver, down, total, painted: this.painted, falls: this.falls, was: (Math.PI * 2) / this.rules.speed[0], turn: this.around, score: 0.62 * (down / total) + 0.23 * this.loose + 0.15 * spare };
  }

  /** The finger went this far around the gun, in radians, clockwise from above. */
  push(by: number): void {
    if (!this.open || this.fallen) return;
    if (by * this.lead < 0) this.lead = 0; // the other way now, and at once
    this.lead = Math.max(-LEAD, Math.min(LEAD, this.lead + by));
  }
  /** Keys that are held: -1, 0 or 1. */
  turning = 0;
  /** The finger is gone, so the pushing stops. */
  rest(): void { this.lead = Math.max(-0.2, Math.min(0.2, this.lead)); }

  /** One fixed tick. Returns what happened in it. */
  step(): SpinEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this;
    if (this.turning) this.push(this.turning * dt * 4 + this.turning * Math.max(0, 0.4 - this.lead * this.turning));
    this.walk(dt);
    if (this.phase === 'spin') { this.roll(dt); this.shoot(dt); this.finish(); }
    if (was < this.doneAt + LEAVES && t >= this.doneAt + LEAVES) this.events.push('gun-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private walk(dt: number): void {
    const { rules } = this, free = this.open && !this.fallen, want = free ? Math.max(-this.top, Math.min(this.top, this.lead * 5)) : 0;
    this.speed += Math.max(-HEAVY * dt, Math.min(HEAVY * dt, want - this.speed));
    if (Math.abs(this.speed) < 1e-4) this.speed = 0;
    const by = this.speed * dt, about = Math.PI * 2;
    this.aim += by; this.walked += Math.abs(by);
    this.lead = Math.abs(this.lead) <= Math.abs(by) || !free ? 0 : this.lead - (this.lead * by > 0 ? by : 0);
    if (!this.open) return;
    const before = Math.floor(this.loose * 4);
    this.loose = Math.min(1, this.loose + Math.abs(by) / (about * rules.turns));
    if (Math.floor(this.loose * 4) > before) this.events.push('spin-looser');
    if (this.fallen) return;
    const steadier = dt * (Math.abs(this.speed) < 0.15 ? STEADY[1] : STEADY[0]);
    this.spun += by / (about * rules.dizzy);
    this.spun = Math.sign(this.spun) * Math.max(0, Math.abs(this.spun) - steadier);
    if (Math.abs(this.spun) > 0.66 && !this.warned) { this.warned = true; this.events.push('dizzy'); }
    if (Math.abs(this.spun) < 0.4) this.warned = false;
    if (Math.abs(this.spun) >= 1) { this.fellAt = this.time; this.falls++; this.spun = Math.sign(this.spun) * LEFT; this.lead = 0; this.warned = false; this.events.push('dizzy-fall'); }
  }

  private roll(dt: number): void {
    const { time: t, rules } = this, n = this.cutouts.length;
    // The next one comes when it is time, or as soon as there is nothing left to shoot at.
    if (n < this.plan.length && t >= OPENS && (this.standing.length === 0 ? t > this.freeAt + (n ? 0.45 : 0.1) : !rules.waits && t > this.cutouts[n - 1].upAt + rules.every)) {
      const { kind, angle, circles } = this.plan[n];
      this.cutouts.push({ id: n, kind, angle, circles, upAt: t, near: 0, left: TOUGH[kind], hitAt: -9, downAt: null, paintAt: null });
      this.events.push('cutout-up');
    }
    for (const c of this.standing) {
      if (t < c.upAt + RISES) continue;
      c.near += (dt * QUICK[c.kind]) / rules.rolls;
      if (rules.waits) c.near = Math.min(POLITE, c.near);
      c.angle += c.circles * dt;
      if (c.near < 1) continue;
      c.paintAt = this.paintedAt = this.freeAt = t; this.events.push('cutout-paint');
    }
  }

  private shoot(dt: number): void {
    const { time: t, rules } = this, off = (c: Rolling) => Math.abs(turn(c.angle - this.aim));
    this.target = t < this.paintedAt + BLIND || t < OPENS ? null : this.standing.filter((c) => t > c.upAt + RISES * 0.7 && off(c) < rules.cone * (1 + c.near * 0.7)).sort((a, b) => off(a) - off(b))[0] ?? null;
    const c = this.target;
    if (!c) { this.shotAt = Math.max(this.shotAt, t); return; }
    c.left -= dt; c.hitAt = t;
    if (t >= this.shotAt) { this.shotAt = Math.max(this.shotAt, t - dt) + 1 / RATE; this.fired++; this.events.push('hmg-fire'); }
    if (c.left <= 0) { c.downAt = this.freeAt = t; this.target = null; this.events.push('cutout-down'); }
  }

  private finish(): void {
    const all = this.cutouts.length === this.plan.length && !this.standing.length;
    if (!(all && this.time > this.freeAt + 0.35) && !(this.timed && this.time >= OPENS + this.seconds)) return;
    this.phase = 'done'; this.doneAt = this.time; this.target = null; this.lead = 0;
    this.events.push('spin-done');
  }
}
