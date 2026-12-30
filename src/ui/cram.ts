import type { CramResult } from '../game/cram';

/** What the monitor says once they are gone. */
export function tallyOf(r: CramResult): { title: string; line: string; bad: boolean } {
  const { full, missiles, packed, total, spilled, early } = r, floor = spilled ? ` ${spilled} ${spilled === 1 ? 'is' : 'are'} on the floor.` : '', gone = early ? ` ${early === 1 ? 'One missile' : `${early} missiles`} left through the ceiling.` : '';
  if (!packed) return { title: 'Six empty missiles', line: `They will still sting a little.${floor}${gone}`, bad: true };
  if (full < missiles) return { title: `${full} of ${missiles} missiles full`, line: `${packed} of ${total} grenades got in.${floor}${gone}`, bad: packed < total * 0.6 };
  return { title: spilled || early ? 'All six full' : 'Not one spilled', line: spilled || early ? `${floor}${gone}`.trim() : `${total} grenades, six missiles, and a clean floor.`, bad: false };
}
/** The end of the line on the bridge. */
export const crammed = (r: CramResult): string => (!r.packed ? 'with no grenades in it' : r.full === r.missiles ? `with ${r.packed} grenades` : `with ${r.packed} of ${r.total} grenades`);
/** The line on the Codes screen. */
export const poured = (r: CramResult): [string, string] => [`${r.full} of ${r.missiles} missiles`, `, ${r.spilled || 'none'} spilled${r.early ? `, ${r.early} left early` : ''}`];
