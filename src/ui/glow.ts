import type { GlowResult } from '../game/glow';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`), rings = (n: number) => `${n} ${n === 1 ? 'ring' : 'rings'}`;

/** What the monitor says once the light is in. */
export function tallyOf(r: GlowResult): { title: string; line: string } {
  const burned = r.snaps ? `It burned through the line ${times(r.snaps)}.` : 'It never got through the line.';
  if (r.rings === r.total) return r.snaps > 7 ? { title: 'It fits, just', line: `All ${r.total} rings are on. ${burned}` } : { title: 'Light contained', line: `All ${r.total} rings are on. ${burned}` };
  return { title: r.rings < r.total * 0.6 ? 'Too big for it' : 'A tight fit', line: `${r.rings} of ${r.total} rings. The rest of the light is coming out at the sides.` };
}
/** The end of the line on the bridge. */
export const held = (r: GlowResult): string => `with ${rings(r.rings)} around the light${r.rings < r.total ? ', and it leaks' : ''}`;
/** The line on the Codes screen. */
export const contained = (r: GlowResult): [string, string] => [`${r.rings} of ${r.total} rings`, r.snaps ? `, and it burned through ${times(r.snaps)}` : ', and it never burned through'];
