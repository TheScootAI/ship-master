import { HEAVY, type DifficultyId } from './config';
import { EagleRun, FALL, type Bomb, type Leg } from './eagle';
import type { RunResult, StrikeKind } from './skirmish';

const LEVEL = 40; // meters up when the bomb goes
const DIVE = 0.17; // meters it comes down for every meter closer
const TOP = 32; // the most it starts above that
const SINK = -0.2; // radians the nose is down when the bomb goes
const FLOOR = 13; // meters up: the tops of the trees
const TUG = 0.55; // of a full stick, either way, that counts as pulling up
const LIFT = 1.9; // radians a second the nose comes up
const STEEP = 0.5; // radians it climbs at
const BURNER = 2.4; // times as fast with the burners lit
const KICK = 2.3; // how quickly they get there
export const RUSH = 2.1; // how quickly the wave spends itself
const SPENT = 2.4; // seconds until the wave is only wind
const WARM = 0.42; // caught this near the end of its reach, it only scorches the paint
const WARN = 0.36; // seconds from one whoop of the alarm to the next
const AFTER = 4.2; // seconds from the blast to the verdict
const FULL = 0.9; // share of the bots a perfect run can expect to catch
const ROOM = 100; // meters ahead of the wave that nobody needs to beat

export type Escape = NonNullable<RunResult['escape']>;

/**
 * Eagle 500kg Bomb: flown in like the Airstrike, in a dive, with one bomb.
 * It sticks in the ground and waits, and Eagle-1 is right on top of it: pull
 * up, then light the burners, and be gone before the shock wave comes past.
 */
export class HeavyRun extends EagleRun {
  override readonly kind: StrikeKind = 'heavy';
  /** Meters above the valley floor, and radians the nose is up. */
  up = LEVEL + TOP;
  nose = 0;
  /** Meters a second along the way it points. */
  going: number;
  pulledAt: number | null = null;
  punchedAt: number | null = null;
  blownAt: number | null = null;
  /** When the wave got Eagle-1, and how far out it was by then: 0 at the bomb, 1 at the end of its reach. */
  caughtAt: number | null = null;
  scrapedAt: number | null = null;
  private caughtFar = 0;
  /** Meters between Eagle-1 and the wave when it came closest. */
  spare = Infinity;
  readonly fuse: number;
  readonly reach: number;
  private past = false;
  private warned = -Infinity;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    const plan = HEAVY[level];
    super(level, seed, diver, wide, { ...plan, bombs: 1, after: FALL + plan.fuse + AFTER });
    this.fuse = plan.fuse; this.reach = plan.reach; this.going = plan.speed;
    this.dangers = [{ ...this.mark, reach: plan.radius + 3 }]; // everyone knows what this one does
  }

  protected override get pace(): number { return this.going * Math.cos(this.release ? this.nose : 0); }
  /** When the bomb goes off, once it is on its way. */
  get blowsAt(): number { return this.droppedAt === null ? Infinity : this.droppedAt + FALL + this.fuse; }
  /** Meters from the bomb to the front of the shock wave. */
  get wave(): number { return this.blownAt === null ? 0 : this.reach * (1 - Math.exp(-(this.time - this.blownAt) * RUSH)); }
  /** Meters from the bomb to the plane. */
  get clear(): number { const b = this.bombs[0]; return b ? Math.hypot(this.plane.x - b.x, this.plane.y - b.y, this.up) : 0; }
  get escape(): Escape { return this.caughtAt !== null ? (this.caughtFar > WARM ? 'singed' : 'caught') : this.scrapedAt !== null ? 'singed' : 'clean'; }

  override get leg(): Leg {
    const leg = super.leg;
    if (leg !== 'away' || this.past || this.caughtAt !== null) return leg;
    return this.pulledAt === null ? 'pull' : this.punchedAt === null ? 'punch' : 'away';
  }

  override press(): void { if (this.release) this.punch(); else this.drop(); }

  /** Lights the burners. With the nose still down that would only be a quicker way into the trees, so they wait for it. */
  punch(): void {
    if (this.leg === 'pull') this.events.push('not-ready');
    if (this.leg !== 'punch') return;
    this.punchedAt = this.time;
    this.events.push('punched');
  }

  /** Any firm tug does it, the way a thumb swipes up or the way a pilot pulls back. */
  pull(): void {
    if (this.leg !== 'pull') return;
    this.pulledAt = this.time;
    this.events.push('pulled');
  }

  protected override strike(dt: number): void {
    super.strike(dt);
    if (!this.release) {
      const want = LEVEL + Math.min(TOP, Math.max(0, this.range - this.lead) * DIVE), was = this.up;
      this.up += (want - this.up) * Math.min(1, dt * 3);
      this.nose += (Math.max(SINK, Math.min(0.25, Math.atan2(this.up - was, this.speed * dt))) - this.nose) * Math.min(1, dt * 4);
      return;
    }
    if (Math.abs(this.push.y) > TUG) this.pull();
    if ((this.leg === 'pull' || this.leg === 'punch') && this.time - this.warned > WARN) { this.warned = this.time; this.events.push('warn'); }
    if (this.pulledAt !== null) this.nose = Math.min(STEEP, this.nose + LIFT * dt);
    else if (this.scrapedAt === null) this.nose += (SINK - this.nose) * Math.min(1, dt * 5);
    if (this.punchedAt !== null) this.going += (this.speed * BURNER - this.going) * Math.min(1, dt * KICK);
    this.up += Math.sin(this.nose) * this.going * dt;
    if (this.up < FLOOR && this.scrapedAt === null) { this.scrapedAt = this.time; this.nose = 0.1; this.events.push('scraped'); }

    if (this.blownAt === null) {
      if (this.time < this.blowsAt) { this.dangers = [{ ...(this.bombs[0] ?? this.mark), reach: this.radius + 4 }]; return; }
      this.blownAt = this.time;
      this.dangers = [];
      this.events.push('big-blast');
      this.blow(this.bombs[0]);
    }
    if (this.past || this.caughtAt !== null) return;
    this.spare = Math.min(this.spare, this.clear - this.wave);
    if (this.wave >= this.clear) {
      this.caughtAt = this.time;
      this.caughtFar = this.wave / this.reach;
      this.events.push('wave-hit');
    } else if (this.time - this.blownAt > SPENT) { this.past = true; this.events.push('wave-past'); }
  }

  protected override land(_b: Bomb): void { this.events.push('bomb-stuck'); }

  override get result(): RunResult {
    const base = super.result;
    if (!this.release) return base;
    const got = Math.min(1, base.destroyed / base.total / FULL);
    const away = this.escape === 'clean' ? 0.6 + 0.4 * Math.min(1, Math.max(0, this.spare) / ROOM) : this.escape === 'singed' ? 0.35 : 0;
    return { ...base, score: Math.max(0, this.aimed * 0.25 + got * 0.3 + away * 0.45 - base.burned.length * 0.2), escape: this.escape };
  }
}
