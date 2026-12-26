import { PRECISION, type DifficultyId } from './config';
import { BOTS, INTRO, Skirmish, type Bot, type RunResult } from './skirmish';
import { Rng } from './rng';

/** Seconds from Fire to the bang. The sight stays where it was. */
export const FALL = 0.75;
const NOTICED = 0.3; // seconds before anyone looks up
const AHEAD = 6; // stops it knows in advance when there is no end to them
const EAGER = 0.25; // Fire this long before the gun is live still counts

export interface Shot { x: number; y: number; firedAt: number; landsAt: number }
/** A place the sight is on its way to. Passes and feints move along with the target. */
interface Stop { x: number; y: number; follows: boolean }

/** How far from the middle of this one a shell can land and still be a direct hit. */
export const hitReach = (b: Bot): number => BOTS[b.kind].size * b.scale * 0.55 + 1.3;

/**
 * Orbital Precision Strike: one shell. The sight floats around by itself, over
 * the target and past it, and all you do is say when. Heavy bots only die from
 * a direct hit; the blast takes the small ones around it, and any diver.
 */
export class PrecisionRun extends Skirmish {
  readonly kind = 'precision';
  readonly target: Bot;
  readonly radius: number;
  shot: Shot | null = null;
  landed = false;
  /** Meters from the target to where the shell came down. */
  off: number | null = null;
  /** Nobody said when, so the gun did. */
  byItself = false;
  private readonly leg: number;
  private readonly feints: number;
  private readonly stops: Stop[] = [];
  /** How far the plan has got: the way out of the last pass, whether that one pretended, and whether there was a real one yet. */
  private readonly course = { from: 0, feinted: false, real: false };
  private early = false;
  private wasOn = false;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    const rules = PRECISION[level], prey = rules.prey[new Rng(seed ^ 91).int(rules.prey.length)];
    super(level, seed, diver, wide, { seconds: rules.seconds, bots: { ...rules.bots, [prey]: 1 }, groups: 4, after: FALL + 1.1 });
    this.radius = rules.radius;
    this.leg = rules.leg;
    this.target = this.bots.find((b) => b.kind === prey)!;
    this.feints = rules.feints;
    this.course.from = this.rng.next() * 6.283;
    this.plan(this.seconds < Infinity ? Math.ceil((INTRO + this.seconds) / this.leg) + 3 : AHEAD);
    this.float();
  }

  /** Out, across the target, out the other side, and round again, for at least this many stops. Some of the passes only pretend, but never the first, nor two in a row. */
  private plan(legs: number): void {
    const { rng, target, course: c } = this;
    const out = (): Stop => { // somewhere well away from the target, about opposite to where it came from
      let best = { x: 0, y: 0, follows: false }, cost = Infinity, went = c.from;
      const last = this.stops.at(-1);
      for (let i = 0; i < 16; i++) {
        const a = c.from + (i ? (rng.next() - 0.5) * 2.6 : 0), far = 12 + rng.next() * 8;
        const p = this.inside(target.x + Math.sin(a) * far, target.y - Math.cos(a) * far, 2.5), got = Math.hypot(p.x - target.x, p.y - target.y);
        const k = Math.abs(got - 16) + Math.abs(a - c.from) * 2 + (last && !last.follows ? Math.max(0, Math.hypot(p.x - last.x, p.y - last.y) - 15) * 2 : 0); // no dashing across the map
        if (k < cost) { cost = k; best = { ...p, follows: false }; went = a; }
      }
      c.from = went;
      return best;
    };
    while (this.stops.length < legs) {
      this.stops.push(out());
      while (this.stops.length * this.leg < INTRO + 1.3) { c.from += (rng.next() < 0.5 ? -1 : 1) * (0.7 + rng.next() * 0.7); this.stops.push(out()); } // a moment to find it first
      if (c.real && !c.feinted && rng.next() < 0.3) { c.from += (rng.next() < 0.5 ? -1 : 1) * (0.6 + rng.next() * 0.7); this.stops.push(out()); }
      const side = c.from + Math.PI / 2, feint = c.real && !c.feinted && rng.next() < this.feints;
      const by = feint ? (rng.next() < 0.5 ? -1 : 1) * (hitReach(target) + 1.6 + rng.next() * 2) : (rng.next() - 0.5) * 1.4;
      this.stops.push({ x: Math.sin(side) * by, y: -Math.cos(side) * by, follows: true });
      c.feinted = feint;
      if (!feint) c.real = true;
      c.from += Math.PI;
    }
  }

  /** The sight's place right now, on a smooth line through its stops, never quite still or quite on time. */
  private float(): void {
    const { stops, target, time: t } = this, at = Math.max(0, t + 0.24 * Math.sin(t * 0.9 + this.seed)) / this.leg;
    if (this.seconds === Infinity && stops.length < at + AHEAD) this.plan(at + AHEAD); // it floats for as long as you like
    const i = Math.min(stops.length - 3, Math.floor(at)), u = at - i;
    const stop = (k: number) => { const s = stops[Math.max(0, k)]; return s.follows ? { x: target.x + s.x, y: target.y + s.y } : s; };
    const [a, b, c, d] = [stop(i - 1), stop(i), stop(i + 1), stop(i + 2)];
    const curve = (p: number, q: number, r: number, s: number) => q + 0.5 * u * (r - p + u * (2 * p - 5 * q + 4 * r - s + u * (3 * (q - r) + s - p)));
    this.aimAt(curve(a.x, b.x, c.x, d.x) + 0.35 * Math.sin(t * 5.1), curve(a.y, b.y, c.y, d.y) + 0.35 * Math.sin(t * 4.3 + 1));
  }

  /** The sight is on the target. */
  get on(): boolean { return !this.shot && Math.hypot(this.aim.x - this.target.x, this.aim.y - this.target.y) < hitReach(this.target); }

  /** The clock stops when the shell is away. */
  override get secondsLeft(): number { return this.shot ? this.seconds - (this.shot.firedAt - INTRO) : super.secondsLeft; }

  fire(): void {
    if (this.time < INTRO && this.time > INTRO - EAGER) this.early = true;
    if (this.firing && !this.shot) this.send();
  }

  private send(): void {
    this.shot = { ...this.aim, firedAt: this.time, landsAt: this.time + FALL };
    this.offAt = this.time;
    this.events.push('precision-fire');
  }

  protected strike(): void {
    if (this.shot) this.aim = { x: this.shot.x, y: this.shot.y };
    else {
      this.float();
      const { on } = this;
      if (on && !this.wasOn && this.firing) this.events.push('sighted');
      this.wasOn = on;
      if (this.early && this.firing) this.fire();
      if (!this.shot && this.time >= this.offAt) { this.byItself = true; this.send(); }
    }
    const { shot } = this;
    if (shot && !this.landed && this.time >= shot.landsAt) this.land(shot);
    this.dangers = shot && !this.landed && this.time - shot.firedAt > NOTICED ? [{ x: shot.x, y: shot.y, reach: this.radius + 1.5 }] : [];
  }

  private land(s: Shot): void {
    this.landed = true;
    this.off = Math.hypot(this.target.x - s.x, this.target.y - s.y);
    this.events.push('precision-hit');
    for (const b of this.bots) {
      const off = Math.hypot(b.x - s.x, b.y - s.y);
      if (off < (BOTS[b.kind].tough ? hitReach(b) : this.radius + BOTS[b.kind].size * 0.5)) this.kill(b);
    }
    for (const d of this.divers) if (Math.hypot(d.x - s.x, d.y - s.y) < this.radius * 0.9) this.burnDiver(d);
  }

  override get result(): RunResult {
    const base = super.result, { off, target, byItself } = this, name = BOTS[target.kind].name;
    if (off === null) return { ...base, score: 0 };
    const reach = hitReach(target), hit = target.diedAt !== null;
    const aim = hit ? 0.75 + 0.25 * (1 - off / reach) : 0.35 * Math.max(0, 1 - (off - reach) / 9) * (byItself ? 0.5 : 1);
    return { ...base, score: Math.max(0, aim - base.burned.length * 0.2), precision: { target: name, off, hit, byItself } };
  }
}
