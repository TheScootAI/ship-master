import { FAVORITES, GEAR, LIGHT, MISSION, MISSION_LEVELS, MISSION_PAY, TOO_LIGHT, TOP_LEVEL, ambushes, enough } from './config';
import { Rng } from './rng';

export type GoalId = 'factory' | 'gunships' | 'flag' | 'missile' | 'scientists' | 'tower' | 'fuel' | 'jammer';
/** What a squad goes down for: the order, the three steps it takes, and how it reads once it is done. */
export interface Goal { id: GoalId; order: string; steps: readonly [string, string, string]; done: string }

export const GOALS: Record<GoalId, Goal> = {
  factory: { id: 'factory', order: 'Blow up the bot factory', steps: ['Reach the factory', 'Break in', 'Set the charge'], done: 'The bot factory is gone' },
  gunships: { id: 'gunships', order: 'Ground the gunships', steps: ['Find the landing pads', 'Take out the guards', 'Wreck the gunships'], done: 'The gunships are scrap' },
  flag: { id: 'flag', order: 'Raise our flag', steps: ['Take the hill', 'Raise the flag', 'Hold the hill'], done: 'The flag is up' },
  missile: { id: 'missile', order: 'Launch the big missile', steps: ['Reach the silo', 'Enter the launch code', 'Guard the launch'], done: 'The missile is away' },
  scientists: { id: 'scientists', order: 'Get the scientists out', steps: ['Reach the lab', 'Open the doors', 'Walk them to the ship'], done: 'The scientists are safe' },
  tower: { id: 'tower', order: 'Silence the bot radio', steps: ['Find the radio tower', 'Cut the power', 'Knock it over'], done: 'The bot radio is silent' },
  fuel: { id: 'fuel', order: 'Pump the bots’ oil', steps: ['Reach the pumps', 'Turn the valves', 'Guard the tanker'], done: 'The oil is ours' },
  jammer: { id: 'jammer', order: 'Shut down the jammer', steps: ['Find the jammer', 'Get past the wall', 'Pull the plug'], done: 'The jammer is off' },
};
export const GOAL_IDS = Object.keys(GOALS) as GoalId[];

/** What a mission is about, and who goes. */
export interface Orders { goal: GoalId; squad: string[]; /** 1 to 10, the tougher the higher. */ level?: number; /** What the divers can ask for. Everything there is, unless it says so. */ kit?: readonly string[]; /** Brand new, so they ask for it first. */ fresh?: readonly string[]; /** Lent for this mission. It is in the kit, and they ask for it once. */ loan?: string }

/** Why somebody is down: the wrong thing came, it hit them, it came too late or in pieces, it was too light for these bots, or they were just there. */
export type Fall = 'hit' | 'poor' | 'light' | 'ambush';

/** How much of a match something is for the bots of this level: 1 is all of it. */
export const match = (id: string, level: number): number => Math.max(TOO_LIGHT.least, 1 - TOO_LIGHT.step * Math.max(0, level - (GEAR[id] ?? LIGHT)[1]));
export const asLevel = (n: unknown): number => (Number.isFinite(n) ? Math.max(1, Math.min(TOP_LEVEL, Math.round(n as number))) : 1);

/** One call, as the squad remembers it. */
export interface Deed { diver: string; sent: string; /** How much it helped. */ score: number; /** Who had to be replaced because of it. */ down: string | null; why: Fall | null }

/** What the last call did for the squad. */
export interface Move { n: number; from: number; to: number; /** The step that it finished. */ step: number | null; /** It was not much of a match for them. */ light: boolean; down: string | null; why: Fall | null; back: string | null; /** Hit by you as well, but somebody has had their replacement already, so a spare comes down without a call. */ spare?: string }

export interface KeptMission { goal: GoalId; squad: string[]; kit?: readonly string[]; loan?: string; progress: number; down: string | null; deeds: Deed[]; asked?: string[]; sent: number; earned: number; killed?: number; wrong?: number; flown: boolean; home: boolean; level?: number; reward?: number; traps?: number[] }

const stepAt = (progress: number): number => Math.min(2, Math.floor(progress * 3 + 1e-9));

/**
 * What all the calls are for. A right pick that is delivered well takes the squad a good part of the way,
 * a poor one hardly at all. A mistake costs them a diver, and then the next call is for a replacement.
 */
export class Mission {
  readonly goal: Goal;
  readonly squad: readonly string[];
  readonly kit: readonly string[] | undefined;
  readonly loan: string | undefined;
  readonly level: number;
  /** How far they are, 0 to 1. */
  progress = 0;
  /** Who is waiting to be replaced. */
  down: string | null = null;
  deeds: Deed[] = [];
  /** All that they asked for and you picked, also when its mini-game never got to the end. */
  asked: string[] = [];
  /** Reinforcements that went down. */
  sent = 0;
  /** Slips, all together. */
  earned = 0;
  /** Helldivers your own strikes killed. Each of them has a price. */
  killed = 0;
  /** Picks that were not what they asked for. They cost time, and nothing else. */
  wrong = 0;
  /** What they pay for getting it done, once everybody is back on board. */
  reward = 0;
  /** Frank has picked them up, and then they are back on board. */
  flown = false;
  home = false;
  move: Move = { n: 0, from: 0, to: 0, step: null, light: false, down: null, why: null, back: null };
  /** The steps on which the bots wait for them. */
  private traps: number[];
  private rng: Rng;

  constructor(orders: Orders, seed: number) {
    this.goal = GOALS[orders.goal];
    this.squad = orders.squad;
    this.kit = orders.kit;
    this.loan = orders.loan;
    this.rng = new Rng(seed ^ 0x3155);
    this.level = asLevel(orders.level);
    this.traps = ambushes(this.level).flatMap((often, i) => (this.rng.next() < often ? [i + 1] : [])); // on some missions the bots never get that far
  }

  /** They had their one replacement, or never will get to see it: nothing is asked for twice in a mission, not even that. So from then on nobody goes down any more. */
  get replaced(): boolean { return this.sent > 0 || this.asked.includes('reinforce'); }
  /** All that they can ask for, once each. What somebody loves who stayed home is not in it. */
  get things(): string[] { return (this.kit ?? []).filter((id) => id !== 'reinforce' && (!FAVORITES[id] || this.squad.includes(FAVORITES[id]))); }
  /** How far they are at least: whatever the ship has, they get the job done with it, so with the last thing on the rack they are there. */
  private get pace(): number { const all = this.things; return all.length ? all.filter((id) => this.asked.includes(id)).length / all.length : 0; }
  /** The page started over during a call, so that one is over: a replacement came down, and they got on with whatever it was. */
  catchUp(): void {
    if (!this.kit) return;
    if (this.down && this.replaced) { this.down = null; this.sent = Math.max(1, this.sent); }
    this.progress = Math.max(this.progress, this.pace);
  }

  get reached(): boolean { return this.progress >= 1; }
  /** Which of the three steps they are on. */
  get step(): number { return stepAt(this.progress); }

  /** What a call would do for them: how well it fits, how far they get, and why somebody goes down, if anybody does. Changes nothing. */
  outcome({ sent, score }: { sent: string; score: number | null }, hit: readonly string[] = []): { fits: number; job: number; to: number; down: Fall | null } {
    const fits = match(sent, this.level), work = score ?? MISSION.unseen, job = work * fits;
    if (this.down) return { fits, job, to: this.progress, down: null }; // nobody goes anywhere until they are four again
    const far = Math.max(this.pace, Math.min(1, this.progress + MISSION.push * (GEAR[sent] ?? LIGHT)[0] * fits * (MISSION.least + (1 - MISSION.least) * work))), to = far > 0.999 ? 1 : far;
    const down = to >= 1 || this.replaced ? null : hit.some((d) => this.squad.includes(d)) ? 'hit' : job < enough(this.level) ? (work < MISSION.poor ? 'poor' : 'light') : this.traps.includes(stepAt(to)) ? 'ambush' : null;
    return { fits, job, to, down };
  }

  /** A call is over. `hit` is who was in the way of it. */
  report({ diver, sent, score }: { diver: string; sent: string; score: number | null }, hit: readonly string[] = []): Move {
    const { fits, job, to, down: why } = this.outcome({ sent, score }, hit), was = this.step, from = this.progress, replacing = this.down;
    let back: string | null = null, down: string | null = null;
    if (replacing) { // nobody goes anywhere until they are four again
      back = replacing; this.down = null; this.sent++;
    } else {
      this.progress = to;
      if (why) down = why === 'hit' ? hit.find((d) => this.squad.includes(d))! : why === 'ambush' ? this.other(diver) : diver;
      this.traps = this.traps.filter((t) => t > this.step);
      if (down) this.down = down;
    }
    this.deeds.push({ diver, sent, score: job, down, why });
    const step = this.reached ? (from < 1 ? 2 : null) : this.step > was ? was : null;
    return this.move = { n: this.move.n + 1, from, to: this.progress, step, light: !replacing && fits < 0.7, down, why, back, ...(!replacing && !down && to < 1 && { spare: hit.find((d) => this.squad.includes(d)) }) };
  }

  /** The next call happened to be for a replacement, so somebody needs one. */
  lose(caller: string): void {
    if (this.down) return;
    this.down = this.other(caller);
    this.traps = this.traps.filter((t) => t > this.step);
    this.move = { ...this.move, down: this.down, why: 'ambush' };
  }

  /** Everybody is back on board: this much for getting it done. With too little on the rack for a whole mission it was a short one, and it pays like a whole one. */
  finish(): number {
    this.home = true;
    const { bonus } = MISSION_LEVELS[this.level - 1], short = this.kit ? Math.max(0, MISSION.calls / Math.max(1, this.things.length) - 1) : 0;
    return this.reward = Math.round((MISSION_PAY + this.earned * (bonus + short * (1 + bonus))) / 5) * 5;
  }

  private other(diver: string): string { const rest = this.squad.filter((d) => d !== diver); return rest[this.rng.int(rest.length)]; }

  keep(): KeptMission { const { goal, squad, kit, loan, progress, down, deeds, asked, sent, earned, killed, wrong, flown, home, level, reward, traps } = this; return { goal: goal.id, squad: [...squad], ...(kit && { kit: [...kit] }), ...(loan && { loan }), progress, down, deeds: deeds.map((d) => ({ ...d })), asked: [...asked], sent, earned, killed, wrong, flown, home, level, reward, traps: [...traps] }; }

  static resume(kept: KeptMission, seed: number): Mission {
    const { goal, squad, kit, loan, level, ...rest } = kept;
    return Object.assign(new Mission({ goal, squad: [...squad], kit, loan, level }, seed), { asked: kept.deeds.map((d) => d.sent) }, rest); // from before they were counted
  }
}
