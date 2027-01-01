import { STRAFE, type DifficultyId } from './config';
import { EagleRun, type Leg } from './eagle';
import { BOTS, INTRO, type Bot, type RunResult, type StrikeKind } from './skirmish';

export const ROUNDS = 4; // in the burst that one tap fires
const RATTLE = 0.026; // seconds from one of those to the next
export const FLY = 0.09; // seconds a round is in the air
const QUICKEST = 0.05; // seconds between two taps that both count
const HELD = 0.55; // seconds between bursts for a thumb that only holds the button down
const SPREAD = 1.15; // meters a round strays to either side
const TOUGH = 0.17, SOFT = 0.5; // what one round does to armor, and to a trooper
const NEAR = 60, STEEPER = 1.25, FLAT = 20; // the guns point down: how far ahead they hit goes with how high she is
const EARLY = 9; // meters before the row at which the guns may start
const BESIDE = 26; // meters to the side of the row at which there is no point
const SETTLES = 5; // how quickly she stops swinging after a kick
const SHOVE = 0.42; // share of the way to her hardest swing that one burst takes her
const STEADY = 0.45; // share of her turn that is left while the guns go
const PROMPT = 10; // and how quickly the wings follow the thumb then: twice as quickly for about half as much, so she stops when it does
const STEADIES = 0.25; // seconds it takes to get there
const BEND = 150; // meters from one bend in the road to the next but one
const AHEAD = 13; // meters ahead of the sight that a good pilot looks
const WAKES = 8; // meters from the sight at which a bot notices
const LINEUP = 6.4; // seconds out that the run begins
const ROOM = 3.6; // seconds past the end of the row before she turns around
export const TOPS = 13; // meters up: the tops of the pines
const TRUNKS = 9.6; // and this low there is no brushing past them any more
const DIP = 1.1; // meters she still loses while the nose comes up
const LIFT = 1.7; // radians a second the nose comes up
const STEEP = 0.52; // radians it climbs at
const WHOOP = 0.32; // seconds from one whoop of the alarm to the next
const AFTER = 3.9; // seconds from pulling up to the verdict
const FULL = 0.92; // share of the bots a perfect run can expect to catch

export type Homecoming = NonNullable<RunResult['strafe']>['home'];
export interface Round { x: number; y: number; at: number; firedAt: number; side: 1 | -1 }

/**
 * Eagle Strafing Run: a road through the pines, a row of bots on it, and a jet
 * that dives along it. Every tap is a burst, and every burst kicks her nose off
 * the road, so one thumb hammers and the other one wrestles. She is on her way
 * down all the while. The biggest bots are at the far end, and so are the trees.
 */
export class StrafeRun extends EagleRun {
  override readonly kind: StrikeKind = 'strafe';
  protected override readonly sweeps: boolean = false;
  /** Meters above the road, and radians the nose is up. */
  up: number;
  nose = 0;
  /** Where the dive starts, in meters up. */
  readonly top: number;
  readonly rounds: Round[] = [];
  /** How many of those have hit the ground. */
  hits = 0;
  taps = 0;
  /** The button is being held. */
  down = false;
  pulledAt: number | null = null;
  /** When she touched the first branches, and when she took a tree along. */
  brushedAt: number | null = null;
  treeAt: number | null = null;
  /** Which wing that is in, -1 the left one. */
  readonly treeSide: 1 | -1;
  readonly length: number;
  private readonly swing: number;
  private readonly phase: number;
  private readonly sink: number;
  private readonly kick: number;
  private firstAt: number | null = null;
  private lastTapAt = -9;
  private lastShotAt = -9;
  private yaw = 0; // how fast the guns are turning her, in radians a second
  private pulls: 1 | -1; // and which way they want to
  private turnsAt = 0;
  private diving = false;
  private readonly spooked = new Set<Bot>();
  private warnedAt = -9;
  private going: number;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    const plan = STRAFE[level];
    super(level, seed, diver, wide, { ...plan, bombs: 1, gap: 0, from: 0, size: [46, plan.length + 24], after: AFTER });
    const { rng } = this;
    this.length = plan.length; this.swing = plan.swing; this.sink = plan.sink; this.kick = plan.kick; this.going = plan.speed;
    this.phase = rng.next() * Math.PI * 2;
    this.treeSide = rng.next() < 0.5 ? 1 : -1;
    this.pulls = rng.next() < 0.5 ? 1 : -1;
    // High enough to pull up clean `slack` seconds after the last of the row has gone by under the guns.
    this.top = TOPS + DIP + plan.sink * (plan.length / (plan.speed - plan.sink * STEEPER) + plan.slack);
    this.up = this.top + NEAR / 2;
    // Two files. The small ones come first, and the ones worth staying for are at the end.
    const order = [...this.bots].sort((a, b) => BOTS[a.kind].worth - BOTS[b.kind].worth), big = order.filter((b) => BOTS[b.kind].tough), small = order.filter((b) => !BOTS[b.kind].tough);
    for (let i = small.length - 1; i > 0; i--) { const k = Math.max(0, i - rng.int(9)); [small[i], small[k]] = [small[k], small[i]]; }
    const tail = big.length * 8;
    small.forEach((b, i) => this.stand(b, ((i + 0.5) / small.length) * (plan.length - tail) - plan.length / 2, (i % 2 ? 1 : -1) * (0.6 + rng.next() * 1.1)));
    big.forEach((b, i) => this.stand(b, plan.length / 2 - tail + 5 + i * 8, (rng.next() - 0.5) * 1.6));
    // The squad threw the beacon and got off the road.
    this.divers.forEach((d, i) => {
      const p = this.path(-plan.length / 2 - 4 - (i % 2) * 3), home = { x: p.x + (i < 2 ? -1 : 1) * (12 + (i % 2) * 3.5), y: p.y };
      Object.assign(d, home, { home, goal: home });
    });
    Object.assign(this.mark, this.path(-plan.length / 2));
    const at = this.path(-plan.length / 2), side = (rng.next() < 0.5 ? -1 : 1) * (45 + rng.next() * 25);
    Object.assign(this.plane, { x: at.x + side, y: at.y - (plan.speed * LINEUP + NEAR), heading: Math.PI + (rng.next() - 0.5) * 0.4 });
    this.dangers = [];
  }

  /** Down the map is the way the row runs. They all look the way it goes. */
  private stand(b: Bot, s: number, aside: number): void { const p = this.path(s); Object.assign(b, { x: p.x + aside, y: p.y + (this.rng.next() - 0.5) * 1.2, face: Math.PI + (this.rng.next() - 0.5) * 0.5 }); }

  /** The middle of the road, so many meters along the row from its middle. */
  path(s: number): { x: number; y: number } {
    const inside = Math.max(-this.length / 2, Math.min(this.length / 2, s));
    return { x: this.width / 2 + this.swing * Math.sin((inside / BEND) * Math.PI * 2 + this.phase), y: this.height / 2 + s };
  }
  /** 1 when she comes down the map, -1 when she is on her way back. Both will do. */
  private get way(): 1 | -1 { return Math.cos(this.plane.heading) > 0 ? -1 : 1; }
  /** How far the sight is along the pass she is making: the row lies between minus half its length and half its length. */
  get reached(): number { return (this.pip.y - this.height / 2) * this.way; }
  /** Meters the sight is off the road. */
  get astray(): number { const { pip } = this; return Math.abs(pip.x - this.path(pip.y - this.height / 2).x); }

  protected override get pace(): number { return this.going * Math.cos(this.nose); }
  /** Once the guns go the sight is far ahead and the road is narrow: the same slide of the thumb turns her less. */
  protected override get grip(): number { return this.firstAt === null ? 1 : 1 - (1 - STEADY) * Math.min(1, (this.time - this.firstAt) / STEADIES); }
  protected override get aileron(): number { return this.firstAt === null ? super.aileron : PROMPT; }
  /** The guns are fixed to her nose, and that points at the road ahead. */
  override get lead(): number { return Math.max(TOPS, this.up) * STEEPER + FLAT; }
  override get letGoAt(): number | null { return this.firstAt; }
  /** The clock stops at the first shot. */
  override get secondsLeft(): number { return this.firstAt === null ? super.secondsLeft : Math.max(0, this.seconds + INTRO - this.firstAt); }
  /** The guns may talk. */
  get hot(): boolean { return this.firing && this.pulledAt === null && (this.firstAt !== null || (Math.abs(this.reached) < this.length / 2 + EARLY && this.astray < BESIDE)); }
  /** Seconds until even a quick hand is too late to stay out of the branches. */
  get spare(): number { return this.diving && this.pulledAt === null ? (this.up - TOPS - DIP) / this.sink : Infinity; }
  override get ripe(): number { return this.hot && this.astray < this.radius + 2.5 ? 1 : 0; }
  override get miss(): number { return this.pulledAt === null ? this.astray : this.home === 'clean' ? 0 : 99; }
  get home(): Homecoming { return this.treeAt !== null ? 'tree' : this.brushedAt !== null ? 'leaves' : 'clean'; }
  /** Taps a second, over the time she was shooting. */
  get rate(): number { return this.taps < 3 ? 0 : (this.taps - 1) / Math.max(0.3, this.lastTapAt - this.firstAt!); }

  override get goal(): { x: number; y: number } {
    const { reached: s, way, speed } = this, half = this.length / 2;
    if (s > half && this.firstAt === null) return this.path(way * (s < half + speed * ROOM ? s + speed * 2 : 0));
    return this.path(way * (s < -half ? Math.min(-half, s + speed * 1.5) : s + AHEAD));
  }

  override get leg(): Leg {
    if (this.release) return 'away';
    if (this.time >= this.offAt) return 'home';
    if (this.firstAt !== null && this.spare < STRAFE[this.level].warn) return 'pull';
    if (this.hot) return 'drop';
    return this.reached > this.length / 2 ? 'past' : Math.abs(this.bearing) < 0.25 ? 'in' : 'turn';
  }

  /** One tap, one burst. */
  override press(): void {
    this.down = true;
    if (this.release) return;
    if (!this.hot) { if (this.firing) this.events.push('not-ready'); return; }
    if (this.time - this.lastTapAt < QUICKEST) return;
    this.lastTapAt = this.time;
    this.taps++;
    this.burst();
  }
  override lift(): void { this.down = false; }
  override drop(): void { this.press(); }
  /** They stand there until it is nearly on them. After that it is every bot for itself. */
  protected override waits(i: number): boolean { const b = this.bots[i], { pip } = this; return this.firstAt === null || (this.spooked.has(b) ? false : Math.hypot(b.x - pip.x, b.y - pip.y) > WAKES || !this.spooked.add(b)); }

  /** Nothing but pines stands beside the road, and nothing at all on it. */
  override get clearings(): { x: number; y: number; radius: number }[] { return Array.from({ length: 24 }, (_, i) => ({ ...this.path((i / 23 - 0.5) * (this.length + 30)), radius: 6.5 })); }

  private burst(): void {
    const { pip, rng, time } = this, { heading } = this.plane, s = Math.sin(heading), c = Math.cos(heading);
    if (this.firstAt === null) { this.firstAt = time; this.offAt = Infinity; this.turnsAt = time + 0.7; this.events.push('guns-on'); }
    this.lastShotAt = time;
    for (let i = 0; i < ROUNDS; i++) {
      const along = (i - (ROUNDS - 1) / 2) * 1.1 + (rng.next() - 0.5), across = (rng.next() - 0.5) * 2 * SPREAD, firedAt = time + i * RATTLE;
      this.rounds.push({ x: pip.x + s * along + c * across, y: pip.y - c * along + s * across, firedAt, at: firedAt + FLY, side: i % 2 ? 1 : -1 });
    }
    this.yaw += (this.pulls * this.kick - this.yaw) * SHOVE; // hammering faster keeps her swinging, but never harder than this
    this.events.push('burst');
  }

  /** Any firm pull on the stick, once there is something to pull out of. */
  pull(): void {
    if (this.firstAt === null || this.release) return;
    this.pulledAt = this.time;
    this.release = { x: this.plane.x, y: this.plane.y, heading: this.plane.heading };
    this.droppedAt = this.offAt = this.time;
    this.events.push('pulled');
  }

  protected override strike(dt: number): void {
    super.strike(dt);
    const { plane } = this, half = this.length / 2;
    if (!this.release) {
      if (Math.abs(this.push.y) > 0.5) this.pull();
      if (this.down && this.hot && this.time - this.lastShotAt >= HELD) this.burst();
      // The guns want her nose somewhere else, and change their mind about where.
      if (this.firstAt !== null && this.time > this.turnsAt) { this.pulls = this.pulls > 0 ? -1 : 1; this.turnsAt = this.time + 0.75 + this.rng.next() * 0.85; }
      plane.heading += this.yaw * dt;
      this.yaw *= Math.exp(-dt * SETTLES);
      Object.assign(this.mark, this.path(-this.way * half));
    }
    this.fall(dt);
    this.rounds.sort((a, b) => a.at - b.at);
    for (; this.hits < this.rounds.length && this.rounds[this.hits].at <= this.time; this.hits++) this.hit(this.rounds[this.hits]);
    const p = this.pip, on = this.firstAt !== null && !this.release;
    this.dangers = on ? [{ x: p.x + Math.sin(plane.heading) * 6, y: p.y - Math.cos(plane.heading) * 6, reach: 9 }] : [];
  }

  /** Up and down. Nothing here waits for anybody. */
  private fall(dt: number): void {
    const { reached: s, sink, speed } = this, half = this.length / 2, was = this.up;
    if (this.pulledAt !== null) {
      this.nose = Math.min(STEEP, this.nose + LIFT * dt);
      this.going += (speed * 1.45 - this.going) * Math.min(1, dt * 1.6);
      this.up += Math.sin(this.nose) * this.going * dt;
    } else {
      if (!this.diving && this.time >= INTRO && this.time < this.offAt && s > -half && s < half && this.astray < BESIDE) this.diving = true;
      if (this.diving && this.firstAt === null && (s > half || this.astray > BESIDE)) this.diving = false; // never fired: no reason to go any lower
      if (this.diving) this.up -= sink * dt;
      else { const want = this.top + Math.min(NEAR / 2, Math.max(0, -half - s) * 0.17); this.up += (want - this.up) * Math.min(1, dt * (want > this.up ? 0.9 : 3)); }
      const slope = Math.max(-0.3, Math.min(0.3, Math.atan2(this.up - was, speed * dt)));
      this.nose += (slope - this.nose) * Math.min(1, dt * 4);
    }
    if (this.firstAt === null) return;
    if (this.leg === 'pull' && this.time - this.warnedAt > WHOOP) { this.warnedAt = this.time; this.events.push('warn'); }
    if (this.up < TOPS && this.brushedAt === null) { this.brushedAt = this.time; this.events.push('brushed'); }
    if (this.up < TRUNKS && this.treeAt === null) { // that settles it: she goes up, and it comes along
      this.treeAt = this.time;
      this.events.push('tree-hit');
      this.pull();
      this.nose = Math.max(this.nose, 0.05);
    }
  }

  private hit(r: Round): void {
    for (const b of this.bots) {
      if (b.diedAt !== null || Math.hypot(b.x - r.x, b.y - r.y) - BOTS[b.kind].size * 0.5 > this.radius) continue;
      b.hurt += BOTS[b.kind].tough ? TOUGH : SOFT;
      if (b.hurt > 0.99) this.kill(b);
    }
    for (const d of this.divers) if (d.burnedAt === null && Math.hypot(d.x - r.x, d.y - r.y) < this.radius * 0.7) this.burnDiver(d);
  }

  override get result(): RunResult {
    const dead = this.bots.filter((b) => b.diedAt !== null), worth = (l: Bot[]) => l.reduce((n, b) => n + BOTS[b.kind].worth, 0), burned = this.divers.filter((d) => d.burnedAt !== null).map((d) => d.name);
    const base = { strike: this.kind, diver: this.diver, destroyed: dead.length, total: this.bots.length, burned };
    if (this.firstAt === null) return { ...base, score: 0, eagle: { off: null } };
    const away = { clean: 1, leaves: 0.5, tree: 0 }[this.home], got = Math.min(1, worth(dead) / worth(this.bots) / FULL);
    return { ...base, score: Math.max(0, got * 0.75 + away * 0.25 * Math.min(1, got * 2) - burned.length * 0.2), eagle: { off: 0 }, strafe: { rounds: this.rounds.length, rate: this.rate, home: this.home, big: this.bots.every((b) => !BOTS[b.kind].tough || b.diedAt !== null) } };
  }
}
