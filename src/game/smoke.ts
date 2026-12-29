import { SMOKE, type DifficultyId } from './config';
import { EagleRun, FALL, wrap, type Bomb, type Leg } from './eagle';
import type { Bot, Diver, RunResult, StrikeKind } from './skirmish';

const SHELLS = 8;
const BILLOW = 1.1; // seconds a cloud takes to stand up
const PATIENCE = 0.8; // seconds from the last bomb until somebody says go
const SPRINT = 7.6; // meters per second, with rockets behind you
const STAGGER = 0.34; // seconds from one diver setting off to the next
export const RUNWAY = 13.5; // meters from the middle of the lane to either wall
const BACK = 7.5; // meters that the squad stands back from the lane
const FRONT = [13, 20]; // and the bots, on the other side
const THICK = 3; // meters of smoke that nobody sees through
const SIGHTED = 0.75; // seconds in plain view that end badly
const ROOM = 4.6; // seconds past the lane before she turns around
const LINEUP = 6.8; // seconds out that the run begins
const SLACK = 5; // meters the wall may be too far one way along the lane
const REST = 0.9;
/** The longest the run across can take. */
const CROSSING = FALL + 1 + PATIENCE + (RUNWAY * 2 + 4) / SPRINT + STAGGER * 4 + REST;

/**
 * Eagle Smoke Strike: hurts nobody. The squad is stuck behind one wall and has to get
 * to the next, and there is a firing line looking on. Eight bombs make a wall of smoke,
 * but it has to stand between them, so what counts is the line she flies.
 */
export class SmokeRun extends EagleRun {
  override readonly kind: StrikeKind = 'smoke';
  /** Which way the smoke should run, as a heading. Either way along it will do. */
  readonly lane: number;
  /** The two walls: where the squad is, and where it wants to be. */
  readonly walls: { x: number; y: number }[];
  /** On which side of the lane the bots are: 1 is to its right. */
  readonly side: 1 | -1;
  dashAt: number | null = null;
  /** When each diver got there, and how long the bots could see them on the way. */
  readonly arrived = new Map<Diver, number>();
  readonly exposed = new Map<Diver, number>();
  /** Who each bot can see. */
  private seen = new Map<Bot, Diver | null>();
  private known = new Map<Bot, { x: number; y: number }>();

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    const plan = SMOKE[level];
    super(level, seed, diver, wide, { ...plan, bombs: SHELLS, from: 0, size: [58, 58], after: CROSSING });
    const { rng } = this;
    this.lane = rng.next() * Math.PI * 2 - Math.PI;
    this.side = rng.next() < 0.5 ? 1 : -1;
    Object.assign(this.mark, { x: this.width / 2, y: this.height / 2 });
    this.walls = [this.beside(RUNWAY, -BACK + 2), this.beside(-RUNWAY, -BACK + 2)];
    this.bots.forEach((b, i) => {
      const p = this.beside(((i + 0.5) / this.bots.length - 0.5) * RUNWAY * 2.3 + (rng.next() - 0.5) * 2, FRONT[0] + rng.next() * (FRONT[1] - FRONT[0]));
      Object.assign(b, this.inside(p.x, p.y, 1));
      this.known.set(b, this.walls[0]);
      b.face = Math.atan2(this.walls[0].x - b.x, b.y - this.walls[0].y);
    });
    this.divers.forEach((d, i) => {
      const home = this.beside(RUNWAY + (i - 1.5) * 1.7, -BACK), goal = this.beside(-RUNWAY + (i - 1.5) * 1.7, -BACK);
      Object.assign(d, home, { home, goal, face: this.lane + (this.side * Math.PI) / 2 });
      this.exposed.set(d, 0);
    });
    const far = plan.speed * LINEUP, off = (rng.next() < 0.5 ? -1 : 1) * plan.off * (0.8 + rng.next() * 0.4), s = Math.sin(this.lane), c = Math.cos(this.lane);
    Object.assign(this.plane, { x: this.mark.x - s * far + c * off, y: this.mark.y + c * far + s * off, heading: wrap(this.lane + (rng.next() - 0.5) * 0.7) });
    this.dangers = [];
  }

  /** A spot this far along the lane and this far to the bots' side of it. */
  private beside(along: number, over: number): { x: number; y: number } {
    const s = Math.sin(this.lane), c = Math.cos(this.lane);
    return { x: this.mark.x + s * along + c * over * this.side, y: this.mark.y - c * along + s * over * this.side };
  }
  override get clearings() { return Array.from({ length: 9 }, (_, i) => ({ ...this.beside((i / 4 - 1) * (RUNWAY + 3), -BACK), radius: 4 })); }

  protected override get close(): number { return 6; }
  /** 1 when she is going along the lane the way it points, -1 the other way. */
  private get way(): 1 | -1 { return Math.cos((this.release ?? this.plane).heading - this.lane) < 0 ? -1 : 1; }
  /** Onto the lane first, a good way ahead, and then along it. Once past, on until there is room to turn, and back. */
  override get goal(): { x: number; y: number } {
    const dx = this.plane.x - this.mark.x, dy = this.plane.y - this.mark.y, along = dx * Math.sin(this.lane) - dy * Math.cos(this.lane), { way } = this;
    const ahead = along * way + this.speed * 1.15;
    return this.beside(way * (along * way < 0 ? Math.min(RUNWAY * 3, ahead) : along * way < this.speed * ROOM ? ahead : 0), 0);
  }
  override get range(): number { return Math.hypot(this.mark.x - this.plane.x, this.mark.y - this.plane.y); }
  /** How far the worst end of the wall is from where it should be. */
  override get miss(): number {
    const { spot } = this, h = (this.release ?? this.plane).heading, s = Math.sin(h), c = Math.cos(h);
    const off = [RUNWAY, -RUNWAY].map((k) => { const p = this.beside(k, 0); return Math.abs((p.x - spot.x) * c + (p.y - spot.y) * s); });
    const along = Math.abs((this.mark.x - spot.x) * s - (this.mark.y - spot.y) * c);
    return Math.max(...off) + Math.max(0, along - SLACK);
  }
  override get leg(): Leg {
    const leg = super.leg;
    if (leg !== 'in' && leg !== 'turn' && leg !== 'past') return leg;
    const ahead = (this.mark.x - this.plane.x) * Math.sin(this.plane.heading) - (this.mark.y - this.plane.y) * Math.cos(this.plane.heading);
    return ahead < this.lead - 20 ? 'past' : Math.abs(this.bearing) < 0.16 ? 'in' : 'turn';
  }

  /** How wide the cloud from one bomb is now. */
  size(b: Bomb): number { const q = (this.time - b.at) / BILLOW; return q <= 0 ? 0 : this.radius * (1 - Math.exp(-q * 2.6)); }
  /** Whether there is nothing but air between two places. */
  clear(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, far = Math.hypot(dx, dy) || 1, spans: [number, number][] = [];
    for (const q of this.bombs) {
      const r = this.size(q), along = ((q.x - a.x) * dx + (q.y - a.y) * dy) / far, off = Math.abs((q.x - a.x) * dy - (q.y - a.y) * dx) / far;
      if (off >= r) continue;
      const half = Math.sqrt(r * r - off * off);
      spans.push([Math.max(0, along - half), Math.min(far, along + half)]);
    }
    let thick = 0, upTo = 0;
    for (const [from, to] of spans.sort((p, q) => p[0] - q[0])) { thick += Math.max(0, to - Math.max(from, upTo)); upTo = Math.max(upTo, to); }
    return thick < THICK;
  }

  /** They have no idea, so they go on shooting at where somebody was. */
  override shotAt(b: Bot): { x: number; y: number } | null { return this.seen.get(b) ?? this.known.get(b)!; }
  protected override heads(b: Bot): { x: number; y: number } { return this.dashAt === null ? b : this.known.get(b)!; }

  protected override strike(dt: number): void {
    super.strike(dt);
    this.dangers = [];
    if (this.release && this.dashAt === null && this.time > this.bombs.at(-1)!.at + PATIENCE) { this.dashAt = this.time; this.events.push('dash'); }
    if (this.dashAt === null) return;
    const out = this.divers.filter((d) => d.burnedAt === null && !this.arrived.has(d) && this.running(d));
    for (const b of this.bots) {
      const d = b.diedAt === null ? out.find((q) => this.clear(b, q)) ?? null : null;
      this.seen.set(b, d);
      if (d) this.known.set(b, { x: d.x, y: d.y });
    }
    const inView = new Set(this.seen.values());
    for (const d of out) {
      if (!inView.has(d)) continue;
      const long = this.exposed.get(d)! + dt;
      this.exposed.set(d, long);
      if (long > SIGHTED) { this.shot.push(d.name); this.burnDiver(d); }
    }
    if (!this.ended && this.divers.every((d) => d.burnedAt !== null || this.arrived.has(d))) this.after = Math.min(this.after, this.time - this.offAt + REST);
  }

  /** The bots got these, and not the canisters. */
  private readonly shot: string[] = [];
  private running(d: Diver): boolean { return this.dashAt !== null && this.time > this.dashAt + this.divers.indexOf(d) * STAGGER; }

  /** Heads down until the smoke is up, then across as fast as they can. */
  protected override moveDiver(d: Diver, dt: number): void {
    const watch = this.lane + (this.side * Math.PI) / 2, go = this.running(d) && !this.arrived.has(d);
    const dx = d.goal.x - d.x, dy = d.goal.y - d.y, left = Math.hypot(dx, dy), want = go ? Math.atan2(dx, -dy) : watch;
    d.face += wrap(want - d.face) * Math.min(1, dt * 11);
    if (!go) return;
    const step = Math.min(left, SPRINT * dt);
    d.x += (dx / (left || 1)) * step; d.y += (dy / (left || 1)) * step;
    d.walked += step;
    if (left - step > 0.05) return;
    this.arrived.set(d, this.time);
    this.events.push('across');
  }

  protected override land(s: Bomb): void {
    this.events.push('smoke-hit');
    for (const b of this.bots) if (b.diedAt === null && Math.hypot(b.x - s.x, b.y - s.y) < 1.8) this.kill(b); // it is still a bomb casing
    for (const d of this.divers) if (d.burnedAt === null && Math.hypot(d.x - s.x, d.y - s.y) < 1.4) this.burnDiver(d);
  }

  override get result(): RunResult {
    const base = { ...super.result, byBots: this.shot }, across = this.arrived.size, unseen = [...this.exposed.values()].every((s) => s < 0.1);
    if (!this.release) return { ...base, score: 0, eagle: { off: null }, smoke: { across: 0, squad: this.divers.length, unseen: false } };
    const hidden = this.divers.reduce((n, d) => n + (d.burnedAt !== null ? 0 : 1 - 0.7 * Math.min(1, this.exposed.get(d)! / SIGHTED)), 0) / this.divers.length;
    return { ...base, score: hidden * 0.8 + 0.2 * Math.max(0, Math.min(1, 1 - (this.miss - 3) / 12)), eagle: { off: this.miss }, smoke: { across, squad: this.divers.length, unseen } };
  }
}
