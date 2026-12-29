import type { DifficultyId } from './config';
import type { Mission } from './mission';

export type LiftEvent = 'lift-start' | 'lift-top' | 'lift-ready' | 'lift-salute' | 'lift-home';

/** Seconds: before the plate moves (you turn around in your seat and go to the door behind you first), on the way up, until you can salute, and from the salute to the end. */
export const LIFT = { still: 2, rise: 5.2, settle: 0.7, over: 3.6 };

/** The squad comes home: the lift in the hangar brings them up, and they wait for you to salute. Nothing to win or lose. */
export class LiftRun {
  time = 0;
  readonly squad: readonly string[];
  /** Who came as a replacement, and is still spotless. */
  readonly fresh: readonly string[];
  salutedAt = Infinity;
  /** Who was tapped last, and when. */
  poked: { i: number; at: number } | null = null;
  private events: LiftEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, mission: Pick<Mission, 'squad' | 'deeds'>) {
    this.squad = mission.squad;
    this.fresh = mission.squad.filter((d) => mission.deeds.some((q) => q.down === d));
  }

  /** How far up the plate is, 0 to 1: slow at first, slow at the end. */
  get height(): number { const k = Math.max(0, Math.min(1, (this.time - LIFT.still) / LIFT.rise)); return k * k * (3 - 2 * k); }
  get up(): boolean { return this.time >= LIFT.still + LIFT.rise; }
  /** They stand there, and now it is your turn. */
  get ready(): boolean { return this.time >= LIFT.still + LIFT.rise + LIFT.settle && !this.ended; }
  get ended(): boolean { return this.salutedAt < Infinity; }
  get over(): boolean { return this.time >= this.salutedAt + LIFT.over; }

  step(): LiftEvent[] {
    const was = this.time;
    this.time += 1 / 60;
    const passed = (t: number) => was < t && this.time >= t;
    if (passed(LIFT.still)) this.events.push('lift-start');
    if (passed(LIFT.still + LIFT.rise)) this.events.push('lift-top');
    if (passed(LIFT.still + LIFT.rise + LIFT.settle)) this.events.push('lift-ready');
    if (passed(this.salutedAt + LIFT.over - 0.5)) this.events.push('lift-home');
    const out = this.events;
    this.events = [];
    return out;
  }

  /** The plate goes faster. */
  hurry(): void { if (this.time > LIFT.still + 0.8) this.time = Math.max(this.time, LIFT.still + LIFT.rise * 0.72); }

  salute(): void {
    if (!this.ready) return;
    this.salutedAt = this.time;
    this.events.push('lift-salute');
  }

  /** Somebody likes to be tapped. */
  poke(i: number): void { if (this.up && !this.ended) this.poked = { i, at: this.time }; }
}
