import { EMS, UNTIMED, type DifficultyId } from './config';
import { BOTS, INTRO, Skirmish, type Bot, type BotKind, type Diver, type RunResult } from './skirmish';

/** Seconds from the last lock to the bang. */
export const DROP = 0.75;
/** How long the shock takes to run out over the ground, slowing down as it goes, and how far: half the map corner to corner, and this much more. */
export const SWEEP = 0.75;
const BEYOND = 1.125;
const HOLD = 0.4; // a locked wave stays up this long before the next one
const AFTER = 6; // for the squad to make use of it
const GRIP = 0.55; // seconds of stillness before a diver starts shooting
const DAZED = 3.4; // how long a diver stands still, if it caught one instead
const PUSH = 0.55; // how fast the keys turn the knobs, a second
/** From here on a wave stops its bots. */
export const GOOD = 0.5;
/** From here on it is as good as it gets. */
export const SHARP = 0.9;
const SETTLE = 0.3, CALM = 0.6; // seconds until a wave that fits calms down, and how much of its drift that takes away
/** Below this it is somebody else's wave. */
const WILD = 0.12;

/** How a wave looks: how tall it is and how far it is stretched, each from 0 to 1. */
export interface Wave { tall: number; long: number }
/** The wave that one kind of bot takes its orders on. */
export interface Band {
  kind: BotKind;
  theirs: Wave;
  /** Where your knobs are. The wave itself wanders around that. */
  knobs: Wave;
  /** How well it fitted when it was locked, 0 to 1. Nothing if you have not got to it. */
  match: number | null;
  /** How far yours has settled, 0 to 1: once the knobs are about right, it only sways a little and never slips away by itself. */
  calm: number;
  lockedAt: number;
  /** The diver it stopped instead, if it was that far off. */
  caught: Diver | null;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/**
 * Orbital EMS Strike: one shell that stops machines and hurts nobody. Each kind of
 * bot takes its orders on a wave of its own. Yours drifts until it
 * lies over theirs, and only sways a little there; then lock it. Then the shell lands, and whoever you tuned in stands still.
 */
export class EmsRun extends Skirmish {
  readonly kind = 'ems';
  protected override readonly sweeps = false;
  readonly bands: Band[];
  /** Which band is on the console. */
  at = 0;
  readonly fit: number;
  /** When the shell left, and when it goes off. */
  sentAt: number | null = null;
  landsAt = Infinity;
  /** Nobody finished in time, so it went with what it had. */
  byItself = false;
  /** Who is shooting at what, once the bots stand still. */
  readonly prey = new Map<Diver, Bot>();
  private readonly drift: number;
  private readonly pace: number;
  private upAt = INTRO;
  private spare = 0;
  private hits = false;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    const rules = EMS[level];
    super(level, seed, diver, wide, { seconds: rules.seconds, bots: rules.bots, groups: 3, after: DROP + AFTER, size: wide ? [62, 38] : [40, 40] });
    this.fit = rules.fit; this.drift = rules.drift; this.pace = rules.pace;
    const { rng } = this;
    this.bands = rng.shuffle(Object.keys(rules.bots) as BotKind[]).map((kind) => {
      const theirs = { tall: 0.22 + rng.next() * 0.7, long: 0.12 + rng.next() * 0.76 };
      // It starts well away from where it has to go, both ways.
      const away = (v: number) => (v > 0.5 ? v - 0.38 - rng.next() * 0.12 : v + 0.38 + rng.next() * 0.12);
      return { kind, theirs, knobs: { tall: away(theirs.tall), long: away(theirs.long) }, match: null, calm: 0, lockedAt: Infinity, caught: null };
    });
  }

  get band(): Band { return this.bands[Math.min(this.at, this.bands.length - 1)]; }
  /** The knobs do something. */
  get tuning(): boolean { return this.firing && this.sentAt === null && this.band.match === null; }
  /** Your wave right now: near the knobs, and calmer once it fits. */
  get yours(): Wave { return this.waveOf(this.band); }
  waveOf(b: Band): Wave {
    const t = Math.min(this.time, b.lockedAt) * this.pace + b.theirs.tall * 40, d = this.drift * (1 - CALM * b.calm);
    return { tall: clamp(b.knobs.tall + d * (0.7 * Math.sin(t) + 0.3 * Math.sin(t * 2.3 + 1))), long: clamp(b.knobs.long + d * (0.7 * Math.sin(t * 0.83 + 2) + 0.3 * Math.sin(t * 1.9))) };
  }
  /** How well the two lie on each other, 0 to 1. */
  get match(): number {
    const { yours, band: { theirs, match } } = this;
    return match ?? this.closeness(yours, theirs);
  }
  private closeness(a: Wave, b: Wave): number { return Math.max(0, 1 - Math.hypot(a.tall - b.tall, a.long - b.long) / this.fit); }

  /** Turns the knobs by this much. */
  tune(tall: number, long: number): void {
    if (!this.tuning) return;
    const { knobs } = this.band;
    knobs.tall = clamp(knobs.tall + tall); knobs.long = clamp(knobs.long + long);
  }

  /** The Lock button. */
  fire(): void {
    if (!this.tuning || this.time < this.upAt + 0.2) return;
    this.lock();
    this.events.push(this.band.match! >= GOOD ? 'wave-locked' : 'wave-loose');
    if (this.at === this.bands.length - 1) this.send();
  }

  private lock(): void { const { band, match } = this; band.lockedAt = this.time; band.match = match; }

  private send(): void {
    this.spare = this.secondsLeft;
    this.sentAt = this.offAt = this.time;
    this.landsAt = this.time + DROP;
    this.events.push('ems-away');
  }

  /** The clock stops when the shell is away. */
  override get secondsLeft(): number { return this.sentAt === null ? super.secondsLeft : this.spare; }

  /** How far the shock gets. */
  get reach(): number { return (Math.hypot(this.width, this.height) / 2) * BEYOND; }
  /** When the shock gets to a place. */
  reaches(p: { x: number; y: number }): number {
    const part = Math.min(1, Math.hypot(p.x - this.width / 2, p.y - this.height / 2) / this.reach);
    return this.landsAt + SWEEP * (1 - Math.sqrt(1 - part));
  }

  /** Standing still, because its orders have stopped coming, or its armor has. */
  override stunned(who: Bot | Diver): boolean {
    if (!this.hits) return false;
    if ('kind' in who) return (this.bands.find((b) => b.kind === who.kind)!.match ?? 0) >= GOOD && this.time >= this.reaches(who);
    return this.bands.some((b) => b.caught === who) && this.time >= this.reaches(who) && this.time < this.landsAt + DAZED;
  }

  protected strike(dt: number): void {
    const { band } = this;
    if (this.sentAt === null) {
      if (this.push.x || this.push.y) this.tune(-this.push.y * PUSH * dt, this.push.x * PUSH * dt);
      if (band.match === null) { const fits = this.closeness(band.knobs, band.theirs) >= GOOD; band.calm = clamp(band.calm + (fits ? dt : -dt) / SETTLE); }
      if (band.match !== null && this.time > band.lockedAt + HOLD) { this.at++; this.upAt = this.time; this.events.push('wave-next'); }
      if (this.time >= this.offAt) { if (this.band.match === null) this.lock(); this.byItself = true; this.send(); this.spare = 0; }
      return;
    }
    if (!this.hits && this.time >= this.landsAt) this.land();
    if (this.hits) this.mopUp(dt);
  }

  private land(): void {
    this.hits = true;
    this.events.push('ems-hit');
    const near = this.divers.filter((d) => d.burnedAt === null).sort((a, b) => this.reaches(a) - this.reaches(b));
    if (!this.byItself) for (const b of this.bands) if (b.match! < WILD) b.caught = near.shift() ?? null;
  }

  /** The squad shoots what has stopped moving, one after another. */
  private mopUp(dt: number): void {
    const { prey } = this, taken = new Set<Bot>();
    prey.clear();
    for (const d of this.divers) {
      if (this.stunned(d)) continue;
      const easy = this.bots.filter((b) => b.diedAt === null && !taken.has(b) && this.stunned(b) && this.time > this.reaches(b) + GRIP);
      const b = easy.sort((p, q) => q.hurt - p.hurt || Math.hypot(p.x - d.x, p.y - d.y) - Math.hypot(q.x - d.x, q.y - d.y))[0];
      if (!b) continue;
      taken.add(b); prey.set(d, b);
      b.hurt += dt / (0.45 + BOTS[b.kind].burn * 1.5);
      if (b.hurt >= 1) this.kill(b);
    }
  }

  override get result(): RunResult {
    const base = super.result, n = this.bands.length;
    const got = (m: number) => (m >= SHARP ? 1 : m >= GOOD ? 0.55 + (0.45 * (m - GOOD)) / (SHARP - GOOD) : m * 0.4);
    const good = this.bands.filter((b) => (b.match ?? 0) >= GOOD), kinds = new Set(good.map((b) => b.kind));
    const matched = this.bots.filter((b) => kinds.has(b.kind)).length;
    const tuned = this.bands.reduce((s, b) => s + got(b.match ?? 0), 0) / n, spare = this.timed ? Math.min(1, (this.secondsLeft / this.seconds) * 2) : UNTIMED;
    const caught = this.bands.flatMap((b) => (b.caught ? [b.caught.name] : []));
    return {
      ...base, score: this.sentAt === null ? 0 : tuned * (0.85 + 0.15 * spare),
      ems: { matched, stopped: this.hits ? matched : 0, matches: this.bands.map((b) => b.match ?? 0), missed: this.bands.filter((b) => !good.includes(b)).map((b) => BOTS[b.kind].name), caught, byItself: this.byItself },
    };
  }
}
