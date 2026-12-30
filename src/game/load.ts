import { CARGO, LAUNCHERS, LOAD, SHARED, UNTIMED, type CargoId, type DifficultyId } from './config';
import { REACH, quarter, type PartKind, type Point } from './parts';
import { Rng } from './rng';

export type LoadEvent = 'part-up' | 'part-turn' | 'part-in' | 'part-no' | 'last-seconds' | 'hatch' | 'pod-away';

/** Somewhere a part can lie. `turn` is in quarters, counterclockwise. */
export interface Spot extends Point { turn: number }
export interface Slot extends Spot { kind: PartKind; part: Part | null }
export interface Part extends Spot {
  kind: PartKind;
  /** How far it has really turned, in radians. It takes a moment to follow `turn`. */
  angle: number;
  /** Where it lies on the tray. */
  home: Point;
  /** Left hanging over the pod, not lying on the tray. */
  out: boolean;
  /** When it went in. */
  inAt: number | null;
}
/** How it went for a bomb that does not like to be bumped. */
export interface HaulTale { end: 'sent' | 'sky' | 'boom'; /** Seconds left when it went: on its own screen if it was armed, and otherwise until the pod had to leave. */ left: number; bumps: number; armed: boolean; /** It went off while the computer had a question. */ asked: boolean; /** Whether time was what it counted. */ timed: boolean }
export interface LoadResult { haul?: HaulTale; cargo: CargoId; diver: string; missing: PartKind[]; total: number; /** Null if the hatch had to close by itself. */ seconds: number | null; /** It ran out of time with everything in, so it left by itself. */ late?: boolean; /** 0 to 1. */ score: number }

/** What a pod is worth, 0 to 1: mostly what is in it, and the rest for getting it all in with time to spare. `best` is the share of the time a quick hand needs. */
export function packed(inside: number, total: number, seconds: number | null, limit: number, best: number): number {
  const spare = seconds === null ? 0 : limit === Infinity ? UNTIMED : Math.max(0, Math.min(1, (1 - seconds / limit) / (1 - best)));
  return (inside / total) * 0.7 + spare * 0.3;
}

/** The inside of the pod, and the tray beside it. The pod stands up on a tall screen and lies down on a wide one. */
export const BAY = { x: 1.42, y: 2.5 };
export const BOARD = {
  tall: { pod: { x: 0, y: 1, turn: 0 }, tray: { x: 0, y: -3.2, w: 4.9, h: 2.8 }, fit: { x: [-2.5, 2.5], y: [-4.7, 3.55] } },
  wide: { pod: { x: -2.75, y: 0, turn: 1 }, tray: { x: 2.65, y: 0, w: 4.9, h: 2.9 }, fit: { x: [-5.4, 5.2], y: [-1.75, 1.75] } },
};

const OPENS = 1.1; // the camera has arrived and the hatch is open
const CLOSES = 0.42, DROPS = 0.5, LEAVES = 1.25; // seconds from the last part to the hatch shutting, the pod tipping, and the end
const PUSH = 6; // units a second, by keyboard
const same = (a: number, b: number) => (((a - b) % 4) + 4) % 4 === 0;

/**
 * Loading a pod: parts wait on a tray, and each one has a cut-out of its own
 * shape in the pod. Turn it, drag it there, and it locks in. When the time is
 * up the hatch shuts on whatever is in. Same seed and same input, same run.
 */
export class LoadRun {
  readonly kind = 'load';
  readonly parts: Part[] = [];
  readonly slots: Slot[] = [];
  readonly board;
  readonly seconds: number;
  /** What the bomb in it says: the seconds on its screen, and whether they count. */
  bomb: { count: number; armed: boolean; calmed: boolean; /** Seconds since its last beep. */ beeped: number } | null = null;
  held: Part | null = null;
  /** Where the hand wants the held part. */
  hand: Point = { x: 0, y: 0 };
  /** Keyboard, -1 to 1 each way. Moves the next part that is not in yet. */
  push = { x: 0, y: 0 };
  time = 0;
  /** When the hatch starts to shut. */
  shutAt = Infinity;
  private snap: number;
  private events: LoadEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false, readonly cargo: CargoId = 'machinegun') {
    const rules = LOAD[level], rng = new Rng(seed);
    this.seconds = (cargo === 'eat' ? LAUNCHERS : LOAD)[level].seconds;
    this.snap = rules.snap;
    this.board = wide ? BOARD.wide : BOARD.tall;
    const flip = rng.int(2) * 2; // half the pods are packed the other way around
    this[cargo](rng, flip, rng.shuffle(CARGO[cargo][level]), rules.taps);
  }

  // Each pod is laid out standing up, with the first part at the top or the left.

  private machinegun(rng: Rng, flip: number, small: PartKind[], taps: number): void {
    const { tray } = this.board, [foot, ...top] = small;
    this.cut(flip, 'gun', -0.78, 0.03, 1);
    const footTurn = rng.int(4);
    this.cut(flip, foot, footTurn % 2 ? 0.76 : 0.62, footTurn % 2 ? -1.7 : -1.86, footTurn);
    top.forEach((kind, i) => this.cut(flip, kind, 0.52, 0.42 + i * 1.33, rng.int(2) * 2));

    const way = (this.wide ? this.slots[0].turn + 2 : rng.int(2) * 2) % 4;
    this.lay('gun', tray.x, tray.y + (way ? 0.5 : 0.82), way); // the grip stays inside the tray's edge
    rng.shuffle(small).forEach((kind, i) => this.lay(kind, tray.x + (i - 1) * 1.52, tray.y - 0.68, this.wanted(kind) - 1 - rng.int(taps)));
  }

  private eat(rng: Rng, flip: number): void {
    const { tray } = this.board, side = rng.int(2) * 2 - 1, way = rng.int(2) * 2, other = this.wide ? way : rng.int(2) * 2;
    this.cut(flip, 'tube', -0.71, 0, 1 + way); this.cut(flip, 'tube', 0.71, 0, 1 + other); // side by side, or head to tail
    // Both are too long to do anything but lie flat on the tray.
    this.slots.forEach(({ turn }, i) => this.lay('tube', tray.x + (i ? 0.45 : -0.45) * side, tray.y + (i ? -0.7 : 0.6), turn % 2 ? rng.int(2) * 2 : turn + 2));
  }

  private supplypack(rng: Rng, flip: number, small: PartKind[], taps: number): void {
    const { tray } = this.board, rest = small.filter((k) => k !== 'stim'), side = rng.int(2) * 2 - 1;
    this.cut(flip, 'pack', 0, 1.22, rng.int(4));
    rest.forEach((kind, i) => this.cut(flip, kind, (i - (rest.length - 1) / 2) * 1.36, small.length > rest.length ? -0.86 : -1.25, kind === 'grenade' ? rng.int(2) * 2 : rng.int(4))); // a grenade on its side would touch the box
    if (small.length > rest.length) this.cut(flip, 'stim', 0, -2.12, rng.int(2) * 2);
    this.lay('pack', tray.x - 1.2 * side, tray.y, this.wanted('pack') - 1 - rng.int(taps));
    if (small.length > rest.length) { // it only fits with the thin ones lying straight
      const straight = (kind: PartKind) => { const t = rng.int(2) * 2; return same(t, this.wanted(kind)) ? t + 2 : t; };
      const [box, can] = rng.int(2) ? [0.66, 1.8] : [1.68, 0.5];
      this.lay('crate', tray.x + box * side, tray.y + 0.66, this.wanted('crate') - 1 - rng.int(taps));
      this.lay('grenade', tray.x + can * side, tray.y + 0.66, straight('grenade'));
      this.lay('stim', tray.x + 1.2 * side, tray.y - 0.7, straight('stim'));
      return;
    }
    rng.shuffle(small).forEach((kind, i) => this.lay(kind, tray.x + 1.2 * side, tray.y + (small.length > 1 ? 0.66 - i * 1.32 : 0), this.wanted(kind) - 1 - rng.int(taps)));
  }

  private portablehellbomb(): void {
    const { tray } = this.board;
    this.cut(0, 'bomb', 0, 0, 0); // with its screen the right way up
    this.lay('bomb', tray.x, tray.y, 3);
  }

  /** Cuts a part's shape into the panel. */
  private cut(flip: number, kind: PartKind, x: number, y: number, turn: number): void {
    const { pod } = this.board, p = quarter(quarter({ x, y }, flip), pod.turn);
    this.slots.push({ kind, x: pod.x + p.x, y: pod.y + p.y, turn: (turn + flip + pod.turn) % 4, part: null });
  }
  /** Which way around a kind of part has to go. Turns go one way only, so this also says how many taps it will take. */
  private wanted(kind: PartKind): number { return this.slots.find((s) => s.kind === kind)!.turn; }

  private lay(kind: PartKind, x: number, y: number, turn: number): void {
    const t = ((turn % 4) + 4) % 4;
    this.parts.push({ kind, x, y, turn: t, angle: (t * Math.PI) / 2, home: { x, y }, out: false, inAt: null });
  }

  get open(): boolean { return this.time >= OPENS && this.time < this.shutAt; }
  get ended(): boolean { return this.time >= this.shutAt + CLOSES; }
  get over(): boolean { return this.time >= this.shutAt + CLOSES + DROPS + LEAVES; }
  get secondsLeft(): number { return Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.shutAt))); }
  /** 0 closed, 1 open. */
  get hatch(): number { return this.time < this.shutAt ? Math.max(0, Math.min(1, (this.time - 0.45) / 0.6)) : Math.max(0, 1 - (this.time - this.shutAt) / CLOSES); }
  /** Seconds since the pod started to tip out of its cradle. Below zero: not yet. */
  get leaving(): number { return this.time - this.shutAt - CLOSES - DROPS * 0.5; }

  get result(): LoadResult {
    const missing = this.slots.filter((s) => !s.part).map((s) => s.kind);
    const total = this.slots.length, seconds = missing.length ? null : this.shutAt - OPENS;
    return { cargo: this.cargo, diver: this.diver, missing, total, seconds, score: packed(total - missing.length, total, seconds, this.seconds, 0.35) };
  }

  /** Somebody else has already put these in. The rest never got here. */
  pack(kinds: PartKind[]): void {
    this.time = OPENS;
    for (const kind of kinds) {
      const p = this.parts.find((q) => q.kind === kind && q.inAt === null)!, s = this.slots.find((q) => q.kind === kind && !q.part)!;
      Object.assign(p, { x: s.x, y: s.y, turn: s.turn, angle: (s.turn * Math.PI) / 2, inAt: this.time - 1 });
      s.part = p;
    }
    this.parts.splice(0, this.parts.length, ...this.parts.filter((p) => p.inAt !== null));
  }
  /** Shuts the hatch now. */
  close(): void { this.shutAt = this.time; }

  /** The empty cut-out this part would go into, if it is near one. */
  near(p: Part, reach = this.snap * 1.7): Slot | null {
    const at = (s: Slot) => Math.hypot(s.x - p.x, s.y - p.y);
    return this.slots.filter((s) => s.kind === p.kind && !s.part && at(s) < reach).sort((a, b) => at(a) - at(b))[0] ?? null;
  }
  fits(p: Part): boolean { const s = this.near(p); return !!s && same(s.turn, p.turn); }

  /** The loose part under this spot. Fingers are wide, so close is enough. */
  at(x: number, y: number): Part | null {
    const off = (p: Part) => {
      const q = quarter({ x: x - p.x, y: y - p.y }, -p.turn), r = REACH[p.kind];
      return Math.hypot(Math.max(0, Math.abs(q.x) - r.x), Math.max(0, Math.abs(q.y) - r.y)) + 0.1 * Math.hypot(q.x / r.x, q.y / r.y);
    };
    const best = this.parts.filter((p) => p.inAt === null).sort((a, b) => off(a) - off(b))[0];
    return best && off(best) <= 0.6 ? best : null;
  }

  /** Picks up whatever is under this spot. */
  grab(x: number, y: number): Part | null {
    const best = this.open && !this.held ? this.at(x, y) : null;
    if (!best) return null;
    this.held = best;
    this.hand = { x: best.x, y: best.y };
    this.events.push('part-up');
    return best;
  }

  moveTo(x: number, y: number): void {
    const { fit } = this.board;
    this.hand = { x: Math.max(fit.x[0], Math.min(fit.x[1], x)), y: Math.max(fit.y[0], Math.min(fit.y[1], y)) };
  }

  /** Let go. Over the pod it hangs where it is; anywhere else it goes back to the tray. */
  release(quietly = false): void {
    const p = this.held;
    if (!p) return;
    this.held = null;
    p.out = this.overPod(this.hand);
    if (p.out && !quietly && !this.fits(p)) this.events.push('part-no');
  }

  /** A quarter turn, counterclockwise. */
  turn(p: Part | null = this.held ?? this.next): void {
    if (!p || p.inAt !== null || !this.open) return;
    p.turn++;
    this.events.push('part-turn');
  }

  /** The part the keyboard moves. */
  get next(): Part | null { return this.parts.find((p) => p.inAt === null && p.out) ?? this.parts.find((p) => p.inAt === null) ?? null; }

  private overPod(q: Point): boolean {
    const { pod } = this.board, p = quarter({ x: q.x - pod.x, y: q.y - pod.y }, -pod.turn);
    return Math.abs(p.x) < BAY.x + 0.3 && Math.abs(p.y) < BAY.y + 0.3;
  }

  /** One fixed tick. Returns what happened in it. */
  step(): LoadEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const passed = (t: number) => was < t && this.time >= t;
    if (this.push.x || this.push.y) this.nudge(dt);
    for (const p of this.parts) { p.angle += ((p.turn * Math.PI) / 2 - p.angle) * Math.min(1, dt * 20); if (p.inAt === null) this.carry(p, dt); }
    if (passed(OPENS + this.seconds - 3) && this.shutAt === Infinity) this.events.push('last-seconds');
    if (this.shutAt === Infinity && (this.parts.every((p) => p.inAt !== null) || this.time >= OPENS + this.seconds)) {
      this.shutAt = this.time;
      if (this.held) { this.held.out = false; this.held = null; }
      for (const p of this.parts) if (p.inAt === null) p.out = false;
    }
    if (passed(this.shutAt + CLOSES)) this.events.push('hatch');
    if (passed(this.shutAt + CLOSES + DROPS)) this.events.push('pod-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private nudge(dt: number): void {
    const p = this.held ?? this.next;
    if (!p || !this.open) return;
    if (!this.held && !p.out) { p.out = true; this.events.push('part-up'); }
    const from = this.held ? this.hand : p;
    this.moveTo(from.x + this.push.x * PUSH * dt, from.y + this.push.y * PUSH * dt);
    if (!this.held) { p.x = this.hand.x; p.y = this.hand.y; }
  }

  private carry(p: Part, dt: number): void {
    const slow = (rate: number) => Math.min(1, dt * rate);
    const held = this.held === p, slot = this.near(p), right = !!slot && same(slot.turn, p.turn);
    let to: Point = held ? this.hand : p.out ? p : p.home;
    if (slot && right && this.open && (held || p.out)) {
      const far = Math.hypot(to.x - slot.x, to.y - slot.y), pull = Math.max(0, 1 - far / (this.snap * 1.7)); // the pod's magnets take over
      const k = held ? Math.min(1, pull * 1.6) : far < this.snap ? 1 : 0;
      to = { x: to.x + (slot.x - to.x) * k, y: to.y + (slot.y - to.y) * k };
    }
    p.x += (to.x - p.x) * slow(held ? 30 : 16);
    p.y += (to.y - p.y) * slow(held ? 30 : 16);
    if (!slot || !right || !this.open || !(held || p.out)) return;
    if (Math.abs((p.turn * Math.PI) / 2 - p.angle) > 0.2 || Math.hypot(p.x - slot.x, p.y - slot.y) > this.snap * 0.3) return;
    Object.assign(p, { x: slot.x, y: slot.y, inAt: this.time });
    slot.part = p;
    if (held) this.held = null;
    this.events.push('part-in');
  }
}
