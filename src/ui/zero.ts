import { ROUNDS, STATIONS, type ZeroResult } from '../game/zero';

const far = (n: number) => STATIONS[n - 1].far;
/** What the monitor says once it is gone. */
export function tallyOf(r: ZeroResult): { title: string; line: string; bad: boolean } {
  const { dialed, distances, shots, broken, rifle } = r, things = broken ? ` ${broken} ${broken === 1 ? 'thing' : 'things'} on the range will have to be replaced.` : '';
  if (!dialed) return { title: 'Still crooked', line: `The diver can always aim beside it.${things}`, bad: true };
  if (dialed < distances) return { title: `Dialed in at ${far(dialed)} meters`, line: `Farther than that, it is a guess.${things}`, bad: dialed === 1 };
  return { title: 'Scope dialed in', line: shots <= distances * 2 && !broken ? `${shots} rounds, three distances, and nothing else broken.` : `Good to ${far(distances)} meters, with ${shots} rounds${rifle === 'apex' ? ', every one wound up by hand' : ''}.${things}`, bad: false };
}
/** The end of the line on the bridge. */
export const sighted = (r: ZeroResult): string => (r.dialed ? `dialed in at ${far(r.dialed)} meters` : 'with a crooked scope');
/** The line on the Codes screen. */
export const zeroed = (r: ZeroResult): [string, string] => [`${r.dialed} of ${r.distances} distances`, `, ${r.shots} ${r.shots === 1 ? 'round' : 'rounds'}${r.broken ? `, ${r.broken} broken` : ''}`];
export { ROUNDS };
