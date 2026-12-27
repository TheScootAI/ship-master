import { CLUSTER, type DifficultyId } from './config';
import { EagleRun, FALL, type Bomb, type Leg } from './eagle';
import { BOTS, type RunResult, type StrikeKind } from './skirmish';

export const CANISTERS = 8;
export const BOMBLETS = 8; // in each of them
const EVERY = 0.23; // seconds from one canister to the next while the button is down
export const OPENS = 0.7; // how far down it has come, 0 to 1, when it lets them out
const SPREAD = 6.4; // meters from the middle to the outermost bomblet
const STAGGER = 0.05; // seconds between the bomblets of one canister landing
const UNDER = 6.5; // meters around the sight that a canister can hit
const TOUGH = 0.34; // what one bomblet does to armor
const WAVE = 88; // meters from one bend of the column to the next but one
const AHEAD = 17; // meters ahead of the sight that a good pilot looks
const ROOM = 3.4; // seconds past the end of it before she turns around
const LINEUP = 6.6; // seconds out that the run begins
const SETTLE = 1.7;
const FULL = 0.82; // share of the bots a perfect run can expect to catch

export interface Bomblet { x: number; y: number; at: number }

/**
 * Eagle Cluster Bomb: a column of bots on the march, and a jet that comes down
 * the length of it. Hold the button and it pours; steer to follow the bends,
 * and let go over the divers who are standing in the middle of it.
 */
export class ClusterRun extends EagleRun {
  override readonly kind: StrikeKind = 'cluster';
  /** The button is being held. */
  down = false;
  bomblets: Bomblet[] = [];
  /** How many of them have gone off. */
  burst = 0;
  private firstAt: number | null = null;
  private nextAt = 0;
  private warned = false;
  /** Which way along the map she comes, -1 up or 1 down, and the shape of the column. */
  private readonly way: 1 | -1;
  private readonly length: number;
  private readonly swing: number;
  private readonly phase: number;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    const plan = CLUSTER[level];
    super(level, seed, diver, wide, { ...plan, bombs: CANISTERS, gap: 0, from: 0, size: [46, 124], after: FALL + SETTLE });
    const { rng } = this;
    this.way = rng.next() < 0.5 ? 1 : -1;
    this.length = plan.length; this.swing = plan.swing;
    this.phase = rng.next() * Math.PI * 2;
    // Two files, the big ones spread through it, and nobody where the squad has cut it in half.
    const files = this.bots, big = files.filter((b) => b.kind !== 'trooper'), small = files.filter((b) => b.kind === 'trooper'), order = [];
    for (let i = 0; i < files.length; i++) order.push((i * big.length) % files.length < big.length && big.length ? big.shift()! : small.shift() ?? big.shift()!);
    const full = plan.length - plan.gap;
    order.forEach((b, i) => {
      let s = ((i + 0.5) / order.length) * full;
      if (s > full / 2) s += plan.gap;
      const p = this.path(s - plan.length / 2), aside = (i % 2 ? 1 : -1) * (1 + rng.next() * 1.6);
      Object.assign(b, { x: p.x + aside, y: p.y + (rng.next() - 0.5) * 1.6, face: this.way > 0 ? Math.PI : 0 });
    });
    this.divers.forEach((d, i) => {
      const p = this.path(plan.gap ? (i - 1.5) * 1.6 : plan.length / 2 + 15 + (i % 2) * 3), home = { x: p.x + (i % 2 ? 1 : -1) * (plan.gap ? 5 : 3 + i), y: p.y };
      Object.assign(d, home, { home, goal: home });
    });
    Object.assign(this.mark, this.path(-plan.length / 2 - 2));
    const far = plan.speed * LINEUP, side = (rng.next() < 0.5 ? -1 : 1) * (50 + rng.next() * 25), at = this.path(-plan.length / 2);
    Object.assign(this.plane, { x: at.x + side, y: at.y - this.way * far, heading: (this.way > 0 ? Math.PI : 0) + (rng.next() - 0.5) * 0.5 });
    this.dangers = [];
  }

  /** The middle of the column, so many meters along it from its middle. */
  path(s: number): { x: number; y: number } {
    const inside = Math.max(-this.length / 2, Math.min(this.length / 2, s));
    return { x: this.width / 2 + this.swing * Math.sin((inside / WAVE) * Math.PI * 2 + this.phase), y: this.height / 2 + this.way * s };
  }
  /** How far along it a place is. */
  private along(p: { y: number }): number { return (p.y - this.height / 2) * this.way; }

  override get letGoAt(): number | null { return this.firstAt; }
  /** Canisters still on board. */
  get left(): number { return CANISTERS - this.bombs.length; }
  get pouring(): boolean { return this.down && !this.release && this.left > 0 && this.firing; }
  /** 1 when she is flying the way the column marches, -1 when she comes back the other way. Both will do. */
  private get going(): 1 | -1 { return Math.cos(this.plane.heading) * this.way > 0 ? -1 : 1; }
  /** How far the sight is along the pass she is making: the column lies between minus half its length and half its length. */
  private get reached(): number { return this.along(this.pip) * this.going; }
  /**
   * Onto the line of the column first, and then follow the bends: a point on it a little ahead of the sight.
   * After a pass she flies on far enough to have room to turn, and then comes back.
   */
  override get goal(): { x: number; y: number } {
    const { reached: s, going, speed } = this, half = this.length / 2;
    if (s > half) return this.path(going * (s < half + speed * ROOM ? s + speed * 2 : 0));
    return this.path(going * (s < -half ? Math.min(-half, s + speed * 1.5) : s + AHEAD));
  }
  /** Bots, or divers, where the next canister would land. */
  private below(list: readonly { x: number; y: number }[]): boolean { const { pip } = this; return list.some((q) => Math.hypot(q.x - pip.x, q.y - pip.y) < UNDER); }
  get overBots(): boolean { return this.below(this.bots.filter((b) => b.diedAt === null)); }
  get overDivers(): boolean { return this.below(this.divers.filter((d) => d.burnedAt === null)); }
  override get ripe(): number { return this.overDivers ? 0 : this.overBots ? 1 : 0; }
  override get miss(): number { return this.release ? 0 : this.overBots ? 0 : 99; }

  override get leg(): Leg {
    if (this.release) return 'away';
    if (this.time >= this.offAt) return 'home';
    if (this.overDivers) return 'mind';
    if (this.overBots) return 'drop';
    if (this.firstAt !== null) return 'in';
    return this.reached > this.length / 2 ? 'past' : Math.abs(this.bearing) < 0.3 ? 'in' : 'turn';
  }

  override press(): void { this.down = true; }
  override lift(): void { this.down = false; }
  override drop(): void { this.press(); }
  protected override waits(): boolean { return this.firstAt === null; }

  protected override strike(dt: number): void {
    super.strike(dt);
    if (this.pouring && this.time >= this.nextAt) {
      const { x, y, heading } = this.plane, p = this.pip;
      this.nextAt = this.time + EVERY;
      this.bombs.push({ ...p, at: this.time + FALL * OPENS, from: { x, y, heading, time: this.time } });
      if (this.firstAt === null) { this.firstAt = this.time; this.events.push('bombs-away'); }
      this.events.push('canister');
    }
    const mind = this.leg === 'mind';
    if (mind && !this.warned && this.down) this.events.push('mind-divers');
    this.warned = mind;
    this.dangers = this.bombs.filter((b) => this.time < b.at + FALL * (1 - OPENS) + 0.3 && this.time > b.at - 0.4).map((b) => ({ x: b.x, y: b.y, reach: SPREAD + 1.5 }));
    if (!this.release && this.firstAt !== null) {
      const f = { x: Math.sin(this.plane.heading), y: -Math.cos(this.plane.heading) }, p = this.pip;
      const more = this.bots.some((b) => b.diedAt === null && (b.x - p.x) * f.x + (b.y - p.y) * f.y > -4);
      if (!this.left || !more || this.time >= this.offAt) { // one pass is all there is
        this.release = { x: this.plane.x, y: this.plane.y, heading: this.plane.heading };
        this.droppedAt = this.offAt = this.time;
      }
    }
    for (; this.burst < this.bomblets.length && this.bomblets[this.burst].at <= this.time; this.burst++) this.pop(this.bomblets[this.burst]);
  }

  /** A canister comes apart, and what was in it carries on down. */
  protected override land(c: Bomb): void {
    this.events.push('canister-open');
    const turn = this.rng.next() * Math.PI * 2;
    for (let i = 0; i < BOMBLETS; i++) {
      const a = turn + (i * 3 * Math.PI * 2) / BOMBLETS + (this.rng.next() - 0.5) * 0.5, out = SPREAD * (i % 2 ? 0.88 + this.rng.next() * 0.12 : 0.2 + this.rng.next() * 0.35);
      this.bomblets.push({ x: c.x + Math.cos(a) * out, y: c.y + Math.sin(a) * out, at: c.at + FALL * (1 - OPENS) + i * STAGGER });
    }
    this.bomblets.sort((a, b) => a.at - b.at);
  }

  private pop(s: Bomblet): void {
    this.events.push('bomblet');
    for (const b of this.bots) {
      if (b.diedAt !== null || Math.hypot(b.x - s.x, b.y - s.y) - BOTS[b.kind].size * 0.5 > this.radius) continue;
      if (BOTS[b.kind].tough) b.hurt += TOUGH; else b.hurt = 1; // these are for soft targets
      if (b.hurt >= 1) this.kill(b);
    }
    for (const d of this.divers) if (d.burnedAt === null && Math.hypot(d.x - s.x, d.y - s.y) < this.radius * 0.8) this.burnDiver(d);
  }

  override get result(): RunResult {
    const dead = this.bots.filter((b) => b.diedAt !== null), worth = (l: typeof dead) => l.reduce((n, b) => n + BOTS[b.kind].worth, 0), base = super.result;
    if (this.firstAt === null) return { ...base, score: 0, eagle: { off: null }, cluster: { used: 0 } };
    return { ...base, score: Math.max(0, Math.min(1, worth(dead) / worth(this.bots) / FULL) - base.burned.length * 0.2), eagle: { off: 0 }, cluster: { used: this.bombs.length } };
  }
}
