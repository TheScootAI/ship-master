import type { HaulTale, LoadResult } from '../game/load';

const secs = (n: number) => `${n.toFixed(1)} s`;

/** What the monitor says once the Portable Hellbomb is gone, or the ship is. `ship` is the number of the ship you are on by then. */
export function haulTold(r: LoadResult & { haul: HaulTale }, ship: number): { title: string; line: string } {
  const { end, left, by, bumps, timed } = r.haul;
  if (end === 'boom') return { title: `Ship Master No.\u00a0${ship}`, line: by === 'pat' ? 'The last one was still filling in the form.' : timed ? 'The last one was running very fast in the wrong place.' : 'The last one kept hitting it.' };
  if (end === 'sky') return { title: 'So close', line: `It had ${secs(left)} left, and the way down takes longer. The clouds never saw it coming.` };
  if (!timed) return { title: by === 'pat' ? 'Gently does it' : 'Off the ship', line: bumps ? 'It left angry, and that is what it is for.' : 'Not one knock. It left in a very good mood.' };
  if (by === 'pat') return { title: left > 5 ? 'Express delivery' : 'Off the ship', line: `${r.diver} gets it with ${secs(left)} on the clock. You did everything right. Then somebody patted it.` };
  return { title: 'Off the ship', line: `${r.diver} gets it with ${secs(left)} on the clock. Better than you getting it.` };
}

/** The end of the line on the bridge. */
export const haulSent = ({ end, left, by, timed }: HaulTale): string => (end === 'sky' ? 'but it went off above the clouds' : timed ? `already beeping, with ${secs(left)} to go` : by === 'knock' ? 'already beeping' : 'and it only beeps a little');

/** On the Codes screen: what came of it. */
export const haulCame = ({ end, left, bumps, timed }: HaulTale): [string, string] => {
  const knocks = bumps ? `, ${bumps} ${bumps === 1 ? 'knock' : 'knocks'}` : ', and not one knock';
  return end === 'boom' ? ['The ship is gone', knocks] : end === 'sky' ? ['It went off on the way down', knocks] : [timed ? `Off the ship with ${secs(left)} left` : 'Off the ship', knocks];
};
