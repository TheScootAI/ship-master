import { GEAR, LIGHT, MISSION, MISSION_LEVELS, MISSION_PAY, TOO_LIGHT, TOP_LEVEL, ambushes, enough } from './config';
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
export interface Orders { goal: GoalId; squad: string[]; /** 1 to 10, the tougher the higher. */ level?: number; /** What the divers can ask for. Everything there is, unless it says so. */ kit?: readonly string[]; /** Brand new, so they ask for it first. */ fresh?: readonly string[] }

/** Why somebody is down: the wrong thing came, it hit them, it came too late or in pieces, it was too light for these bots, or they were just there. */
export type Fall = 'wrong' | 'hit' | 'poor' | 'light' | 'ambush';

/** How much of a match something is for the bots of this level: 1 is all of it. */
export const match = (id: string, level: number): number => Math.max(TOO_LIGHT.least, 1 - TOO_LIGHT.step * Math.max(0, level - (GEAR[id] ?? LIGHT)[1]));
export const asLevel = (n: unknown): number => (Number.isFinite(n) ? Math.max(1, Math.min(TOP_LEVEL, Math.round(n as number))) : 1);

/** One call, as the squad remembers it. */
export interface Deed { diver: string; asked: string; sent: string; /** How much it helped. */ score: number; right: boolean; /** Who had to be replaced because of it. */ down: string | null; why: Fall | null }

/** What the last call did for the squad. */
export interface Move { n: number; from: number; to: number; /** The step that it finished. */ step: number | null; /** It was not much of a match for them. */ light: boolean; down: string | null; why: Fall | null; back: string | null }

export interface KeptMission { goal: GoalId; squad: string[]; kit?: readonly string[]; progress: number; down: string | null; deeds: Deed[]; sent: number; earned: number; killed?: number; flown: boolean; home: boolean; level?: number; reward?: number; traps?: number[] }

/**
 * What all the calls are for. A right pick that is delivered well takes the squad a good part of the way,
 * a poor one hardly at all. A mistake costs them a diver, and then the next call is for a replacement.
 */
export class Mission {
  readonly goal: Goal;
  readonly squad: readonly string[];
  readonly kit: readonly string[] | undefined;
  readonly level: number;
  /** How far they are, 0 to 1. */
  progress = 0;
  /** Who is waiting to be replaced. */
  down: string | null = null;
  deeds: Deed[] = [];
  /** Reinforcements that went down. */
  sent = 0;
  /** Slips, all together. */
  earned = 0;
  /** Helldivers your own strikes killed. Each of them has a price. */
  killed = 0;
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
    this.rng = new Rng(seed ^ 0x3155);
    this.level = asLevel(orders.level);
    this.traps = ambushes(this.level).flatMap((often, i) => (this.rng.next() < often ? [i + 1] : [])); // on some missions the bots never get that far
  }

  get reached(): boolean { return this.progress >= 1; }
  /** Which of the three steps they are on. */
  get step(): number { return Math.min(2, Math.floor(this.progress * 3 + 1e-9)); }
  get right(): number { return this.deeds.filter((d) => d.right).length; }

  /** A call is over. `hit` is who was in the way of it. */
  report({ diver, asked, sent, right, score }: { diver: string; asked: string; sent: string; right: boolean; score: number | null }, hit: readonly string[] = []): Move {
    const fits = match(sent, this.level), work = score ?? MISSION.unseen, job = work * fits, was = this.step, from = this.progress, replacing = this.down;
    let back: string | null = null, down: string | null = null, why: Fall | null = null;
    if (replacing) { // nobody goes anywhere until they are four again
      if (right) { back = replacing; this.down = null; this.sent++; }
    } else {
      if (right) this.progress = Math.min(1, from + MISSION.push * (GEAR[sent] ?? LIGHT)[0] * fits * (MISSION.least + (1 - MISSION.least) * work));
      if (this.progress > 0.999) this.progress = 1;
      const struck = hit.find((d) => this.squad.includes(d));
      if (!this.reached) {
        if (!right) [down, why] = [diver, 'wrong'];
        else if (struck) [down, why] = [struck, 'hit'];
        else if (job < enough(this.level)) [down, why] = [diver, work < MISSION.poor ? 'poor' : 'light'];
        else if (this.traps.includes(this.step)) [down, why] = [this.other(diver), 'ambush'];
      }
      this.traps = this.traps.filter((t) => t > this.step);
      if (down) this.down = down;
    }
    this.deeds.push({ diver, asked, sent, right, score: job, down, why });
    const step = this.reached ? (from < 1 ? 2 : null) : this.step > was ? was : null;
    return this.move = { n: this.move.n + 1, from, to: this.progress, step, light: right && !replacing && fits < 0.7, down, why, back };
  }

  /** The next call happened to be for a replacement, so somebody needs one. */
  lose(caller: string): void {
    if (this.down) return;
    this.down = this.other(caller);
    this.traps = this.traps.filter((t) => t > this.step);
    this.move = { ...this.move, down: this.down, why: 'ambush' };
  }

  /** Everybody is back on board: this much for getting it done. */
  finish(): number {
    this.home = true;
    return this.reward = Math.round((MISSION_PAY + this.earned * MISSION_LEVELS[this.level - 1].bonus) / 5) * 5;
  }

  private other(diver: string): string { const rest = this.squad.filter((d) => d !== diver); return rest[this.rng.int(rest.length)]; }

  keep(): KeptMission { const { goal, squad, kit, progress, down, deeds, sent, earned, killed, flown, home, level, reward, traps } = this; return { goal: goal.id, squad: [...squad], ...(kit && { kit: [...kit] }), progress, down, deeds: deeds.map((d) => ({ ...d })), sent, earned, killed, flown, home, level, reward, traps: [...traps] }; }

  static resume(kept: KeptMission, seed: number): Mission {
    const { goal, squad, kit, level, ...rest } = kept;
    return Object.assign(new Mission({ goal, squad: [...squad], kit, level }, seed), rest);
  }
}
