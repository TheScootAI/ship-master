import type { FoldResult } from '../game/fold';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** What the monitor says once the lid is on, or once the shaft has done it. */
export function tallyOf(r: FoldResult): { title: string; line: string } {
  if (r.crushed) return { title: 'The shaft folded it', line: `Quicker than any of us, too. ${r.grenades ? `${r.grenades} of 60 grenades are in.` : 'The grenades will have to follow later.'}` };
  if (r.grenades < 60) return { title: 'Folded, and hungry', line: `Only ${r.grenades} of 60 grenades are in. Tell them to aim.` };
  return { title: 'It is in', line: r.boings ? `And it only opened ${times(r.boings)} on the way. Do not touch the lid.` : r.caught ? `Caught at the last moment ${times(r.caught)}. Do not touch the lid.` : 'All 60 grenades, and nobody got hurt. Do not touch the lid.' };
}

/** The end of the line on the bridge. */
export const stowed = (r: FoldResult): string => (r.crushed ? 'folded by the shaft' : `folded, with ${r.grenades} grenades`);
/** The line on the Codes screen. */
export const folded = (r: FoldResult): [string, string] => [`${r.grenades} of 60 grenades`, `, ${r.crushed ? 'the shaft had to fold it' : 'folded'}, sprang open ${r.boings ? times(r.boings) : 'never'}`];
