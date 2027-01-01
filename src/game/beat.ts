import type { DifficultyId } from './config';
import { INTRO, Skirmish, type BotKind, type RunResult, type StrikeKind } from './skirmish';

const NEARLY = 0.8; // what a tap that is only close to the beat is worth
const WAVES = 0.6; // share of the bots that walk in while the tune plays

export type Judged = 'perfect' | 'good' | 'miss';
export interface Note { at: number; lane: number; judged: Judged | null; judgedAt: number }
/** How a shot went off: on the beat, close to it, or at nothing at all. */
export type How = 'perfect' | 'good' | 'stray';
export interface Tempo {
  bpm: number; beats: number;
  /** Seconds a note is on the screen before it must be tapped. */
  fall: number;
  /** How close a tap must be, in seconds. */
  perfect: number; good: number;
  bots: Partial<Record<BotKind, number>>;
}

/**
 * A strike played to a beat. Notes come in, taps are judged against them, and
 * each one in time fires. Tap at nothing and the shot goes wild, by a diver.
 */
export abstract class BeatRun<Rules extends Tempo = Tempo> extends Skirmish {
  abstract override readonly kind: StrikeKind;
  readonly notes: Note[] = [];
  /** Which beat is playing, and the lane of the last tap: they pick the notes of the tune. */
  beat = -1;
  lane = 0;
  streak = 0;
  best = 0;
  /** What the last tap was, for the readout. */
  call: { text: string; lane: number; good: boolean; at: number } | null = null;
  private late: { bot: number; at: number }[] = [];

  constructor(level: DifficultyId, seed: number, diver: string, wide: boolean, readonly rules: Rules) {
    super(level, seed, diver, wide, { seconds: (rules.beats * 60) / rules.bpm + 0.25, bots: rules.bots, groups: 5, after: 0.7 });
    this.write(60 / rules.bpm);
    // Some of the bots are not there yet: they come over the edges of the map.
    const { width: w, height: h, rng } = this, crowd = rng.shuffle(this.bots.map((_, i) => i)).slice(0, Math.round(this.bots.length * WAVES));
    crowd.forEach((bot, i) => {
      const side = rng.int(3), along = 0.1 + rng.next() * 0.8, out = 3 + rng.next() * 3;
      Object.assign(this.bots[bot], side === 0 ? { x: w * along, y: -out } : { x: side === 1 ? -out : w + out, y: h * along });
      this.late.push({ bot, at: INTRO + (i / crowd.length) * this.seconds * 0.84 });
    });
  }

  /** A tune has an end, but on Recruit that is nothing to watch. */
  override get timed(): boolean { return this.level !== 'recruit'; }
  /** When the firing ends: with the tune, or earlier if nothing is left to hit. */
  get doneAt(): number { return this.offAt; }
  /** Writes the tune, for beats this many seconds long. */
  protected abstract write(beat: number): void;
  /** A tap that counted, or a stray one: send something down. */
  protected abstract fire(lane: number, how: How): void;
  /** Brings down whatever is due. */
  protected abstract land(): void;
  /** A tap this close to a note was meant for it, seconds. */
  protected get reach(): number { return 0.32; }

  tap(lane: number): void {
    if (this.time < INTRO || this.time >= this.offAt) return;
    const near = this.notes.filter((n) => n.lane === lane).map((n) => ({ n, off: this.time - n.at }));
    const spent = near.some(({ n, off }) => n.judged === 'miss' && Math.abs(off) < 0.32);
    const hit = near.filter(({ n }) => !n.judged).sort((a, b) => Math.abs(a.off) - Math.abs(b.off))[0], off = hit ? Math.abs(hit.off) : Infinity;
    this.lane = lane;
    if (off <= this.rules.good) {
      const how = off <= this.rules.perfect ? 'perfect' : 'good';
      this.judge(hit.n, how, how === 'perfect' ? 'Perfect' : 'Good');
      this.streak++;
      this.best = Math.max(this.best, this.streak);
      this.fire(lane, how);
    } else if (off < this.reach) {
      this.judge(hit.n, 'miss', hit.off < 0 ? 'Early' : 'Late');
      this.events.push('note-missed');
    } else if (!spent) { // a second try at a note that is already lost costs nothing more
      this.streak = 0;
      this.call = { text: 'Stray', lane, good: false, at: this.time };
      this.fire(lane, 'stray');
    }
  }

  /** A spot dangerously near whichever diver is closest to this column of the map. */
  protected besideDiver(x: number): { x: number; y: number } | null {
    const near = this.divers.filter((d) => d.burnedAt === null).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
    const a = this.rng.next() * 6.283, far = 1.5 + this.rng.next() * 4;
    return near ? this.inside(near.x + Math.cos(a) * far, near.y + Math.sin(a) * far, 1) : null;
  }

  private judge(n: Note, judged: Judged, text: string): void {
    n.judged = judged;
    n.judgedAt = this.time;
    this.call = { text, lane: n.lane, good: judged !== 'miss', at: this.time };
    if (judged === 'miss') this.streak = 0;
  }

  protected strike(): void {
    const { rules } = this, beat = Math.floor((this.time - INTRO) / (60 / rules.bpm));
    if (this.firing && beat > this.beat && beat < rules.beats) { this.beat = beat; this.events.push('beat'); }
    for (const n of this.notes) if (!n.judged && this.time > n.at + rules.good && this.time < this.offAt + 0.2) { this.judge(n, 'miss', 'Missed'); this.events.push('note-missed'); }
    this.land();
  }

  protected override waits(bot: number): boolean {
    const l = this.late.find((q) => q.bot === bot);
    return !!l && this.time < l.at;
  }

  override get result(): RunResult {
    const base = super.result, { notes } = this, perfect = notes.filter((n) => n.judged === 'perfect').length, good = notes.filter((n) => n.judged === 'good').length;
    // A few loud shells clear the map, so how well time was kept counts as well.
    return { ...base, score: (base.score * (perfect + good * NEARLY)) / notes.length, rhythm: { hits: perfect + good, notes: notes.length, streak: this.best } };
  }
}
