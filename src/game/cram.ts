import { CRAM, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type CramEvent = 'grenade-in' | 'grenade-spill' | 'grenade-helmet' | 'pin-gone' | 'live-out' | 'live-binned' | 'missile-early' | 'floor-bang' | 'cone-on' | 'cone-clean' | 'crew-slips' | 'floor-swept' | 'rack-down' | 'rack-up' | 'cram-last' | 'cram-late' | 'missiles-away' | 'cram-told';

/** In meters: x to the right, y up, z toward you. Everything that falls from the crate does so at z = 0. */
export interface Ball {
  id: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** `air` is on its way down, `in` a missile, `loose` anywhere else, `flung` on its way to the bin. */
  at: 'air' | 'in' | 'loose' | 'flung';
  /** Which missile it is in, or -1. */
  tube: number;
  /** When it goes off, for one that has lost its pin. */
  live: number | null;
  /** When it was tapped. */
  flungAt: number;
  from: { x: number; y: number; z: number } | null;
}
export interface Tube {
  /** Where it stands. */
  x: number;
  /** Somebody has to hold it, because its clamp is broken. */
  held: boolean;
  /** How far it leans, in radians, to the right. */
  lean: number;
  /** When its cone started to come down. */
  capAt: number;
  /** What was in it then, and nothing spilled since the one before. */
  packed: number; clean: boolean;
  /** When it left without anybody asking. The next one stands there a moment later. */
  lostAt: number;
}
export interface CramResult { diver: string; /** Missiles with everything in them. */ full: number; missiles: number; packed: number; total: number; spilled: number; binned: number; early: number; score: number }

export const BALL = 0.05;
/** How many go into one missile (as in Helldivers 2), how many missiles stand in the rack, and how often it comes up. */
export const LOAD_OF = 25, ACROSS = 3, RACKS = 2;
export const MISSILES = ACROSS * RACKS;
/** The inside of a missile: half of its width, its bottom and its rim. It leans around `foot`. */
export const TUBE = { half: 0.225, wall: 0.03, low: 0.72, rim: 1.4, foot: 0.35 };
export const PLACES = [-0.74, 0, 0.74];
/** Where grenades leave the crate, and how far to the side it goes. */
export const SPOUT = 2.42, REACH = 0.98;
export const BIN = { x: 0.34, y: 0.46, z: 0.66 };
export const FLOOR = { x: 1.12, back: 0.32, front: 0.95 };
export const OPENS = 1.8;
export const CONE = 0.3, SWAP = 1.9, AGAIN = 1.5; // seconds until a cone is on, until the next three are up, and until there is another one after an accident
export const FLIGHT = 0.62, SLIPS = 2.4, SWEEPS = 1.3; // a throw into the bin, somebody on the floor, and the bar that clears it
const G = 9.8, PARTS = 2, TRIES = 4;
const NEAR = 0.3; // how far off a tap still finds a live one
/** So many on the floor, and somebody steps on one. */
export const FULL_FLOOR = 12;
const STUNS = 1;
const WAITS = 0.55, LEAVES = 1.15, TOLD = 2.1, OVER = 4.6; // seconds after the last cone
const CLUMSY = 24, QUICK = 0.62;

/**
 * An airburst rocket is a missile full of grenades, and somebody has to put them in. Hold to tip the crate over the
 * missile you mean, and let go in time: what is in the air by then still comes down. Same seed and same input, same run.
 */
export class CramRun {
  readonly kind = 'cram';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: 'pour' | 'swap' | 'done' = 'pour';
  /** The crate: where it is, how fast it goes, where the finger wants it, whether one is down, and how far it is tipped, 0 to 1. */
  x = 0; vx = 0; target = 0; pressed = false; tip = 0;
  balls: Ball[] = [];
  tubes: Tube[] = [];
  /** Which three these are, and since when they stand there. */
  rack = 0; rackAt = 0;
  spilled = 0; binned = 0; early = 0; packed = 0; full = 0;
  /** When somebody slipped, the bar started across, something went off, and what it was. */
  slipAt = -9; sweepAt = -9; bang = { at: -9, x: 0, y: 0, z: 0, by: 'bin' as 'bin' | 'floor' | 'missile' };
  /** The last one that hit a helmet, and which missile that one holds. */
  helmet = { at: -9, tube: 0 };
  /** Arrow keys that are held. */
  push = 0;
  doneAt = Infinity;
  private flow = 0; private pouredFor = 0; private poured = 0; private nextId = 0;
  private duds: number[];
  private messy = false;
  private lateAt = Infinity;
  private seen = new Set<number>();
  private events: CramEvent[] = [];
  private rng: Rng; private sway: number[];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = CRAM[level], rng = this.rng = new Rng(seed);
    this.seconds = rules.seconds;
    this.sway = Array.from({ length: 6 }, () => rng.next() * Math.PI * 2);
    // The first one comes soon enough to learn about it, and the rest are spread out.
    this.duds = Array.from({ length: rules.live }, (_, i) => Math.round(MISSILES * LOAD_OF * (0.1 + (0.8 * (i + 0.6 * rng.next())) / rules.live)));
    this.stand();
  }

  private stand(): void {
    // One of the clamps is broken, and in the other rack two are.
    const odd = this.rng.int(ACROSS);
    this.tubes = PLACES.map((x, i) => ({ x, held: this.rack ? i !== odd : i === odd, lean: 0, capAt: Infinity, packed: 0, clean: false, lostAt: -9 }));
    this.rackAt = this.time;
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.doneAt))) : Infinity; }
  get late(): boolean { return this.lateAt < Infinity; }
  get stunned(): boolean { return this.bang.by !== 'bin' && this.time < this.bang.at + STUNS; }
  get open(): boolean { return this.phase === 'pour' && this.time >= OPENS && !this.late; }
  get total(): number { return MISSILES * LOAD_OF; }
  /** Something is coming out of the crate. */
  get pouring(): boolean { return this.tip > 0.6 && this.open; }
  get slipping(): boolean { return this.time < this.slipAt + SLIPS; }
  get called(): number { return this.time - this.doneAt; }
  get leaving(): number { return this.time - this.doneAt - LEAVES; }
  get ended(): boolean { return this.time >= this.doneAt + TOLD; }
  get over(): boolean { return this.time >= this.doneAt + OVER; }
  get liveOnes(): Ball[] { return this.balls.filter((b) => b.live !== null && b.at !== 'flung'); }
  get onFloor(): number { return this.balls.filter((b) => b.at === 'loose' && b.y < 0.3).length; }

  get result(): CramResult {
    const { diver, full, packed, total, spilled, binned, early } = this, share = packed / total, used = Math.min(this.time, this.doneAt) - OPENS;
    const spare = !this.timed ? UNTIMED : full === MISSILES ? Math.max(0, Math.min(1, (1 - used / this.seconds) / (1 - QUICK))) : 0;
    return { diver, full, missiles: MISSILES, packed, total, spilled, binned, early, score: share * (0.4 + 0.3 * Math.max(0, 1 - spilled / CLUMSY) + 0.1 * Math.max(0, 1 - early / 2)) + 0.2 * spare };
  }

  /** How many are in there. */
  inside(i: number): number { return this.tubes[i].capAt < Infinity ? this.tubes[i].packed : Math.min(LOAD_OF, this.balls.reduce((n, b) => n + +(b.at === 'in' && b.tube === i && this.local(i, b.x, b.y).y < TUBE.rim), 0)); }
  /** Whether it is there and still open. */
  ready(i: number): boolean { const q = this.tubes[i]; return q.capAt === Infinity && this.time > q.lostAt + AGAIN; }
  /** Where the middle of its opening is. */
  mouth(i: number): { x: number; y: number } { const q = this.tubes[i], h = TUBE.rim - TUBE.foot; return { x: q.x + Math.sin(q.lean) * h, y: TUBE.foot + Math.cos(q.lean) * h }; }
  /** A place in the room, for somebody who leans along with a missile. */
  local(i: number, x: number, y: number): { x: number; y: number } { const q = this.tubes[i], c = Math.cos(q.lean), s = Math.sin(q.lean), dx = x - q.x, dy = y - TUBE.foot; return { x: dx * c - dy * s, y: TUBE.foot + dx * s + dy * c }; }
  private world(i: number, x: number, y: number): { x: number; y: number } { const q = this.tubes[i], c = Math.cos(q.lean), s = Math.sin(q.lean), dy = y - TUBE.foot; return { x: q.x + x * c + dy * s, y: TUBE.foot - x * s + dy * c }; }
  /** The missile the crate is over, or -1. */
  get under(): number { return this.tubes.findIndex((_, i) => this.ready(i) && Math.abs(this.mouth(i).x - this.x) < TUBE.half); }

  /** Bring the crate here. Close to an opening it finds the rest of the way by itself. */
  aim(x: number): void { this.target = Math.max(-REACH, Math.min(REACH, x)); }
  hold(on: boolean): void { this.pressed = on; }

  /** Throws the live one that is closest to this spot into the bin. Says whether there was one. */
  tap(x: number, y: number, near = NEAR): boolean {
    const off = (b: Ball) => Math.hypot(b.x - x, b.y - y), b = this.liveOnes.filter((q) => off(q) < near).sort((p, q) => off(p) - off(q))[0];
    if (!b || this.phase === 'done') return false;
    this.fling(b);
    return true;
  }
  private fling(b: Ball): void { Object.assign(b, { at: 'flung', tube: -1, flungAt: this.time, from: { x: b.x, y: b.y, z: b.z } }); this.events.push('live-out'); }

  /** One fixed tick. Returns what happened in it. */
  step(): CramEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (this.push) this.aim(this.target + this.push * dt * 1.7);
    this.leanAll();
    this.moveCrate(dt);
    if (this.pouring && !this.stunned) this.pour(dt);
    for (let k = 0; k < PARTS; k++) this.settle(dt / PARTS);
    this.watchLive();
    this.watchFloor(passed);
    this.closeUp(passed);
    if (this.timed && passed(OPENS + this.seconds - 5) && this.doneAt === Infinity) this.events.push('cram-last');
    if (this.timed && passed(OPENS + this.seconds) && this.doneAt === Infinity) { this.lateAt = t; this.pressed = false; this.events.push('cram-late'); }
    if (passed(this.doneAt + LEAVES)) this.events.push('missiles-away');
    if (passed(this.doneAt + TOLD)) this.events.push('cram-told');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  /** Whoever holds a missile does what they can. It gets harder with more in it. */
  private leanAll(): void {
    const { time: t, rules, sway } = this;
    this.tubes.forEach((q, i) => {
      if (!q.held || q.capAt < Infinity) { q.lean *= 0.9; return; }
      const a = sway[i], b = sway[i + 3], full = this.inside(i) / LOAD_OF, up = Math.min(1, Math.max(0, (t - this.rackAt - 0.8) / 1.5));
      const want = up * rules.sway * (this.rack ? 1.25 : 1) * (0.65 + 0.35 * full) * (Math.sin(t * 1.15 + a) + 0.4 * Math.sin(t * 2.05 + b));
      q.lean += (want - q.lean) * 0.2;
    });
  }

  private moveCrate(dt: number): void {
    const { rules } = this, held = this.pressed && this.open && !this.stunned;
    let to = this.target;
    const near = this.tubes.map((_, i) => i).filter((i) => this.ready(i)).map((i) => this.mouth(i).x).sort((a, b) => Math.abs(a - to) - Math.abs(b - to))[0];
    if (near !== undefined && Math.abs(near - to) < 0.3) to += (near - to) * rules.help;
    if (this.stunned) to = this.x;
    const want = Math.max(-3.6, Math.min(3.6, (to - this.x) * 13));
    this.vx += (want - this.vx) * Math.min(1, dt * 20); this.x = Math.max(-REACH, Math.min(REACH, this.x + this.vx * dt));
    // It only tips once it is about there, or it would pour all over the way.
    const tips = held && (Math.abs(to - this.x) < 0.13 || (this.tip > 0.6 && Math.abs(to - this.x) < 0.3));
    this.tip = Math.max(0, Math.min(1, this.tip + (tips ? dt / 0.13 : -dt / 0.09)));
    this.pouredFor = this.tip > 0.6 ? this.pouredFor + dt : 0;
  }

  private pour(dt: number): void {
    const [slow, fast] = this.rules.flow, r = this.rng;
    this.flow += dt * (slow + (fast - slow) * Math.min(1, this.pouredFor / 1.4));
    while (this.flow >= 1) {
      this.flow--;
      const live = this.poured >= (this.duds[0] ?? Infinity) && !this.liveOnes.length;
      if (live) { this.duds.shift(); this.events.push('pin-gone'); }
      this.poured++;
      this.balls.push({ id: this.nextId++, x: this.x + (r.next() - 0.5) * 0.09, y: SPOUT + r.next() * 0.04, z: 0, vx: this.vx * 0.3 + (r.next() - 0.5) * 0.22, vy: -1.5 - r.next() * 0.3, vz: 0, at: 'air', tube: -1, live: live ? this.time + this.rules.fuse : null, flungAt: Infinity, from: null });
    }
  }

  /** Everything that falls, rolls or lies. */
  private settle(dt: number): void {
    const flat = this.balls.filter((b) => b.at === 'air' || (b.at === 'in' && !(this.tubes[b.tube].capAt < Infinity && this.time > this.tubes[b.tube].capAt + CONE))), old = flat.map((b) => ({ x: b.x, y: b.y, vy: b.vy, hit: 0 }));
    for (const b of flat) { b.vy -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
    for (let k = 0; k < TRIES; k++) {
      for (let i = 0; i < flat.length; i++) for (let j = i + 1; j < flat.length; j++) {
        const a = flat[i], b = flat[j], dx = b.x - a.x, dy = b.y - a.y;
        if (Math.abs(dx) >= 2 * BALL || Math.abs(dy) >= 2 * BALL) continue;
        const d = Math.hypot(dx, dy) || 1e-6; if (d >= 2 * BALL) continue;
        const m = (2 * BALL - d) / 2 / d; a.x -= dx * m; a.y -= dy * m; b.x += dx * m; b.y += dy * m; old[i].hit++; old[j].hit++;
      }
      flat.forEach((b, i) => { if (b.at !== 'loose' && this.walls(b)) old[i].hit++; });
    }
    flat.forEach((b, i) => {
      if (b.at === 'loose') return; // it has just been knocked away
      const o = old[i], vx = (b.x - o.x) / dt, vy = (b.y - o.y) / dt, most = 4.5, slow = o.hit ? 0.965 : 1;
      b.vx = Math.max(-2.2, Math.min(2.2, vx)) * slow; b.vy = Math.max(-9, Math.min(b.at === 'in' ? 0.9 : most, vy)) * slow;
      if (o.hit && o.vy < -1.6 && b.vy > -0.4) b.vy = Math.max(b.vy, -o.vy * 0.2); // they do bounce a little
      if (o.hit && Math.abs(b.vx) + Math.abs(b.vy) < 0.05) { b.x = o.x + (b.x - o.x) * 0.3; b.y = o.y + (b.y - o.y) * 0.3; }
    });
    for (const b of this.balls) if (b.at === 'loose') this.roll(b, dt); else if (b.at === 'flung') this.fly(b);
  }

  /** The missiles, for something that falls. Returns whether it touched one. */
  private walls(b: Ball): boolean {
    let hit = false;
    for (let i = 0; i < ACROSS; i++) {
      const q = this.tubes[i], mine = b.at === 'in' && b.tube === i;
      if (b.at === 'in' && !mine) continue;
      if (!mine && Math.abs(b.x - this.mouth(i).x) > TUBE.half + 0.15) continue;
      const l = this.local(i, b.x, b.y), { half, wall, low, rim } = TUBE, out = half + wall;
      if (this.time < q.lostAt + AGAIN) continue; // nothing there
      const capped = this.time > q.capAt + CONE * 0.6;
      if (capped && !mine) { // off the cone
        if (l.y < rim + 0.42 * (1 - Math.abs(l.x) / out) + BALL && Math.abs(l.x) < out + BALL) { this.spill(b, (Math.sign(l.x) || 1) * (0.7 + this.rng.next() * 0.8), 0.9); return true; }
        continue;
      }
      if (l.y >= rim) {
        for (const s of [-1, 1]) { // over the edge of it
          const dx = l.x - s * (half + wall / 2), dy = l.y - rim, d = Math.hypot(dx, dy) || 1e-6, r = BALL + wall / 2;
          if (d >= r) continue;
          const n = this.world(i, s * (half + wall / 2) + (dx / d) * r, rim + (dy / d) * r); hit = true;
          if (!mine && Math.sign(dx) === s && b.vy < -1.5) { // it does not go in any more
            const face = q.held && this.rng.next() < 0.5; if (face) { this.helmet = { at: this.time, tube: i }; this.events.push('grenade-helmet'); }
            b.x = n.x; b.y = n.y; this.spill(b, s * (0.5 + this.rng.next()), face ? 2.4 : 1.3); return true;
          }
          b.x = n.x; b.y = n.y;
        }
        if (mine && Math.abs(l.x) > out) { this.spill(b, Math.sign(l.x) * 0.6, 0.4); return true; }
        continue;
      }
      if (mine || Math.abs(l.x) < half) {
        if (!mine) { b.at = 'in'; b.tube = i; if (!this.seen.has(b.id)) { this.seen.add(b.id); this.events.push('grenade-in'); } }
        const x = Math.max(BALL - half, Math.min(half - BALL, l.x)), y = Math.max(low + BALL, l.y);
        if (x !== l.x || y !== l.y) { const n = this.world(i, x, y); b.x = n.x; b.y = n.y; hit = true; }
      } else if (Math.abs(l.x) < out + BALL) { this.spill(b, Math.sign(l.x) * (0.3 + 0.5 * this.rng.next()), 0); return true; }
    }
    if (b.at === 'air' && b.y < TUBE.rim - 0.06) this.spill(b, b.vx, b.vy); // right between two of them
    return hit;
  }

  private spill(b: Ball, vx: number, vy: number): void {
    Object.assign(b, { at: 'loose', tube: -1, vx, vy, vz: 1.1 + this.rng.next() * 1.1 });
    if (b.live !== null) return;
    this.spilled++; this.messy = true; this.events.push('grenade-spill');
  }

  private roll(b: Ball, dt: number): void {
    b.vy -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    if (b.y < BALL) { b.y = BALL; b.vy = b.vy < -0.7 ? -b.vy * 0.34 : 0; const k = Math.exp(-dt * 1.9); b.vx *= k; b.vz *= k; }
    if (Math.abs(b.x) > FLOOR.x) { b.x = Math.sign(b.x) * FLOOR.x; b.vx *= -0.4; }
    if (b.y < 1 && b.z < FLOOR.back) b.vz = Math.max(b.vz, 0.5);
    if (b.z > FLOOR.front) { b.z = FLOOR.front; b.vz *= -0.4; }
    if (Math.abs(b.x - BIN.x) < 0.24 && Math.abs(b.z - BIN.z) < 0.24 && b.y < BIN.y) { const s = Math.sign(b.x - BIN.x) || 1; b.x = BIN.x + s * 0.24; b.vx = s * Math.max(0.3, Math.abs(b.vx) * 0.5); }
    if (b.y < 0.2) for (const o of this.balls) if (o !== b && o.at === 'loose' && o.y < 0.2) { const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz); if (d < 2 * BALL && d > 1e-5) { const m = (2 * BALL - d) / 2 / d; b.x += dx * m; b.z += dz * m; o.x -= dx * m; o.z -= dz * m; } }
  }

  private fly(b: Ball): void {
    const k = Math.min(1, (this.time - b.flungAt) / FLIGHT), f = b.from!;
    b.x = f.x + (BIN.x - f.x) * k; b.z = f.z + (BIN.z - f.z) * k; b.y = f.y + (BIN.y - f.y) * k + 4 * 0.62 * k * (1 - k);
  }

  private watchLive(): void {
    const { time: t } = this;
    for (const b of this.balls.filter((q) => q.at === 'flung' && t >= q.flungAt + FLIGHT)) { this.drop(b); this.binned++; this.bang = { at: t, x: BIN.x, y: BIN.y, z: BIN.z, by: 'bin' }; this.events.push('live-binned'); }
    for (const b of this.liveOnes.filter((q) => t >= q.live!)) {
      this.drop(b);
      this.bang = { at: t, x: b.x, y: b.y, z: b.z, by: b.at === 'in' ? 'missile' : 'floor' };
      if (b.at !== 'in') { this.messy = true; this.events.push('floor-bang'); for (const q of this.balls) if (q.at === 'loose') { const dx = q.x - b.x, dz = q.z - b.z, d = Math.hypot(dx, dz) + 0.2; q.vx += dx / d / d; q.vz += dz / d / d; q.vy += 1.5 / d; } continue; }
      const { tube } = b; this.tubes[tube].lostAt = t; this.early++; this.messy = true; this.events.push('missile-early');
      this.balls = this.balls.filter((q) => q.tube !== tube);
    }
  }
  private drop(b: Ball): void { this.balls.splice(this.balls.indexOf(b), 1); }

  private watchFloor(passed: (at: number) => boolean): void {
    const { time: t } = this;
    if (this.onFloor >= FULL_FLOOR && t > this.sweepAt + SWEEPS + 0.6 && this.phase === 'pour' && !this.late) {
      const i = this.tubes.findIndex((q, k) => q.held && this.ready(k)), legs = i >= 0;
      if (legs) { // and what they were holding goes along
        this.slipAt = t; this.slipped = i; this.events.push('crew-slips');
        for (const b of this.balls) if (b.at === 'in' && b.tube === i) this.spill(b, (this.rng.next() - 0.5) * 1.6, 1 + this.rng.next());
      }
      this.sweepAt = t + (legs ? 1 : 0.2);
    }
    if (passed(this.sweepAt)) this.events.push('floor-swept');
    const k = (t - this.sweepAt) / SWEEPS;
    if (k <= 0 || k > 1.05) return;
    const bar = this.bar; for (const b of this.balls) if (b.at === 'loose' && b.y < 0.4 && b.x < bar + BALL) { b.x = bar + BALL; b.vx = 2.2; }
    if (k > 0.95) this.balls = this.balls.filter((b) => !(b.at === 'loose' && b.y < 0.4 && b.live === null));
  }
  /** Who slipped, by the missile they held. */
  slipped = -1;
  /** Where the bar that clears the floor is. */
  get bar(): number { const k = (this.time - this.sweepAt) / SWEEPS; return -FLOOR.x - 0.3 + Math.max(0, Math.min(1, k)) * (2 * FLOOR.x + 0.5); }

  /** Cones, and what comes after the last one. */
  private closeUp(passed: (at: number) => boolean): void {
    const { time: t } = this;
    if (this.phase === 'done') return;
    const last = t > this.lateAt + 0.8;
    if (last) for (const b of this.liveOnes) this.fling(b);
    this.tubes.forEach((q, i) => {
      if (q.capAt === Infinity) {
        if (this.phase !== 'pour' || !(this.ready(i) || last) || (!last && this.inside(i) < LOAD_OF) || this.balls.some((b) => b.live !== null && b.tube === i)) return;
        q.packed = this.inside(i); q.capAt = t; q.clean = q.packed === LOAD_OF && !this.messy; this.messy = false;
        this.packed += q.packed; if (q.packed === LOAD_OF) this.full++;
        return;
      }
      if (!passed(q.capAt + CONE)) return;
      this.events.push('cone-on'); if (q.clean) this.events.push('cone-clean');
      for (const b of this.balls) if (b.at === 'in' && b.tube === i && this.local(i, b.x, b.y).y > TUBE.rim) this.spill(b, (b.x - q.x) * 5, 1.4);
    });
    if (this.phase === 'pour' && this.tubes.every((q) => t > q.capAt + CONE + 0.02) && !this.balls.some((b) => b.at === 'flung')) {
      if (this.rack === RACKS - 1 || last) { this.phase = 'done'; this.doneAt = t; return; }
      this.phase = 'swap'; this.swapAt = t;
    }
    if (this.phase !== 'swap') return;
    if (passed(this.swapAt + WAITS)) this.events.push('rack-down');
    if (t >= this.swapAt + WAITS + 0.65 && this.rack === 0) { this.balls = this.balls.filter((b) => b.at !== 'in'); this.rack++; this.stand(); this.events.push('rack-up'); }
    if (t >= this.swapAt + SWAP) this.phase = 'pour';
  }
  private swapAt = Infinity;
  /** How far down the rack is, 0 to 1, while it is on its way. */
  get sunk(): number {
    const { time: t, swapAt } = this, ease = (k: number) => { const v = Math.max(0, Math.min(1, k)); return v * v * (3 - 2 * v); };
    if (this.phase !== 'swap') return t < OPENS ? 1 - ease((t - 0.5) / 0.9) : 0;
    return this.rack ? 1 - ease((t - this.rackAt) / 0.65) : ease((t - swapAt - WAITS) / 0.6);
  }
}
