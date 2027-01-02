import { EAGLES, TOP_LEVEL, type DifficultyId } from './config';
import { Rng } from './rng';
import { STRATAGEMS } from './stratagems';

/** What every ship has: these cost nothing in Helldivers 2 either. */
export const STARTERS: readonly string[] = ['reinforce', 'resupply', 'machinegun', 'precision'];

/** Never for sale: every ship has it on missions of this level and up (Scott, December 31, 2026). */
export const FREE_FROM: Readonly<Record<string, number>> = { hellbomb: 2 };

/** Not for sale: it comes with the first Eagle, whichever that is. */
export const WITH_EAGLE = 'rearm';
const isEagle = (id: string) => id in EAGLES || id === 'flyby';
const flies = (owned: readonly string[]) => owned.some(isEagle);
/** Whether this is the Eagle that brought it. */
export const bringsRearm = (id: string, owned: readonly string[]): boolean => isEagle(id) && !flies(owned.filter((q) => q !== id));
const has = (id: string, owned: readonly string[], level: number) => STARTERS.includes(id) || level >= (FREE_FROM[id] ?? Infinity) || owned.includes(id) || (id === WITH_EAGLE && flies(owned));

/** What a price of Helldivers 2, divided by 2.5, is multiplied by here: more on every level, because the pay goes up as well. */
export const dearer = (level: number): number => 1.5 + level / 2;

/**
 * The mission level that has to be open before you can have it, and the price before `dearer`.
 * From Helldivers 2 (Helldivers Wiki, December 2026): the prices are the real ones divided by 2.5, and its player
 * levels up to 30 are folded into our ten: 1, 3, 5, 8, 10, 15, 20, 25, 30.
 * What costs medals there, or came from an event, has a price of our own.
 */
const WARES: Record<string, readonly [level: number, price: number]> = {
  strafing: [1, 600], gatling: [1, 600], sentry: [1, 600], mines: [1, 600], confetti: [1, 400], flyby: [1, 400],
  stalwart: [1, 1400], airstrike: [1, 1600], orbitalgas: [1, 1600], supplypack: [1, 1600], gas: [1, 2000],
  eat: [2, 1200], cluster: [2, 1600], dogbreath: [2, 1800],
  airburst: [3, 1600], barrage120: [3, 1600], hotdog: [3, 2000], antimateriel: [3, 2000], lasercannon: [3, 1600], ems: [3, 2400], sterilizer: [3, 2000],
  smoke: [4, 1600], orbitalsmoke: [4, 1600], incendiary: [4, 1600], k9: [4, 2400], mortar: [4, 2800], barrage380: [4, 3000],
  rocketpods: [5, 3000], lasersentry: [5, 3000], autocannonsentry: [5, 3600], flamesentry: [5, 3000], guarddog: [5, 3000], rover: [5, 3000], shield: [5, 3600], hmg: [5, 4000], speargun: [5, 3000],
  heavygun: [6, 2400], cremator: [7, 4000], breachinghammer: [6, 3000], ballistic: [5, 2400], directional: [5, 3000],
  tankmines: [6, 2800], tesla: [6, 3200], airburstlauncher: [6, 3200], laser: [6, 4000], bomb500: [6, 4000], battlement: [6, 4000], rocketsentry: [6, 3000], quasar: [6, 3000], jumppack: [4, 2400], railgun: [6, 4000], deescalator: [6, 3000], commando: [6, 3200], antitank: [6, 4000], warppack: [6, 4000], hoverpack: [5, 3000], beltlauncher: [6, 4000], maxigun: [6, 4000], spear: [7, 3600], wasp: [7, 4800], apex: [6, 4000], trueflag: [6, 4000],
  portablehellbomb: [7, 4400], emsmortar: [7, 3200], gasmortar: [7, 3200], napalm: [7, 4000], railcannon: [7, 4000], gasmines: [7, 4800],
  mech: [8, 8000], emancipator: [8, 8000], lumberer: [8, 8000], breakthrough: [8, 8000], frv: [8, 10000], supplyfrv: [8, 10000],
  incinerator: [9, 10000], bastion: [9, 14000],
  maelstrom: [10, 14000],
};

/** What a stratagem costs in slips, and from which mission level on. One mission pays for one at the start, and later it takes a few (a test checks it). */
export const SHOP: Record<string, readonly [level: number, price: number]> = Object.fromEntries(
  Object.entries(WARES).map(([id, [level, price]]) => [id, [level, Math.round((price * dearer(level)) / 100) * 100]]));

/** Everything on sale, in the order of the levels, and within one from cheap to dear. */
export const SHELVES: readonly { level: number; ids: readonly string[] }[] = Array.from({ length: TOP_LEVEL }, (_, i) => ({
  level: i + 1, ids: Object.keys(SHOP).filter((id) => SHOP[id][0] === i + 1).sort((a, b) => SHOP[a][1] - SHOP[b][1]),
}));

/** Where something stands for somebody with this much. */
export type Offer = 'owned' | 'locked' | 'dear' | 'yours-to-buy';
export const offer = (id: string, owned: readonly string[], open: number, slips: number): Offer =>
  has(id, owned, open) ? 'owned' : id === WITH_EAGLE || id in FREE_FROM || SHOP[id][0] > open ? 'locked' : SHOP[id][1] > slips ? 'dear' : 'yours-to-buy';

/** What the divers can ask for on a mission of this level, in the order of the rack. A lent Eagle does not bring Eagle Rearm: only one thing is lent. */
export const kitOf = (owned: readonly string[], level = 1, loan?: string): string[] => STRATAGEMS.map((s) => s.id).filter((id) => id === loan || has(id, owned, level));
/** Lent for one mission, for nothing, so that you see what is to come: on which of your missions, counted from 1. */
export const LOANS: Readonly<Record<number, string>> = { 2: 'frv', 3: 'incinerator', 4: 'laser' };
/** `tried` is what they have had already. A try that never got to the end, because the page started over, comes again on the next mission, and the others move up. */
export const loanFor = (mission: number, owned: readonly string[], tried: readonly string[] = []): string | undefined => loansUpTo(mission).find((id) => !owned.includes(id) && !tried.includes(id));
export const loansUpTo = (mission: number): string[] => Object.keys(LOANS).filter((n) => +n <= mission).map((n) => LOANS[+n]);
/** From this level on every mission has this chance of something that you have not bought yet, lent for that mission (Scott, December 31, 2026). */
export const BONUS = { level: 3, chance: 0.5 };
/** What that is. `luck`, 0 to 1, is drawn once for each mission, so looking again, or buying something else, does not change it. */
export const bonusFor = (level: number, owned: readonly string[], luck: number): string | undefined =>
  level >= BONUS.level && luck < BONUS.chance ? new Rng(Math.floor(luck * 2 ** 32)).shuffle(Object.keys(SHOP)).find((id) => !owned.includes(id)) : undefined;
/** What the ship lends for the next mission, one thing at most: what everybody gets to see comes first. */
export const lentFor = (s: { mission: number; done: number; owned: readonly string[]; tried: readonly string[]; luck: number }): string | undefined =>
  loanFor(s.done + 1, s.owned, s.tried) ?? bonusFor(s.mission, s.owned, s.luck);
/** The first thing in the shop that you have not bought, from the top down. */
export const firstUnbought = (owned: readonly string[]): string | undefined => SHELVES.flatMap((s) => s.ids).find((id) => !owned.includes(id));
/** What you could walk out with, one at a time. */
export const forSale = (owned: readonly string[], open: number, slips: number): string[] => Object.keys(SHOP).filter((id) => offer(id, owned, open, slips) === 'yours-to-buy');
/** Only what is really on sale, and each once: for a list that comes out of a browser. */
export const asOwned = (list: unknown): string[] => (Array.isArray(list) ? Object.keys(SHOP).filter((id) => list.includes(id)) : []);

/** How a mission of this level is played: the first ones have no time limits, the last ones short ones. */
export const paceOf = (level: number): DifficultyId => (level <= 3 ? 'recruit' : level <= 7 ? 'standard' : 'veteran');
