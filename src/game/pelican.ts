import type { Horn } from './horns';
import { PELICAN, type DifficultyId } from './config';
import { BOTS, INTRO, Skirmish, nearest, type Bot, type BotKind, type Diver, type Gun, type RunResult, type VehicleKind } from './skirmish';

/** Meters from the clamps to the ground while it hovers, and how much higher it comes in. */
export const HOVER = 17;
const COMES_IN = 18;
const FAR = 128; // meters out at the start
const CRUISE = 25; // meters per second on the way in
const PULL = 10, DRAG = 1.3; // how hard the thumb pushes it, and the air that slows it
const BRAKES = 1.7;
const SWING_DRAG = 0.75;
const RELOAD = 0.15; // seconds from one cannon shell to the next
const SHELL_SPEED = 120;
const SPLASH = 1.5;
const REACH = 78; // meters the cannon carries
const BOT_REACH = 34; // and the bots' guns
const DRAGGED = 4.5; // meters it may drift with the cargo down before it pulls it up again
const FALLS = 2.6; // meters of drop a vehicle walks away from
const SHOW = 3.9; // seconds to enjoy what was delivered
const TANK_SHOW = 6.4; // and what takes two to get going
const TRAVERSE = 1.3; // radians a second that the gun of a tank swings in its slot
const TANK = { wide: 2.15, long: 4.3 }; // half of each
const HOLDS = 0.05; // hull that is always left where there is no time limit: the bots would be one
const BOARDING = 1.15; // the longest anyone takes to climb in
/** Cannon shells it takes, and what a hit from one of them does to the hull. */
const TOUGH: Record<BotKind, number> = { trooper: 1, berserker: 2, devastator: 3, strider: 3, hulk: 6, tank: 9, fabricator: 20, factory: 40 };
const STING: Partial<Record<BotKind, number>> = { trooper: 0.018, devastator: 0.035, strider: 0.035, hulk: 0.06, tank: 0.1 };

/** Seconds a missile first spends going up. */
export const CLIMB = 0.75;

export type { VehicleKind };
/** One gun on a vehicle: seconds from one shot to the next, meters it carries, meters a second its rounds fly, how hard one hits, and how wide. */
export interface Arm { gun: Gun; every: number; wait: number; reach: number; speed: number; power: number; splash?: number; barrels?: number; arc?: number }
/**
 * What tells the vehicles apart. `walks` or drives, the `arms` it has, whether the guns
 * need nobody inside (`auto`), how much wider than its own body it runs bots over
 * (`rams`), and whether shots bounce off it (`shield`). A tank has a `crew` of two, one
 * to drive and one to shoot, and no turret: arms with an `arc` only swing that far from
 * where the hull points, in radians.
 */
export interface Make { walks: boolean; arms: Arm[]; auto?: true; rams?: number; shield?: true; crew?: readonly [driver: string, gunner: string] }
/** Almo and Ballgame68 love to team up in these. */
const CREW = ['Almo', 'Ballgame68'] as const;
export const MAKES: Record<VehicleKind, Make> = {
  mech: { walks: true, arms: [{ gun: 'minigun', every: 0.085, wait: 0.7, reach: 60, speed: 260, power: 0.75 }] },
  emancipator: { walks: true, arms: [{ gun: 'autocannon', every: 0.14, wait: 0.65, reach: 64, speed: 150, power: 1.1, splash: 1.8, barrels: 4 }] },
  lumberer: { walks: true, arms: [{ gun: 'tank-gun', every: 1.05, wait: 0.75, reach: 70, speed: 170, power: 9, splash: 4.2 }, { gun: 'flamer', every: 0.05, wait: 1.1, reach: 21, speed: 46, power: 0.16, splash: 1.4 }] },
  breakthrough: { walks: true, shield: true, arms: [{ gun: 'flak', every: 0.42, wait: 0.7, reach: 46, speed: 110, power: 1.6, splash: 4.6 }] },
  frv: { walks: false, arms: [{ gun: 'minigun', every: 0.085, wait: 0.7, reach: 60, speed: 260, power: 0.75 }] },
  supplyfrv: { walks: false, auto: true, arms: [{ gun: 'rifle', every: 0.11, wait: 0.35, reach: 56, speed: 230, power: 0.55 }] },
  incinerator: { walks: false, rams: 0.9, arms: [{ gun: 'flamer', every: 0.04, wait: 0.55, reach: 27, speed: 52, power: 0.22, splash: 1.7 }] },
  bastion: { walks: false, crew: CREW, arms: [{ gun: 'tank-gun', every: 1.25, wait: 0.7, reach: 95, speed: 260, power: 14, splash: 5, arc: 0.36 }, { gun: 'rifle', every: 0.1, wait: 0.9, reach: 60, speed: 230, power: 0.6, arc: 0.36 }] },
  maelstrom: { walks: false, crew: CREW, arms: [{ gun: 'minigun', every: 0.05, wait: 0.6, reach: 62, speed: 260, power: 0.6, arc: 0.36 }, { gun: 'missile', every: 0.2, wait: 0.9, reach: 95, speed: 60, power: 8, splash: 3.6 }] },
};
/** How tall one is, as it hangs. */
export const tallness = (kind: VehicleKind): number => (MAKES[kind].walks ? 5 : MAKES[kind].crew ? 3.3 : 3);

/** One round, from the nose cannon, from a bot, or from what was delivered. */
export interface Round { x: number; y: number; toX: number; toY: number; at: number; lands: number; hit: boolean; arm?: number }
/** Where the player is in the job, for what the screen tells them to do. */
export type Task = 'in' | 'over' | 'lower' | 'release' | 'away' | 'cut';

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/**
 * A Pelican brings a vehicle: fly it to the light, hold it over the spot
 * against the wind, lower the cargo, and let go once it stands. The nose
 * cannon keeps the bots off meanwhile.
 */
export abstract class PelicanRun extends Skirmish {
  abstract override readonly kind: VehicleKind;
  protected override readonly sweeps = false;
  /** The beacon the diver threw. */
  readonly mark: { x: number; y: number };
  /** `up` is from the clamps to the ground. `ax` and `ay` are how hard it is speeding up, for the tilt. */
  readonly craft: { x: number; y: number; up: number; vx: number; vy: number; ax: number; ay: number; face: number };
  /** `low` is from its feet to the ground. `sx` and `sy` are how far it hangs out to the side. */
  readonly cargo = { x: 0, y: 0, low: HOVER, sx: 0, sy: 0, vx: 0, vy: 0, face: 0, fallen: 0 };
  readonly ring: number;
  /** Thumb or mouse, -1 to 1 each way: right, and back toward you. The keys use `push`. */
  helm = { x: 0, y: 0 };
  /** The winch button is down. */
  lowering = false;
  /** The trigger is down. It fires at `aim`, or at `target` for as long as that stands. */
  trigger = false;
  target: Bot | null = null;
  cable = 0.3;
  hull = 1;
  /** In place and hovering, from here to the end. */
  hovering = false;
  grounded = false;
  releasedAt: number | null = null;
  /** Let go too early: out of time, or shot to pieces. */
  cutAt: number | null = null;
  crashedAt: number | null = null;
  aboardAt: number | null = null;
  /** The horn it blew when it was let go, and when. Only for show: whoever plays the sound picks it. */
  horn: { is: Horn; at: number } | null = null;
  readonly fired: Round[] = [];
  readonly incoming: Round[] = [];
  /** What the vehicle itself shoots, once someone is in it. */
  readonly parting: Round[] = [];
  /** What bots shoot at a vehicle they can not hurt. */
  readonly bounced: Round[] = [];
  /** Which way the cannon points: 0 is straight ahead. */
  gun = 0;
  wind = { x: 0, y: 0 };
  private readonly loaded: number[] = [];
  /** Which way the gun of a tank points, from where its hull points. */
  traverse = 0;
  private idle: number | null = null; // which way it shoots when there is nothing to shoot
  private sight: { x: number; y: number } | null = null; // what the gun of a tank points at, once it does
  /** Who is in a tank, or on the way there: the driver first. */
  crew: Diver[] = [];
  private flying: Round[] = []; // rounds of its own that are still on their way
  private stands: { x: number; y: number } | null = null;
  private winching = false;
  private readonly rules: (typeof PELICAN)[DifficultyId];
  private readonly gust: number[];
  private readonly next: number[];
  private loadedAt = 0;
  private landedShells = 0;
  private stung = 0;
  private readonly askew: number;
  private stings: { at: number; much: number; side: number }[] = [];

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    const rules = PELICAN[level];
    super(level, seed, diver, wide, { seconds: rules.seconds, bots: rules.bots, groups: 1, after: SHOW });
    this.rules = rules;
    this.ring = rules.ring;
    const { rng, width: w, height: h } = this;
    this.mark = { x: w / 2, y: h * 0.62 };
    this.aim = { x: this.mark.x, y: this.mark.y - 30 };
    this.craft = { x: this.mark.x + (rng.next() < 0.5 ? -1 : 1) * (15 + rng.next() * 9), y: this.mark.y + FAR, up: HOVER + COMES_IN, vx: 0, vy: -CRUISE, ax: 0, ay: 0, face: 0 };
    this.askew = this.craft.x < this.mark.x ? 0.62 : -0.62;
    this.gust = Array.from({ length: 4 }, () => rng.next() * 6.283);
    // The squad holds the ground around the light, where the camera can see them.
    const posts = rng.shuffle([[-7.5, -7], [7.5, -8], [-8, 1.5], [8, 2]]);
    this.divers.forEach((d, i) => { d.x = this.mark.x + posts[i][0]; d.y = this.mark.y + posts[i][1]; d.home = { x: d.x, y: d.y }; d.goal = d.home; });
    // The bots are already on their way: a few close by, and the rest spread out behind them.
    this.bots.forEach((b, i) => {
      const k = i / Math.max(1, this.bots.length - 1), heavy = BOTS[b.kind].size > 1.25; // the big ones head the list, and come in the middle
      const far = heavy ? 34 + rng.next() * 30 : 26 + (1 - k) * 58 + rng.next() * 8;
      b.x = this.mark.x + (rng.next() - 0.5) * (14 + far * 0.36); b.y = this.mark.y - far; b.face = Math.PI;
    });
    this.next = this.bots.map(() => INTRO + 1 + rng.next() * 2.5);
  }

  get make(): Make { return MAKES[this.kind]; }
  get tall(): number { return tallness(this.kind); }
  /** How much cable it takes to set the cargo down. */
  get reach(): number { return HOVER - this.tall; }
  /** Meters from the Pelican to a point right over the beacon. */
  get drift(): number { return Math.hypot(this.craft.x - this.mark.x, this.craft.y - this.mark.y); }
  /** Meters from the cargo to the beacon, or from where it was set down: an FRV does not wait around. */
  get off(): number { const { x, y } = this.stands ?? this.cargo; return Math.hypot(x - this.mark.x, y - this.mark.y); }
  /** Over the light, closely enough to use the winch. */
  get steady(): boolean { return this.hovering && this.drift < this.ring; }
  /** 0 flying forward, 1 hovering: which way the engines point. */
  get tilt(): number { return this.releasedAt === null && this.cutAt === null ? smooth(62, 12, this.craft.y - this.mark.y) : 1 - smooth(0.5, 2, this.time - (this.releasedAt ?? this.cutAt)!); }
  get flown(): boolean { return this.releasedAt !== null || this.cutAt !== null; }
  get task(): Task {
    if (this.releasedAt !== null) return 'away';
    if (this.cutAt !== null) return 'cut';
    if (!this.hovering) return 'in';
    return this.grounded ? 'release' : this.steady ? 'lower' : 'over';
  }
  /** The clock stops when the cargo is let go. */
  override get secondsLeft(): number { return this.releasedAt === null ? super.secondsLeft : Math.max(0, this.seconds + INTRO - this.releasedAt); }

  /** The arrow keys fly here, and never move the aim. */
  override slide(): void {}

  /** Opens the clamps. Only once the cargo stands on something. */
  release(): void {
    if (!this.grounded || this.flown || !this.firing) return;
    this.releasedAt = this.offAt = this.time;
    this.stands = { x: this.cargo.x, y: this.cargo.y };
    this.events.push('cargo-free');
  }

  protected strike(dt: number): void {
    const { craft: c, cargo: g } = this;
    if (this.time >= this.offAt && !this.flown) this.cut();
    this.blow();
    if (this.flown) this.leave(dt); else this.fly(dt);
    if (!this.flown) this.hang(dt); else if (this.cutAt !== null && this.crashedAt === null) this.fall(dt);
    this.shoot(dt);
    this.answer();
    if (this.releasedAt !== null) this.board(dt);
    const big = this.make.crew ? 2 : 0;
    this.dangers = !this.flown && g.low < 7.5 ? [{ x: g.x, y: g.y, reach: 4.2 + big }] : this.cutAt !== null && this.crashedAt === null ? [{ x: g.x, y: g.y, reach: 6 + big }] : big && this.aboardAt !== null ? [{ x: g.x + Math.sin(g.face) * 5, y: g.y - Math.cos(g.face) * 5, reach: 6.5 }] : []; // and nobody stands in front of a tank
    if (!this.flown && !this.grounded) g.face = c.face;
  }

  private blow(): void {
    const t = this.time, [a, b, c, d] = this.gust, w = this.rules.wind;
    this.wind.x = w * (0.7 * Math.sin(t * 0.83 + a) + 0.5 * Math.sin(t * 1.57 + b));
    this.wind.y = w * 0.8 * (0.7 * Math.sin(t * 0.71 + c) + 0.5 * Math.sin(t * 1.33 + d));
  }

  private fly(dt: number): void {
    const { craft: c, mark } = this, x = this.time < INTRO * 0.6 ? 0 : clamp(this.helm.x + this.push.x), y = this.time < INTRO * 0.6 ? 0 : clamp(this.helm.y + this.push.y);
    const ahead = c.y - mark.y;
    let ax: number, ay: number;
    if (!this.hovering) { // on the way in it flies itself forward, and only wants steering
      ax = (x * 11 - c.vx) * 2.2;
      ay = (-(4 + (CRUISE - 4) * smooth(6, 62, ahead)) + y * 5 - c.vy) * 1.9;
      if (ahead < 9) { this.hovering = true; this.events.push('hovering'); }
    } else {
      // Let go of the stick and Frank brakes, so nobody has to fly backward to stop.
      const slow = DRAG + (x || y ? 0 : BRAKES), help = this.drift < this.ring * 1.6 ? this.rules.help : 0;
      const pull = PULL * (this.make.crew ? 0.82 : 1); // it feels every ton of a tank
      ax = x * pull + this.wind.x - c.vx * slow + (mark.x - c.x) * help;
      ay = y * pull + this.wind.y - c.vy * slow + (mark.y - c.y) * help;
    }
    c.vx += ax * dt; c.vy += ay * dt;
    c.x = Math.max(mark.x - 34, Math.min(mark.x + 34, c.x + c.vx * dt));
    c.y = Math.max(mark.y - 16, c.y + c.vy * dt);
    if (this.hovering) { c.y = Math.min(mark.y + 14, c.y); if (Math.abs(c.x - mark.x) > 16) c.vx += (mark.x - c.x) * dt; } // never so far that you lose the light
    c.ax += (ax - c.ax) * Math.min(1, dt * 7); c.ay += (ay - c.ay) * Math.min(1, dt * 7);
    c.up = HOVER + COMES_IN * smooth(14, 105, ahead);
  }

  /** The job is done: nose down, engines forward, and out over the bots. */
  private leave(dt: number): void {
    const { craft: c } = this, since = this.time - (this.releasedAt ?? this.cutAt)!;
    const ay = -30 * smooth(0.3, 1.3, since), ax = -c.vx * 0.5 + 3 * smooth(0.7, 1.6, since);
    c.vx += ax * dt; c.vy += (ay - (since < 0.5 ? c.vy * 2 : 0)) * dt;
    c.x += c.vx * dt; c.y += c.vy * dt;
    c.up += (3 * smooth(0.1, 1, since) + 4 * smooth(1.5, 3, since) + (this.make.crew && this.releasedAt !== null ? 7 * smooth(0, 0.15, since) * smooth(0.9, 0.2, since) : 0)) * dt; // low, so you see it go, and with a jump when a tank comes off
    c.ax += (ax - c.ax) * Math.min(1, dt * 5); c.ay += (ay - c.ay) * Math.min(1, dt * 5);
    this.cable = Math.max(0.3, this.cable - 9 * dt);
  }

  /** The cargo on its cables: it lags behind, swings, and comes down while the winch runs. */
  private hang(dt: number): void {
    const { craft: c, cargo: g } = this;
    const run = this.lowering && !this.grounded && this.steady && this.time >= INTRO;
    if (run !== this.winching) { this.winching = run; this.events.push(run ? 'winch-on' : 'winch-off'); }
    if (this.grounded) {
      if (this.drift > DRAGGED + this.ring || Math.hypot(c.x - g.x, c.y - g.y) > DRAGGED) { // it wandered off with the cargo still on the hook
        this.grounded = false;
        this.cable -= 2.4;
        g.sx = g.x - c.x; g.sy = g.y - c.y; g.vx = g.vy = 0;
        this.events.push('cargo-up');
      } else return;
    }
    if (run) this.cable = Math.min(this.reach + 1, this.cable + this.rules.winch * (this.make.crew ? 0.85 : 1) * dt);
    const long = Math.max(5, this.cable + this.tall * 0.6), k = 9.8 / long;
    g.vx += (-k * g.sx - SWING_DRAG * g.vx - c.ax * 0.55) * dt;
    g.vy += (-k * g.sy - SWING_DRAG * g.vy - c.ay * 0.55) * dt;
    g.sx += g.vx * dt; g.sy += g.vy * dt;
    const most = Math.min(2.6, 0.25 + this.cable * 0.4), out = Math.hypot(g.sx, g.sy); // near the belly the clamps hold it still
    if (out > most) { g.sx *= most / out; g.sy *= most / out; g.vx *= 0.9; g.vy *= 0.9; }
    g.x = c.x + g.sx; g.y = c.y + g.sy;
    g.low = Math.max(0, c.up - this.cable - this.tall);
    if (g.low > 0) return;
    this.grounded = true;
    this.lowering = false;
    this.winching = false;
    this.events.push('cargo-down');
    this.flatten(2);
  }

  private cut(): void {
    this.cutAt = this.offAt = this.time;
    this.cargo.fallen = this.cargo.low;
    this.cargo.vx = 0;
    this.events.push('cargo-cut');
    if (this.grounded || this.cargo.low < 0.05) { this.crashedAt = this.time; if (this.off < this.ring * 2) { this.cutAt = null; this.releasedAt = this.time; this.stands = { x: this.cargo.x, y: this.cargo.y }; } }
  }

  private fall(dt: number): void {
    const { cargo: g } = this;
    g.vy += 15 * dt;
    g.low = Math.max(0, g.low - g.vy * dt);
    if (g.low > 0) return;
    this.crashedAt = this.time;
    this.events.push('cargo-crash');
    this.flatten(2.6);
  }

  /** Whether something this close to the cargo is under it. A tank is long, so it counts how it stands. */
  private under(p: { x: number; y: number }, wide: number, near: number): boolean {
    const { cargo: g } = this, dx = p.x - g.x, dy = p.y - g.y;
    if (!this.make.crew) return Math.hypot(dx, dy) < wide + near;
    const c = Math.cos(g.face), s = Math.sin(g.face), side = Math.abs(dx * c + dy * s), along = Math.abs(dy * c - dx * s);
    return Math.hypot(Math.max(0, side - TANK.wide), Math.max(0, along - TANK.long)) < near;
  }
  /** Five tons, or a hundred, land on whoever did not move. */
  private flatten(wide: number): void {
    for (const b of this.bots) if (b.diedAt === null && this.under(b, wide, BOTS[b.kind].size * 0.4)) this.kill(b);
    for (const d of this.divers) if (d.burnedAt === null && this.under(d, wide * 0.6, 0)) this.burnDiver(d);
  }

  /** Whether a shell can get to a spot. */
  inReach(p: { x: number; y: number }): boolean { return Math.hypot(p.x - this.craft.x, p.y - this.craft.y) < REACH && p.y < this.craft.y - 2; }

  private shoot(dt: number): void {
    const { craft: c } = this, busy = this.flown || this.time < INTRO;
    if (this.target && this.target.diedAt !== null) this.target = null;
    if (this.target) this.aim = { x: this.target.x, y: this.target.y };
    const live = this.trigger && !busy, want = live ? Math.max(-1.35, Math.min(1.35, Math.atan2(this.aim.x - c.x, c.y - this.aim.y))) : 0;
    this.gun += Math.max(-9 * dt, Math.min(9 * dt, want - this.gun));
    // It hangs a little askew, which brings the cannon and the cockpit into view, and leans toward whatever it shoots at.
    const askew = this.askew * this.tilt, face = this.flown ? 0.45 * smooth(0.5, 1.8, this.time - (this.releasedAt ?? this.cutAt)!) : askew + (live ? (want - askew) * 0.3 : clamp(c.vx * 0.03));
    c.face += (face - c.face) * Math.min(1, dt * 1.8);
    if (live && this.time >= this.loadedAt && Math.abs(want - this.gun) < 0.12 && this.inReach(this.aim)) {
      this.loadedAt = this.time + RELOAD;
      const far = Math.hypot(this.aim.x - c.x, this.aim.y - c.y, c.up), flight = far / SHELL_SPEED, t = this.target;
      const pace = t ? BOTS[t.kind].speed : 0, wild = 0.35;
      this.fired.push({
        x: c.x, y: c.y, toX: this.aim.x + (t ? Math.sin(t.face) * pace * flight * 0.8 : 0) + (this.rng.next() - 0.5) * wild, toY: this.aim.y - (t ? Math.cos(t.face) * pace * flight * 0.8 : 0) + (this.rng.next() - 0.5) * wild,
        at: this.time, lands: this.time + flight, hit: false,
      });
      this.events.push('cannon');
    }
    for (; this.landedShells < this.fired.length && this.fired[this.landedShells].lands <= this.time; this.landedShells++) {
      const s = this.fired[this.landedShells];
      for (const b of this.bots) {
        if (b.diedAt !== null || Math.hypot(b.x - s.toX, b.y - s.toY) > SPLASH + BOTS[b.kind].size * 0.4) continue;
        s.hit = true;
        b.hurt += 1.001 / TOUGH[b.kind];
        if (b.hurt >= 1) this.kill(b);
      }
      for (const d of this.divers) if (d.burnedAt === null && !d.aboard && Math.hypot(d.x - s.toX, d.y - s.toY) < 0.9) this.burnDiver(d);
    }
  }

  /** The bots shoot at the biggest thing in the sky. */
  private answer(): void {
    const { craft: c } = this;
    if (!this.flown) this.bots.forEach((b, i) => {
      const sting = STING[b.kind];
      if (b.diedAt !== null || !sting || this.time < this.next[i]) return;
      this.next[i] = this.time + 1.5 + this.rng.next() * 1.6;
      const far = Math.hypot(b.x - c.x, b.y - c.y);
      if (far > BOT_REACH) return;
      const hit = this.rng.next() < 0.55;
      this.incoming.push({ x: b.x, y: b.y, toX: c.x + (hit ? (this.rng.next() - 0.5) * 3 : (this.rng.next() < 0.5 ? -1 : 1) * (5 + this.rng.next() * 4)), toY: c.y, at: this.time, lands: this.time + 0.18 + far / 90, hit });
      if (hit) this.stings.push({ at: this.time + 0.18 + far / 90, much: sting * this.rules.sting, side: Math.sign(c.x - b.x) || 1 });
    });
    for (; this.stung < this.stings.length && this.stings[this.stung].at <= this.time; this.stung++) {
      if (this.flown) continue;
      const { much, side } = this.stings[this.stung];
      this.hull = Math.max(this.seconds < Infinity ? 0 : HOLDS, this.hull - much);
      c.vx += side * Math.min(1.2, much * 14);
      this.events.push('hull-hit');
      if (this.hull === 0) this.cut();
    }
    this.stings = this.stings.slice(this.stung).sort((a, b) => a.at - b.at);
    this.stung = 0;
  }

  /** Whoever called climbs in, and the bots find out what was in the box. */
  private board(dt: number): void {
    const { cargo: g, make } = this, since = this.time - this.releasedAt!;
    if (make.auto) this.fight(this.releasedAt!);
    if (this.aboardAt === null && make.crew) return this.crewUp(dt, since);
    if (this.aboardAt === null) {
      const d = this.divers.find((q) => q.name === this.diver && q.burnedAt === null) ?? nearest(this.divers.filter((q) => q.burnedAt === null), g);
      if (!d) return;
      const dx = g.x - d.x, dy = g.y - d.y, far = Math.hypot(dx, dy), step = Math.max(8, far / Math.max(0.1, BOARDING - since)) * dt;
      d.goal = { x: d.x, y: d.y }; d.thinkAt = this.time + 1; // nothing else matters now
      if (far > 1.6 + step) { d.x += (dx / far) * step; d.y += (dy / far) * step; d.walked += step; d.face = Math.atan2(dx, -dy); return; }
      if (since < 0.5) return;
      d.aboard = true;
      this.aboardAt = this.time;
      this.events.push('aboard');
      return;
    }
    const up = this.time - this.aboardAt;
    if (!make.walks && up > 0.45) { // foot down
      const v = make.crew ? 6 * smooth(0.45, 2.2, up) : 15 * smooth(0.45, 1.6, up), prey = nearest(this.bots.filter((b) => b.diedAt === null && b.y < g.y - 2), g);
      const want = prey ? Math.max(-0.5, Math.min(0.5, Math.atan2(prey.x - g.x, g.y - prey.y))) : 0;
      g.face += make.crew ? Math.max(-0.45 * dt, Math.min(0.45 * dt, want - g.face)) : (want - g.face) * Math.min(1, dt * 2.6);
      g.x += Math.sin(g.face) * v * dt; g.y -= Math.cos(g.face) * v * dt;
      for (const b of this.bots) if (b.diedAt === null && this.under(b, 2 + (make.rams ?? 0), BOTS[b.kind].size * 0.5)) this.kill(b);
    }
    if (make.crew) this.swing(dt, up);
    if (!make.auto) this.fight(this.aboardAt);
    if (make.shield) this.bounce(up);
  }

  /** Two climb into a tank: one runs to the hatch in front, and the other to the back. Whoever is left fills in, alone if need be. */
  private crewUp(dt: number, since: number): void {
    const { cargo: g, make } = this, able = this.divers.filter((d) => d.burnedAt === null), c = Math.cos(g.face), s = Math.sin(g.face);
    if (!this.crew.length || this.crew.some((d) => d.burnedAt !== null)) {
      const crew: Diver[] = this.crew = [];
      for (const name of make.crew!) {
        const free = able.filter((d) => !crew.includes(d)), d = free.find((q) => q.name === name) ?? nearest(free, g);
        if (d) crew.push(d);
      }
    }
    for (const [i, d] of this.crew.entries()) {
      if (d.aboard) continue;
      // As the tank sees it: to its right, and behind it. They run around its corners, not through it.
      const me = { x: (d.x - g.x) * c + (d.y - g.y) * s, y: (d.y - g.y) * c - (d.x - g.x) * s }, door = i ? { x: 0, y: TANK.long + 1.1 } : { x: TANK.wide + 0.7, y: -1.6 };
      const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => ({ x: a * (TANK.wide + 1.1), y: b * (TANK.long + 1.2) }));
      const way = (p: { x: number; y: number }) => Math.hypot(p.x - me.x, p.y - me.y) + Math.hypot(p.x - door.x, p.y - door.y) + (this.through(p, door) ? 9 : 0);
      const next = this.through(me, door) ? corners.filter((p) => !this.through(me, p) && Math.hypot(p.x - me.x, p.y - me.y) > 0.3).sort((p, q) => way(p) - way(q))[0] ?? door : door;
      const dx = next.x - me.x, dy = next.y - me.y, far = Math.hypot(dx, dy), step = Math.min(far, (9 + since * 3) * dt);
      d.goal = { x: d.x, y: d.y }; d.thinkAt = this.time + 1; // nothing else matters now
      if (far > 0.01) { d.x += ((dx * c - dy * s) / far) * step; d.y += ((dx * s + dy * c) / far) * step; d.walked += step; d.face = Math.atan2(dx, -dy) + g.face; }
      if (next !== door || far > step + 0.05 || since < 0.4) continue;
      d.aboard = true;
      this.events.push('climbed-in');
    }
    if (!this.crew.length || !this.crew.every((d) => d.aboard)) return;
    this.aboardAt = this.time;
    this.events.push('aboard');
  }
  /** Whether a straight line would run through the hull of a tank. */
  private through(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
    for (let i = 0; i <= 24; i++) if (Math.abs(a.x + ((b.x - a.x) * i) / 24) < TANK.wide + 0.4 && Math.abs(a.y + ((b.y - a.y) * i) / 24) < TANK.long + 0.4) return true;
    return false;
  }
  /** What an arm shoots at. The big ones look for something worth it, and the rest take whoever is closest. */
  private prey(a: Arm, i: number): Bot | null {
    const { cargo: g } = this, turned = (b: Bot) => { const t = Math.atan2(b.x - g.x, g.y - b.y) - g.face; return Math.atan2(Math.sin(t), Math.cos(t)); };
    const close = this.bots.filter((b) => b.diedAt === null && Math.hypot(b.x - g.x, b.y - g.y) < a.reach && (!a.arc || (i ? Math.abs(turned(b) - this.traverse) < 0.16 : Math.abs(turned(b)) < a.arc)));
    return a.power > 5 ? close.sort((p, q) => TOUGH[q.kind] - TOUGH[p.kind])[a.gun === 'missile' ? this.parting.length % Math.min(6, close.length || 1) : 0] ?? null : nearest(close, g);
  }
  /** The gunner swings the gun toward what it is meant for, as far as the slot lets them. */
  private swing(dt: number, up: number): void {
    const { cargo: g, make: { arms: [a] } } = this, to = this.prey(a, 0) ?? this.nothing(up)!, turn = Math.atan2(to.x - g.x, g.y - to.y) - g.face;
    const want = Math.max(-a.arc!, Math.min(a.arc!, Math.atan2(Math.sin(turn), Math.cos(turn))));
    this.traverse += Math.max(-TRAVERSE * dt, Math.min(TRAVERSE * dt, want - this.traverse));
    this.sight = Math.abs(want - this.traverse) < 0.05 ? to : null;
  }

  /** Its guns, each at its own pace. */
  private fight(from: number): void {
    const { cargo: g, make } = this, up = this.time - from;
    for (const r of this.flying) if (r.lands <= this.time) this.strikes(r, make.arms[r.arm!]);
    this.flying = this.flying.filter((r) => r.lands > this.time);
    if (this.ended) return;
    make.arms.forEach((a, i) => {
      if (up < a.wait || this.time < (this.loaded[i] ?? 0)) return;
      const slot = !!a.arc && !i;
      const prey = slot ? this.sight : (this.prey(a, i) ?? this.nothing(up, !!a.arc));
      if (!prey) return;
      const turn = Math.atan2(prey.x - g.x, g.y - prey.y) - g.face;
      if (make.walks && i === 0) g.face += Math.atan2(Math.sin(turn), Math.cos(turn)) * 0.5;
      this.loaded[i] = this.time + a.every;
      const r = { x: g.x, y: g.y, toX: prey.x, toY: prey.y, at: this.time, lands: this.time + (a.gun === 'missile' ? CLIMB : 0) + Math.hypot(prey.x - g.x, prey.y - g.y) / a.speed, hit: true, arm: i };
      this.parting.push(r); this.flying.push(r);
      this.events.push(a.gun);
    });
  }
  /** Nobody left to shoot at, and all those buttons. So they shoot at nothing, somewhere off to the side where it is in nobody's way. */
  private nothing(up: number, along = false): { x: number; y: number } | null {
    const { cargo: g, make } = this;
    if (make.crew) {
      const a = g.face + (along ? this.traverse : 0.26 * Math.sin(up * 1.1 + 0.6)); // the machine gun goes where the big one points
      return { x: g.x + Math.sin(a) * 44, y: g.y - Math.cos(a) * 44 };
    }
    if (make.auto || (!make.walks && !make.rams)) return null;
    if (!make.walks) return { x: g.x + Math.sin(g.face + 0.35 * Math.sin(up * 3)) * 17, y: g.y - Math.cos(g.face + 0.35 * Math.sin(up * 3)) * 17 };
    if (this.idle === null) {
      const side = make.shield ? -1 : 1, room = (a: number) => Math.min(3, ...this.divers.filter((d) => d.burnedAt === null && !d.aboard).map((d) => Math.abs(Math.atan2(Math.sin(Math.atan2(d.x - g.x, g.y - d.y) - a), Math.cos(Math.atan2(d.x - g.x, g.y - d.y) - a)))));
      this.idle = [1.2, 1, 0.8, 1.4].map((a) => a * side).reduce((best, a) => (room(a) > room(best) + 0.12 ? a : best));
    }
    const a = this.idle + 0.1 * Math.sin(up * 2.3);
    return { x: g.x + Math.sin(a) * 19.5, y: g.y - Math.cos(a) * 19.5 };
  }
  private strikes(r: Round, a: Arm): void {
    for (const b of this.bots) {
      if (b.diedAt !== null || Math.hypot(b.x - r.toX, b.y - r.toY) > (a.splash ?? 1) + BOTS[b.kind].size * 0.4) continue;
      b.hurt += a.power / Math.sqrt(TOUGH[b.kind]);
      if (b.hurt >= 1) this.kill(b);
    }
  }
  /** The bots try, and it does not work. */
  private bounce(up: number): void {
    const { cargo: g } = this;
    if (up < 0.6 || this.ended || this.time < (this.next[0] ?? 0)) return;
    const who = this.rng.shuffle(this.bots.filter((b) => b.diedAt === null && STING[b.kind] && Math.hypot(b.x - g.x, b.y - g.y) < 50))[0];
    if (!who) return;
    this.next[0] = this.time + 0.16 + this.rng.next() * 0.2;
    this.bounced.push({ x: who.x, y: who.y, toX: g.x, toY: g.y, at: this.time, lands: this.time + Math.hypot(who.x - g.x, who.y - g.y) / 90, hit: true });
    this.events.push('deflect');
  }

  override get result(): RunResult {
    const base = super.result, { cargo: g } = this;
    const byGun = this.bots.filter((b) => b.diedAt !== null && (this.releasedAt === null || b.diedAt <= this.releasedAt)).length;
    const smashed = this.cutAt !== null && g.fallen > FALLS, landed = this.releasedAt !== null || this.crashedAt !== null;
    const place = Math.max(0, 1 - Math.max(0, this.off - 0.4) / (this.ring * 1.2));
    const score = !landed ? 0 : (0.5 * place + 0.25 * this.hull + 0.25 * Math.min(1, byGun / (this.bots.length * 0.7))) * (smashed ? 0.3 : 1) - base.burned.length * 0.2;
    return { ...base, destroyed: byGun, score: Math.max(0, score), delivery: { vehicle: this.kind, off: this.off, hull: this.hull, smashed, cut: this.cutAt !== null, shotDown: this.hull === 0 } };
  }
}

export class MechRun extends PelicanRun { readonly kind = 'mech'; }
export class FrvRun extends PelicanRun { readonly kind = 'frv'; }
export class EmancipatorRun extends PelicanRun { readonly kind = 'emancipator'; }
export class LumbererRun extends PelicanRun { readonly kind = 'lumberer'; }
export class BreakthroughRun extends PelicanRun { readonly kind = 'breakthrough'; }
export class SupplyFrvRun extends PelicanRun { readonly kind = 'supplyfrv'; }
export class IncineratorRun extends PelicanRun { readonly kind = 'incinerator'; }

/** Two in one tank. Whoever called, it is always the same two who want to go. */
abstract class TankRun extends PelicanRun {
  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    super(level, seed, CREW.includes(diver as (typeof CREW)[number]) ? diver : CREW[0], wide);
    this.after = TANK_SHOW;
  }
}
export class BastionRun extends TankRun { readonly kind = 'bastion'; }
export class MaelstromRun extends TankRun { readonly kind = 'maelstrom'; }
