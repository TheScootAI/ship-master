import { BeatRun, type How } from './beat';
import { INTRO } from './skirmish';
import { RHYTHM, type DifficultyId } from './config';
import type { Arrow } from './stratagems';

export const LANES: Arrow[] = ['left', 'down', 'up', 'right'];
const LEAD_IN = 4; // beats before the first arrow lands
const FALLS = 0.13; // seconds from the tap to the burst
const BLAST = { perfect: 4.8, good: 3.2, stray: 3.4 }; // meters

export interface Burst { x: number; y: number; at: number; radius: number; how: How }

/**
 * Orbital Airburst as a rhythm game. Arrows fall to the beat; each one tapped
 * on time bursts a shell over the thickest crowd in its quarter of the map.
 */
export class RhythmRun extends BeatRun<(typeof RHYTHM)[DifficultyId]> {
  readonly kind = 'rhythm';
  /** Shells fired so far, burst or about to. */
  readonly bursts: Burst[] = [];
  private burst = 0;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) { super(level, seed, diver, wide, RHYTHM[level]); }

  /** Writes the tune: steady at first, then more and more between the beats. */
  protected write(beat: number): void {
    const { rules, rng } = this;
    let last = -1, same = 0;
    const add = (b: number, not = -1) => {
      let lane = rng.int(4);
      while (lane === not || (lane === last && same > 0)) lane = rng.int(4);
      same = lane === last ? same + 1 : 0;
      last = lane;
      this.notes.push({ at: INTRO + b * beat, lane, judged: null, judgedAt: 0 });
      return lane;
    };
    for (let b = LEAD_IN; b < rules.beats; b++) {
      const through = (b - LEAD_IN) / (rules.beats - LEAD_IN), end = b === rules.beats - 1;
      if (!end && b % 8 === 7 && through < 0.8) continue; // a breath at the end of each line
      const lane = add(b);
      if (rules.pairs && (end || (b % 4 === 0 && rng.next() < rules.pairs * 2 * through))) add(b, lane);
      if (!end && rng.next() < rules.between * (0.3 + 1.1 * through)) add(b + 0.5);
    }
  }

  protected fire(lane: number, how: How): void {
    if (how !== 'stray') this.events.push('note-hit'); // heard at once, so the tune stays in time; the burst follows
    const at = how === 'stray' ? this.besideDiver(((lane + 0.5) / 4) * this.width) : this.crowdIn(lane, BLAST[how]);
    if (at) this.bursts.push({ x: at.x, y: at.y, at: this.time + FALLS, radius: BLAST[how], how });
  }

  /** The best place to burst for this lane: the most bots, and no diver under it if that can be helped. */
  private crowdIn(lane: number, radius: number): { x: number; y: number } | null {
    const live = this.bots.filter((b) => b.diedAt === null && this.onMap(b)), left = (lane / 4) * this.width, right = left + this.width / 4;
    const mine = live.filter((b) => b.x >= left && b.x <= right);
    let best: { x: number; y: number } | null = null, most = -Infinity;
    for (const b of mine.length ? mine : live) {
      let worth = live.filter((q) => Math.hypot(q.x - b.x, q.y - b.y) < radius).length;
      if (this.divers.some((d) => d.burnedAt === null && Math.hypot(d.x - b.x, d.y - b.y) < radius + 0.6)) worth -= 50;
      if (worth > most) { most = worth; best = { x: b.x, y: b.y }; }
    }
    if (!best || most > 0) return best;
    // Every crowd has a diver in it: burst on the far side of the bots.
    const d = [...this.divers].sort((a, b) => Math.hypot(a.x - best!.x, a.y - best!.y) - Math.hypot(b.x - best!.x, b.y - best!.y))[0];
    const dx = best.x - d.x, dy = best.y - d.y, far = Math.hypot(dx, dy) || 1, push = Math.max(0, radius + 0.8 - far);
    return { x: best.x + (dx / far) * push, y: best.y + (dy / far) * push };
  }

  protected land(): void {
    for (; this.burst < this.bursts.length && this.bursts[this.burst].at <= this.time; this.burst++) this.goOff(this.bursts[this.burst]);
  }

  /** Shrapnel: everyone out in the open under it is finished. A stray bursts too high for armor, so guessing never pays. */
  private goOff(s: Burst): void {
    this.events.push(s.how === 'stray' ? 'stray' : s.how === 'good' ? 'airburst-weak' : 'airburst');
    if (s.how !== 'stray') for (const b of this.bots) if (b.diedAt === null && Math.hypot(b.x - s.x, b.y - s.y) < s.radius) this.kill(b);
    for (const d of this.divers) if (d.burnedAt === null && Math.hypot(d.x - s.x, d.y - s.y) < s.radius * 0.85) this.burnDiver(d);
  }
}
