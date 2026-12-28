import type { CoreResult } from '../game/core';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** What the monitor says once the bomb is gone, or the ship is. `ship` is the number of the ship you are on by then. */
export function tallyOf(r: CoreResult, ship: number): { title: string; line: string } {
  if (r.end === 'boom') return { title: `Welcome aboard, Ship Master No. ${ship}`, line: r.rings < 3 ? 'The last one touched the metal. Please do not.' : 'The last one was a little slow with the rods.' };
  if (r.end === 'dud') return { title: 'Out of time', line: 'It left without its star. It still looks very scary.' };
  if (!r.touches) return { title: 'Perfectly calm', line: 'One small star, not a scratch on it. It has to be armed by hand. There was no money for a remote.' };
  return { title: 'Star loaded', line: `It touched the metal ${times(r.touches)}, and it has not forgotten.` };
}

/** The end of the line on the bridge. */
export const sentWith = (r: CoreResult): string => (r.end === 'dud' ? 'without the star that goes in it' : r.touches ? 'with a very angry star in it' : 'with a perfectly calm star in it');

/** On the Codes screen: what came of it. */
export const survived = (r: CoreResult): [string, string] =>
  r.end === 'boom' ? ['The ship is gone', `, ${r.rings} of 3 rings, ${r.notches} of ${r.of} rods`]
    : r.end === 'dud' ? ['Out of time', `, ${r.rings} of 3 rings, ${r.notches} of ${r.of} rods`]
      : ['Star loaded', r.touches ? `, touched the metal ${times(r.touches)}` : ', and it never touched the metal'];
