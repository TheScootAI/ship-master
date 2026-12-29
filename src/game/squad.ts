import { SQUAD } from './config';

export interface Mate { name: string; /** Like the player ids in the game: the first letter, and the place in the squad. */ id: string }
const place = (names: readonly string[]): Mate[] => names.map((name, i) => ({ name, id: `${name[0]}${i + 1}` }));
/** Four of the divers, anyone, in any order. */
export const draw = (random: () => number = Math.random): string[] => [...SQUAD].map((name) => ({ name, at: random() })).sort((a, b) => a.at - b.at).slice(0, 4).map((d) => d.name);

/** What your ship is called. It is painted on her deck. */
export const SHIP = 'SES Fist of Liberty';

/** The four on this mission, in the order of their colors. Drawn when the page opens, and again for every new mission. */
export let LANDING: Mate[] = place(draw());
export function land(names: readonly string[]): void { LANDING = place(names); }

/** Who is down on the planet, for the mini-games that show them. A game says so before it opens one. */
let there: readonly string[] = SQUAD.slice(0, 4);
export function ground(names: readonly string[] = SQUAD.slice(0, 4)): void { there = names; }
/** The four on the ground. When someone else calls, they have taken the last place. */
export function onGround(diver: string): string[] {
  const four = [...there];
  if (diver && !four.includes(diver)) four[3] = diver;
  return four;
}
