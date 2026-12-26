import { RAIL, RAIL_SECONDS, UNTIMED, type DifficultyId } from './config';
import { BOTS, INTRO, Skirmish, type Bot, type RunResult } from './skirmish';

/** The fastest shot on the ship: it lands this long after the tap. */
const FLIGHT = 0.4;
const FORGIVES = 3.2; // meters a tap can be off
const EAGER = 0.4; // a tap this long before the gun is live still counts
const SLOW = 0.25; // what each second spent choosing costs

export const sizeOf = (b: Bot): number => BOTS[b.kind].size * b.scale;

/** Orbital Railcannon Strike: one shot, a moment to choose, and only the largest target counts. */
export class RailRun extends Skirmish {
  readonly kind = 'rail';
  readonly largest: Bot;
  picked: Bot | null = null;
  /** Null when nobody chose in time and the gun chose for itself. */
  pickedIn: number | null = null;
  firedAt = Infinity;
  hitAt = Infinity;
  private called = false;
  private early = false;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    const { closest, line } = RAIL[level];
    super(level, seed, diver, wide, { seconds: RAIL_SECONDS[level], bots: line(seed), groups: 5, after: FLIGHT + 0.9 });
    // Every body is a little bigger or smaller than its kind, and the second largest is held to a fair difference.
    for (const b of this.bots) b.scale = 0.88 + this.rng.next() * 0.2;
    const [first, ...rest] = [...this.bots].sort((a, b) => sizeOf(b) - sizeOf(a));
    this.largest = first;
    for (const b of rest) b.scale = Math.min(b.scale, (sizeOf(first) * closest) / BOTS[b.kind].size);
  }

  /** The clock stops at the tap. */
  override get secondsLeft(): number { return this.pickedIn === null ? super.secondsLeft : this.seconds - this.pickedIn; }

  fire(): void {
    if (this.time < INTRO && this.time > INTRO - EAGER) this.early = true;
    if (!this.firing || this.picked) return;
    const live = this.bots.filter((b) => Math.hypot(b.x - this.aim.x, b.y - this.aim.y) < sizeOf(b) + FORGIVES);
    // Judged from the edge of the body, so a big one next to a small one is as easy to touch as it looks.
    const edge = (b: Bot) => Math.hypot(b.x - this.aim.x, b.y - this.aim.y) - sizeOf(b) * 0.8;
    const hit = live.sort((a, b) => edge(a) - edge(b))[0];
    if (!hit) { this.events.push('not-ready'); return; }
    this.shoot(hit, this.time - INTRO);
  }

  private shoot(at: Bot, seconds: number | null): void {
    this.picked = at;
    this.pickedIn = seconds;
    this.firedAt = this.time;
    this.hitAt = this.time + FLIGHT;
    this.offAt = this.time;
    this.events.push('rail-fire');
  }

  protected strike(): void {
    if (this.firing && !this.called) { this.called = true; this.events.push('rail-ready'); if (this.early) this.fire(); }
    if (!this.picked && this.time >= this.offAt) this.shoot(this.bots.reduce((a, b) => (sizeOf(b) < sizeOf(a) ? b : a)), null);
    if (this.picked) {
      this.aim = { x: this.picked.x, y: this.picked.y };
      if (this.time >= this.hitAt && this.picked.diedAt === null) { this.events.push('rail-hit'); this.kill(this.picked); }
    }
  }

  override get result(): RunResult {
    const base = super.result, { picked, largest, pickedIn } = this;
    if (!picked) return { ...base, score: 0 };
    const right = picked === largest, took = this.seconds < Infinity ? pickedIn ?? this.seconds : (1 - UNTIMED) * RAIL_SECONDS.standard;
    return {
      ...base, score: right ? 1 - SLOW * took : 0.4 * (sizeOf(picked) / sizeOf(largest)) ** 2 * (pickedIn === null ? 0.5 : 1),
      rail: { hit: BOTS[picked.kind].name, largest: BOTS[largest.kind].name, right, seconds: pickedIn },
    };
  }
}
