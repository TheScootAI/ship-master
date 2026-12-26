import { RHYTHM, type DifficultyId } from './config';
import { INTRO, Skirmish, type RunResult } from './skirmish';
import type { Arrow } from './stratagems';

export const LANES: Arrow[] = ['left', 'down', 'up', 'right'];
const LEAD_IN = 4; // beats before the first arrow lands
const FALLS = 0.13; // seconds from the tap to the burst
const NEAR_MISS = 0.32; // a tap this close to an arrow was meant for it
const BLAST = { perfect: 4.8, good: 3.2, stray: 3.4 }; // meters
const WAVES = 0.6; // share of the bots that walk in while the tune plays

export type Judged = 'perfect' | 'good' | 'miss';
export interface Note { at: number; lane: number; judged: Judged | null; judgedAt: number }
export interface Burst { x: number; y: number; at: number; radius: number; how: keyof typeof BLAST }

/**
 * Orbital Airburst as a rhythm game. Arrows fall to the beat; each one tapped
 * on time bursts a shell over the thickest crowd in its quarter of the map.
 * Tap at nothing and the shell goes wild, right by a diver.
 */
export class RhythmRun extends Skirmish {
  readonly kind = 'rhythm';
  readonly rules;
  readonly notes: Note[] = [];
  /** Shells fired so far, burst or about to. */
  readonly bursts: Burst[] = [];
  /** Which beat is playing, and the lane of the last shell: they pick the notes of the tune. */
  beat = -1;
  lane = 0;
  streak = 0;
  best = 0;
  /** What the last tap was, for the readout. */
  call: { text: string; lane: number; good: boolean; at: number } | null = null;
  private burst = 0;
  private late: { bot: number; at: number }[] = [];

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) {
    const rules = RHYTHM[level], beat = 60 / rules.bpm;
    super(level, seed, diver, wide, { seconds: rules.beats * beat + 0.25, bots: rules.bots, groups: 5, after: 0.7 });
    this.rules = rules;
    this.write(beat);
    // Some of the bots are not there yet: they come over the edges of the map.
    const { width: w, height: h, rng } = this, crowd = rng.shuffle(this.bots.map((_, i) => i)).slice(0, Math.round(this.bots.length * WAVES));
    crowd.forEach((bot, i) => {
      const side = rng.int(3), along = 0.1 + rng.next() * 0.8, out = 3 + rng.next() * 3;
      Object.assign(this.bots[bot], side === 0 ? { x: w * along, y: -out } : { x: side === 1 ? -out : w + out, y: h * along });
      this.late.push({ bot, at: INTRO + (i / crowd.length) * this.seconds * 0.84 });
    });
  }

  /** Writes the tune: steady at first, then more and more between the beats. */
  private write(beat: number): void {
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

  tap(lane: number): void {
    if (this.time < INTRO || this.time >= this.offAt) return;
    const open = this.notes.filter((n) => n.lane === lane && !n.judged).map((n) => ({ n, off: this.time - n.at }));
    const spent = this.notes.some((n) => n.lane === lane && n.judged === 'miss' && Math.abs(this.time - n.at) < NEAR_MISS);
    const hit = open.sort((a, b) => Math.abs(a.off) - Math.abs(b.off))[0], off = hit ? Math.abs(hit.off) : Infinity;
    this.lane = lane;
    if (off <= this.rules.good) {
      const how = off <= this.rules.perfect ? 'perfect' : 'good';
      this.judge(hit.n, how, how === 'perfect' ? 'Perfect' : 'Good');
      this.events.push('note-hit'); // heard at once, so the tune stays in time; the burst follows
      this.streak++;
      this.best = Math.max(this.best, this.streak);
      const at = this.crowdIn(lane, BLAST[how]);
      if (at) this.shell(at, how);
    } else if (off < NEAR_MISS) {
      this.judge(hit.n, 'miss', hit.off < 0 ? 'Early' : 'Late');
      this.events.push('note-missed');
    } else if (!spent) { // a second try at an arrow that is already lost costs nothing more
      // Nothing to hit: the shell goes off beside whoever is closest to that lane.
      const x = ((lane + 0.5) / 4) * this.width, near = this.divers.filter((d) => d.burnedAt === null).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
      const a = this.rng.next() * 6.283, far = 1.5 + this.rng.next() * 4;
      this.streak = 0;
      this.call = { text: 'Stray', lane, good: false, at: this.time };
      if (near) this.shell(this.inside(near.x + Math.cos(a) * far, near.y + Math.sin(a) * far, 1), 'stray');
    }
  }

  private judge(n: Note, judged: Judged, text: string): void {
    n.judged = judged;
    n.judgedAt = this.time;
    this.call = { text, lane: n.lane, good: judged !== 'miss', at: this.time };
    if (judged === 'miss') this.streak = 0;
  }

  private shell(at: { x: number; y: number }, how: Burst['how']): void {
    this.bursts.push({ x: at.x, y: at.y, at: this.time + FALLS, radius: BLAST[how], how });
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

  protected strike(): void {
    const { rules } = this, beat = Math.floor((this.time - INTRO) / (60 / rules.bpm));
    if (this.firing && beat > this.beat && beat < rules.beats) { this.beat = beat; this.events.push('beat'); }
    for (const n of this.notes) if (!n.judged && this.time > n.at + rules.good && this.time < this.offAt + 0.2) { this.judge(n, 'miss', 'Missed'); this.events.push('note-missed'); }
    for (; this.burst < this.bursts.length && this.bursts[this.burst].at <= this.time; this.burst++) this.goOff(this.bursts[this.burst]);
  }

  /** Shrapnel: everyone out in the open under it is finished. A stray bursts too high for armor, so guessing never pays. */
  private goOff(s: Burst): void {
    this.events.push(s.how === 'stray' ? 'stray' : s.how === 'good' ? 'airburst-weak' : 'airburst');
    if (s.how !== 'stray') for (const b of this.bots) if (b.diedAt === null && Math.hypot(b.x - s.x, b.y - s.y) < s.radius) this.kill(b);
    for (const d of this.divers) if (d.burnedAt === null && Math.hypot(d.x - s.x, d.y - s.y) < s.radius * 0.85) this.burnDiver(d);
  }

  protected override waits(bot: number): boolean {
    const l = this.late.find((q) => q.bot === bot);
    return !!l && this.time < l.at;
  }

  override get result(): RunResult {
    return { ...super.result, rhythm: { hits: this.notes.filter((n) => n.judged && n.judged !== 'miss').length, notes: this.notes.length, streak: this.best } };
  }
}
