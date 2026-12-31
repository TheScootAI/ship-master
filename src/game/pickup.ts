import { STRATAGEMS, type Arrow } from './stratagems';
import type { DifficultyId } from './config';
import type { Rng } from './rng';

/**
 * The last code of a mission. The squad sends it when it wants to go home, and nobody can know it by heart,
 * because it is made up on the spot. It has to go in once, and then you call Frank.
 */
export const PICKUP = {
  /** How long the code is. */
  arrows: { recruit: 5, standard: 6, veteran: 7 } as Record<DifficultyId, number>,
  /** Seconds before the first arrow comes in over the radio, and between two of them. */
  lead: 1.5, each: 0.24,
  /** The phone rings, Frank picks up and says something, and off he goes. */
  rings: 2.3, talks: 3.6,
  /** The phone comes up under your thumb, and the tap of the last arrow is not a call. */
  thumb: 0.4,
};
const ARROWS: readonly Arrow[] = ['up', 'down', 'left', 'right'];
export type PickupEvent = 'extract-call' | 'extract-arrow' | 'extract-known' | 'extract-ready' | 'pickup-ring' | 'pickup-yes';

const starts = (long: readonly Arrow[], short: readonly Arrow[]) => short.every((a, i) => long[i] === a);
/** Whether somebody who knows the stratagems could take one for the other: the same, or the beginning of it. */
export const clashes = (code: readonly Arrow[]): boolean => STRATAGEMS.some((s) => starts(s.code, code) || starts(code, s.code));

/** Different every time, never a real stratagem, and never one long row of the same arrow. */
export function randomCode(rng: Rng, length: number): Arrow[] {
  for (;;) {
    const code = Array.from({ length }, () => ARROWS[rng.int(4)]);
    if (new Set(code).size >= 3 && !code.some((a, i) => a === code[i + 1] && a === code[i + 2]) && !clashes(code)) return code;
  }
}

export class Pickup {
  readonly code: readonly Arrow[];
  entered: Arrow[] = [];
  time = 0;
  /** Listening to the squad and putting the code in, ready to call, and on the phone. */
  phase: 'code' | 'ready' | 'calling' = 'code';
  /** When the phone started to ring. */
  calledAt = 0;
  over = false;
  private readyAt = 0;
  private heard = 0;

  constructor(level: DifficultyId, rng: Rng, /** Who sends it. */ readonly diver: string, /** From the Codes screen. */ readonly practice = false, /** Frank turns out to be pumping oil, and not to be at his list. */ readonly oil = false) { this.code = randomCode(rng, PICKUP.arrows[level]); }

  /** How many arrows have come in. */
  get arrived(): number { return this.heard; }
  get answered(): boolean { return this.phase === 'calling' && this.time >= this.calledAt + PICKUP.rings; }

  step(dt: number): PickupEvent[] {
    const seen: PickupEvent[] = [], was = this.time;
    if (!was) seen.push('extract-call');
    this.time += dt;
    if (this.heard < this.code.length && this.time >= PICKUP.lead + this.heard * PICKUP.each) seen.push(++this.heard === this.code.length ? 'extract-known' : 'extract-arrow');
    if (this.phase === 'calling') {
      const answer = this.calledAt + PICKUP.rings;
      if (was < answer && this.time >= answer) seen.push('pickup-yes');
      this.over = this.time >= answer + PICKUP.talks;
    }
    return seen;
  }

  /** An arrow on the pad. One that has not come in yet cannot be right or wrong. */
  press(dir: Arrow): 'arrow' | 'wrong-arrow' | 'extract-ready' | null {
    if (this.phase !== 'code' || this.entered.length >= this.heard) return null;
    if (this.code[this.entered.length] !== dir) { this.entered = []; return 'wrong-arrow'; }
    this.entered = [...this.entered, dir];
    if (this.entered.length < this.code.length) return 'arrow';
    this.phase = 'ready';
    this.readyAt = this.time;
    return 'extract-ready';
  }

  /** You pick up the phone. */
  call(): PickupEvent | null {
    if (this.phase !== 'ready' || this.time < this.readyAt + PICKUP.thumb) return null;
    this.phase = 'calling';
    this.calledAt = this.time;
    return 'pickup-ring';
  }
}
