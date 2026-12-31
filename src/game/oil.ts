import { EXTRACT_CLOCK, OIL, SHARED, UNTIMED, type DifficultyId } from './config';
import { FrankRun, LEAVES, SHOCK, SKY_LANE, SWERVE, TALK, type Chore, type Doing, type FlightResult } from './frank';
import { onGround } from './squad';

/** One tower of round tanks, and they are emptied from the top. */
export const TANKS = 3;
/** What each of them has with them. It is the only thing anybody asks about. */
export const SAMPLES: Record<string, number> = { Axeboy: 14, Almo: 9, UncleBob: 22, Ballgame68: 17, 'Firo-Argent': 31, Fibi: 12 };

const SPENT = 2.3; // seconds until the hose is back on after a burst
const NOTICE = 0.3; // how long a diver needs to hear a pump, so letting go right when they come on is still in time
const SLOW = 0.4; // how much comes up with the needle under the green
const HURRY = 1.25; // how much faster it goes once there are samples to fetch
const STRAIGHT = 1.2, BENT = 5; // meters off the pipe: up to here nobody minds, and from here on hardly anything comes up
/** Seconds after the first tank: the question, the answer, and what everybody makes of it. */
const TALKS = { ask: 0.5, count: 3.8, rescue: 7.6, knew: 12.3, hurry: 15.1, over: 17 };
/** What a skilled player has left on the clock. */
const PAR: Record<DifficultyId, number> = { recruit: 1, standard: 72, veteran: 40 };

/**
 * What Frank is really doing: he is getting E-710 out of a tank at the other end of the planet, and the squad can have a lift
 * when he is done. A thumb down pumps, and lifted the pressure falls. Oil comes up while the needle is in the green, whoever
 * is pumping or not; past the red the hose bursts. Wind pushes the ship off the pipe, and a drag brings it back. When a diver
 * calls to ask where he is, the pump has to stop, because Super Earth cares about its heroes.
 */
export class OilRun extends FrankRun {
  /** How full each tank still is, 0 to 1, the top one first. */
  readonly tanks: number[] = Array.from({ length: TANKS }, () => 1);
  /** 0 to 1 on the gauge, and 1 is a burst. */
  pressure = 0;
  /** What came out of a burst hose instead of up it, in tanks. */
  spilled = 0;
  bursts = 0;
  burstAt = -9;
  /** When the wind blows, and which way. */
  gust: { at: number; until: number; way: 1 | -1 } | null = null;
  /** When the first tank was empty, and so when they start about the samples. */
  askedAt = Infinity;
  /** There are samples down there, so now it is a rescue. */
  hurry = false;
  private readonly plan;
  private turns: ('gust' | 'ring')[] = ['ring', 'gust'];

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    super(level, seed, diver, wide);
    this.plan = OIL[level];
    this.next = LEAVES + 2.6;
  }

  override get seconds(): number { return OIL[this.level].seconds; }
  protected override get fast(): number { return EXTRACT_CLOCK / OIL.standard.seconds; }
  protected override get cruise(): number { return 0; }
  override get chore(): Chore | null { return null; }
  override get at(): number { return 0; }
  /** Which tank is being emptied, or how many there are once all of them are dry. */
  get tank(): number { const i = this.tanks.findIndex((t) => t > 0); return i < 0 ? TANKS : i; }
  get samples(): number { return SAMPLES[this.diver] ?? 11; }
  get green(): number { return this.plan.green; }
  get red(): number { return this.plan.red; }
  private warnedAt = -9;
  /** The hose is off, and Frank is putting it back on. */
  get loose(): boolean { return this.time < this.burstAt + SPENT; }
  get pumping(): boolean { return this.phase === 'leave' ? true : this.phase === 'fly' && this.held && !this.loose && this.time >= this.caughtAt + SHOCK; }
  /** The hose hangs straight at 1, and is bent shut at 0. */
  get straight(): number { return 1 - Math.max(0, Math.min(1, (Math.abs(this.x) - STRAIGHT) / (BENT - STRAIGHT))); }
  /** How much is coming up, where 1 is as it should be. */
  get flow(): number {
    if (this.loose || (this.phase !== 'leave' && this.phase !== 'fly') || this.tank === TANKS) return 0;
    return this.pressure < 0.04 ? 0 : (this.pressure >= this.green ? 1 : SLOW * (this.pressure / this.green)) * (0.12 + 0.88 * this.straight) * (this.hurry ? HURRY : 1);
  }
  /** How much of all of it is on board, 0 to 1. */
  get got(): number { return (TANKS - this.tanks.reduce((a, b) => a + b, 0) - this.spilled) / TANKS; }
  /** He looks like a pilot for as long as anybody is looking. */
  override get flying(): boolean { return this.phase !== 'fly' || (!!this.call && !this.pumping && !this.shaken); }
  override get onStick(): boolean { return this.flying; }
  override get doing(): Doing | null { return this.phase === 'leave' || (this.phase === 'fly' && !this.flying) ? 'oil' : null; }
  /** They are talking about the samples, so nobody else calls. */
  get talking(): boolean { return this.time > this.askedAt && this.time < this.askedAt + TALKS.over; }
  /** The number is out. */
  get counted(): boolean { return this.time >= this.askedAt + TALKS.count; }

  override get result(): FlightResult {
    const { left, got } = this, pay = left > 0 ? 0.4 + 0.6 * (this.timed ? Math.min(1, left / PAR[this.level]) : UNTIMED) : 0.45 * got;
    const score = pay * (0.6 + 0.4 * got) - 0.04 * this.caught.length;
    return { diver: this.diver, level: this.level, list: [], done: [], dents: 0, caught: this.caught, left: this.phase === 'fly' || this.phase === 'leave' ? this.clock : left, waited: this.waited, score: Math.max(0, Math.min(1, score)), oil: { got, bursts: this.bursts, samples: this.samples } };
  }

  /** A thumb is down: he pumps. It is also how the ship is steered. */
  override hold(on: boolean): void { this.held = on; }
  /** The ship goes where it is dragged, and from there the wind has it again. */
  override steer(x: number): void { if (this.held) this.hand = Math.max(-SKY_LANE, Math.min(SKY_LANE, x)); }
  protected override get heading(): number { return this.hand; }

  override step() {
    if (this.phase === 'leave') { // he has been at it for a while
      this.pressure = this.green + 0.14 + 0.07 * Math.sin(this.time * 2.2);
      for (const [at, e] of [[1, 'oil-call'], [LEAVES - SHARED.tickSeconds, 'oil-answer']] as const) if (this.time < at && this.time + SHARED.tickSeconds >= at) this.events.push(e);
    }
    return super.step().filter((e) => e !== 'frank-off' && e !== 'frank-list' && e !== 'chore'); // those are about his list
  }

  protected override fly(dt: number, passed: (t: number) => boolean): void {
    const { plan } = this;
    this.bother();
    if (this.gust && this.time < this.gust.until) this.hand = Math.max(-SKY_LANE, Math.min(SKY_LANE, this.hand + this.gust.way * plan.gust * dt));
    if (this.held && this.push.x) this.steer(this.hand + this.push.x * SWERVE * 0.6 * dt);

    // The gauge. It does not start to climb again before the hose is back on.
    const was = this.pressure;
    this.pressure = this.loose ? 0 : Math.max(0, was + (this.pumping ? plan.climb : -plan.fall) * dt);
    if (was < this.red && this.pressure >= this.red && this.time > this.warnedAt + 1.5) { this.warnedAt = this.time; this.events.push('hose-red'); }
    if (passed(this.burstAt + SPENT)) this.events.push('hose-back');
    const up = (this.flow * dt) / plan.tank, i = this.tank;
    this.tanks[i] = Math.max(0, this.tanks[i] - up);
    if (this.pressure >= 1) {
      const lost = Math.min(this.tanks[i], 0.12);
      this.tanks[i] -= lost; this.spilled += lost;
      this.pressure = 0; this.bursts++; this.burstAt = this.hitAt = this.time;
      this.events.push('hose-burst');
    }
    if (this.tanks[i] < 1e-6) {
      this.tanks[i] = 0;
      if (this.tank === TANKS) { this.left = this.clock; this.finish('list-done'); return; }
      this.events.push('tank-empty');
      if (i === 0) { this.askedAt = Math.max(this.time, this.call?.offAt ?? 0); this.next = Math.max(this.next, this.time + 5); }
    }
    if (passed(this.askedAt + TALKS.ask)) this.events.push('oil-ask');
    if (passed(this.askedAt + TALKS.count)) this.events.push('oil-count');
    if (passed(this.askedAt + TALKS.rescue)) { this.hurry = true; this.events.push('oil-rescue'); }
    if (passed(this.askedAt + TALKS.knew)) this.events.push('oil-knew');
    if (passed(this.askedAt + TALKS.hurry)) this.events.push('oil-hurry');

    for (const c of this.calls) {
      if (passed(c.ringAt)) this.events.push('ring');
      if (passed(c.onAt)) this.events.push('call-on');
      if (c.caught || this.time < c.onAt + NOTICE || this.time >= c.offAt) continue;
      if (this.pumping) { // they can hear it, and they can see it
        c.caught = 'oil'; c.answered = true; this.caught.push('oil'); this.caughtAt = this.time;
        this.events.push('call-caught');
      } else if (!c.answered) { c.answered = true; this.events.push('call-ok'); }
    }
    if (this.time >= LEAVES + this.seconds) { this.left = 0; this.finish('time-up'); }
  }

  /** The wind, or somebody on the radio. Never both at once, and nobody interrupts when it is about samples. */
  private bother(): void {
    if (this.time < this.next) return;
    const { plan, rng } = this;
    if (!this.turns.length) this.turns = ['ring', 'gust'];
    if (this.turns[0] === 'ring' && this.time > this.askedAt - 1 && this.time < this.askedAt + TALKS.over) this.turns = ['gust', 'ring'];
    let until: number;
    if (this.turns.shift() === 'gust') {
      // Not further away from the pipe if it is already off it.
      const way = Math.abs(this.x) > STRAIGHT ? (this.x > 0 ? -1 : 1) : rng.next() < 0.5 ? -1 : 1;
      until = this.time + plan.blows;
      this.gust = { at: this.time, until, way };
      this.events.push('gust');
    } else {
      if (!this.divers.length) this.divers = rng.shuffle(onGround(this.diver));
      const onAt = this.time + plan.ring;
      until = onAt + TALK;
      this.calls.push({ ringAt: this.time, onAt, offAt: until, diver: this.divers.pop()!, caught: null, answered: false });
    }
    this.next = until + plan.peace[0] + rng.next() * (plan.peace[1] - plan.peace[0]);
  }
}
