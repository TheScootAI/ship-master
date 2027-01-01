import { EAGLE, type DifficultyId } from './config';
import { BOTS, INTRO, Skirmish, type BotKind, type RunResult, type StrikeKind } from './skirmish';

/** Seconds a bomb falls. */
export const FALL = 1.2;
export const BOMBS = 6;
const RIPPLE = 0.1; // seconds from one bomb landing to the next
const SETTLE = 1.5; // quiet time to watch it burn
const AILERON = 5; // how quickly the wings follow the stick
const DEAD_ON = 5; // meters off the beacon that still count as perfect
const WILD = 30; // meters off the beacon that are worth nothing
const ON_NOSE = 0.12; // radians
const LOST = 12; // seconds of flying from the beacon at which she turns around by herself, when nothing else would end it
const CLOSE = 13; // meters from the beacon at which to call for the drop
const PACKED = 0.4; // how much closer together they stand than on the other maps
const FULL_CARPET = 0.75; // share of the bots a perfect run can expect to catch

/** `from` is where it was let go, for those that do not all go at once. */
export interface Bomb { x: number; y: number; at: number; from?: { x: number; y: number; heading: number; time: number } }
/** Where the player is in the run, for what the screen tells them to do. */
export type Leg = 'turn' | 'in' | 'drop' | 'mind' | 'past' | 'pull' | 'punch' | 'away' | 'home';
/** What it flies with. `bombs` is how many, `after` the quiet time from the drop to the verdict. */
export interface Sortie { seconds: number; speed: number; turn: number; from: number; radius: number; gap: number; bots: Partial<Record<BotKind, number>>; bombs?: number; after?: number; size?: [number, number] }

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Eagle Airstrike: the player flies it. Turn onto the beacon, fly at it, and
 * let six bombs go early enough that the middle of the line lands on it.
 */
export class EagleRun extends Skirmish {
  readonly kind: StrikeKind = 'eagle';
  /** The beacon the diver threw. */
  readonly mark: { x: number; y: number };
  /** Heading as for everyone else: 0 is up the map, turning right is positive. `bank` is -1 to 1. */
  readonly plane: { x: number; y: number; heading: number; bank: number };
  readonly speed: number;
  readonly radius: number;
  /** Thumb or mouse, -1 to 1. The keys use `push`. */
  stick = 0;
  droppedAt: number | null = null;
  /** The plane when it let go, for the camera. */
  release: { x: number; y: number; heading: number } | null = null;
  bombs: Bomb[] = [];
  landed = 0;
  private lined = false;
  private near = false;
  readonly count: number;
  /** Meters from one bomb to the next. */
  readonly gap: number;
  private readonly turn: number;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false, sortie: Sortie = EAGLE[level]) {
    const { seconds, bots, speed, radius, gap, turn, from, bombs = BOMBS, after = FALL + RIPPLE * BOMBS + SETTLE, size } = sortie;
    super(level, seed, diver, wide, { seconds, bots, groups: 1, after, size });
    this.speed = speed; this.count = bombs; this.radius = radius; this.gap = gap; this.turn = turn;
    const { rng } = this;
    this.mark = { ...this.groups[0] };
    this.aim = { ...this.mark };
    for (const b of this.bots) { b.x += (this.mark.x - b.x) * PACKED; b.y += (this.mark.y - b.y) * PACKED; }
    // Eagle-1 comes from any side, flying past: the beacon is over one shoulder.
    const side = rng.next() * Math.PI * 2, off = (from + rng.next() * 0.5) * (rng.next() < 0.5 ? -1 : 1), far = speed * 7.2;
    this.plane = { x: this.mark.x + Math.sin(side) * far, y: this.mark.y - Math.cos(side) * far, heading: wrap(side + Math.PI + off), bank: 0 };
    this.dangers = [{ ...this.mark, reach: 10 }]; // everyone knows what a red beacon means
  }

  /** The clock stops at the drop. */
  override get secondsLeft(): number { return this.droppedAt === null ? super.secondsLeft : Math.max(0, this.seconds + INTRO - this.droppedAt); }

  /** Meters it covers over the ground in a second. */
  protected get pace(): number { return this.speed; }
  /** Share of what the stick asks for that she gives. */
  protected get grip(): number { return 1; }
  /** How quickly the wings follow it. */
  protected get aileron(): number { return AILERON; }
  /** How far ahead of the plane the middle of the line lands. */
  get lead(): number { return this.speed * FALL; }
  /** Where the middle of the line would land if it were let go now. */
  get pip(): { x: number; y: number } {
    const { x, y, heading } = this.plane;
    return { x: x + Math.sin(heading) * this.lead, y: y - Math.cos(heading) * this.lead };
  }
  /** Where the middle of the line fell, or where it would fall now. */
  get spot(): { x: number; y: number } { const r = this.release; return r ? { x: r.x + Math.sin(r.heading) * this.lead, y: r.y - Math.cos(r.heading) * this.lead } : this.pip; }
  /** The spot the bombs should land on. */
  get goal(): { x: number; y: number } { return this.mark; }
  /** When the first of them went. */
  get letGoAt(): number | null { return this.droppedAt; }
  /** How good it would be to let go now, 0 to 1, for the color of the sight. It warms up before it is time, so nobody is caught out. */
  get ripe(): number { const q = Math.max(0, Math.min(1, (this.close * 2 - this.miss) / (this.close * 1.54))); return q * q * (3 - 2 * q); }
  /** Meters from the right spot at which to call for the drop. */
  protected get close(): number { return CLOSE; }
  /** Meters from the plane to where it is going. */
  get range(): number { return Math.hypot(this.goal.x - this.plane.x, this.goal.y - this.plane.y); }
  /** How far to turn to point at it, in radians. Right is positive. */
  get bearing(): number { return wrap(Math.atan2(this.goal.x - this.plane.x, this.plane.y - this.goal.y) - this.plane.heading); }
  /** Half the length of the line of bombs, from its middle to the last one. */
  get half(): number { return (this.gap * (this.count - 1)) / 2; }
  /** Meters the middle of the line is from where it should be. */
  get miss(): number { const { spot, goal } = this; return Math.hypot(spot.x - goal.x, spot.y - goal.y); }
  get leg(): Leg {
    if (this.release) return 'away';
    if (this.time >= this.offAt) return 'home';
    if (this.miss < this.close) return 'drop';
    const off = Math.abs(this.bearing);
    return off < 0.35 ? (this.range > this.lead ? 'in' : 'past') : this.range < this.speed * 3 && off > 1.8 ? 'past' : 'turn';
  }

  drop(): void {
    if (!this.firing || this.release) return;
    const { x, y, heading } = this.plane, c = this.pip;
    this.release = { x, y, heading };
    this.droppedAt = this.offAt = this.time;
    const middle = (this.count - 1) / 2;
    this.bombs = Array.from({ length: this.count }, (_, i) => {
      const along = (i - middle) * this.gap;
      return { x: c.x + Math.sin(heading) * along, y: c.y - Math.cos(heading) * along, at: this.time + FALL + (i - middle) * RIPPLE };
    });
    this.events.push('bombs-away');
  }

  /** The one button. */
  press(): void { this.drop(); }
  /** Letting go of it. */
  lift(): void {}

  protected override waits(_bot: number): boolean { return !this.release; }

  protected strike(dt: number): void {
    const p = this.plane, lost = this.seconds === Infinity && this.range > this.speed * LOST && Math.abs(this.bearing) > 0.4;
    const stick = this.release || this.time >= this.offAt ? 0 : lost ? Math.sign(this.bearing) : Math.max(-1, Math.min(1, this.stick + this.push.x)) * this.grip;
    p.bank += (stick - p.bank) * Math.min(1, dt * this.aileron);
    p.heading = wrap(p.heading + p.bank * this.turn * dt);
    p.x += Math.sin(p.heading) * this.pace * dt;
    p.y -= Math.cos(p.heading) * this.pace * dt;
    if (!this.release && this.time >= INTRO) {
      if (!this.lined && Math.abs(this.bearing) < ON_NOSE && this.range > this.lead) { this.lined = true; this.events.push('lined-up'); }
      const near = this.leg === 'drop';
      if (near && !this.near) this.events.push('over-mark');
      this.near = near;
    }
    if (this.release && this.time - this.droppedAt! > 0.45) this.dangers = this.bombs.slice(this.landed).map((b) => ({ x: b.x, y: b.y, reach: this.radius + 2 }));
    for (; this.landed < this.bombs.length && this.bombs[this.landed].at <= this.time; this.landed++) this.land(this.bombs[this.landed]);
  }

  protected land(s: Bomb): void {
    this.events.push('bomb-hit');
    this.blow(s);
  }

  /** Everyone standing too close. */
  protected blow(s: Bomb): void {
    for (const b of this.bots) if (b.diedAt === null && Math.hypot(b.x - s.x, b.y - s.y) - BOTS[b.kind].size * 0.5 < this.radius) this.kill(b);
    for (const d of this.divers) if (d.burnedAt === null && Math.hypot(d.x - s.x, d.y - s.y) < this.radius * 0.85) this.burnDiver(d);
  }

  /** 1 on the beacon, down to 0 well off it. */
  protected get aimed(): number { return this.miss <= DEAD_ON ? 1 : Math.max(0, 1 - (this.miss - DEAD_ON) / (WILD - DEAD_ON)); }

  override get result(): RunResult {
    const base = super.result;
    if (!this.release) return { ...base, score: 0, eagle: { off: null } };
    const off = this.miss, aim = this.aimed;
    const caught = Math.min(1, base.destroyed / base.total / FULL_CARPET);
    return { ...base, score: Math.max(0, aim * 0.5 + caught * 0.5 - base.burned.length * 0.2), eagle: { off } };
  }
}
