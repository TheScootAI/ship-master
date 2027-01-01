import { DODGE, SHARED, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type DodgeEvent = 'dodge-down' | 'dodge-past' | 'dodge-shave' | 'dodge-hit' | 'dodge-drop' | 'dodge-groan' | 'dodge-fire' | 'dodge-click' | 'dodge-lights' | 'dodge-reverse' | 'dodge-off' | 'dodge-stop' | 'dodge-bonk' | 'dodge-last' | 'dodge-late' | 'dodge-plug' | 'dodge-raise' | 'autocannon-away' | 'dodge-told';
/** On the way or at a switch, a switch has just done something else, around on the barrel, and the gun stands still. */
export type DodgePhase = 'go' | 'wrong' | 'ride' | 'done';
export interface DodgeResult { diver: string; switches: number; total: number; hits: number; /** How often it only just missed. */ shaves: number; score: number }

export const OPENS = 1.6;
/** In meters from the middle of the gun: where the way begins, how far the muzzle gets, and where to stand for each of the three switches. */
export const START = 4.3, REACH = 2.95, SPOTS = [2.75, 2, 1.32];
export const SWITCHES = SPOTS.length;
/** Seconds: how long getting down and up takes, how long one stays on the floor after a ride, and how long the gun does nothing after a wrong switch. */
const DUCKS = 0.13, STANDS = 0.2, PAUSE = 0.55; export const DAZED = 0.8;
/** As deep as this the barrel goes over you. */
const UNDER = 0.62;
/** How far back a ride takes you, and how fast it goes at least, in radians a second. */
const LOSES = 0.9, WHIRLS = 3.7;
const CLOSE = 0.17; // down this short before it came over is a close shave
const TURN = Math.PI * 2;
/** After the last switch: when he gets up, the pod. And the same when the time has run out and somebody pulls the plug. */
export const ENDS = { off: { rises: 3.35, bonks: 3.5, raises: 5, leaves: 6.1, told: 6.6, over: 9.2 }, late: { rises: 2.1, bonks: Infinity, raises: 2.7, leaves: 3.8, told: 4.3, over: 7 } };
export const PLUG = 0.55;
/** Seconds the barrel takes to go up, and a round to follow the one before. */
export const RAISES = 0.9, BETWEEN = 0.1;
/** -PI to PI. */
export const near = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * An Autocannon Sentry that will not stop turning. He walks up to it by himself and works its switches while he stands, and a finger
 * makes him duck. The barrel comes around at the height of his chest. The first two switches say OFF and do something else.
 * Same seed and same input, same run.
 */
export class DodgeRun {
  readonly kind = 'dodge';
  readonly seconds: number;
  readonly rules;
  time = 0;
  phase: DodgePhase = 'go';
  since = 0;
  /** Where he is, in meters from the middle, and how far down, 0 to 1. */
  far = START; low = 0;
  held = false; private downAt = -9; private flatUntil = 0;
  /** Where the barrel points: 0 is straight at him, and it grows to his right. And how fast it turns, in radians a second. */
  angle = Math.PI * 0.8; speed = 0;
  private way = 1;
  /** Switches thrown, and how far he is with the next one, 0 to 1. */
  switches = 0; work = 0;
  hits = 0; shaves = 0; hitAt = -9; shavedAt = -9; /** When a ride ended and he landed on the floor. */ dropAt = -9; /** When the last switch was thrown. */ clickAt = -9; passes = 0;
  /** Rounds fired, and how long the barrel has groaned because it is up to something. */
  rounds = 0; groansAt = -9;
  doneAt = Infinity; late = false; used = 0;
  private trick: 'stall' | 'back' | null = null; private until = 3; private waits = 0; private turns = 0;
  private over_ = false; private ridden = 0; private stop: { from: number; by: number; v: number; at: number; takes: number } | null = null;
  private burst = 0; private nextShot = 0; private rng: Rng; private events: DodgeEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    const rules = this.rules = DODGE[level]; this.rng = new Rng(seed);
    this.seconds = rules.seconds; this.way = this.rng.next() < 0.5 ? 1 : -1; this.angle *= -this.way; this.speed = this.way * rules.turn[0]; this.plan();
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get secondsLeft(): number { return this.timed ? Math.max(0, this.seconds - this.used) : Infinity; }
  /** It is up to the player, so the clock runs. */
  get busy(): boolean { return this.phase === 'go' && this.time >= OPENS; }
  /** At the next switch. */
  get there(): boolean { return this.switches < SWITCHES && this.far <= SPOTS[this.switches] + 1e-6; }
  /** Half of the angle in which the barrel touches him. */
  get half(): number { return 0.3 / Math.max(0.6, this.far); }
  /** Within reach of the barrel. */
  get inside(): boolean { return this.far < REACH + 0.12; }
  /** The barrel is over him right now. */
  get above(): boolean { return this.inside && Math.abs(near(this.angle)) < this.half; }
  /** Flat on the floor after a ride. */
  get dazed(): boolean { return this.time < this.flatUntil; }
  get walking(): boolean { return this.busy && this.low < 0.3 && !this.there; }
  get working(): boolean { return this.busy && this.low < 0.3 && this.there; }
  /** Seconds until the barrel is over him, as it turns now. */
  get eta(): number { const v = Math.abs(this.speed); return this.above ? 0 : v < 0.05 ? Infinity : (this.ahead - this.half) / v; }
  private get ahead(): number { const d = (-this.angle * Math.sign(this.speed || this.way)) % TURN; return d < 0 ? d + TURN : d; }
  get ends() { return this.late ? ENDS.late : ENDS.off; }
  /** Seconds since the barrel started to go up, and since the pod left. */
  get raising(): number { return this.time - this.doneAt - this.ends.raises; }
  get leaving(): number { return this.time - this.doneAt - this.ends.leaves; }
  get ended(): boolean { return this.time - this.doneAt >= this.ends.told; }
  get over(): boolean { return this.time - this.doneAt >= this.ends.over; }
  /** The red lamps are on, and nothing else. */
  get dark(): boolean { return this.switches === 1 && this.phase !== 'done'; }

  get result(): DodgeResult {
    const { diver, switches, hits, shaves } = this, share = switches / SWITCHES, spare = !this.timed ? UNTIMED : this.late ? 0 : Math.min(1, Math.max(0, (1 - this.used / this.seconds) / 0.5));
    return { diver, switches, total: SWITCHES, hits, shaves, score: 0.45 * share + 0.35 * share * Math.max(0, 1 - 0.22 * hits) + 0.2 * spare };
  }

  /** A finger on the screen, anywhere: down he goes, and stays there until it is lifted. */
  hold(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    if (on && this.phase === 'go' && this.low < 0.5) { this.downAt = this.time; this.events.push('dodge-down'); }
  }

  /** In how many rounds the barrel does something else than go around. */
  private plan(): void { const every = this.rules.tricks[Math.min(this.switches, SWITCHES - 1)]; this.until = every ? every + this.rng.int(2) : Infinity; this.trick = null; }
  private go(phase: DodgePhase): void { this.phase = phase; this.since = this.time; }
  private get full(): number { return this.rules.turn[Math.min(this.switches, SWITCHES - 1)]; }

  /** One fixed tick. Returns what happened in it. */
  step(): DodgeEvent[] {
    const dt = SHARED.tickSeconds, was = this.time; this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    this.turn(dt);
    if (this.phase === 'go') this.move(dt);
    else if (this.phase === 'wrong') { this.low = Math.min(1, this.low + dt / DUCKS); if (!this.stop && t > this.waits) { if (this.switches === 2) this.way = -this.way; this.go('go'); this.flatUntil = t + 0.25; } }
    else if (this.phase === 'ride') this.ride(dt);
    else {
      const e = this.ends, d = this.doneAt; this.low = t < d + e.rises ? Math.min(1, this.low + dt / DUCKS) : Math.max(0, this.low - dt / 0.3);
      if (this.late && passed(d + PLUG)) { this.halt(1.6, 1.1); this.events.push('dodge-plug'); }
      if (passed(d + e.bonks)) this.events.push('dodge-bonk');
      if (passed(d + e.raises)) this.events.push('dodge-raise');
      if (passed(d + e.leaves)) this.events.push('autocannon-away');
      if (passed(d + e.told)) this.events.push('dodge-told');
    }
    if (this.timed && this.busy && this.doneAt === Infinity) {
      const left = this.secondsLeft; this.used += dt;
      if (left > 6 && this.secondsLeft <= 6) this.events.push('dodge-last');
      if (this.secondsLeft <= 0) { this.late = true; this.doneAt = t; this.trick = null; this.go('done'); this.events.push('dodge-late'); }
    }
    const happened = this.events; this.events = [];
    return happened;
  }

  private move(dt: number): void {
    const { time: t, above } = this, down = this.held || this.dazed;
    if (down) this.low = Math.min(1, this.low + dt / DUCKS); else if (!above) this.low = Math.max(0, this.low - dt / STANDS); // nobody gets up into the barrel
    if (above && this.low < UNDER) { this.hits++; this.hitAt = t; this.work *= 0.5; this.ridden = 0; this.trick = null; this.burst = 0; this.go('ride'); this.events.push('dodge-hit'); return; }
    if (above && !this.over_ && this.held && t - this.downAt < CLOSE) { this.shaves++; this.shavedAt = t; this.events.push('dodge-shave'); }
    if (!above && this.over_) { // it has gone over
      this.passes++; this.events.push('dodge-past');
      if (--this.until <= 0) this.trick = this.rng.next() < (this.switches === 1 ? 0.3 : 0.55) ? 'back' : 'stall';
    }
    this.over_ = above;
    if (this.walking) this.far = Math.max(SPOTS[this.switches], this.far - this.rules.walk * dt);
    else if (this.working) {
      this.work += dt / this.rules.work[this.switches];
      if (this.work >= 1) this.press();
    }
    if (this.switches === 2 && this.phase === 'go') this.shoot();
  }
  private press(): void {
    this.work = 0; this.clickAt = this.time; this.switches++; this.events.push('dodge-click'); this.burst = 0;
    if (this.switches === SWITCHES) { this.doneAt = this.time; this.trick = null; this.go('done'); this.halt(0, 1.2); this.events.push('dodge-off'); return; }
    this.plan(); this.go('wrong'); this.halt(1.5, 0.9); this.waits = this.time + 0.9 + PAUSE; this.events.push(this.switches === 1 ? 'dodge-lights' : 'dodge-reverse');
  }

  /** Lets the barrel run out and stand still: right over him with 0, or else at least this far away from him, in radians. */
  private halt(clear: number, takes: number): void {
    const way = Math.sign(this.speed || this.way), v = Math.abs(this.speed); let by = clear ? Math.max(0.5, (v * takes) / 2) : this.ahead;
    if (clear) for (let i = 0; i < 40 && Math.abs(near(this.angle + way * by)) < clear; i++) by += 0.15; else while (by < (v * takes) / 2.9) by += TURN;
    this.stop = { from: this.angle, by: way * by, v: way * v, at: this.time, takes: Math.max(takes, by / 4.6) };
  }
  /** When the barrel has come to rest after the last switch. */
  get stopped(): boolean { return this.phase === 'done' && !this.stop && Math.abs(this.speed) < 0.01; }

  private turn(dt: number): void {
    const { time: t } = this, s = this.stop;
    if (s) { // along a curve that begins as fast as it was and ends with nothing
      const k = Math.min(1, (t - s.at) / s.takes), a = s.from + s.v * s.takes * (k ** 3 - 2 * k * k + k) + s.by * (3 * k * k - 2 * k ** 3);
      this.speed = k < 1 ? (a - this.angle) / dt : 0; this.angle = a;
      if (k >= 1) { this.stop = null; this.angle = near(a); if (this.phase === 'done') this.events.push('dodge-stop'); }
      return;
    }
    if (this.phase === 'wrong' || this.phase === 'done' && (!this.late || t > this.doneAt + PLUG)) { this.speed = 0; return; }
    const full = this.full * (this.phase === 'ride' ? Math.max(1, WHIRLS / this.full) : 1), step = (this.full / 0.26) * dt;
    let want = this.way * full;
    if (this.phase === 'go' && this.trick) {
      const gone = near(this.angle) * this.way, due = this.trick === 'stall' ? gone < 0 && -gone < 1.3 : gone > 0.55 && gone < 2;
      if (this.turns === 0 && due) { this.turns = 1; this.groansAt = t; this.waits = t + 0.26 + (this.trick === 'stall' ? 0.4 + 0.55 * this.rng.next() : 0.28 + 0.2 * this.rng.next()); this.events.push('dodge-groan'); }
      if (this.turns === 1) { want = 0; if (t >= this.waits) { if (this.trick === 'back') this.way = -this.way; this.trick = null; this.turns = 0; this.until = this.rules.tricks[Math.min(this.switches, 2)] + this.rng.int(2); } }
    } else this.turns = 0;
    this.speed += Math.max(-step, Math.min(step, want - this.speed));
    this.angle = near(this.angle + this.speed * dt);
  }

  private ride(dt: number): void {
    this.low = 0; this.ridden += Math.abs(this.speed) * dt;
    if (this.ridden < TURN) return;
    this.far = Math.min(START - 0.3, this.far + LOSES); this.low = 1; this.over_ = false; this.dropAt = this.time; this.flatUntil = this.time + DAZED; this.plan(); this.go('go'); this.events.push('dodge-drop');
  }
  /** How far around he is on his ride, 0 to 1. */
  get round(): number { return this.phase === 'ride' ? Math.min(1, this.ridden / TURN) : 0; }

  /** Only at the far wall: that is what it is there for. */
  private shoot(): void {
    const away = near(this.angle) * Math.sign(this.speed) > 2.75; // on its way in, so that all three get there
    if (this.burst === 0 && away && this.time > this.nextShot) { this.burst = 3; this.nextShot = this.time; }
    if (this.burst > 0 && this.time >= this.nextShot) { this.burst--; this.rounds++; this.nextShot = this.time + (this.burst ? BETWEEN : 2.4); this.events.push('dodge-fire'); }
  }
}
