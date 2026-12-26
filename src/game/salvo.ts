import { SALVO, SALVO_RELOAD, type DifficultyId } from './config';
import { BOTS, INTRO, Skirmish } from './skirmish';

/** Seconds from the tap to the bang. */
export const FLIGHT = 1.1;
const EAGER = 0.3; // a tap this close to being loaded still counts
const NOTICED = 0.65; // seconds before anyone looks up

export interface Shell { x: number; y: number; firedAt: number; landsAt: number }

/** Orbital 380mm HE Barrage: tap where each shell goes. One at a time, and they take a moment to arrive. */
export class SalvoRun extends Skirmish {
  readonly kind = 'salvo';
  readonly radius: number;
  /** Shells on their way down. */
  shells: Shell[] = [];
  /** Shells that have landed, for the craters. */
  readonly landed: Shell[] = [];
  /** When the gun can fire again. */
  readyAt = INTRO;
  /** Shells still in the gun. Only counted where the time is not. */
  left: number;
  private waiting: { x: number; y: number } | null = null;
  private empty = true;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    super(level, seed, diver, wide, { ...SALVO[level], groups: 5, after: FLIGHT + 0.5 });
    this.radius = SALVO[level].radius;
    this.left = SALVO[level].shells;
  }

  /** 0 just fired, 1 loaded. */
  get loaded(): number { return Math.max(0, Math.min(1, 1 - (this.readyAt - this.time) / SALVO_RELOAD)); }

  fire(): void {
    if (this.time >= this.offAt || this.time < INTRO - EAGER) return;
    if (this.time >= this.readyAt) this.send(this.aim);
    else if (this.readyAt - this.time < EAGER) this.waiting = { ...this.aim };
    else this.events.push('not-ready');
  }

  private send(at: { x: number; y: number }): void {
    this.shells.push({ x: at.x, y: at.y, firedAt: this.time, landsAt: this.time + FLIGHT });
    this.readyAt = this.time + SALVO_RELOAD;
    this.waiting = null;
    this.empty = true;
    if (--this.left === 0) this.offAt = this.time;
    this.events.push('shell-away');
  }

  protected strike(): void {
    if (this.time >= this.readyAt && this.time < this.offAt) {
      if (this.waiting) this.send(this.waiting);
      else if (this.empty) { this.empty = false; this.events.push('loaded'); }
    }
    for (const s of this.shells) if (this.time >= s.landsAt) this.land(s);
    this.shells = this.shells.filter((s) => this.time < s.landsAt);
    this.dangers = this.shells.filter((s) => this.time - s.firedAt > NOTICED).map((s) => ({ x: s.x, y: s.y, reach: this.radius + 1.5 }));
  }

  /** Anything is finished by a direct hit. Tough ones take two from the edge of the blast. */
  private land(s: Shell): void {
    this.landed.push(s);
    this.events.push('shell-hit');
    for (const b of this.bots) {
      const { size, tough } = BOTS[b.kind], off = Math.hypot(b.x - s.x, b.y - s.y) - size * 0.5;
      if (b.diedAt !== null || off > this.radius) continue;
      b.hurt += tough && off > this.radius * 0.45 ? 0.5 : 1;
      if (b.hurt >= 1) this.kill(b);
    }
    for (const d of this.divers) if (d.burnedAt === null && Math.hypot(d.x - s.x, d.y - s.y) < this.radius * 0.9) this.burnDiver(d);
  }
}
