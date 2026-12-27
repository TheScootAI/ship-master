import { ROCKETS, type DifficultyId } from './config';
import { EagleRun, type Leg } from './eagle';
import { BOTS, INTRO, type Bot, type BotKind, type Diver, type RunResult, type StrikeKind } from './skirmish';

export const VOLLEYS = 3; // in one salvo, of two rockets each
export const EACH = 2;
const RIPPLE = 0.14; // seconds from one volley to the next
const REACH = 2.75; // seconds ahead of her that the ring runs, so what is in it is not under her nose
export const FLIGHT = 0.7; // seconds a rocket is in the air
const RELOAD = 0.45; // seconds before the next salvo can go
const KIND = 0.13; // a thumb this many seconds late still gets what was in the ring
const SHARDS = 0.7; // how much of a rocket's reach hurts a diver
const LINEUP = 7.1; // seconds out that the run begins
const APART = 62; // meters from one of the marks to the next
const ROOM = 4.8; // seconds past the last one before she turns around
const AFTER = FLIGHT + RIPPLE * VOLLEYS + 2.3;
const PASSED = 5; // meters behind the ring at which a mark is out of it for good
const CLEAR = 2.5; // meters a careful pilot keeps the wrong thing outside the ring

export type JunkKind = 'rock' | 'wreck' | 'mech';
/** What else is large. `size` is on the same scale as the bots'. */
export const JUNK: Record<JunkKind, { name: string; size: number }> = {
  rock: { name: 'Big rock', size: 3.7 },
  wreck: { name: 'Old wreck', size: 4.3 },
  mech: { name: 'Our mech', size: 2.3 },
};

/** Anything the rockets can go for. */
export interface Thing { what: BotKind | JunkKind; name: string; x: number; y: number; size: number; face: number; bot: Bot | null; junk: boolean; /** When a salvo was sent at it. */ claimedAt: number | null; /** When it had taken all of that. */ brokenAt: number | null }
export interface Rocket { to: Thing; /** Where it hits, from the middle of that. */ dx: number; dy: number; side: 1 | -1; volley: number; firedAt: number; at: number }

/**
 * Eagle 110mm Rocket Pods. Nobody picks the target: the pods take the largest
 * thing in the area, whatever it is. What the pilot picks is the area. A wide
 * ring runs over the ground ahead of her, and it has to have the tank in it
 * and leave out the rock beside it, which is larger.
 */
export class RocketRun extends EagleRun {
  override readonly kind: StrikeKind = 'rockets';
  protected override readonly sweeps: boolean = false;
  readonly ring: number;
  readonly loads: number;
  /** The three bots worth a salvo, in the order she comes to them. */
  readonly marks: Thing[] = [];
  readonly junk: Thing[] = [];
  /** Bots that were dead before anyone got here. */
  readonly wrecks = new Set<Bot>();
  readonly rockets: Rocket[] = [];
  hits = 0;
  used = 0;
  /** The largest thing in the ring, if there is anything in it. */
  lock: Thing | null = null;
  private things: Thing[] = [];
  private lately: { thing: Thing; at: number } | null = null; // the last one worth firing at
  private firstAt: number | null = null;
  private readyAt = 0;
  private next: Thing | null = null; // the mark she is flying to
  private closing = false;
  private passes = 1;
  private readonly driver: Diver | null = null;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    const plan = ROCKETS[level];
    super(level, seed, diver, wide, { ...plan, bombs: 1, gap: 0, from: 0, size: [68, 2 * APART + 30], after: AFTER });
    this.ring = plan.ring; this.loads = plan.loads;
    const { rng, width, height } = this, way = rng.next() < 0.5 ? 1 : -1, bend = rng.next() < 0.5 ? 1 : -1;
    const line = plan.lines[rng.int(plan.lines.length)], small = this.bots.filter((b) => !BOTS[b.kind].tough), big = this.bots.filter((b) => BOTS[b.kind].tough);
    line.forEach(([kind, beside], i) => {
      const at = { x: width / 2 + (i - 1 ? -1 : 1) * bend * plan.swing * (0.75 + rng.next() * 0.4), y: height / 2 + way * (i - 1) * APART };
      const bot = big.find((b) => b.kind === kind && !this.marks.some((m) => m.bot === b))!;
      Object.assign(bot, at, { face: rng.next() * 6.28, scale: 1 });
      this.marks.push(this.thing(kind, BOTS[kind].name, at, BOTS[kind].size, bot.face, bot));
      if (!beside) return;
      // Off to one side of her way, and near enough that both fit in the ring.
      const { name, size } = JUNK[beside], large = Math.max(size, BOTS[kind].size * 1.14), far = Math.max(plan.near * plan.ring, BOTS[kind].size + large + 1.2), side = rng.next() < 0.5 ? 1 : -1, tilt = (rng.next() - 0.5) * 1.1;
      const p = { x: at.x + side * Math.cos(tilt) * far, y: at.y + Math.sin(tilt) * far }, face = rng.next() * 6.28;
      this.junk.push(this.thing(beside, name, p, beside === 'mech' ? size : large, face, null));
      if (beside === 'wreck') this.wrecks.add(this.put({ kind: 'factory', ...p, face, scale: large / BOTS.factory.size }));
    });
    // The small ones keep to the big ones, and away from what else stands there.
    small.forEach((b, i) => {
      const m = this.marks[i % 3];
      for (let tries = 0; tries < 30; tries++) {
        const a = rng.next() * 6.283, out = m.size + 2.5 + rng.next() * 7, p = { x: m.x + Math.cos(a) * out, y: m.y + Math.sin(a) * out * 1.2 };
        Object.assign(b, p, { face: rng.next() * 6.28 });
        if (this.junk.every((j) => Math.hypot(p.x - j.x, p.y - j.y) > j.size + 1.5) && small.every((q, k) => k >= i || Math.hypot(p.x - q.x, p.y - q.y) > 1.8)) break;
      }
    });
    this.things = [...this.junk, ...this.marks, ...small.map((b) => this.thing(b.kind, BOTS[b.kind].name, b, BOTS[b.kind].size, 0, b))];
    // The squad stands by its mech, with whoever called in it. Without one they are well out of the way.
    const mech = this.junk.find((j) => j.what === 'mech'), foe = mech && this.marks[this.nearestTo(mech)], from = mech && foe ? Math.atan2(mech.y - foe.y, mech.x - foe.x) : 0;
    this.divers.forEach((d, i) => {
      const a = from + (i - 1.5) * 0.62, home = mech ? { x: mech.x + Math.cos(a) * 6.5, y: mech.y + Math.sin(a) * 6.5 } : { x: width / 2 + (i - 1.5) * 4, y: height / 2 - way * (APART + 13) - way * (i % 2) * 3 };
      Object.assign(d, home, { home, goal: home });
    });
    if (mech) { this.driver = this.divers.find((d) => d.name === diver) ?? this.divers[3]; Object.assign(this.driver, { aboard: true, x: mech.x, y: mech.y, home: mech, goal: mech }); }
    const far = plan.speed * LINEUP, side = (rng.next() < 0.5 ? -1 : 1) * (38 + rng.next() * 25), [first] = this.marks;
    Object.assign(this.plane, { x: first.x + side, y: first.y - way * far, heading: (way > 0 ? Math.PI : 0) + (rng.next() - 0.5) * 0.5 });
    this.next = first;
    Object.assign(this.mark, { x: first.x, y: first.y });
    this.dangers = [];
  }

  private thing(what: Thing['what'], name: string, at: { x: number; y: number }, size: number, face: number, bot: Bot | null): Thing { return { what, name, x: at.x, y: at.y, size, face, bot, junk: !bot, claimedAt: null, brokenAt: null }; }
  /** One that somebody else has already dealt with. */
  private put(b: Pick<Bot, 'kind' | 'x' | 'y' | 'face' | 'scale'>): Bot { const dead: Bot = { ...b, walked: 0, hurt: 1, diedAt: -60 }; this.bots.push(dead); return dead; }
  private nearestTo(p: { x: number; y: number }): number { let best = 0; this.marks.forEach((m, i) => { if (Math.hypot(m.x - p.x, m.y - p.y) < Math.hypot(this.marks[best].x - p.x, this.marks[best].y - p.y)) best = i; }); return best; }

  override get lead(): number { return this.speed * REACH; }
  override get letGoAt(): number | null { return this.firstAt; }
  /** Salvos still on board. */
  get left(): number { return this.loads - this.used; }
  /** Fire now and it is well spent. */
  get worthIt(): boolean { return !!this.lock && this.marks.includes(this.lock); }
  override get ripe(): number { return this.worthIt ? 1 : 0; }
  override get miss(): number { return this.release ? (this.marks.every((m) => m.brokenAt !== null) ? 0 : 99) : this.worthIt ? 0 : 99; }
  /** Something she should keep out of the ring, next to where she is going. */
  get rival(): Thing | null { const { next } = this; return next && this.junk.find((j) => j.claimedAt === null && j.size > next.size && Math.hypot(j.x - next.x, j.y - next.y) < this.ring * 1.6) || null; }

  /** Where the middle of the ring belongs: on the mark, or far enough to one side of it to leave the larger thing out. After a pass, room to turn first. */
  override get goal(): { x: number; y: number } {
    const { next, plane } = this;
    if (!next) return { x: plane.x + Math.sin(plane.heading) * this.speed * 2, y: plane.y - Math.cos(plane.heading) * this.speed * 2 };
    const { rival } = this, off = rival ? Math.hypot(next.x - rival.x, next.y - rival.y) : 0, aside = rival ? Math.max(0, this.ring + CLEAR - off) : 0;
    return rival && aside ? { x: next.x + ((next.x - rival.x) / off) * aside, y: next.y + ((next.y - rival.y) / off) * aside } : next;
  }

  override get leg(): Leg {
    if (this.release) return 'away';
    if (this.time >= this.offAt) return 'home';
    if (this.lock?.junk) return 'mind';
    if (this.worthIt) return 'drop';
    return !this.next ? 'past' : Math.abs(this.bearing) < 0.3 ? 'in' : 'turn';
  }

  override press(): void {
    if (!this.firing || this.release || this.left < 1 || this.time < this.readyAt) return;
    const to = !this.worthIt && this.lately && this.lately.thing.claimedAt === null && this.time - this.lately.at < KIND ? this.lately.thing : this.lock;
    if (!to) { this.events.push('not-ready'); return; }
    this.used++;
    this.readyAt = this.time + RELOAD;
    to.claimedAt = this.time;
    if (this.firstAt === null) { this.firstAt = this.time; this.events.push('bombs-away'); }
    for (let v = 0; v < VOLLEYS; v++) for (let i = 0; i < EACH; i++) {
      const a = this.rng.next() * 6.283, out = to.size * 0.55 * Math.sqrt(this.rng.next());
      this.rockets.push({ to, dx: Math.cos(a) * out, dy: Math.sin(a) * out, side: i ? 1 : -1, volley: v, firedAt: this.time + v * RIPPLE, at: this.time + v * RIPPLE + FLIGHT + i * 0.05 });
    }
    this.look();
  }

  /** What is in the ring, and which of it is largest. */
  private look(): void {
    const { pip } = this;
    let best: Thing | null = null;
    for (const q of this.things) {
      if (q.claimedAt !== null || (q.bot && q.bot.diedAt !== null)) continue;
      if (q.bot) { q.x = q.bot.x; q.y = q.bot.y; }
      if (Math.hypot(q.x - pip.x, q.y - pip.y) < this.ring && (!best || q.size > best.size)) best = q;
    }
    this.lock = best;
    if (this.worthIt) this.lately = { thing: best!, at: this.time };
  }

  /** The mark to fly to: the next one ahead, or once they are all behind her, room to turn and then the closest. */
  private head(): void {
    const { plane, pip } = this, left = this.marks.filter((m) => m.claimedAt === null), f = { x: Math.sin(plane.heading), y: -Math.cos(plane.heading) };
    const ahead = (m: Thing) => (m.x - pip.x) * f.x + (m.y - pip.y) * f.y, away = (m: Thing) => Math.hypot(m.x - plane.x, m.y - plane.y);
    if (this.next && Math.abs(this.bearing) < 0.6) this.closing = true;
    if (this.next && this.next.claimedAt === null && !(this.closing && ahead(this.next) < -this.ring - PASSED)) return;
    const near = [...left].sort((a, b) => away(a) - away(b)), on = near.find((m) => ahead(m) > 0);
    const to = on ?? (near.length && away(near[0]) > this.speed * ROOM ? near[0] : null);
    if (to === this.next) return;
    if (!on && to) this.passes++;
    this.next = to; this.closing = false;
    if (to) Object.assign(this.mark, { x: to.x, y: to.y });
  }

  protected override strike(dt: number): void {
    super.strike(dt);
    if (!this.release) {
      const was = this.lock;
      this.look();
      if (this.lock !== was && this.lock && this.time >= INTRO) this.events.push(this.lock.junk ? 'lock-junk' : 'lock');
      this.head();
      if (this.firstAt !== null && (!this.left || this.marks.every((m) => m.claimedAt !== null) || this.time >= this.offAt)) {
        this.release = { x: this.plane.x, y: this.plane.y, heading: this.plane.heading };
        this.droppedAt = this.offAt = this.time;
        this.lock = null;
      }
    }
    const flying = [...new Set(this.rockets.slice(this.hits).map((r) => r.to))];
    this.dangers = flying.filter((q) => q.what !== 'mech').map((q) => ({ x: q.x, y: q.y, reach: q.size + this.radius + 2 }));
    this.rockets.sort((a, b) => a.at - b.at);
    for (; this.hits < this.rockets.length && this.rockets[this.hits].at <= this.time; this.hits++) this.hit(this.rockets[this.hits]);
  }

  private hit(r: Rocket): void {
    const { to } = r, at = { x: to.x + r.dx, y: to.y + r.dy }, last = !this.rockets.slice(this.hits + 1).some((q) => q.to === to);
    this.events.push('rocket-hit');
    for (const b of this.bots) if (b.diedAt === null && b !== to.bot && !BOTS[b.kind].tough && Math.hypot(b.x - at.x, b.y - at.y) - BOTS[b.kind].size * 0.5 < this.radius) this.kill(b);
    for (const d of this.divers) if (!d.aboard && d.burnedAt === null && Math.hypot(d.x - at.x, d.y - at.y) < this.radius * SHARDS) this.burnDiver(d);
    if (to.bot && to.bot.diedAt === null) to.bot.hurt = Math.min(0.95, to.bot.hurt + 1 / (VOLLEYS * EACH));
    if (!last) return;
    to.brokenAt = this.time;
    if (to.bot) { if (to.bot.diedAt === null) this.kill(to.bot); return; }
    this.events.push('junk-hit');
    if (to.what === 'mech' && this.driver && this.driver.burnedAt === null) this.burnDiver(this.driver);
  }

  /** They keep clear of whatever is about to be hit, even before anybody tells them. */
  protected override shy(p: { x: number; y: number }): number { return this.marks ? this.marks.reduce((n, m) => n + Math.max(0, m.size + this.radius + 4 - Math.hypot(p.x - m.x, p.y - m.y)) * 6, 0) : 0; }
  /** Nothing else that large may stand near them, or it would only be confusing. */
  override get clearings(): { x: number; y: number; radius: number }[] { return [...this.marks.map((m) => ({ x: m.x, y: m.y, radius: this.ring + 2 })), ...this.junk.map((j) => ({ x: j.x, y: j.y, radius: j.size + 3 }))]; }

  override get result(): RunResult {
    const live = this.bots.filter((b) => !this.wrecks.has(b)), dead = live.filter((b) => b.diedAt !== null), small = live.filter((b) => !BOTS[b.kind].tough);
    const burned = this.divers.filter((d) => d.burnedAt !== null).map((d) => d.name), got = this.marks.filter((m) => m.bot!.diedAt !== null);
    const base = { strike: this.kind, diver: this.diver, destroyed: dead.length, total: live.length, burned, eagle: { off: this.firstAt === null ? null : 0 }, rockets: { got: got.length, marks: this.marks.length, used: this.used, junk: this.junk.filter((j) => j.brokenAt !== null).map((j) => j.what as JunkKind) } };
    if (this.firstAt === null) return { ...base, score: 0 };
    const swept = Math.min(1, small.filter((b) => b.diedAt !== null).length / small.length / 0.4), all = got.length === this.marks.length;
    return { ...base, score: Math.max(0, (got.length / this.marks.length) * 0.75 + swept * 0.1 + (all && this.passes === 1 ? 0.15 : 0) - burned.length * 0.2) };
  }
}
