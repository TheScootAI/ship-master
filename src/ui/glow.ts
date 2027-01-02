import type { GlowResult } from '../game/glow';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** What the monitor says once the light is in. */
export function tallyOf(r: GlowResult): { title: string; line: string } {
  const away = r.snaps ? `It got away ${times(r.snaps)}.` : 'It never got away.';
  if (r.gulps === r.total) return { title: r.snaps > 3 ? 'In, at last' : 'Light contained', line: `All of the light is in the cannon. ${away}` };
  return { title: r.gulps < r.total * 0.6 ? 'Too much light' : 'A tight fit', line: `${r.gulps} of ${r.total} gulps. The rest was pushed in, and is coming out at the sides.` };
}
/** The end of the line on the bridge. */
export const held = (r: GlowResult): string => (r.gulps === r.total ? 'with all of the light in it' : 'and it leaks');
/** The line on the Codes screen. */
export const contained = (r: GlowResult): [string, string] => [`${r.gulps} of ${r.total} gulps`, r.snaps ? `, and the light got away ${times(r.snaps)}` : ', and the light never got away'];
