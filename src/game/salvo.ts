import { BARRAGES, GUNS, type DifficultyId } from './config';
import { BOTS, INTRO, Skirmish, type RunEvent, type Setup } from './skirmish';

const EAGER = 0.3; // a tap this close to being loaded still counts
const NOTICED = 0.6; // of its way down before anyone looks up
const SLACK = 3; // meters outside the circle that still count as its edge

const SOUNDS: Record<keyof typeof GUNS, [away: RunEvent, hit: RunEvent]> = { salvo: ['shell-away', 'shell-hit'], salvo120: ['light-away', 'light-hit'], napalm: ['napalm-away', 'napalm-hit'] };

export interface Shell { x: number; y: number; firedAt: number; landsAt: number }

/**
 * Orbital 380mm HE Barrage: tap where each shell goes, anywhere in the circle.
 * One at a time, and they take a moment to arrive. Wide, slow and heavy.
 */
export class SalvoRun extends Skirmish {
  readonly kind: keyof typeof GUNS;
  readonly gun: { reload: number; flight: number; reach: number };
  readonly radius: number;
  /** Shells on their way down. */
  shells: Shell[] = [];
  /** Shells that have landed, for the craters. */
  readonly landed: Shell[] = [];
  /** When the gun can fire again. */
  readyAt = INTRO;
  /** Shells still in the gun. Only counted where the time is not. */
  left: number;
  /** When someone last asked for a shell outside the circle. */
  refusedAt = -9;
  private waiting: { x: number; y: number } | null = null;
  private empty = true;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false, kind: keyof typeof GUNS = 'salvo', extra: Partial<Setup> = {}) {
    const rules = BARRAGES[kind][level], gun = GUNS[kind];
    super(level, seed, diver, wide, { ...rules, groups: kind === 'salvo' ? 5 : 4, after: gun.flight + 0.5, reach: gun.reach, ...extra });
    this.kind = kind;
    this.gun = gun;
    this.radius = rules.radius;
    this.left = rules.shells;
  }

  /** How far the bang itself reaches. */
  protected get blast(): number { return this.radius; }
  /** The small circle is all bots, so the squad fights them from its edge. */
  protected shy(p: { x: number; y: number }): number {
    const { x, y, reach } = this.circle!;
    return this.kind === 'salvo120' ? Math.max(0, reach - 1 - Math.hypot(p.x - x, p.y - y)) * 2 : 0;
  }
  /** 0 just fired, 1 loaded. */
  get loaded(): number { return Math.max(0, Math.min(1, 1 - (this.readyAt - this.time) / this.gun.reload)); }

  fire(): void {
    if (this.time >= this.offAt || this.time < INTRO - EAGER) return;
    const { x, y, reach } = this.circle!, dx = this.aim.x - x, dy = this.aim.y - y, off = Math.hypot(dx, dy);
    if (off > reach + SLACK) { this.refusedAt = this.time; this.events.push('out-of-reach'); return; }
    if (off > reach) this.aim = { x: x + (dx / off) * reach, y: y + (dy / off) * reach };
    if (this.time >= this.readyAt) this.send(this.aim);
    else if (this.readyAt - this.time < EAGER) this.waiting = { ...this.aim };
    else this.events.push('not-ready');
  }

  private send(at: { x: number; y: number }): void {
    this.shells.push({ x: at.x, y: at.y, firedAt: this.time, landsAt: this.time + this.gun.flight });
    this.readyAt = this.time + this.gun.reload;
    this.waiting = null;
    this.empty = true;
    if (--this.left === 0) this.offAt = this.time;
    this.events.push(SOUNDS[this.kind][0]);
  }

  protected strike(_dt: number): void {
    if (this.time >= this.readyAt && this.time < this.offAt) {
      if (this.waiting) this.send(this.waiting);
      else if (this.empty) { this.empty = false; this.events.push('loaded'); }
    }
    for (const s of this.shells) if (this.time >= s.landsAt) this.land(s);
    this.shells = this.shells.filter((s) => this.time < s.landsAt);
    this.dangers = this.shells.filter((s) => this.time - s.firedAt > NOTICED * this.gun.flight).map((s) => ({ x: s.x, y: s.y, reach: this.radius + 1.5 }));
  }

  /** Anything is finished by a direct hit. Tough ones take two from the edge of the blast. */
  protected land(s: Shell): void {
    this.landed.push(s);
    this.events.push(SOUNDS[this.kind][1]);
    const { blast } = this;
    for (const b of this.bots) {
      const { size, tough } = BOTS[b.kind], off = Math.hypot(b.x - s.x, b.y - s.y) - size * 0.5;
      if (b.diedAt !== null || off > blast) continue;
      b.hurt += tough && off > blast * 0.45 ? 0.5 : 1;
      if (b.hurt >= 1) this.kill(b);
    }
    for (const d of this.divers) if (d.burnedAt === null && Math.hypot(d.x - s.x, d.y - s.y) < blast * 0.9) this.burnDiver(d);
  }
}

/** Orbital 120mm HE Barrage: the same, in a small circle, with quick hands and a smaller bang. */
export class LightSalvoRun extends SalvoRun {
  constructor(level: DifficultyId, seed: number, diver: string, wide = false) { super(level, seed, diver, wide, 'salvo120'); }
}
