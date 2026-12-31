import { SEEK, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';
import type { BotKind, VehicleKind } from './skirmish';
import { onGround } from './squad';

export type SeekerKind = 'spear' | 'wasp';
export type SeekEvent = 'group-in' | 'group-done' | 'tag-on' | 'tag-friend' | 'tag-off' | 'tag-lost' | 'tag-spy' | 'tag-suit' | 'tag-mech' | 'lock-on' | 'lock-friend' | 'swarm-out' | 'spear-fires' | 'sim-hit' | 'friend-hit' | 'seek-last' | 'seek-late' | 'exam-on' | 'exam-tag' | 'exam-ask' | 'seek-told' | 'seeker-away';

/** Somebody in a group. In meters, seen from the launcher: x to the right, z toward you, so what is in front of you has a negative one. */
export interface Target {
  id: number;
  kind: BotKind | VehicleKind | 'diver';
  friend: boolean;
  /** Which of the four divers it is, or -1. */
  who: number;
  /** A bot that says it is not one, or a friend dressed up as a bot. */
  fake: boolean;
  /** A bot in a costume of cardboard: a small one plays a diver, a hulk plays our mech. */
  suit: boolean;
  /** Where in the group it walks. */
  dx: number; dz: number; phase: number;
  x: number; z: number;
  /** Which way it goes, 0 is away from you, and how far it has walked. */
  face: number; walked: number;
  /** When a triangle was put on it, and how far the lock is, 0 to 1. */
  taggedAt: number | null; lock: number;
  /** When it left the circle with a triangle on it. */
  lostAt: number | null;
  lockedAt: number | null;
  /** The launcher does not know what this is. */
  asked: boolean;
  /** When a practice missile gets there. */
  hitAt: number;
}
export interface Group {
  id: number; exam: boolean; bornAt: number; firedAt: number; doneAt: number;
  /** Where its middle is on average, how far it walks to each side, and how fast. */
  az: number; far: number; roam: number; pace: number; phase: number;
  x: number; z: number;
  targets: Target[];
}
export interface Shot { id: number; target: Target; group: Group; from: number; lands: number; seed: number }
export interface SeekResult { seeker: SeekerKind; diver: string; /** Bots it was shown, out of how many. */ taught: number; total: number; /** Whoever it takes for a bot now. */ friends: string[]; kinds: number; known: number; score: number }

type Cast = readonly [kind: Target['kind'], fake?: true | 'suit'];
/** Who walks in each group, the ones to shoot at first. */
const LESSONS: Record<SeekerKind, readonly (readonly Cast[])[]> = {
  wasp: [
    [['devastator'], ['devastator'], ['diver']],
    [['berserker'], ['devastator'], ['berserker'], ['diver']],
    [['strider'], ['berserker'], ['devastator'], ['diver'], ['diver']],
    [['devastator', 'suit'], ['berserker'], ['strider'], ['diver', true]],
    [['strider'], ['devastator'], ['berserker', 'suit'], ['devastator', true], ['diver', true], ['diver']],
  ],
  spear: [
    [['hulk'], ['diver']],
    [['tank'], ['mech']],
    [['hulk'], ['hulk'], ['frv'], ['diver']],
    [['hulk', 'suit'], ['tank'], ['mech']],
    [['factory'], ['hulk', true], ['mech', true]],
  ],
};
const EXAM: Record<SeekerKind, readonly Cast[]> = { wasp: [['devastator'], ['berserker'], ['strider'], ['diver'], ['diver']], spear: [['hulk'], ['tank'], ['mech'], ['diver']] };

/** How tall and how wide they are, in meters, for a tap. */
export const SIZE: Record<string, readonly [tall: number, wide: number]> = { diver: [2, 1], berserker: [2.8, 1.8], devastator: [3.1, 2.5], strider: [4.1, 2.2], hulk: [4.6, 3.8], tank: [3.6, 6], factory: [11, 10], mech: [4.6, 4.2], frv: [2.7, 3.6] };
/** How high you stand, how wide the circle is in radians, how far off the groups are, and how far apart they walk. */
export const SIGHT: Record<SeekerKind, { eye: number; ring: number; far: readonly [number, number]; apart: readonly [number, number]; fly: number }> = {
  wasp: { eye: 7.4, ring: 0.15, far: [23.5, 27], apart: [3, 5], fly: 1.05 },
  spear: { eye: 10.5, ring: 0.165, far: [39, 44], apart: [5.8, 7.5], fly: 1.45 },
};
/** How many missiles a W.A.S.P. holds. */
export const SWARM = 7;
export const OPENS = 1.6;
/** How far the circle goes to each side, and up and down, in radians. */
export const REACH = 0.62, LOW = -0.42, HIGH = -0.06;
const STAYS = 1.7, LATER = 0.45; // how long whoever is left stands around, and when the next group shows up
const LOOKS = 1.1, EACH = 0.34; // of the exam: until it has found them, and how long it thinks about each
const TOLD = 1.1, OVER = 3.9; // seconds after the last shot of the exam
const FRIENDLY = 2.4; // it takes so much longer to lock onto a friend, which is the time to take it back
const PUSHES = 2.4; // how much faster the view turns once the circle is pushed against its edge
const QUICK = 0.55; // of the time is what a good hand needs

/** How high the ground is out there. */
export const landAt = (x: number, z: number): number => 0.42 * Math.sin(x * 0.1 + 1.2) * Math.sin(z * 0.09) + 0.1 * Math.sin(x * 0.43 + z * 0.29) + Math.max(0, -z - 76) * 0.04;
/** Where something is, seen from the launcher: to the side, and up, in radians. */
export const bearing = (x: number, y: number, z: number): { az: number; el: number } => ({ az: Math.atan2(x, -z), el: Math.atan2(y, Math.hypot(x, z)) });

/**
 * A missile that finds its own way only knows what somebody has taught it. In a simulator, groups of bots walk around with
 * friends among them. Move the circle over a group, tap what it should lock onto, and keep it inside until the triangle turns
 * green. The practice missiles do the rest, also to a friend who has one. In the end it looks for targets by itself.
 */
export class SeekRun {
  time = 0;
  readonly rules: (typeof SEEK)['wasp']['recruit'];
  readonly seconds: number;
  readonly squad: string[];
  readonly groups: Group[] = [];
  readonly shots: Shot[] = [];
  /** The middle of the circle, and which way you look. */
  ring = { az: -0.02, el: -0.3 };
  look = 0;
  /** Half of what fits on the screen from side to side, in radians. The view says so. */
  half = 0.21;
  /** The arrow keys. */
  push = { x: 0, y: 0 };
  lessons = 0;
  lateAt = Infinity; examAt = Infinity; doneAt = Infinity;
  /** The last friend somebody put a triangle on, and when. */
  oops: { who: string; diver: boolean; fake: boolean; at: number } | null = null;
  private goal: { az: number; el: number } | null = null;
  private rng: Rng;
  private events: SeekEvent[] = [];
  private ids = 0;
  private side: number;
  private seen = new Set<string>();
  private friends: string[] = [];
  private taught = 0;

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly seeker: SeekerKind) {
    this.rules = SEEK[seeker][level]; this.seconds = this.rules.seconds;
    this.rng = new Rng(seed); this.squad = onGround(diver);
    this.side = this.rng.int(2) ? 1 : -1;
    this.enter(LESSONS[seeker][0], OPENS - 0.7);
  }

  get sight() { return SIGHT[this.seeker]; }
  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.examAt))) : Infinity; }
  get exam(): boolean { return this.time >= this.examAt; }
  /** Somebody can still teach it something. */
  get open(): boolean { return this.time >= OPENS && !this.exam && this.lateAt === Infinity; }
  get late(): boolean { return this.lateAt < Infinity; }
  get ended(): boolean { return this.time >= this.doneAt + TOLD; }
  get over(): boolean { return this.time >= this.doneAt + OVER; }
  get total(): number { return LESSONS[this.seeker].reduce((n, g) => n + g.filter(([k]) => !isFriend(k)).length, 0); }
  /** Bots it has been shown so far. */
  get learned(): number { return this.taught; }
  /** Whoever it takes for a bot. */
  get confused(): readonly string[] { return this.friends; }
  /** The group that somebody has to look at now. */
  get here(): Group | null { return this.groups.find((g) => g.firedAt === Infinity && this.time >= g.bornAt) ?? null; }

  get result(): SeekResult {
    const { taught, total, friends, seen, seeker, diver } = this, share = taught / total, kinds = new Set(LESSONS[seeker].flat().map(([k]) => k).filter((k) => !isFriend(k))).size;
    const used = Math.min(this.examAt, OPENS + this.seconds) - OPENS, spare = !this.timed ? UNTIMED : taught < total ? 0 : Math.max(0, Math.min(1, (1 - used / this.seconds) / (1 - QUICK)));
    return { seeker, diver, taught, total, friends: [...friends], kinds, known: seen.size, score: share * (0.5 + 0.3 * Math.max(0, 1 - friends.length / 3)) + 0.2 * spare };
  }

  /** The middle of somebody, seen from the launcher. */
  spot(q: Target): { az: number; el: number } { return bearing(q.x, landAt(q.x, q.z) + Math.min(3.6, SIZE[q.kind][0] * 0.5) - this.sight.eye, q.z); }
  /** How far from the middle of the circle, where 1 is its edge. */
  private off(q: Target): number { const s = this.spot(q); return Math.hypot((s.az - this.ring.az) * Math.cos(s.el), s.el - this.ring.el) / this.sight.ring; }
  inside(q: Target): boolean { return this.off(q) < 1.04; }

  /** A finger drags the circle along, by so many radians. At the side of the screen it takes the view with it. */
  drag(az: number, el: number): void {
    if (this.exam) return;
    this.goal = null;
    this.move(az, el, PUSHES);
  }
  private move(az: number, el: number, faster: number): void {
    const { ring } = this, edge = this.half * 0.42;
    let s = ring.az - this.look + az;
    const beyond = Math.abs(s) - edge;
    if (beyond > 0) { s = Math.sign(s) * edge; this.look = clamp(this.look + Math.sign(s) * beyond * faster, -REACH, REACH); }
    ring.az = clamp(this.look + s, -REACH, REACH); ring.el = clamp(ring.el + el, LOW, HIGH);
  }
  /** The circle goes there by itself. */
  send(az: number, el: number): void { if (!this.exam) this.goal = { az: clamp(az, -REACH, REACH), el: clamp(el, LOW, HIGH) }; }

  /** Whoever stands there, with a little room for a thumb: `reach` is in radians. */
  at(az: number, el: number, reach: number): Target | null {
    let best: Target | null = null, near = 1;
    for (const g of this.groups) if (g.firedAt === Infinity || this.seeker === 'spear') for (const q of g.targets) {
      if (this.time < g.bornAt || q.hitAt < Infinity) continue;
      const s = this.spot(q), away = Math.hypot(q.x, q.z), [tall, wide] = SIZE[q.kind], x = Math.abs(s.az - az) / (wide / 2 / away + reach), y = Math.abs(s.el - el) / (tall / 2 / away + reach), d = Math.hypot(x, y);
      if (d < near) { near = d; best = q; }
    }
    return best;
  }
  /** Somebody taps. In the circle that puts a triangle on whoever is there, or takes it off a friend. Outside, the circle comes. */
  tap(az: number, el: number, reach: number): Target | null {
    if (!this.open) return null;
    const q = this.at(az, el, reach);
    if (q && this.inside(q)) { this.tag(q); return q; }
    if (!q && Math.hypot((az - this.ring.az) * Math.cos(el), el - this.ring.el) < this.sight.ring) return null; // next to somebody
    const s = q ? this.middle(q) : { az, el };
    this.send(s.az, s.el);
    return null;
  }
  private middle(q: Target): { az: number; el: number } { const g = this.groups.find((o) => o.targets.includes(q))!; return this.around(g); }
  /** The middle of a group, as wide as it stands now. */
  around(g: Group): { az: number; el: number } {
    const all = g.targets.filter((q) => q.hitAt === Infinity).map((q) => this.spot(q)); if (!all.length) return bearing(g.x, 1.4 - this.sight.eye, g.z);
    const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
    return { az: mid(all.map((s) => s.az)), el: mid(all.map((s) => s.el)) };
  }
  private tag(q: Target): void {
    if (q.taggedAt !== null) {
      if (q.friend) { q.taggedAt = q.lockedAt = q.lostAt = null; q.lock = 0; this.events.push('tag-off'); }
      return;
    }
    q.taggedAt = this.time; q.lock = 0; q.lostAt = null;
    if (q.friend) { this.oops = { who: this.nameOf(q), diver: q.who >= 0, fake: q.fake, at: this.time }; this.events.push('tag-friend'); } else this.events.push(q.suit ? (q.kind === 'hulk' ? 'tag-mech' : 'tag-suit') : q.fake ? 'tag-spy' : 'tag-on');
  }
  /** The one in the middle of the circle that has no triangle yet, for the keyboard. */
  get nearest(): Target | null {
    const all = this.groups.filter((g) => g.firedAt === Infinity && this.time >= g.bornAt).flatMap((g) => g.targets).filter((q) => q.taggedAt === null && this.inside(q));
    return all.sort((a, b) => this.off(a) - this.off(b))[0] ?? null;
  }
  tagNearest(): void { if (this.open && this.nearest) this.tag(this.nearest); }
  nameOf(q: Target): string { return q.who >= 0 ? this.squad[q.who] : q.kind === 'frv' ? 'our car' : 'our mech'; }

  private enter(cast: readonly Cast[], at: number, exam = false): void {
    const { rng, sight, rules } = this, id = this.groups.length, n = cast.length, order = rng.shuffle(cast.map((_, i) => i)), [wide, deep] = sight.apart;
    const wander = id === 0 || exam ? 0 : rules.roam * Math.min(1, id / 3), az = exam ? 0.05 * this.side : id === 0 ? 0.1 * this.side : clamp((id % 2 ? -1 : 1) * this.side * (0.2 + 0.16 * rng.next()), -0.42, 0.42);
    let divers = 0; const shown = [0, 1, 2, 3].sort((a, b) => +this.friends.includes(this.squad[b]) - +this.friends.includes(this.squad[a])); // in the exam whoever got mixed up is there
    const deepAt = ([kind]: Cast) => (SIZE[kind][0] > 9 ? 0 : kind === 'diver' ? 2 : 1), side = rng.int(2) ? 1 : -1;
    const g: Group = { id, exam, bornAt: at, firedAt: Infinity, doneAt: Infinity, az, far: sight.far[0] + (sight.far[1] - sight.far[0]) * (exam ? 0.4 : rng.next()), roam: wander, pace: rules.pace * (0.9 + 0.2 * rng.next()), phase: rng.next() * 6.28, x: 0, z: 0, targets: [] };
    // Two rows, with a gap in front of everybody in the back. The tallest go there, and people never do: nobody would see them.
    const tall = order.map((i) => cast[i]).sort((a, b) => deepAt(a) - deepAt(b)), back = Math.floor(n / 2), front = tall.splice(back); tall.push(...rng.shuffle(front)); const row = (i: number) => (i < back ? i - (back - 1) / 2 : i - back - (n - back - 1) / 2);
    tall.forEach(([kind, fake], i) => {
      const friend = isFriend(kind), who = kind === 'diver' ? (exam ? shown[divers++] : ((id * 2) % 4) + divers++) : -1;
      g.targets.push({ id: this.ids++, kind, friend, who, fake: !!fake, suit: fake === 'suit', dx: (row(i) + (n % 2 ? 0 : i < back ? 0.24 : -0.24) * side) * wide, dz: (i < back ? -0.5 : 0.5) * deep, phase: rng.next() * 6.28, x: 0, z: 0, face: Math.PI + (rng.next() - 0.5) * 1.2, walked: 0, taggedAt: null, lock: 0, lostAt: null, lockedAt: null, asked: false, hitAt: Infinity });
    });
    this.groups.push(g); this.place(g, 0);
    // Everybody has to fit into the circle at once, also when two walk away from each other.
    const room = sight.ring * 0.96 - (rules.mill * 1.35) / g.far;
    for (let i = 0; i < 12; i++) {
      const mid = this.around(g), out = Math.max(...g.targets.map((q) => { const a = this.spot(q); return Math.hypot(a.az - mid.az, a.el - mid.el); })); if (out <= room) break;
      for (const q of g.targets) { q.dx *= 0.95; q.dz *= 0.97; } this.place(g, 0);
    }
  }

  /** Everybody goes on walking. */
  private place(g: Group, dt: number): void {
    const t = Math.max(0, this.time - g.bornAt), a = g.phase + (t * g.pace) / Math.max(1, g.roam), out = Math.cos(a) - Math.cos(g.phase);
    g.x = Math.sin(g.az) * g.far - Math.sign(g.az || 1) * Math.abs(out) * g.roam * 0.5 * (g.id % 2 ? 1 : 0.8); g.z = -Math.cos(g.az) * g.far + Math.sin(a * 1.3) * g.roam * 0.16;
    const mill = this.rules.mill * (g.exam ? 0.5 : 1);
    for (const q of g.targets) {
      if (this.time >= q.hitAt) continue;
      const big = SIZE[q.kind][1] > 3 ? 1.8 : 1, b = q.phase + (t * 0.8) / big, x = g.x + q.dx + mill * Math.sin(b), z = g.z + q.dz + mill * 0.9 * Math.sin(b * 0.83 + q.phase), vx = x - q.x, vz = z - q.z, step = Math.hypot(vx, vz);
      // Whoever plays somebody else wants you to see it, and sidles along facing you.
      const sly = q.fake; if (dt > 0 && (sly || step / dt > 0.25)) { let turn = (sly ? Math.PI + 0.4 * Math.sin(b * 0.7) : Math.atan2(vx, -vz)) - q.face; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); q.face += turn * (1 - Math.exp(-dt * (big > 1 ? 1.6 : 3))); }
      if (dt > 0) q.walked += step;
      q.x = x; q.z = z;
    }
  }

  private fire(g: Group, marked: Target[]): void {
    const { time: t, shots, sight } = this, swarm = this.seeker === 'wasp', n = swarm ? Math.max(SWARM, marked.length) : marked.length;
    for (let i = 0; i < n; i++) shots.push({ id: this.ids++, target: marked[i % marked.length], group: g, from: t + (swarm ? i * 0.045 : 0), lands: t + sight.fly + (swarm ? i * 0.07 : 0), seed: this.rng.next() });
    for (const q of marked) q.hitAt = Math.min(...shots.filter((s) => s.target === q).map((s) => s.lands));
    this.events.push(swarm ? 'swarm-out' : 'spear-fires');
  }
  private close(g: Group): void { g.firedAt = this.time; g.doneAt = Math.max(this.time, ...this.shots.filter((s) => s.group === g).map((s) => s.lands)); }

  step(): SeekEvent[] {
    const dt = 1 / 60, was = this.time, t = (this.time = was + dt), { rules, ring } = this, passed = (at: number) => was < at && t >= at;
    for (const g of this.groups) { if (passed(g.bornAt)) this.events.push(g.exam ? 'exam-on' : 'group-in'); this.place(g, dt); }

    // The circle.
    if (this.push.x || this.push.y) { this.goal = null; if (!this.exam) this.move(this.push.x * dt * 0.42, this.push.y * dt * 0.34, 1); }
    if (this.goal) {
      const k = 1 - Math.exp(-dt * 7), dx = (this.goal.az - ring.az) * k, dy = (this.goal.el - ring.el) * k, most = 1.3 * dt, s = Math.min(1, most / Math.max(1e-9, Math.hypot(dx, dy)));
      ring.az += dx * s; ring.el += dy * s;
      const side = ring.az - this.look, calm = this.half * 0.12; if (Math.abs(side) > calm) this.look += (side - Math.sign(side) * calm) * (1 - Math.exp(-dt * 9));
      if (Math.hypot(this.goal.az - ring.az, this.goal.el - ring.el) < 0.002) this.goal = null;
    }

    for (const g of this.groups) {
      if (t < g.bornAt || g.exam) continue;
      // The big missile looks at one at a time, and in the order it was told. The small ones all look at once.
      const waits = g.targets.filter((q) => q.taggedAt !== null && q.lockedAt === null).sort((a, b) => a.taggedAt! - b.taggedAt!);
      waits.forEach((q, i) => {
        if (this.open && this.inside(q)) {
          q.lostAt = null; if (this.seeker === 'wasp' || i === 0) q.lock = Math.min(1, q.lock + dt / (rules.lock * (q.friend ? FRIENDLY : 1)));
          if (q.lock >= 1) this.locked(g, q);
        } else { q.lostAt ??= t; q.lock = Math.max(0, q.lock - dt * 0.6); if (t - q.lostAt > rules.keeps) { q.taggedAt = q.lostAt = null; q.lock = 0; this.events.push('tag-lost'); } }
      });
      if (g.firedAt === Infinity && this.open && g.targets.every((q) => q.friend || q.lockedAt !== null)) this.finished(g);
    }
    for (const s of this.shots) if (passed(s.lands)) this.events.push(s.target.friend ? 'friend-hit' : 'sim-hit');
    for (const g of this.groups) if (!g.exam && passed(g.doneAt)) this.events.push('group-done');

    if (this.timed && passed(OPENS + this.seconds - 8) && this.examAt === Infinity) this.events.push('seek-last');
    if (this.timed && passed(OPENS + this.seconds) && this.examAt === Infinity) { this.lateAt = t; this.events.push('seek-late'); this.test(t + 0.9); }
    if (this.exam) this.stepExam(passed);
    if (passed(this.doneAt + TOLD)) this.events.push('seek-told');
    if (passed(this.doneAt + TOLD + 1.4)) this.events.push('seeker-away');
    const heard = this.events; this.events = []; // what a tap did since the last one is in there too
    return heard;
  }

  private locked(g: Group, q: Target): void {
    q.lockedAt = this.time;
    if (q.friend) this.events.push('lock-friend'); else { this.events.push('lock-on'); if (this.seeker === 'spear') this.learn(q); }
    if (this.seeker === 'spear') { if (q.friend) this.mixUp(q); this.fire(g, [q]); }
  }
  private learn(q: Target): void { this.taught++; this.seen.add(q.kind); }
  private mixUp(q: Target): void { const who = this.nameOf(q); if (!this.friends.includes(who)) this.friends.push(who); }

  private finished(g: Group): void {
    if (this.seeker === 'wasp') {
      const marked = g.targets.filter((q) => q.lockedAt !== null || (q.friend && q.lock > 0.5));
      for (const q of marked) if (q.friend) this.mixUp(q); else this.learn(q);
      this.fire(g, marked);
    }
    for (const q of g.targets) if (q.hitAt === Infinity) { q.taggedAt = null; q.lock = 0; }
    this.close(g); this.lessons++;
    const next = LESSONS[this.seeker][this.lessons];
    // The same divers walk in every other group, so the one before has to be gone.
    const before = this.groups[g.id - 1], free = before ? before.doneAt + STAYS + 0.1 : 0;
    if (next) this.enter(next, Math.max(this.time + LATER, free)); else this.test(Math.max(g.doneAt + 0.7, free));
  }
  private test(at: number): void {
    for (const g of this.groups) if (g.firedAt === Infinity) { g.firedAt = this.time; g.doneAt = this.time - STAYS + 0.35; for (const q of g.targets) { q.taggedAt = null; q.lock = 0; } }
    this.examAt = at; this.goal = null;
    this.enter(EXAM[this.seeker], at, true);
  }
  /** Nobody helps it now. */
  private stepExam(passed: (at: number) => boolean): void {
    const g = this.groups.at(-1)!, t = this.time - this.examAt, mid = this.around(g), bots = g.targets.filter((q) => !q.friend), knows = (q: Target) => this.seen.has(q.kind);
    if (g.firedAt === Infinity) this.goal = { az: mid.az, el: clamp(mid.el, LOW, HIGH) };
    const list = [...bots, ...g.targets.filter((q) => q.friend && this.friends.includes(this.nameOf(q)))];
    list.forEach((q, i) => {
      if (!passed(this.examAt + LOOKS + i * EACH)) return;
      if (q.friend || knows(q)) { q.taggedAt = q.lockedAt = this.time; q.lock = 1; this.events.push('exam-tag'); } else { q.asked = true; this.events.push('exam-ask'); }
    });
    if (g.firedAt === Infinity && t > LOOKS + list.length * EACH + 0.25) {
      const marked = g.targets.filter((q) => q.lockedAt !== null);
      if (marked.length) this.fire(g, marked);
      this.close(g); this.doneAt = g.doneAt;
    }
  }
  /** Whether a group is still there. */
  there(g: Group): boolean { return this.time >= g.bornAt && this.time < g.doneAt + (g.exam ? 99 : STAYS); }
}
export const isFriend = (kind: Target['kind']): boolean => kind === 'diver' || kind === 'mech' || kind === 'frv';
/** How long whoever is left of a group stands around. */
export const LINGERS = STAYS;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
