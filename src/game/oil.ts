import { EXTRACT_CLOCK, OIL, UNTIMED, type DifficultyId } from './config';
import { FrankRun, type Chore, type Doing, type FlightResult, type FrankEvent } from './frank';
import { onGround } from './squad';

/** One tower of round tanks, and they are emptied from the top. */
export const TANKS = 3;
/** What each of them has with them. It is the only thing anybody asks about. */
export const SAMPLES: Record<string, number> = { Axeboy: 14, Almo: 9, UncleBob: 22, Ballgame68: 17, 'Firo-Argent': 31, Fibi: 12 };

const SPENT = 2.3; // seconds until the hose is back on after a burst
const SLOW = 0.4; // how much comes up with the needle under the green
const HURRY = 1.25; // how much faster it goes once there are samples to fetch
const SKIPS = 0.35; // a line stays at least this long, so one tap is one line
/** What a skilled player has left on the clock. */
const PAR: Record<DifficultyId, number> = { recruit: 1, standard: 60, veteran: 38 };

/** The two moments in which nobody has to do anything but listen: what is said, and for how many seconds. A tap goes on to the next line. */
const BEFORE: [FrankEvent, number][] = [['oil-far', 3.2], ['oil-call', 5], ['oil-answer', 3.4]];
const ABOUT_SAMPLES: [FrankEvent, number][] = [['oil-ask', 4.1], ['oil-count', 4], ['oil-rescue', 3.9], ['oil-knew', 3.4], ['oil-hurry', 2.8]];

/**
 * What Frank is really doing: he is getting E-710 out of a tank at the other end of the planet, and the squad can have a lift
 * when he is done. There is one thing to do. A thumb down pumps, and lifted the pressure falls. Oil comes up while the needle is
 * in the green, whoever is pumping or not; past the red the hose bursts. Nothing starts before the first time somebody pumps,
 * and that first time the hose holds until they let go.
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
  /** What is being said while everything else waits: which line, and since when. */
  story: { lines: [FrankEvent, number][]; at: number; since: number } | null = { lines: BEFORE, at: 0, since: 0 };
  /** When the camera in the cockpit comes on: after the first look at where this is. */
  opensAt = Infinity;
  /** There are samples down there, so now it is a rescue. */
  hurry = false;
  /** The number is out. */
  counted = false;
  /** Somebody has pumped, and somebody has let go in time. */
  started = false; learned = false;
  /** Seconds at the pump, without the talking. The clock counts these. */
  worked = 0;
  private lastFrom = Infinity;
  private warnedAt = -9;
  private readonly plan;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    super(level, seed, diver, wide);
    this.plan = OIL[level];
    this.leaves = Infinity;
  }

  override get seconds(): number { return this.plan.seconds; }
  protected override get fast(): number { return EXTRACT_CLOCK / OIL.standard.seconds; }
  override get waited(): number { return this.worked * this.fast; }
  override get clock(): number {
    if (!this.timed) return Infinity;
    return this.phase === 'leave' || this.phase === 'fly' ? Math.max(0, EXTRACT_CLOCK * (1 - this.worked / this.seconds)) : this.left;
  }
  protected override get cruise(): number { return 0; }
  protected override get heading(): number { return 0; }
  override get chore(): Chore | null { return null; }
  override get at(): number { return 0; }
  /** Which tank is being emptied, or how many there are once all of them are dry. */
  get tank(): number { const i = this.tanks.findIndex((t) => t > 0); return i < 0 ? TANKS : i; }
  get samples(): number { return SAMPLES[this.diver] ?? 11; }
  /** Who says it out loud: they only come for the samples. Almo has always known it. */
  get knower(): string { return onGround(this.diver).includes('Almo') ? 'Almo' : this.diver; }
  /** Which line is being said. */
  get line(): FrankEvent | null { return this.story ? this.story.lines[this.story.at][0] : null; }
  private get drift(): number { return this.tank === TANKS - 1 ? this.plan.drift * Math.sin((this.worked - this.lastFrom) * 1.1) : 0; }
  get green(): number { return this.plan.green + this.drift; }
  get red(): number { return this.plan.red + this.drift; }
  /** Time to let go: there is just enough left for a thumb to do it. */
  get near(): boolean { return this.held && this.pressure > this.red - this.plan.climb * 0.5; }
  /** The hose is off, and Frank is putting it back on. */
  get loose(): boolean { return this.time < this.burstAt + SPENT; }
  get pumping(): boolean { return this.phase === 'leave' ? true : this.phase === 'fly' && this.held && !this.loose && !this.story; }
  /** How much is coming up, where 1 is as it should be. */
  get flow(): number {
    if (this.phase === 'leave') return 1;
    if (this.loose || this.story || this.phase !== 'fly' || this.tank === TANKS || this.pressure < 0.04) return 0;
    return (this.pressure >= this.green ? 1 : SLOW * (this.pressure / this.green)) * (this.hurry ? HURRY : 1);
  }
  /** How much of all of it is on board, 0 to 1. */
  get got(): number { return (TANKS - this.tanks.reduce((a, b) => a + b, 0) - this.spilled) / TANKS; }
  /** He looks like a pilot for as long as anybody is looking. */
  override get flying(): boolean { return (this.phase !== 'fly' && this.phase !== 'leave') || !!this.call; }
  override get onStick(): boolean { return this.flying; }
  override get doing(): Doing | null { return this.flying ? null : 'oil'; }

  override get result(): FlightResult {
    const { left, got } = this, pay = left > 0 ? 0.4 + 0.6 * (this.timed ? Math.min(1, left / PAR[this.level]) : UNTIMED) : 0.45 * got;
    const score = pay * (0.6 + 0.4 * got);
    return { diver: this.diver, level: this.level, list: [], done: [], dents: 0, caught: [], left: this.phase === 'fly' || this.phase === 'leave' ? this.clock : left, waited: this.waited, score: Math.max(0, Math.min(1, score)), oil: { got, bursts: this.bursts, samples: this.samples } };
  }

  /** A thumb is down: he pumps. While somebody talks it goes on to the next line. */
  override hold(on: boolean): void {
    if (this.story) { if (on) this.skip(); this.held = false; return; }
    if (this.held && !on && this.pressure >= this.green) this.learned = true;
    this.held = on;
    if (on && this.phase === 'fly') this.started = true;
  }
  /** There is nothing to steer here. */
  override steer(): void {}

  skip(): void {
    const s = this.story;
    if (!s || this.time < s.since + SKIPS) return;
    s.lines = s.lines.map(([e, long], i) => [e, i === s.at ? 0 : long]);
  }

  tell(lines: [FrankEvent, number][]): void {
    this.story = { lines, at: 0, since: this.time }; this.held = false; this.pressure = 0;
    this.say(lines[0]);
  }
  private say([line, long]: [FrankEvent, number]): void {
    this.events.push(line);
    if (line === 'oil-call') this.opensAt = this.time;
    if (line === 'oil-count') this.counted = true;
    if (line === 'oil-rescue') this.hurry = true;
    // Whoever is talking down there is on the screen.
    if (line === 'oil-count' || line === 'oil-knew') this.calls.push({ ringAt: this.time, onAt: this.time, offAt: this.time + long, diver: line === 'oil-count' ? this.diver : this.knower, caught: null, answered: true });
  }

  override step() {
    const s = this.story;
    if (s) {
      if (this.time === 0) this.events.push(s.lines[0][0]);
      if (this.time >= s.since + s.lines[s.at][1]) {
        for (const c of this.calls) c.offAt = Math.min(c.offAt, this.time);
        if (++s.at < s.lines.length) { s.since = this.time; this.say(s.lines[s.at]); }
        else { this.story = null; if (this.phase === 'leave') this.leaves = this.time; }
      }
    }
    if (this.phase === 'leave') this.pressure = this.green + 0.14 + 0.07 * Math.sin(this.time * 2.2); // he has been at it for a while
    const was = this.phase, out = super.step().filter((e) => e !== 'frank-off' && e !== 'frank-list' && e !== 'chore'); // those are about his list
    if (was === 'leave' && this.phase === 'fly') this.pressure = 0;
    return out;
  }

  protected override fly(dt: number, passed: (t: number) => boolean): void {
    if (passed(this.burstAt + SPENT)) this.events.push('hose-back');
    if (this.story || !this.started) return;
    this.worked += dt;
    const { plan } = this, was = this.pressure;
    this.pressure = this.loose ? 0 : Math.max(0, was + (this.pumping ? plan.climb : -plan.fall) * dt);
    if (!this.learned) this.pressure = Math.min(this.pressure, 0.97);
    if (was < this.red && this.pressure >= this.red && this.time > this.warnedAt + 1.5) { this.warnedAt = this.time; this.events.push('hose-red'); }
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
      if (this.tank === TANKS - 1) this.lastFrom = this.worked;
      if (i === 0) this.tell(ABOUT_SAMPLES);
    }
    if (this.worked >= this.seconds) { this.left = 0; this.finish('time-up'); }
  }
}

