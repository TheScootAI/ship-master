import type { HaulTale, LoadResult } from '../game/load';

const secs = (n: number) => `${n.toFixed(1)} s`;

/** What the monitor says once the Portable Hellbomb is gone, or the ship is. `ship` is the number of the ship you are on by then. */
export function haulTold(r: LoadResult & { haul: HaulTale }, ship: number): { title: string; line: string } {
  const { end, left, armed, asked, bumps, timed } = r.haul;
  if (end === 'boom') return { title: `Ship Master No.\u00a0${ship}`, line: asked ? 'The last one was still filling in the form.' : timed ? 'The last one was running very fast in the wrong place.' : 'The last one kept hitting it.' };
  if (end === 'sky') return { title: 'So close', line: `It had ${secs(left)} left, and the way down takes longer. The clouds never saw it coming.` };
  if (r.missing.length) return { title: 'Too slow', line: 'The pod left without it. Now it lives here.' };
  if (armed) return { title: 'Off the ship', line: timed ? `${r.diver} gets it with ${secs(left)} on the clock. Better than you getting it.` : `${r.diver} gets it already beeping. Better than you getting it.` };
  if (r.late) return { title: 'Timed out', line: 'Nobody was sure, so it launched itself. At least it is calm.' };
  return { title: bumps ? 'Good as new' : 'Sound asleep', line: bumps ? `${bumps === 1 ? 'One bump' : 'A few bumps'}, and one good pat. ${r.diver} will never know.` : `Not one knock. ${r.diver} gets to wake it up.` };
}

/** The end of the line on the bridge. */
export const haulSent = ({ end, left, armed, timed }: HaulTale, missing = false): string => (end === 'sky' ? 'but it went off above the clouds' : missing ? 'empty' : armed ? (timed ? `already beeping, with ${secs(left)} to go` : 'already beeping') : 'calm, and not beeping');

/** On the Codes screen: what came of it. */
export const haulCame = ({ end, left, bumps, armed, timed }: HaulTale, missing = false): [string, string] => {
  const knocks = bumps ? `, ${bumps} ${bumps === 1 ? 'knock' : 'knocks'}` : ', and not one knock';
  return end === 'boom' ? ['The ship is gone', knocks] : end === 'sky' ? ['It went off on the way down', knocks] : missing ? ['The pod left without it', knocks] : armed ? [timed ? `Off the ship with ${secs(left)} left` : 'Off the ship, beeping', knocks] : ['Off the ship, and calm', knocks];
};
