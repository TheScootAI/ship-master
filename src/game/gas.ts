import { GAS, type DifficultyId } from './config';
import { EagleRun, FALL, wrap, type Bomb } from './eagle';
import { BOTS, nearest, type Bot, type Diver, type RunResult, type StrikeKind } from './skirmish';

const SHELLS = 3;
const SPILL = 0.9; // seconds a cloud takes to spread
export const LINGER = 6.4; // seconds it is any use
const MADDENS = 0.7; // seconds of breathing it that turn a bot on its friends
const KILLS = 4.2; // and that finish off a small one
const CHOKES = 0.9; // and that a diver can take
const REACH = 15; // meters a confused bot shoots
const DOWNWIND = 7; // meters from the edge of where the gas should stop to the squad
const LINEUP = 7;
const REST = 0.7;
const FULL = 0.95; // share of the bots a perfect run can expect to gas
const SHRUGS = { small: 1.3, big: 2.6, tough: 5 }; // seconds of being shot at by a friend

/**
 * Eagle Gas Strike: three big clouds that go where the wind takes them, and the
 * squad is downwind. So she has to drop it beside the light, on the side the wind
 * comes from. What breathes it forgets who its friends are.
 */
export class GasRun extends EagleRun {
  override readonly kind: StrikeKind = 'gas';
  /** Meters a second the clouds move. */
  readonly wind: { x: number; y: number };
  /** Seconds each has been breathing it. */
  readonly dose = new Map<Bot | Diver, number>();
  readonly choked = new Set<Diver>();
  friendly = 0;
  private roam = new Map<Bot, number>();

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    const plan = GAS[level];
    super(level, seed, diver, wide, { ...plan, bombs: SHELLS, size: [60, 60], after: FALL + LINGER + REST });
    const { rng, mark, plane } = this, was = { ...mark };
    Object.assign(mark, { x: this.width / 2, y: this.height / 2 });
    // Across the way she comes in, more or less.
    const side = Math.atan2(was.x - plane.x, plane.y - was.y), blows = side + (rng.next() < 0.5 ? -1 : 1) * (Math.PI / 2 + (rng.next() - 0.5) * 0.7);
    this.wind = { x: (Math.sin(blows) * plan.drift) / LINGER, y: (-Math.cos(blows) * plan.drift) / LINGER };
    const far = plan.speed * LINEUP;
    Object.assign(plane, { x: mark.x - Math.sin(side) * far, y: mark.y + Math.cos(side) * far });
    this.bots.forEach((b, i) => {
      const a = i * 2.4 + rng.next(), out = 1.5 + 10.5 * Math.sqrt((i + 0.5) / this.bots.length);
      // A crowd that is longer the way she flies than across.
      const u = Math.cos(a) * out * 1.35, v = Math.sin(a) * out * 0.75;
      Object.assign(b, { x: mark.x + Math.sin(side) * u + Math.cos(side) * v, y: mark.y - Math.cos(side) * u + Math.sin(side) * v });
    });
    const down = plan.drift / 2 + this.radius + DOWNWIND;
    this.divers.forEach((d, i) => {
      const along = (i - 1.5) * 7, home = this.inside(mark.x + Math.sin(blows) * (down + (i % 2) * 2.5) - Math.cos(blows) * along, mark.y - Math.cos(blows) * (down + (i % 2) * 2.5) - Math.sin(blows) * along, 2);
      Object.assign(d, home, { home, goal: home });
    });
    this.dangers = [];
  }

  /** How far the wind has carried it by the middle of its life. */
  get carry(): { x: number; y: number } { return { x: (this.wind.x * LINGER) / 2, y: (this.wind.y * LINGER) / 2 }; }
  override get goal(): { x: number; y: number } { const { carry } = this; return { x: this.mark.x - carry.x, y: this.mark.y - carry.y }; }
  protected override get close(): number { return 7; }
  /** Which way the wind blows across her nose: 1 is to the right. Nothing when it is mostly from ahead or behind. */
  get across(): -1 | 0 | 1 { const { heading } = this.plane, a = this.wind.x * Math.cos(heading) + this.wind.y * Math.sin(heading), all = Math.hypot(this.wind.x, this.wind.y); return Math.abs(a) < all * 0.35 ? 0 : a > 0 ? 1 : -1; }

  /** Where one cloud is now, and how wide. */
  cloud(b: Bomb): { x: number; y: number; reach: number } {
    const t = Math.max(0, this.time - b.at);
    return { x: b.x + this.wind.x * t, y: b.y + this.wind.y * t, reach: t >= LINGER ? 0 : this.radius * (1 - Math.exp((-t / SPILL) * 2.4)) };
  }
  /** Out of its mind. Asked before there is any gas, too, while the map is still being laid out. */
  mad(b: Bot): boolean { return (this.dose?.get(b) ?? 0) >= MADDENS; }
  override stunned(who: Bot | Diver): boolean { return 'kind' in who ? this.mad(who) : (this.dose?.get(who) ?? 0) > CHOKES * 0.4; }
  /** They hold the ground around the light. */
  protected override heads(b: Bot): { x: number; y: number } { return b; }
  override shotAt(b: Bot): { x: number; y: number } | null | undefined { return this.mad(b) ? this.foe(b) : undefined; }
  private foe(b: Bot): Bot | null { const q = nearest(this.bots.filter((o) => o !== b && o.diedAt === null), b); return q && Math.hypot(q.x - b.x, q.y - b.y) < REACH ? q : null; }

  /** The squad stays well back, even when nobody has told them why. */
  protected override shy(p: { x: number; y: number }): number { return Math.max(0, this.radius + 10 - Math.hypot(p.x - this.mark.x, p.y - this.mark.y)) * 6; }

  protected override strike(dt: number): void {
    super.strike(dt);
    this.dangers = [];
    if (!this.landed) return;
    const clouds = this.bombs.slice(0, this.landed).map((b) => this.cloud(b)).filter((c) => c.reach > 0);
    const breathes = (p: { x: number; y: number }) => clouds.some((c) => Math.hypot(p.x - c.x, p.y - c.y) < c.reach);
    for (const b of this.bots) {
      if (b.diedAt !== null) continue;
      if (breathes(b)) {
        const was = this.dose.get(b) ?? 0;
        this.dose.set(b, was + dt);
        if (was < MADDENS && was + dt >= MADDENS) { this.roam.set(b, this.rng.next() * 6.28); this.events.push('gone-mad'); }
        if (!BOTS[b.kind].tough && was > KILLS) { this.kill(b); continue; }
      }
      if (!this.mad(b)) continue;
      // It staggers about, and shoots whoever is closest.
      const { speed, tough, worth } = BOTS[b.kind], foe = this.foe(b), way = this.roam.get(b)! + (this.rng.next() - 0.5) * 5 * dt;
      this.roam.set(b, way);
      b.face += wrap((foe ? Math.atan2(foe.x - b.x, b.y - foe.y) : way) - b.face) * Math.min(1, dt * (tough ? 1.5 : 4));
      if (!speed) continue;
      const step = speed * 0.45 * dt;
      Object.assign(b, this.inside(b.x + Math.sin(way) * step, b.y - Math.cos(way) * step, 1));
      b.walked += step;
      if (!foe) continue;
      foe.hurt += dt / (BOTS[foe.kind].tough ? SHRUGS.tough : BOTS[foe.kind].worth > 1 ? SHRUGS.big : SHRUGS.small) * (worth > 1 ? 1.2 : 0.8);
      if (foe.hurt >= 1) { this.friendly++; this.kill(foe); }
    }
    for (const d of this.divers) {
      if (!breathes(d)) continue;
      const long = (this.dose.get(d) ?? 0) + dt;
      this.dose.set(d, long);
      if (long > CHOKES && !this.choked.has(d)) { this.choked.add(d); this.events.push('diver-gassed'); }
    }
  }

  protected override land(_b: Bomb): void { this.events.push('gas-hit'); }

  override get result(): RunResult {
    const base = super.result, burned = [...this.choked].map((d) => d.name), worth = (l: Bot[]) => l.reduce((n, b) => n + BOTS[b.kind].worth, 0), all = worth(this.bots);
    const mad = this.bots.filter((b) => this.mad(b)), gas = { gassed: mad.length, friendly: this.friendly };
    if (!this.release) return { ...base, burned, score: 0, eagle: { off: null }, gas };
    const got = Math.min(1, worth(mad) / all / FULL), dead = Math.min(1, worth(this.bots.filter((b) => b.diedAt !== null)) / all / 0.65);
    return { ...base, burned, score: Math.max(0, got * 0.65 + dead * 0.35 - burned.length * 0.2), eagle: { off: this.miss }, gas };
  }
}
