import { AMMO, REARM, SHARED, UNTIMED, type AmmoId, type DifficultyId } from './config';
import { Rng } from './rng';

export type RearmEvent = 'bay-door' | 'eagle-in' | 'ammo-up' | 'ammo-down' | 'ammo-in' | 'ammo-no' | 'last-seconds' | 'eagle-full' | 'eagle-off';

/** Meters. The deck is at y 0, you look along -z, and the Eagle hangs from the crane over the far end of the deck, its nose away from you. */
export interface Spot3 { x: number; y: number; z: number }
export interface Ray { from: Spot3; way: Spot3 }
/** One thing to hang under a wing. It lies along its own axis, turned by `yaw` and tipped by `pitch`. */
export interface Ammo extends Spot3 {
  id: number;
  kind: AmmoId;
  yaw: number;
  pitch: number;
  /** Which way up it lies, in radians. */
  roll: number;
  /** Later ones lie on top of earlier ones. */
  layer: number;
  /** Where it comes to rest. */
  rest: { y: number; pitch: number };
  speed: number;
  /** 0 lying on the deck, 1 turned the way it hangs under a wing. */
  up: number;
  pylon: Pylon | null;
  inAt: number;
}
/** A place for one load. `x` is across, as you see it, and `y` is along the plane, toward its nose. */
export interface Pylon { x: number; y: number; ammo: Ammo | null }
export interface Want { kind: AmmoId; loads: number; in: number }
export interface RearmResult { order: Want[]; loaded: number; total: number; wrong: number; /** Null if it had to leave without some. */ seconds: number | null; score: number }

export const COMES = 3.7; // seconds until the Eagle hangs in its clamps. The first two you need to turn around to her
const CLAMPS = 0.7, LEAVES = 3.9; // from the last load to the engines, and on to the end
/** How it hangs: `at` meters along the plane is `y` above the deck, straight over z 0, with its nose `dip` radians down. */
export const HOVER = { y: 7.2, at: 4.2, dip: 0.36 };
const DIP = { c: Math.cos(HOVER.dip), s: Math.sin(HOVER.dip) };
/** From a place on the plane (across, along it toward the nose, out of its belly) to one in the bay, and back. */
export const fromPlane = (p: Spot3): Spot3 => ({ x: p.x, y: HOVER.y - DIP.s * (p.y - HOVER.at) - DIP.c * p.z, z: -DIP.c * (p.y - HOVER.at) + DIP.s * p.z });
export const toPlane = (p: Spot3): Spot3 => ({ x: p.x, y: HOVER.at - DIP.s * (p.y - HOVER.y) - DIP.c * p.z, z: -DIP.c * (p.y - HOVER.y) + DIP.s * p.z });
const CATCH = 0.5, REACH = 0.95; // meters from a free spot: goes on by itself, and still counts when you let go
const ALONG = 0.5; // it is long, and you see it from low down, so close is close enough front to back
const FALL = 16;
export const DECK = { back: -0.6, front: 5.9 };
/** Half the width of the deck you can see at `z`. */
export const deckHalf = (z: number): number => Math.min(3.9, 4.35 - 0.4 * z);
/** Where the loads hang on each side, for that many on a side. */
const SIDES: Record<number, number[]> = { 1: [2.7], 2: [2.05, 3.3], 3: [1.85, 2.72, 3.6], 4: [1.72, 2.42, 3.12, 3.82] };
const HEAPS = [{ x: -2, z: 1 }, { x: 1.95, z: 1.2 }, { x: -1.25, z: 4 }, { x: 1.2, z: 4.6 }];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Its middle line, along the deck: forward is the way its nose points. */
const along = (a: Ammo) => ({ x: Math.cos(a.yaw), z: -Math.sin(a.yaw) });
/** Half the straight part, between the rounded ends. */
const half = (a: Ammo) => AMMO[a.kind].long / 2 - AMMO[a.kind].round * 0.6;

/**
 * Reloading an Eagle: the crane carries it in, and it asks for one, two
 * or three kinds of ammunition. All eight kinds lie in heaps on the deck. Find
 * the right ones and hang them under the wings before it has to leave again.
 * Same seed and same input, same run.
 */
export class RearmRun {
  readonly kind = 'rearm';
  readonly seconds: number;
  readonly pictures: boolean;
  readonly order: Want[];
  readonly ammo: Ammo[] = [];
  readonly pylons: Pylon[];
  held: Ammo | null = null;
  /** Where the hand wants the held one. */
  hand: Spot3 = { x: 0, y: 0, z: 0 };
  time = 0;
  wrong = 0;
  /** The last load that was turned down, and by which spot. */
  refused: { pylon: Pylon; at: number } | null = null;
  /** When the last load went on, or the time was up. */
  doneAt = Infinity;
  private layers = 0;
  private events: RearmEvent[] = [];

  /** `spent` is what this Eagle has used up in the shift, the latest last. She asks for that first, as much of it as fits. */
  constructor(readonly level: DifficultyId, readonly seed: number, readonly wide = false, readonly spent: readonly AmmoId[] = []) {
    const rules = REARM[level], rng = new Rng(seed);
    this.seconds = rules.seconds;
    this.pictures = rules.pictures;
    this.order = this.choose(rng);
    const total = this.order.reduce((n, w) => n + w.loads, 0), side = SIDES[Math.floor(total / 2)];
    this.pylons = side.flatMap((x) => [-x, x]).map((x) => ({ x, y: 4.22 - 0.05 * (Math.abs(x) - 1.7), ammo: null }));
    if (total % 2) this.pylons.push({ x: 0, y: 5.55, ammo: null }); // the odd one goes under the belly
    this.scatter(rng, rules.lying, rules.spare);
  }

  private choose(rng: Rng): Want[] {
    const { kinds, loads, extra } = REARM[this.level], all = Object.keys(AMMO) as AmmoId[], many = kinds[0] + rng.int(kinds[1] - kinds[0] + 1), used = this.spent.slice(-kinds[1]);
    for (let tries = 1; ; tries++) {
      if (tries % 400 === 0) used.shift(); // more than her wings hold today: the oldest has to wait
      const picked = [...used, ...rng.shuffle(all.filter((kind) => !used.includes(kind)))].slice(0, Math.max(used.length, tries < 200 ? many : kinds[0] + (tries % (kinds[1] - kinds[0] + 1)))), order = picked.map((kind) => ({ kind, loads: AMMO[kind].loads + extra, in: 0 }));
      const total = order.reduce((n, w) => n + w.loads, 0);
      if (total >= loads[0] && total <= loads[1]) return order;
    }
  }

  private scatter(rng: Rng, lying: number, spare: number): void {
    const kinds: AmmoId[] = this.order.flatMap((w) => Array<AmmoId>(w.loads + spare).fill(w.kind));
    const others = rng.shuffle((Object.keys(AMMO) as AmmoId[]).filter((k) => !this.order.some((w) => w.kind === k)));
    for (let i = 0; kinds.length < lying; i++) { // the big ones would hide everything, so only two of those
      const kind = others[i % others.length];
      if (kind !== 'heavy' || kinds.filter((k) => k === 'heavy').length < 2) kinds.push(kind);
    }
    rng.shuffle(kinds).forEach((kind, i) => {
      const heap = HEAPS[i % HEAPS.length];
      let best: Ammo | null = null;
      for (let tries = 0; tries < 3; tries++) { // a heap, not a tower: it rolls to the lowest of a few places
        const a = rng.next() * Math.PI * 2, far = 1.3 * Math.sqrt(rng.next());
        const one: Ammo = {
          id: i, kind, x: heap.x + Math.cos(a) * far, y: 0, z: heap.z + Math.sin(a) * far * 1.1, yaw: (rng.next() - 0.5) * 2 + rng.int(2) * Math.PI, pitch: 0, roll: (rng.next() - 0.5) * 0.9,
          layer: i, rest: { y: 0, pitch: 0 }, speed: 0, up: 0, pylon: null, inAt: 0,
        };
        this.keepIn(one);
        one.rest = this.restOf(one, this.ammo);
        if (!best || one.rest.y < best.rest.y) best = one;
      }
      this.ammo.push({ ...best!, y: best!.rest.y, pitch: best!.rest.pitch });
    });
    this.layers = kinds.length;
  }

  /** Keeps all of it on the part of the deck you can see. */
  private keepIn(a: Ammo): void {
    const way = along(a), h = AMMO[a.kind].long / 2;
    a.z = clamp(a.z, DECK.back + Math.abs(way.z) * h, DECK.front - Math.abs(way.z) * h);
    const room = deckHalf(a.z) - Math.abs(way.x) * h;
    a.x = clamp(a.x, -room, room);
  }

  /** Works out how everything on the deck lies, from the bottom up. */
  private settle(): void {
    const lying = this.ammo.filter((a) => !a.pylon && a !== this.held).sort((a, b) => a.layer - b.layer);
    lying.forEach((a, i) => { a.rest = this.restOf(a, lying.slice(0, i)); });
  }

  /** How one lies on the others: on whatever is highest on both sides of its middle. */
  private restOf(a: Ammo, below: Ammo[]): Ammo['rest'] {
    const r = AMMO[a.kind].round, h = half(a), way = along(a), STEPS = 8, props: { s: number; y: number }[] = [];
    for (let k = 0; k <= STEPS; k++) {
      const s = -h + (2 * h * k) / STEPS, x = a.x + way.x * s, z = a.z + way.z * s;
      let y = r;
      for (const b of below) {
        const q = along(b), hb = half(b), t = clamp((x - b.x) * q.x + (z - b.z) * q.z, -hb, hb), reach = r + AMMO[b.kind].round;
        const gap = Math.hypot(x - b.x - q.x * t, z - b.z - q.z * t);
        if (gap < reach) y = Math.max(y, b.rest.y + Math.tan(b.rest.pitch) * t + Math.sqrt(reach ** 2 - gap ** 2));
      }
      props.push({ s, y });
    }
    // The line that lies on top of all of them and is lowest in the middle.
    let best = { y: Infinity, slope: 0 };
    for (const p of props) for (const q of props) {
      if (p.s > 0 || q.s < 0 || p.s === q.s) continue;
      const slope = (q.y - p.y) / (q.s - p.s), y = p.y - slope * p.s;
      if (y < best.y && props.every((o) => o.y <= y + slope * o.s + 1e-6)) best = { y, slope };
    }
    // Steeper than this it would slide off, so it lies a little higher and flatter.
    const slope = clamp(best.slope, -0.5, 0.5);
    if (slope !== best.slope) best = { slope, y: Math.max(...props.map((o) => o.y - slope * o.s)) };
    return { y: best.y, pitch: Math.atan(best.slope) };
  }

  get open(): boolean { return this.time >= COMES && this.doneAt === Infinity; }
  get ended(): boolean { return this.time >= this.doneAt + CLAMPS + 1.65; } // once it is out of the picture
  get over(): boolean { return this.time >= this.doneAt + CLAMPS + LEAVES; }
  get secondsLeft(): number { return clamp(COMES + this.seconds - Math.min(this.time, this.doneAt), 0, this.seconds); }
  /** Seconds since the engines lit. Below zero: not yet. */
  get leaving(): number { return this.time - this.doneAt - CLAMPS; }

  /** Whether the Eagle still wants one of these. */
  wants(kind: AmmoId): boolean { return this.order.some((w) => w.kind === kind && w.in < w.loads); }
  /** The free spot that the held one is close to. */
  get near(): Pylon | null {
    if (!this.held || toPlane(this.hand).z > 1.6) return null; // still far below the wings
    const best = this.pylons.filter((q) => !q.ammo).sort((a, b) => this.offBy(a) - this.offBy(b))[0];
    return best && this.offBy(best) < REACH ? best : null;
  }

  private offBy(q: Pylon): number { const at = toPlane(this.hand); return Math.hypot(q.x - at.x, (q.y - at.y) * ALONG); }

  get result(): RearmResult {
    const total = this.pylons.length, loaded = this.pylons.filter((p) => p.ammo).length, spare = this.seconds < Infinity ? Math.min(1, this.secondsLeft / this.seconds / 0.45) : UNTIMED;
    const score = clamp((loaded / total) * (0.5 + 0.5 * spare) - 0.06 * this.wrong, 0, 1);
    return { order: this.order, loaded, total, wrong: this.wrong, seconds: loaded === total ? this.doneAt - COMES : null, score };
  }

  /** Picks up what the finger points at: the first thing in its way, or else the closest one. */
  grab(ray: Ray, slack = 0.3): Ammo | null {
    if (!this.open || this.held) return null;
    let best: Ammo | null = null, least = Infinity;
    for (const a of this.ammo) {
      if (a.pylon) continue;
      const { off, far } = this.miss(ray, a), out = Math.max(0, off - AMMO[a.kind].round), score = out ? 100 + out : far;
      if (out < slack && score < least) { best = a; least = score; }
    }
    if (!best) return null;
    this.held = best;
    this.hand = { x: best.x, y: best.y, z: best.z };
    best.speed = 0;
    this.settle(); // what lay on it comes down
    this.events.push('ammo-up');
    return best;
  }

  /** How far a line of sight passes from the middle line of one, and how far away that is. */
  private miss({ from, way }: Ray, a: Ammo): { off: number; far: number } {
    const flat = along(a), c = Math.cos(a.pitch), u = { x: flat.x * c, y: Math.sin(a.pitch), z: flat.z * c }, w = { x: from.x - a.x, y: from.y - a.y, z: from.z - a.z };
    const dot = (p: Spot3, q: Spot3) => p.x * q.x + p.y * q.y + p.z * q.z, b = dot(way, u), d = dot(way, w), e = dot(u, w);
    const s = clamp((e - b * d) / Math.max(1e-6, 1 - b * b), -half(a), half(a)), far = b * s - d;
    return { off: Math.hypot(w.x + way.x * far - u.x * s, w.y + way.y * far - u.y * s, w.z + way.z * far - u.z * s), far };
  }

  moveTo(p: Spot3): void { this.hand = p; }

  release(): void {
    const a = this.held;
    if (!a) return;
    const spot = this.near;
    if (spot && this.wants(a.kind)) return this.hang(a, spot);
    this.held = null;
    if (spot) { this.wrong++; this.refused = { pylon: spot, at: this.time }; this.events.push('ammo-no'); }
    this.letFall(a);
  }

  private hang(a: Ammo, pylon: Pylon): void {
    this.held = null;
    a.pylon = pylon; a.inAt = this.time;
    pylon.ammo = a;
    this.order.find((w) => w.kind === a.kind)!.in++;
    this.events.push('ammo-in');
    if (this.pylons.every((p) => p.ammo)) { this.doneAt = this.time; this.events.push('eagle-full'); }
  }

  /** It drops to the deck from where it is, on top of whatever is there. */
  private letFall(a: Ammo): void {
    a.layer = this.layers++;
    a.speed = 0;
    this.keepIn(a);
    this.settle();
  }

  /** One fixed tick. Returns what happened in it. */
  step(): RearmEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const passed = (t: number) => was < t && this.time >= t;
    if (passed(0.6)) this.events.push('bay-door'); // you are turning around, and it opens
    if (passed(COMES - 0.12)) this.events.push('eagle-in');
    if (this.held) this.carry(this.held, dt);
    for (const a of this.ammo) if (a !== this.held && !a.pylon) this.drop(a, dt);
    if (this.doneAt === Infinity) {
      if (passed(COMES + this.seconds - 3)) this.events.push('last-seconds');
      if (this.time >= COMES + this.seconds) {
        this.doneAt = this.time;
        const a = this.held;
        if (a) { this.held = null; this.letFall(a); }
      }
    }
    if (passed(this.doneAt + CLAMPS)) this.events.push('eagle-off');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private carry(a: Ammo, dt: number): void {
    const k = Math.min(1, dt * 26), spot = this.near, right = !!spot && this.wants(a.kind);
    if (spot && right && this.offBy(spot) < CATCH) return this.hang(a, spot);
    a.x += (this.hand.x - a.x) * k; a.y += (this.hand.y - a.y) * k; a.z += (this.hand.z - a.z) * k;
    a.pitch += (0 - a.pitch) * k;
    a.up += (clamp((this.hand.y - 1.8) / 2.4, 0, 1) - a.up) * Math.min(1, dt * 14);
  }

  private drop(a: Ammo, dt: number): void {
    a.up = Math.max(0, a.up - dt * 5);
    a.pitch += (a.rest.pitch - a.pitch) * Math.min(1, dt * 12);
    if (a.y <= a.rest.y + 1e-4 && !a.speed) { a.y += (a.rest.y - a.y) * Math.min(1, dt * 14); return; }
    a.speed += FALL * dt;
    a.y -= a.speed * dt;
    if (a.y > a.rest.y) return;
    a.y = a.rest.y;
    if (a.speed > 2) this.events.push('ammo-down');
    a.speed = a.speed > 2 ? -a.speed * 0.22 : 0; // one small bounce
  }
}
