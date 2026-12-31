import { CartRun, HALL, type Block, type Script } from './cart';
import { HAUL, UNTIMED, type AskRules, type DifficultyId } from './config';
import type { HaulTale, LoadResult } from './load';

/** How much of what it can take each knock uses up. */
const KNOCK: Record<Block['kind'], number> = { crates: 1, tools: 0.8, door: 0.55, crew: 0.4 };
const SWERVE = { over: 10.5, much: 0.09 }; // a sideways pull above this shakes it as well
const FORGETS = { after: 1.2, pace: 0.07 }; // it calms down again, slowly
/** Seconds after the cart stands still, if it is not armed: when somebody pats it, when they do it again, when it has calmed down, and when the picture changes. */
export const PATS = [1.0, 1.32], CALMS = 1.72;
const LEAVES = { calm: 2.85, armed: 0.65 };
/** Meters before the end of the hall at which whoever waits there has heard enough. */
const FLEES = 15;
/** Meters of hall that the countdown is good for. With more than that to go, it starts a little higher. */
const REACH = 44;
/** What a knock takes off the screen where time does not. */
const TICK = 3, TEN = 10;
/** Less than this on its screen when it leaves, and it goes off above the clouds. */
export const SKY = 1.2;
/** Seconds after the screen says zero: when the ship is seen from outside, when it goes, and when there is a new one. */
export const CUT = 1.05, GOES = 2.2, COMES = 4.5;

const BOMBS: Omit<Script, keyof AskRules> = {
  first: { title: 'Launch Hellbomb?', line: 'It is in a good mood. Please keep your voice down.', yes: 'Launch', no: 'Cancel' },
  second: { title: 'Was it bumped on the way?', line: 'Be honest. It was there.', yes: 'It was fine', no: 'Start over' },
  more: [
    { title: 'Is anyone here under 12?', line: 'The label is very clear about children.', yes: 'All grown up', no: 'I am 11' },
    { title: 'Return it to storage?', line: 'Storage has locked its door.', yes: 'Launch it', no: 'Return it' },
    { title: 'Did you say goodbye?', line: 'It likes that.', yes: 'Goodbye', no: 'Not yet' },
    { title: 'Are you sure?', line: 'The bomb is sure.', yes: 'Very sure', no: 'Not sure' },
  ],
  last: { title: 'Keep it on the ship?', line: 'Read carefully, Ship Master.', yes: 'No', no: 'Yes' }, // here the button that says no is the one that launches
};
/** The one box that is left when it beeps. */
const BEEPS = { title: 'Launch Hellbomb?', line: 'This box detects beeping. Beeping is not a reason to skip a box.', yes: 'Launch', no: 'Cancel' };

/**
 * A Portable Hellbomb on the cart. Knock it about too much and it starts to count, and nothing makes it stop: then it
 * has to be off the ship before it gets to zero. Everybody runs, the doors fly open, and the cart goes a lot faster.
 * Whoever waits at the pod does not stay for that. Get it there before it has had enough, and they pat it until it is
 * calm again: it leaves without a beep. Same seed and same input, same run.
 */
export class HaulRun extends CartRun {
  /** 0 to 1: how upset it is. At 1 it starts. */
  shock = 0;
  armedAt = Infinity;
  /** What its screen started at. */
  fuse: number;
  /** When whoever waits at the pod ran for it. */
  fledAt = Infinity;
  /** And how many meters the cart still had to go then. */
  fledFrom = 0;
  /** Somebody has talked it down. */
  calmed = false;
  bumps = 0;
  /** What was on its screen when it left the ship. */
  left = 0;
  end: HaulTale['end'] | null = null;
  doneAt = Infinity;
  /** Knocks since it started, for a bomb that only counts those. */
  private knocks = 0;
  private shookAt = -9;
  private beepAt = -9;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    super(level, seed, diver, wide, 'portablehellbomb', HAUL[level], { ...BOMBS, ...HAUL[level] });
    this.fuse = this.seconds === Infinity ? TEN : HAUL[level].fuse;
  }

  get armed(): boolean { return this.time >= this.armedAt; }
  /** The number on its screen. */
  get count(): number {
    if (!this.armed) return this.fuse;
    return Math.max(0, this.fuse - (this.seconds === Infinity ? TICK * this.knocks : this.time - this.armedAt));
  }
  override get secondsLeft(): number { return this.phase === 'pod' ? this.left : this.armed ? this.count : super.secondsLeft; }
  override get rollsIn(): number { return this.armed ? LEAVES.armed : LEAVES.calm; }
  // A bang takes its time, wherever it is.
  override get ended(): boolean { return this.end === 'boom' ? this.time >= this.doneAt + 5.3 : super.ended && (this.end !== 'sky' || this.pod.time > this.pod.shutAt + 2.1); }
  override get over(): boolean { return this.end === 'boom' ? this.time >= this.doneAt + 8.9 : super.over && (this.end !== 'sky' || this.pod.time > this.pod.shutAt + 4.8); }
  override get dark(): number { return this.phase === 'boom' ? 0 : super.dark; }
  /** Seconds since it reached the end of the hall. */
  get standing(): number { return this.phase === 'in' ? this.time - this.since : 0; }
  /** 0 to 1: how white the picture is, when it goes off. */
  get flash(): number {
    if (this.end !== 'boom') return 0;
    const t = this.time - this.doneAt, ease = (a: number, b: number) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
    return ease(0.55, 0.78) * (1 - ease(CUT, CUT + 0.28));
  }
  /** There is no ship around it anymore, so it is seen from outside. */
  get outside(): boolean { return this.end === 'boom' && this.time > this.doneAt + CUT; }
  override get atPod(): boolean { return super.atPod || (this.phase === 'boom' && this.blewAt === 'ask'); }
  private blewAt: CartRun['phase'] = 'roll';

  override get result(): LoadResult {
    const { left, bumps, armed, end } = this, timed = this.seconds < Infinity, spare = timed ? Math.min(1, left / (armed ? this.fuse * 0.6 : this.seconds * 0.28)) : UNTIMED, neat = Math.max(0, 1 - bumps / 4);
    const missing = end === 'boom' || end === 'sky' ? ['bomb' as const] : super.result.missing;
    const score = end === 'boom' || (missing.length && end !== 'sky') ? 0 : end === 'sky' ? 0.2 : armed ? 0.25 + 0.1 * neat + 0.3 * spare : 0.5 + 0.15 * neat + 0.3 * spare;
    return { cargo: 'portablehellbomb', diver: this.diver, missing, total: 1, seconds: null, late: this.late, score, haul: { end: end ?? 'sent', left, bumps, armed, asked: this.blewAt === 'ask', timed } };
  }

  protected override clock(passed: (t: number) => boolean): void {
    const { end, doneAt, time: t } = this, due = (at: number) => passed(doneAt + at);
    if (end && end !== 'sent' && !this.told && this.ended) { this.told = true; this.events.push('bomb-told'); } // the screen has to hear that there is something to say
    if (end === 'boom') {
      if (this.y < this.length) { this.speed *= 0.93; this.y += this.speed / 60; }
      if (due(0.6)) this.events.push('bomb-gone');
      if (due(GOES)) this.events.push('ship-gone');
      if (due(COMES)) this.events.push('ship-new');
      return;
    }
    if (this.phase === 'roll' && t - this.shookAt > FORGETS.after && !this.armed) this.shock = Math.max(0, this.shock - FORGETS.pace / 60);
    if (this.phase === 'in' && !this.armed) {
      if (PATS.some((p) => passed(this.since + p))) this.events.push('bomb-pat');
      if (passed(this.since + CALMS)) { this.calmed = true; this.shock = 0; this.events.push('bomb-calm'); }
    }
    if (this.armed) {
      const n = this.count, every = this.seconds === Infinity || n > 5 ? 1 : n > 2 ? 0.5 : 0.25;
      if (t - this.beepAt >= every - 1e-6 && this.phase !== 'pod') { this.beepAt = t; this.events.push('bomb-beep'); }
      if (n <= 0 && this.phase !== 'pod') this.blow();
      if (this.fledAt === Infinity && this.length - this.y < FLEES) { this.fledAt = t; this.fledFrom = this.length - this.y; this.events.push('bomb-flee'); }
    } else super.clock(passed); // the pod does not wait forever, just as for any other backpack
    if (this.end === 'sky' && this.pod.time - this.pod.shutAt > 1.7 && !this.burst) { this.burst = true; this.events.push('bomb-sky'); }
    this.pod.bomb = { count: this.count, armed: this.armed, calmed: this.calmed, beeped: t - this.beepAt };
  }
  private burst = false;
  private told = false;
  /** Seconds since the last beep. */
  get beeped(): number { return this.time - this.beepAt; }

  private arm(): void {
    if (this.armed) return;
    const { sprint, fuse } = HAUL[this.level];
    if (this.seconds < Infinity) this.fuse = fuse + Math.ceil(Math.max(0, this.length - this.y - REACH) / sprint);
    this.armedAt = this.beepAt = this.time; this.shock = 1; this.top = sprint;
    this.questions.splice(0, this.questions.length, { ...BEEPS, flip: this.questions[0].flip });
    this.events.push('bomb-armed');
  }

  private blow(): void {
    this.blewAt = this.phase;
    this.end = 'boom'; this.phase = 'boom'; this.doneAt = this.time;
    this.left = 0; this.vx = 0;
    this.events.push('bomb-zero');
  }

  protected override roll(dt: number): void {
    super.roll(dt);
    if (this.armed) this.speed += (this.top - this.speed) * Math.min(1, dt * 1.4); // nobody has to be told to push
  }
  protected override swing(dt: number, pull: number): void {
    super.swing(dt, pull);
    if (this.phase === 'roll' && !this.armed) this.shake(Math.max(0, Math.abs(pull) - SWERVE.over) * SWERVE.much * dt);
  }

  private shake(much: number): void {
    if (much <= 0) return;
    this.shookAt = this.time;
    this.shock = Math.min(1, this.shock + much * HAUL[this.level].touchy);
    if (this.shock >= 1) this.arm();
  }

  protected override meet(b: Block, dt: number): void {
    if (!this.armed || b.kind === 'crates' || b.kind === 'tools') return super.meet(b, dt);
    // Everybody gets out of the way, and so do the doors.
    const near = b.y - this.y < 24;
    if (b.kind === 'door') { if (near) { b.from = Math.max(-HALL.half - 0.3, b.from - 5.5 * dt); b.to = Math.min(HALL.half + 0.3, b.to + 5.5 * dt); } return; }
    if (b.hitAt !== null || !near) return;
    const x = (b.from + b.to) / 2, side = Math.abs(x) > 0.15 ? Math.sign(x) : Math.sign(b.pace) || 1, wall = HALL.half - 0.12, go = Math.min(wall, Math.abs(x) + 4.2 * dt) * side - x;
    b.pace = side * 4.2; b.from += go; b.to += go;
  }

  protected override bump(b: Block, side: number): void {
    const was = this.armed;
    super.bump(b, side);
    this.bumps++;
    if (was) { this.knocks++; this.events.push('bomb-hit'); if (this.count <= 0) this.blow(); }
    else this.shake(KNOCK[b.kind]);
  }
  /** It is strapped down, and there is nothing on top of it. */
  protected override drop(): void { this.sway *= 0.3; this.lean *= 0.6; }

  protected override unload(): void {
    super.unload();
    if (this.armed) this.askedAt = this.time + 0.25;
  }

  protected override send(): void {
    this.left = this.secondsLeft;
    super.send();
    this.end = this.armed && this.seconds < Infinity && this.left < SKY ? 'sky' : 'sent';
  }
}
