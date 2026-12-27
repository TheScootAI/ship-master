import type { DifficultyId } from './config';
import { SalvoRun, type Shell } from './salvo';
import { BOTS, INTRO, type RunResult } from './skirmish';

const CREEP = 1.3; // seconds the fire from one shell takes to run all the way out
const ENOUGH = 0.96; // nobody hunts for the last corner
const SCORCHES = 0.8, BURNS = 0.35, COOKS = 2.2; // seconds in the fire that a diver, a small bot and a tough one can take
const CLOSE_CALL = 1; // meters from the circle where divers feel safe

/**
 * Orbital Napalm Barrage: tapped down like the 380, but slower, and every shell
 * leaves a pool of fire that stays. The whole circle has to be burning at the end.
 */
export class NapalmRun extends SalvoRun {
  /** The square of ground that can catch fire, in cells of a meter: its corner, how many to a side, and when each one caught. */
  readonly corner: { x: number; y: number };
  readonly side: number;
  readonly lit: Float32Array;
  /** How much of the circle is burning, 0 to 1. */
  covered = 0;
  protected readonly sweeps = false;
  private wanted: number[] = [];

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    super(level, seed, diver, wide, 'napalm', { groups: 4, after: 1.2 + CREEP + 0.4, evacuates: true });
    const { x, y, reach } = this.circle!, half = Math.ceil(reach + this.radius * 1.15) + 1;
    this.side = half * 2;
    this.corner = { x: x - half, y: y - half };
    this.lit = new Float32Array(this.side ** 2).fill(Infinity);
    for (let i = 0; i < this.lit.length; i++) { const p = this.cell(i); if (Math.hypot(p.x - x, p.y - y) <= reach) this.wanted.push(i); }
  }

  /** The middle of a cell. */
  private cell(i: number): { x: number; y: number } { return { x: this.corner.x + (i % this.side) + 0.5, y: this.corner.y + Math.floor(i / this.side) + 0.5 }; }

  burning(p: { x: number; y: number }): boolean {
    const i = Math.floor(p.x - this.corner.x), j = Math.floor(p.y - this.corner.y);
    return i >= 0 && j >= 0 && i < this.side && j < this.side && this.lit[j * this.side + i] <= this.time;
  }

  get result(): RunResult {
    const r = super.result, bots = r.destroyed / r.total;
    return { ...r, napalm: { covered: this.covered }, score: Math.max(0, this.covered * 0.85 + bots * 0.15 - r.burned.length * 0.2) };
  }

  /** The bang is the small part. */
  protected get blast(): number { return this.radius * 0.5; }

  protected land(s: Shell): void {
    super.land(s);
    // It splashes out in a lopsided pool, never the same shape twice.
    const [a, b] = [this.rng.next() * 6.283, this.rng.next() * 6.283];
    for (let i = 0; i < this.lit.length; i++) {
      const p = this.cell(i), dx = p.x - s.x, dy = p.y - s.y, turn = Math.atan2(dy, dx);
      const far = Math.hypot(dx, dy) / (this.radius * (1 + 0.07 * Math.sin(turn * 3 + a) + 0.05 * Math.sin(turn * 5 + b)));
      if (far <= 1) this.lit[i] = Math.min(this.lit[i], this.time + CREEP * far ** 1.6);
    }
  }

  protected strike(dt: number): void {
    super.strike(dt);
    if (!this.landed.length) return;
    this.covered = Math.min(1, this.wanted.filter((i) => this.lit[i] <= this.time).length / (this.wanted.length * ENOUGH));
    if (this.covered === 1 && this.time < this.offAt) {
      this.offAt = this.time;
      for (const i of this.wanted) if (this.lit[i] === Infinity) this.lit[i] = this.time + 0.2 + this.rng.next() * 0.6; // the last corners catch by themselves
      this.events.push('ablaze');
    }
    for (const b of this.bots) {
      if (b.diedAt !== null || !this.burning(b)) continue;
      b.hurt += dt / (BOTS[b.kind].tough ? COOKS : BURNS);
      if (b.hurt >= 1) this.kill(b);
    }
    for (const d of this.divers) {
      if (d.burnedAt !== null) continue;
      d.heat = this.burning(d) ? d.heat + dt / SCORCHES : Math.max(0, d.heat - dt);
      if (d.heat >= 1) this.burnDiver(d);
    }
  }

  /** They were told to stay out of the circle, and nobody walks into a fire. */
  protected shy(p: { x: number; y: number }): number {
    const { x, y, reach } = this.circle!;
    return Math.max(0, reach + CLOSE_CALL - Math.hypot(p.x - x, p.y - y)) * 8 + (this.time > INTRO && this.burning(p) ? 60 : 0);
  }
  protected blocks(from: { x: number; y: number }, to: { x: number; y: number }): boolean { return this.burning(to) && !this.burning(from); }
}
