import { FAVORITES, SQUAD } from './config';

export interface Mate { name: string; /** Like the player ids in the game: the first letter, and the place in the squad. */ id: string }
const place = (names: readonly string[]): Mate[] => names.map((name, i) => ({ name, id: `${name[0]}${i + 1}` }));
/** Four of the divers, anyone, in any order. */
export const draw = (random: () => number = Math.random): string[] => [...SQUAD].map((name) => ({ name, at: random() })).sort((a, b) => a.at - b.at).slice(0, 4).map((d) => d.name);
/** This many different things last for nearly every mission. */
const PLENTY = 15;
/**
 * The same four, but with everybody in it who has to ask for one of these: they take the places of others, from the last one on.
 * With a small `kit` everybody comes whose favorite is in it, or that would only lie there while the rest is asked for twice.
 */
export function muster(names: readonly string[], wanted: readonly string[] = [], kit: readonly string[] = []): string[] {
  const few = kit.filter((id) => id !== 'reinforce' && (!FAVORITES[id] || names.includes(FAVORITES[id]))).length < PLENTY;
  const four = [...names], fans = [...wanted, ...(few ? kit : [])].flatMap((id) => FAVORITES[id] ?? []);
  for (const fan of fans) if (!four.includes(fan)) four[four.map((n) => fans.includes(n)).lastIndexOf(false)] = fan;
  return four;
}

/** The spots that the four pods leave from, in the order in which they go: any order, new for every launch. */
export const launchOrder = (random: () => number = Math.random): number[] => [0, 1, 2, 3].map((spot) => ({ spot, at: random() })).sort((a, b) => a.at - b.at).map((s) => s.spot);

const SPOTS = [0.02, 0.34, 0.63, 0.98], LATE = [0, 0.36, 0.66, 1.04];
/** The four of a new squad, this many seconds after the button: side by side across the windows, each straight down to the planet, one a little after the other. `order` is which spot goes when. */
export const squadPods = (seconds: number, order: readonly number[]) =>
  order.map((spot, i) => ({ id: -1 - i, color: 'yellow' as const, x: SPOTS[spot], fall: (seconds - LATE[i]) / 3.2, straight: true })).filter((q) => q.fall >= 0 && q.fall < 1);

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
