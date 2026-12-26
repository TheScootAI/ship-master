import { LASER, type DifficultyId } from './config';
import { BOTS, Skirmish } from './skirmish';

const LASER_SPEED = 16;
const LASER_GRIP = 5; // how quickly it answers the thumb
const SCARES = 7; // meters

/** Orbital Laser: a beam from the ship burns whatever it touches while you drag it over the map. */
export class LaserRun extends Skirmish {
  readonly kind = 'laser';
  readonly radius: number;
  laser: { x: number; y: number; vx: number; vy: number };
  /** Something is burning right now. */
  biting = false;
  private wasFiring = false;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    super(level, seed, diver, wide, { ...LASER[level], groups: 3 });
    this.radius = LASER[level].radius;
    this.laser = { ...this.aim, vx: 0, vy: 0 };
  }

  protected strike(dt: number): void {
    const l = this.laser, { firing } = this;
    if (firing !== this.wasFiring) this.events.push(firing ? 'laser-on' : 'laser-off');
    this.wasFiring = firing;
    const dx = this.aim.x - l.x, dy = this.aim.y - l.y, d = Math.hypot(dx, dy);
    const want = Math.min(LASER_SPEED, d * 6);
    const grip = Math.min(1, LASER_GRIP * dt * 2);
    l.vx += ((d ? (dx / d) * want : 0) - l.vx) * grip;
    l.vy += ((d ? (dy / d) * want : 0) - l.vy) * grip;
    l.x += l.vx * dt;
    l.y += l.vy * dt;
    this.dangers = firing ? [{ x: l.x, y: l.y, reach: SCARES }] : [];
    this.biting = false;
    if (firing) this.burn(dt);
  }

  private burn(dt: number): void {
    const { laser, radius } = this;
    for (const b of this.bots) {
      const { size, burn } = BOTS[b.kind];
      if (b.diedAt !== null || Math.hypot(b.x - laser.x, b.y - laser.y) > radius + size * 0.6) continue;
      this.biting = true;
      b.hurt += dt / burn;
      if (b.hurt >= 1) this.kill(b);
    }
    for (const d of this.divers) {
      if (d.burnedAt !== null || Math.hypot(d.x - laser.x, d.y - laser.y) >= radius) continue;
      d.heat += dt;
      if (d.heat > 0.12) this.burnDiver(d);
    }
  }
}
