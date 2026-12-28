import { SHARED, STACK, UNTIMED, type DifficultyId } from './config';
import { Rng } from './rng';

export type StackEvent = 'bricks-drop' | 'bricks-land' | 'bricks-perfect' | 'bricks-break' | 'bricks-miss' | 'launcher-on' | 'launcher-miss' | 'wall-test' | 'wall-bang' | 'wall-down' | 'wall-away';

/** One course of bricks, from here to there. */
export interface Course { from: number; to: number; at: number; perfect: boolean }
/** Bricks that had nothing under them. */
export interface Rubble { from: number; to: number; row: number; side: -1 | 1; at: number; /** The whole course went past the wall. */ whole: boolean }

export interface StackResult {
  diver: string;
  courses: number; total: number;
  perfect: number;
  /** Whether the grenade launcher stands on it. */
  launcher: boolean;
  /** For everybody behind the wall, how much of the wall is in front of them, 0 to 1. */
  cover: number[];
  /** Those it covers all the way up. */
  saved: number;
  score: number;
}

export const OPENS = 1.2;
/** How wide the whole wall is, how high a course and how long a brick, in meters. */
export const WALL = 3, COURSE = 0.24, BRICK = 0.375;
/** Courses in a wall: just enough for somebody who stands up straight behind it. */
export const COURSES = 7;
/** Where the crew stands behind it. */
export const CREW = [-1.17, -0.39, 0.39, 1.17];
/** How far behind the wall they stand, and how tall they are. */
export const BEHIND = 0.75, TALL = 1.72;
const SHOULDERS = 0.2;
/** Where the grenade goes off, as far as its soot is concerned: how high, and how far in front of the wall. */
export const BLAST = { up: 0.15, far: 5 };
/** Half of the launcher's foot. */
export const FOOT = 0.27;
export const FALL = 0.32; // seconds from the crane to the wall
const FETCH = 0.55, SLIP = 0.75; // seconds until the crane has the next course, and after a miss
const STUB = 0.16; // less than this is a miss
const LONGER = BRICK / 2; // what a perfect one after another perfect one adds
/** Seconds from the end of the building until the grenade goes off, and after that until the wall sinks, until it is told, until the pod goes and until it is all over. */
export const FUSE = 2, SINKS = 1.5, TOLD = 2.7, AWAY = 3.6, OVER = 6;
const FASTER = 0.6;

/**
 * A Grenadier Battlement is a wall that comes down from the sky, and somebody has to lay its bricks. The crane swings a
 * course from side to side: tap to let go. What hangs over breaks off, and the next course is that much shorter. The
 * launcher goes on top. Then somebody throws a grenade at it, with the crew behind it. Same seed and same input, same run.
 */
export class StackRun {
  readonly kind = 'stack';
  readonly seconds: number;
  readonly rules;
  time = 0;
  /** What the crane has: bricks, then the launcher. Then comes the test. */
  phase: 'bricks' | 'launcher' | 'test' = 'bricks';
  courses: Course[] = [];
  rubble: Rubble[] = [];
  /** Where the crane is, and how wide its load. */
  x = 0;
  width = WALL;
  /** When it let go, or null while it swings. */
  letGoAt: number | null = null;
  /** When the crane has something again. */
  readyAt = OPENS;
  misses = 0;
  /** Perfect ones after each other. */
  row = 0;
  perfect = 0;
  launcher: { x: number; at: number; stands: boolean } | null = null;
  testAt = Infinity;
  private swing: number;
  private way: number;
  private events: StackEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, readonly diver: string) {
    this.rules = STACK[level];
    this.seconds = this.rules.seconds;
    const rng = new Rng(seed);
    this.way = rng.int(2) ? 1 : -1;
    this.swing = -Math.PI / 2;
    this.x = this.rules.reach * this.way * -1;
  }

  get timed(): boolean { return this.seconds !== Infinity; }
  get open(): boolean { return this.time >= OPENS && this.phase !== 'test'; }
  get secondsLeft(): number { return this.timed ? Math.max(0, Math.min(this.seconds, OPENS + this.seconds - Math.min(this.time, this.testAt))) : Infinity; }
  /** The course that the next one has to land on. The first one lands on the lift, which is just as wide as the wall. */
  get under(): { from: number; to: number } { return this.courses.at(-1) ?? { from: -WALL / 2, to: WALL / 2 }; }
  /** Something hangs from the crane, and may be let go. */
  get loaded(): boolean { return this.open && this.letGoAt === null && this.time >= this.readyAt; }
  /** When the grenade goes off. */
  get bangAt(): number { return this.testAt + FUSE; }
  /** Seconds since the wall went down its shaft. Below zero: not yet. */
  get sinking(): number { return this.time - this.bangAt - SINKS; }
  get ended(): boolean { return this.time >= this.bangAt + TOLD; }
  get over(): boolean { return this.time >= this.bangAt + OVER; }

  /** How high the wall is here, in courses. */
  heightAt(x: number): number { let n = 0; this.courses.forEach((c, i) => { if (x >= c.from && x <= c.to) n = i + 1; }); return n; }
  /** Whether the wall is between the grenade and this place, which is `z` meters behind it. */
  hidden(x: number, y: number, z: number): boolean { const k = BLAST.far / (BLAST.far + z); return BLAST.up + (y - BLAST.up) * k <= this.heightAt(x * k) * COURSE; }
  /** How much of whoever stands here has the wall in front of it, 0 to 1. */
  cover(x: number): number { let n = 0; for (let i = 0; i < 5; i++) for (let j = 0; j < 12; j++) n += +this.hidden(x + (i / 2 - 1) * SHOULDERS, ((j + 0.5) / 12) * TALL, BEHIND); return n / 60; }

  get result(): StackResult {
    const cover = CREW.map((x) => this.cover(x)), mean = cover.reduce((a, b) => a + b, 0) / cover.length, launcher = !!this.launcher?.stands;
    const used = Math.min(this.time, this.testAt) - OPENS, spare = !this.timed ? UNTIMED : launcher ? Math.max(0, Math.min(1, (1 - used / this.seconds) / (1 - FASTER))) : 0;
    return { diver: this.diver, courses: this.courses.length, total: COURSES, perfect: this.perfect, launcher, cover, saved: cover.filter((c) => c > 0.99).length, score: 0.65 * mean + 0.15 * +launcher + 0.2 * spare * mean };
  }

  /** Let go. */
  drop(): void {
    if (!this.loaded) return;
    this.letGoAt = this.time;
    this.events.push('bricks-drop');
  }

  /** One fixed tick. Returns what happened in it. */
  step(): StackEvent[] {
    const dt = SHARED.tickSeconds, was = this.time;
    this.time += dt;
    const { time: t } = this, passed = (at: number) => was < at && t >= at;
    if (this.phase !== 'test') {
      if (this.letGoAt === null) {
        if (t >= this.readyAt) {
          const [first, more] = this.rules.swing;
          this.swing += dt * (first + more * this.courses.length);
          this.x = Math.sin(this.swing) * this.rules.reach * this.way;
        }
      } else if (t >= this.letGoAt + FALL) this.land();
      if (this.timed && t >= OPENS + this.seconds && this.letGoAt === null) this.test();
    }
    if (passed(this.bangAt)) this.events.push('wall-bang');
    if (passed(this.bangAt + SINKS)) this.events.push('wall-down');
    if (passed(this.bangAt + AWAY)) this.events.push('wall-away');
    const happened = this.events;
    this.events = [];
    return happened;
  }

  private land(): void {
    const { time: t, under, width } = this;
    this.letGoAt = null;
    if (this.phase === 'launcher') {
      const stands = this.x > under.from + FOOT * 0.4 && this.x < under.to - FOOT * 0.4;
      this.launcher = { x: stands ? Math.max(under.from + FOOT, Math.min(under.to - FOOT, this.x)) : this.x, at: t, stands };
      if (under.to - under.from < 2 * FOOT && stands) this.launcher.x = (under.from + under.to) / 2;
      this.events.push(stands ? 'launcher-on' : 'launcher-miss');
      return this.test();
    }
    const row = this.courses.length, middle = (under.from + under.to) / 2, off = this.x - middle;
    if (Math.abs(off) <= this.rules.perfect) {
      this.row++; this.perfect++;
      // Two in a row, and the mason has time for half a brick on the shorter side.
      let { from, to } = under;
      if (this.row > 1 && to - from < WALL) { const l = Math.min(LONGER, from + WALL / 2), r = Math.min(LONGER, WALL / 2 - to); if (l > r) from -= l; else to += r; }
      this.lay({ from, to, at: t, perfect: true }, 'bricks-perfect');
      return;
    }
    this.row = 0;
    const a = this.x - width / 2, b = this.x + width / 2, from = Math.max(a, under.from), to = Math.min(b, under.to), side = off < 0 ? -1 : 1;
    if (to - from < STUB) {
      this.misses++;
      this.rubble.push({ from: a, to: b, row, side, at: t, whole: true });
      this.next(SLIP); this.events.push('bricks-miss');
      return;
    }
    this.rubble.push(side < 0 ? { from: a, to: from, row, side, at: t, whole: false } : { from: to, to: b, row, side, at: t, whole: false });
    this.lay({ from, to, at: t, perfect: false }, 'bricks-land');
    this.events.push('bricks-break');
  }
  private lay(c: Course, e: StackEvent): void {
    this.courses.push(c); this.width = c.to - c.from;
    this.events.push(e);
    if (this.courses.length === COURSES) { this.phase = 'launcher'; this.width = FOOT * 2; }
    this.next(FETCH);
  }
  /** The crane comes back with more, from the other side. */
  private next(after: number): void {
    this.readyAt = this.time + after; this.swing = -Math.PI / 2; this.way = -this.way; this.x = -this.rules.reach * this.way;
  }
  private test(): void { this.phase = 'test'; this.testAt = this.time; this.events.push('wall-test'); }
}
