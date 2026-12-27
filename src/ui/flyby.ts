import type { Figure, FlybyResult } from '../game/flyby';
import type { GameEvent } from '../game/game';

/** What a diver shouts for it, what the sky says when she has done it, and a small drawing of the line to put on the sky. */
export const FIGURE: Record<Figure, { wish: string; name: string; line: string }> = {
  roll: { wish: 'Barrel roll!', name: 'Barrel roll', line: 'M3 21C9 5 15 5 14 14s-7 7-5 0S19 5 29 12' },
  loop: { wish: 'Do a loop!', name: 'Loop', line: 'M3 25H16A10 10 0 1 0 6 15Q6 25 18 25H29' },
  eight: { wish: 'Figure eight!', name: 'Figure eight', line: 'M16 14C8 14 8 2 16 2s8 12 0 12c-10 0-10 15 0 15s10-15 0-15' },
  climb: { wish: 'Straight up!', name: 'Straight up', line: 'M16 29V4M8 12l8-9 8 9' },
  buzz: { wish: 'Fly low!', name: 'Low pass', line: 'M2 9H28M21 3l8 6-8 6M4 27q3-9 6 0M13 27q3-9 6 0M22 27q3-9 6 0' },
};
/** Nothing outside the sky itself waits for these. */
export const QUIET: ReadonlySet<GameEvent> = new Set<GameEvent>(['show-in', 'show-open', 'fig-roll', 'fig-loop', 'fig-eight', 'fig-climb', 'fig-buzz', 'fig-again', 'roll-start', 'too-low', 'request', 'request-done', 'show-full', 'finale', 'finale-in', 'boom', 'flare']);

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const percent = (r: FlybyResult) => `${Math.floor(r.morale * 100)}%`;

/** What the sky says after the show, and whether that is bad news. */
export function tallyOf(r: FlybyResult): { title: string; line: string; bad: boolean } {
  const bots = `Enemies destroyed: 0\u00a0of\u00a0${r.bots}.`;
  if (!r.figures) return { title: 'She flew past', line: `The squad waved. ${bots}`, bad: true };
  if (r.morale < 0.5) return { title: `Morale ${percent(r)}`, line: `${r.kinds === 1 ? 'They wanted something else.' : 'Tough crowd.'} ${bots}`, bad: true };
  if (r.morale < 1) return { title: `Morale ${percent(r)}`, line: `They want an encore. ${bots}`, bad: false };
  return { title: 'Morale restored', line: `${bots} They\u00a0stayed to the end.`, bad: false };
}
/** The end of the line on the bridge. */
export const cheered = (r: FlybyResult): string => `morale ${percent(r)}, enemies destroyed 0 of ${r.bots}`;
/** The same for the Codes screen: a bold part, then the rest. */
export const applauded = (r: FlybyResult): [string, string] => [`Morale ${percent(r)}`, `, ${count(r.figures, 'stunt')}, 0 of ${r.bots} bots destroyed`];
