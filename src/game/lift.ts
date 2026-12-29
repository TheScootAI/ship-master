import type { DifficultyId } from './config';
import type { FlightResult } from './frank';
import type { Deed, Fall, Mission } from './mission';
import { Rng } from './rng';

export type LiftEvent = 'lift-start' | 'lift-top' | 'lift-word' | 'lift-ready' | 'lift-salute' | 'lift-home';
/** What one of them has to say: about something you sent that helped, about how they had to be replaced, about Frank, or just hello. */
export interface Tale { diver: string; about: 'saved' | 'down' | 'frank' | 'plain'; deed: Deed | null; why: Fall | null }

/** Seconds: before the plate moves (you turn around in your seat and go to the door behind you first), on the way up, until the first one talks, how long a line stays, and from the salute to the end. */
export const LIFT = { still: 2, rise: 5.2, settle: 1, line: 6, soonest: 0.35, over: 3.6 };
const GOOD = 0.5;

/** Which of them tells about what you sent, if it helped. One each, so everybody has a voice for their own stories. */
const STORIES: Record<string, string[]> = {
  Axeboy: ['machinegun', 'gatling', 'strafing', 'cluster', 'bomb500', 'hmg', 'napalm', 'hellbomb', 'maelstrom'],
  Almo: ['confetti', 'orbitalsmoke', 'dogbreath', 'shield', 'mech', 'guarddog', 'frv', 'bastion', 'smoke'],
  UncleBob: ['resupply', 'sentry', 'mortar', 'supplypack', 'battlement', 'barrage380', 'railcannon', 'antitank', 'lumberer'],
  Ballgame68: ['precision', 'airstrike', 'eat', 'barrage120', 'rocketpods', 'emancipator', 'tankmines', 'rearm', 'supplyfrv'],
  'Firo-Argent': ['mines', 'orbitalgas', 'airburst', 'laser', 'tesla', 'gasmines', 'warppack', 'breakthrough', 'rover'],
  Fibi: ['flyby', 'gas', 'ems', 'hotdog', 'k9', 'incendiary', 'incinerator', 'emsmortar'],
};
export const TELLS: Record<string, string> = Object.fromEntries(Object.entries(STORIES).flatMap(([diver, ids]) => ids.map((id) => [id, diver])));

/** Who tells what. One each, with the best thing you did first. */
export function tales(mission: Pick<Mission, 'squad' | 'deeds'>, flight: Pick<FlightResult, 'waited'> | null, rng: Rng): Tale[] {
  const { squad, deeds } = mission, out: Tale[] = [];
  const fallen = squad.filter((d) => deeds.some((q) => q.down === d)), joker = fallen.length ? fallen[rng.int(fallen.length)] : null; // one of them talks about it, and that is enough
  let frank = !!flight;
  for (const diver of squad) {
    const own = deeds.filter((d) => TELLS[d.sent] === diver && d.right && d.score >= GOOD).sort((a, b) => b.score - a.score)[0];
    if (diver === joker) out.push({ diver, about: 'down', deed: deeds.find((d) => d.down === diver)!, why: deeds.find((d) => d.down === diver)!.why });
    else if (own) out.push({ diver, about: 'saved', deed: own, why: null });
    else if (frank) { frank = false; out.push({ diver, about: 'frank', deed: null, why: null }); }
    else out.push({ diver, about: 'plain', deed: null, why: null });
  }
  const rank = (t: Tale) => (t.about === 'saved' ? -1 - (t.deed?.score ?? 0) : t.about === 'down' ? 0 : 1);
  const [first, ...rest] = out.sort((a, b) => rank(a) - rank(b));
  return [first, ...rng.shuffle(rest)];
}

/**
 * The squad comes home: the lift in the hangar brings them up, everyone tells what your work did for them, and
 * they wait for you to salute. Nothing to win or lose. Every line waits for a tap, or goes by itself after a while.
 */
export class LiftRun {
  time = 0;
  readonly tales: Tale[];
  readonly squad: readonly string[];
  /** Who came as a replacement, and is still spotless. */
  readonly fresh: readonly string[];
  /** Whose turn it is, or -1 before and 4 after. */
  at = -1;
  /** Since when. */
  since = 0;
  salutedAt = Infinity;
  /** Who was tapped last, and when. */
  poked: { i: number; at: number } | null = null;
  private events: LiftEvent[] = [];

  constructor(readonly level: DifficultyId, readonly seed: number, mission: Pick<Mission, 'squad' | 'deeds'>, flight: Pick<FlightResult, 'waited'> | null, readonly wide = false) {
    this.squad = mission.squad;
    this.tales = tales(mission, flight, new Rng(seed ^ 0x11f7));
    this.fresh = mission.squad.filter((d) => mission.deeds.some((q) => q.down === d));
  }

  /** How far up the plate is, 0 to 1: slow at first, slow at the end. */
  get height(): number { const k = Math.max(0, Math.min(1, (this.time - LIFT.still) / LIFT.rise)); return k * k * (3 - 2 * k); }
  get up(): boolean { return this.time >= LIFT.still + LIFT.rise; }
  get tale(): Tale | null { return this.tales[this.at] ?? null; }
  /** Everybody has had a turn, and now it is yours. */
  get ready(): boolean { return this.at >= this.tales.length && this.salutedAt === Infinity; }
  get ended(): boolean { return this.salutedAt < Infinity; }
  get over(): boolean { return this.time >= this.salutedAt + LIFT.over; }

  step(): LiftEvent[] {
    const was = this.time;
    this.time += 1 / 60;
    const passed = (t: number) => was < t && this.time >= t;
    if (passed(LIFT.still)) this.events.push('lift-start');
    if (passed(LIFT.still + LIFT.rise)) this.events.push('lift-top');
    if (this.at < 0 && this.time >= LIFT.still + LIFT.rise + LIFT.settle) this.turn();
    else if (this.tale && this.time >= this.since + LIFT.line) this.turn();
    if (passed(this.salutedAt + LIFT.over - 0.5)) this.events.push('lift-home');
    const out = this.events;
    this.events = [];
    return out;
  }

  private turn(): void {
    this.at++;
    this.since = this.time;
    this.events.push(this.tale ? 'lift-word' : 'lift-ready');
  }

  /** On to the next one. Before they are up, the plate just goes faster. */
  next(): void {
    if (!this.up) { if (this.time > LIFT.still + 0.8) this.time = Math.max(this.time, LIFT.still + LIFT.rise * 0.72); return; }
    if (this.tale && this.time >= this.since + LIFT.soonest) this.turn();
  }

  salute(): void {
    if (!this.ready) return;
    this.salutedAt = this.time;
    this.events.push('lift-salute');
  }

  /** Somebody likes to be tapped. */
  poke(i: number): void { if (this.up && !this.ended) this.poked = { i, at: this.time }; }
}
