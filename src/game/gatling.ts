import { BeatRun, type How } from './beat';
import { GATLING, type DifficultyId } from './config';
import { INTRO } from './skirmish';

const LEAD_IN = 4; // beats before the first round is in the chamber
const FALLS = 0.08; // seconds from the tap to the first hit
const APART = 0.03; // seconds between hits
const VOLLEY = { perfect: 11, good: 4, stray: 6 }; // hits
const STRIDE = 1.05; // meters between hits
const BITE = 1.5; // meters: how close to a hit is too close

export interface Hit { x: number; y: number; at: number; how: How }

/**
 * Orbital Gatling Barrage: one button, one beat. Rounds ride in on a belt, and
 * a tap as each one reaches the chamber stitches a line of hits across the bots.
 */
export class GatlingRun extends BeatRun<(typeof GATLING)[DifficultyId]> {
  readonly kind = 'gatling';
  /** Everything fired so far, on the ground or about to be. */
  readonly hits: Hit[] = [];
  private down = 0;

  constructor(level: DifficultyId, seed: number, diver: string, wide = false) { super(level, seed, diver, wide, GATLING[level]); }

  /** Whole bars from a short list, plainest first, so the ear can learn them. */
  protected write(beat: number): void {
    const { rules, rng } = this, bars = (rules.beats - LEAD_IN) / 4;
    for (let bar = 0; bar < bars; bar++) {
      const known = Math.ceil(((bar + 1) / bars) * rules.bars.length), pick = bar === bars - 1 ? rules.bars.length - 1 : rng.int(known);
      for (const b of rules.bars[pick]) this.notes.push({ at: INTRO + (LEAD_IN + bar * 4 + b) * beat, lane: 0, judged: null, judgedAt: 0 });
    }
  }

  protected override get reach(): number { return Math.min(0.32, (60 / this.rules.bpm) * 0.36); } // off-beats are close together

  protected fire(_lane: number, how: How): void {
    this.events.push(how === 'perfect' ? 'volley' : how === 'good' ? 'volley-weak' : 'stray');
    const line = how === 'stray' ? this.wild() : this.bestLine(VOLLEY[how]);
    // Two volleys can overlap, so what is still in the air is kept in the order it lands.
    const due = [...this.hits.splice(this.down), ...line.map((p, i) => ({ ...p, at: this.time + FALLS + i * APART, how }))];
    this.hits.push(...due.sort((a, b) => a.at - b.at));
  }

  private line(x: number, y: number, angle: number, n: number): { x: number; y: number }[] {
    return Array.from({ length: n }, (_, i) => { const d = (i - (n - 1) / 2) * STRIDE; return { x: x + Math.cos(angle) * d, y: y + Math.sin(angle) * d }; });
  }

  private wild(): { x: number; y: number }[] {
    const at = this.besideDiver(this.rng.next() * this.width);
    return at ? this.line(at.x, at.y, this.rng.next() * 3.14, VOLLEY.stray) : [];
  }

  /** The line through some bot that hits the most of them, and no diver if that can be helped. */
  private bestLine(n: number): { x: number; y: number }[] {
    const live = this.bots.filter((b) => b.diedAt === null && this.onMap(b)), squad = this.divers.filter((d) => d.burnedAt === null);
    let best: { x: number; y: number }[] = [], most = 0;
    for (const b of live) for (let turn = 0; turn < 8; turn++) {
      const line = this.line(b.x, b.y, (turn / 8) * Math.PI, n);
      if (squad.some((d) => line.some((p) => Math.hypot(p.x - d.x, p.y - d.y) < BITE + 1))) continue;
      const worth = live.filter((q) => line.some((p) => Math.hypot(p.x - q.x, p.y - q.y) < BITE * 0.9)).length;
      if (worth > most) { most = worth; best = line; }
    }
    // Ragged, like the real thing.
    return best.map((p) => ({ x: p.x + (this.rng.next() - 0.5) * 0.7, y: p.y + (this.rng.next() - 0.5) * 0.7 }));
  }

  protected land(): void {
    for (; this.down < this.hits.length && this.hits[this.down].at <= this.time; this.down++) {
      const h = this.hits[this.down];
      if (h.how !== 'stray') for (const b of this.bots) if (b.diedAt === null && Math.hypot(b.x - h.x, b.y - h.y) < BITE) this.kill(b);
      for (const d of this.divers) if (d.burnedAt === null && Math.hypot(d.x - h.x, d.y - h.y) < BITE * 0.7) this.burnDiver(d);
    }
  }
}
