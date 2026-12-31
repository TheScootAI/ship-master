import { EXTRACT_CLOCK, FLIGHT, SHARED, UNTIMED, type DifficultyId } from './config';
import { onGround } from './squad';
import { Rng } from './rng';

export type FrankEvent = 'frank-off' | 'frank-list' | 'frank-grab' | 'frank-back' | 'chore' | 'chore-done' | 'ring' | 'call-on' | 'call-ok' | 'call-caught' | 'peak-near' | 'peak-past' | 'peak-hit' | 'list-done' | 'time-up' | 'touchdown' | 'ramp' | 'frank-verdict'
  | 'oil-far' | 'oil-call' | 'oil-answer' | 'tank-empty' | 'oil-ask' | 'oil-count' | 'oil-rescue' | 'oil-knew' | 'oil-hurry' | 'hose-red' | 'hose-burst' | 'hose-back';
export type Chore = 'tea' | 'view' | 'fish' | 'song' | 'nap';

/** The room to fly in, from the middle to each side, and half of the Pelican, in meters. */
export const SKY_LANE = 7, PELICAN_HALF = 1.7;
/** How fast it flies while Frank has other things to do, in meters a second. */
export const CRUISE = 46;

export interface Peak { at: number; x: number; half: number; seenAt: number; hit: boolean; /** Which of the shapes it has. */ shape: number }
export interface Call { ringAt: number; onAt: number; offAt: number; diver: string; caught: Chore | null; answered: boolean }
export interface FlightResult { diver: string; level: DifficultyId; done: Chore[]; list: Chore[]; dents: number; caught: Chore[]; /** What the clock said when he landed. Infinity where nobody was counting down. */ left: number; /** How long the squad stood there, in the same seconds as the clock. */ waited: number; /** 0 to 1, where 1 is about as good as it gets. */ score: number; /** Only of the oil run: how much of it he got, 0 to 1, how often the hose burst, and what the squad had with it. */ oil?: { got: number; bursts: number; samples: number } }

/** The three minutes go by a good deal faster than real ones. */
const FAST = EXTRACT_CLOCK / FLIGHT.standard.seconds;
/** What he is doing with his hands when they are not on the stick. */
export type Doing = Chore | 'oil';
/** What a skilled player has left on the clock. */
const PAR: Record<DifficultyId, number> = { recruit: 1, standard: 80, veteran: 65 };
const LEAVES = 4.2; // he looks like he means it for this long, which is one call on the radio
const GRAB = 0.16; // from whatever he is holding to the stick
const SWAP = 0.55; // from one thing on the list to the next
const TALK = 1.7; // how long a diver looks at him
const RUSH = 2.6; // how long the trip takes when he feels like it
const LANDING = 6.4, RAMP = 1.1;
const SHOCK = 1.9; // after a bump or an awkward call, before he has it all picked up again
const SWERVE = 9; // meters a second, at most

/**
 * Why an empty Pelican takes three minutes: Frank has a list, and will not land
 * before he is through it. He gets on with it by himself. Put a thumb on him and he takes
 * the stick, which he must for a mountain, or when a diver calls to ask where he is.
 * The sooner the list is done, the sooner he lands. Same seed and same input, same run.
 */
export class FrankRun {
  readonly kind = 'frank';
  readonly list: Chore[];
  /** 0 to 1 for everything on the list. */
  readonly progress: number[];
  phase: 'leave' | 'fly' | 'rush' | 'land' = 'leave';
  time = 0;
  /** From side to side, how fast that changes, and where the hand on the stick wants to be. */
  x = 0; vx = 0; hand = 0;
  /** Meters flown. */
  far = 0; speed = CRUISE;
  peaks: Peak[] = [];
  calls: Call[] = [];
  dents = 0;
  caught: Chore[] = [];
  /** When he last took the stick or let go of it, and when he was last shaken. */
  turnedAt = -9; hitAt = -9; caughtAt = -9; doneAt = -9;
  /** When this phase began. */
  since = 0;
  /** What the clock says when he is done. */
  left = 0;
  /** Keyboard, -1 to 1. */
  push = { x: 0, y: 0 };
  protected held = false;
  protected doneBy = 0;
  protected rng: Rng;
  private divers: string[] = [];
  /** When the flying starts. */
  protected leaves = LEAVES;
  private next = LEAVES + 2.4; // when the next interruption begins
  private kinds: ('peak' | 'call')[] = [];
  protected events: FrankEvent[] = [];
  private readonly rules;

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string, readonly wide = false) {
    this.rules = FLIGHT[level];
    this.rng = new Rng(seed);
    // A nap is only for last, and tea comes first. He never skips the view.
    const rest = this.rng.shuffle<Chore>(['fish', 'song']).slice(0, this.rules.chores - 3);
    this.list = ['tea', ...this.rng.shuffle<Chore>(['view', ...rest]), 'nap'];
    this.progress = this.list.map(() => 0);
  }

  get seconds(): number { return this.rules.seconds; }
  get timed(): boolean { return this.seconds !== Infinity; }
  /** How long the squad has been standing there. */
  get waited(): number { return Math.max(0, (this.phase === 'fly' || this.phase === 'leave' ? this.time : this.doneBy) - this.leaves) * this.fast; }
  protected get fast(): number { return FAST; }
  /** What the clock says: three minutes, going by quicker than they should. */
  get clock(): number {
    if (!this.timed) return Infinity;
    if (this.phase === 'leave') return EXTRACT_CLOCK;
    if (this.phase === 'fly') return Math.max(0, EXTRACT_CLOCK * (1 - (this.time - this.leaves) / this.seconds));
    return this.left;
  }
  /** Which one he is at, or the length of the list once he is through. */
  get at(): number { const i = this.progress.findIndex((p) => p < 1); return i < 0 ? this.list.length : i; }
  get chore(): Chore | null { return this.list[this.at] ?? null; }
  /** What he has in his hands instead of the stick. */
  get doing(): Doing | null { return this.phase === 'fly' && !this.flying ? this.chore : null; }
  get flying(): boolean { return this.phase !== 'fly' || this.held; }
  /** Both hands are on the stick by now. */
  get onStick(): boolean { return this.flying && this.time >= this.turnedAt + GRAB; }
  get shaken(): boolean { return this.time < Math.max(this.hitAt, this.caughtAt) + SHOCK; }
  /** Getting on with his list right now. */
  get busy(): boolean { return this.phase === 'fly' && !this.held && !this.shaken && this.time >= this.turnedAt + GRAB && this.time >= this.doneAt + SWAP && this.chore !== null; }
  get call(): Call | null { return this.calls.find((c) => this.time >= c.ringAt && this.time < c.offAt) ?? null; }
  get onAir(): boolean { const c = this.call; return !!c && this.time >= c.onAt; }
  /** The peak he will hit if nobody does anything, and how many seconds are left. */
  get danger(): { peak: Peak; eta: number } | null {
    const peak = this.peaks.find((p) => p.at > this.time && Math.abs(p.x - this.x) < p.half + PELICAN_HALF);
    return peak ? { peak, eta: peak.at - this.time } : null;
  }
  /** The shorter way around a peak, 1 for right and -1 for left. At the edge of the sky there is only one. */
  wayAround(peak: Peak): 1 | -1 {
    const near = this.x < peak.x ? -1 : 1, to = peak.x + near * (peak.half + PELICAN_HALF + 0.3);
    return Math.abs(to) > SKY_LANE ? (-near as 1 | -1) : near;
  }
  get ended(): boolean { return this.phase === 'land' && this.time >= this.since + LANDING - 3.4; }
  get over(): boolean { return this.phase === 'land' && this.time >= this.since + LANDING; }
  get rampOpen(): number { return this.phase === 'land' ? Math.max(0, Math.min(1, (this.time - this.since - RAMP) / 0.9)) : 0; }
  get result(): FlightResult {
    const done = this.list.filter((_, i) => this.progress[i] >= 1), left = this.phase === 'fly' || this.phase === 'leave' ? this.clock : this.left;
    const score = left > 0 ? 0.4 + 0.6 * (this.timed ? Math.min(1, left / PAR[this.level]) : UNTIMED) - 0.05 * (this.dents + this.caught.length) : (0.35 * done.length) / this.list.length;
    return { diver: this.diver, level: this.level, list: this.list, done, dents: this.dents, caught: this.caught, left, waited: this.waited, score: Math.max(0, Math.min(1, score)) };
  }

  /** A thumb is down: Frank flies. Lifted: he goes back to his list. */
  hold(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    if (this.phase !== 'fly') return;
    this.turnedAt = this.time;
    this.hand = this.x;
    this.events.push(on ? 'frank-grab' : 'frank-back');
  }
  steer(x: number): void { if (this.held) this.hand = Math.max(-SKY_LANE, Math.min(SKY_LANE, x)); }

  /** One fixed tick. Returns what happened in it. */
  step(): FrankEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const passed = (t: number) => was < t && this.time >= t;
    if (passed(0.7)) this.events.push('frank-off');
    if (this.phase === 'leave' && this.time >= this.leaves) { this.enter('fly'); this.turnedAt = this.time; this.hand = this.x; this.events.push('frank-list', 'chore'); }
    if (this.phase === 'fly') this.fly(dt, passed);
    else if (this.phase === 'rush' && this.time >= this.since + RUSH) { this.enter('land'); this.events.push('touchdown'); }
    else if (this.phase === 'land') {
      if (passed(this.since + RAMP)) this.events.push('ramp');
      if (passed(this.since + LANDING - 3.4)) this.events.push('frank-verdict');
    }
    // The stick moves the ship, not faster than it can go, and it leans into it.
    if (this.held && this.push.x) this.steer(this.hand + this.push.x * SWERVE * dt);
    const want = this.phase === 'fly' ? this.heading : this.phase === 'rush' ? this.dodge(dt, was) : 0, most = SWERVE * (this.phase === 'rush' ? 1.7 : 1), to = Math.max(-most, Math.min(most, (want - this.x) * 7));
    this.vx += (to - this.vx) * Math.min(1, dt * 11);
    this.x = Math.max(-SKY_LANE, Math.min(SKY_LANE, this.x + this.vx * dt));
    const pace = this.phase === 'rush' ? CRUISE * 7 : this.phase === 'land' ? 0 : this.cruise;
    this.speed += (pace - this.speed) * Math.min(1, dt * (this.phase === 'land' ? 9 : 2.6));
    this.far += this.speed * dt;
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Where the ship goes by itself, or with a hand on the stick. */
  protected get heading(): number { return this.onStick ? this.hand : this.x; }
  protected get cruise(): number { return CRUISE; }

  private enter(phase: FrankRun['phase']): void { this.phase = phase; this.since = this.time; }

  protected fly(dt: number, passed: (t: number) => boolean): void {
    this.interrupt();
    if (this.busy) {
      const i = this.at;
      this.progress[i] = Math.min(1, this.progress[i] + dt / this.rules.each);
      if (this.progress[i] >= 1) {
        this.doneAt = this.time;
        this.events.push('chore-done');
        if (!this.chore) { this.left = this.clock; this.finish('list-done'); return; }
      }
    }
    if (passed(this.doneAt + SWAP)) this.events.push('chore');
    for (const c of this.calls) {
      if (passed(c.ringAt)) this.events.push('ring');
      if (passed(c.onAt)) this.events.push('call-on');
      if (this.time >= c.onAt + 0.12 && this.time < c.offAt && !c.answered) {
        c.answered = true;
        if (this.onStick) this.events.push('call-ok');
        else { // seen, whatever it was, and he has to hide it
          c.caught = this.chore; this.caught.push(this.chore!); this.caughtAt = this.time;
          this.progress[this.at] = 0;
          this.events.push('call-caught');
        }
      }
    }
    for (const p of this.peaks) {
      if (passed(p.at - Math.min(2, this.rules.ahead - 0.4))) this.events.push('peak-near');
      if (!passed(p.at)) continue;
      if (Math.abs(p.x - this.x) >= p.half + PELICAN_HALF) { this.events.push('peak-past'); continue; }
      p.hit = true; this.dents++; this.hitAt = this.time;
      this.vx = (Math.sign(this.x - p.x) || 1) * SWERVE;
      if (this.chore) this.progress[this.at] = 0;
      this.events.push('peak-hit');
    }
    if (this.time >= this.leaves + this.seconds) { this.left = 0; this.finish('time-up'); }
  }

  /** He is through his list, or out of time. Either way it is suddenly possible to go fast. */
  protected finish(why: 'list-done' | 'time-up'): void {
    this.calls = this.calls.filter((c) => c.answered);
    for (const c of this.calls) c.offAt = Math.min(c.offAt, this.time);
    this.doneBy = this.time;
    this.enter('rush');
    this.turnedAt = this.time;
    this.events.push(why);
  }

  /** In a hurry he turns out to be a very good pilot: he goes around whatever is still ahead. Returns where he is steering. */
  private dodge(dt: number, was: number): number {
    const next = this.peaks.find((p) => p.at > was);
    if (!next) return 0;
    const room = next.half + PELICAN_HALF + 0.3, to = next.x + this.wayAround(next) * room;
    if (Math.abs(this.x - next.x) >= room - 0.35) next.at -= dt * (this.speed / CRUISE - 1); // clear of it, so it can come as fast as the rest
    if (next.at <= this.time) this.events.push('peak-past');
    return to;
  }

  /** Something always comes up: a mountain, or somebody on the radio. */
  private interrupt(): void {
    if (this.time < this.next) return;
    const { ahead, ring, peace, wide } = this.rules, { rng } = this;
    if (!this.kinds.length) this.kinds = rng.shuffle<'peak' | 'call'>(['peak', 'call', 'peak', 'call']);
    const kind = this.kinds.shift()!;
    let until: number;
    if (kind === 'peak') {
      // Right where he is going, give or take, so somebody has to do something.
      const half = wide * (0.85 + rng.next() * 0.3), x = Math.max(-SKY_LANE + 1.5, Math.min(SKY_LANE - 1.5, this.x + (rng.next() - 0.5) * 2.2));
      this.peaks.push({ at: this.time + ahead, x, half, seenAt: this.time, hit: false, shape: rng.int(3) });
      until = this.time + ahead;
    } else {
      if (!this.divers.length) this.divers = rng.shuffle(onGround(this.diver));
      const onAt = this.time + ring;
      this.calls.push({ ringAt: this.time, onAt, offAt: onAt + TALK, diver: this.divers.pop()!, caught: null, answered: false });
      until = onAt + TALK;
    }
    // He sees a peak coming long before he has to move, so the next thing can start while it is on its way.
    this.next = until + peace[0] + rng.next() * (peace[1] - peace[0]) - (kind === 'peak' ? ahead * 0.35 : 0);
  }
}
