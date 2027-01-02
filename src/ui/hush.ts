import type { HushResult } from '../game/hush';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** What the monitor says once the circle has tried them. */
export function tallyOf(r: HushResult): { title: string; line: string } {
  const loud = r.upsets ? `The circle was upset ${times(r.upsets)}.` : 'Nobody was ever upset.';
  if (r.peace === r.total) return { title: r.upsets > 5 ? 'Peace, after all that' : 'Peace at last', line: `All ${r.total} grenades are at peace. So is the circle. ${loud}` };
  return { title: r.peace < r.total * 0.6 ? 'Still some death in there' : 'Almost peaceful', line: `${r.peace} of ${r.total} grenades are at peace. The others need to talk about it.` };
}
/** The end of the line on the bridge. */
export const pacified = (r: HushResult): string => (r.peace === r.total ? 'with the death taken out' : `with ${r.peace} of ${r.total} grenades at peace`);
/** The line on the Codes screen. */
export const mellowed = (r: HushResult): [string, string] => [`${r.peace} of ${r.total} at peace`, r.upsets ? `, and the circle was upset ${times(r.upsets)}` : ', and nobody was ever upset'];
