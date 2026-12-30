import { DRUM, type FeedResult } from '../game/feed';

/** What went into the belt instead, by its number. */
export const THINGS = ['a banana', 'a bottle of ketchup', 'a mug of tea'];
const list = (r: FeedResult): string => { const names = [...new Set(r.junk)].map((n) => THINGS[n]); return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`; };

/** What the monitor says once the backpack is gone. */
export function tallyOf(r: FeedResult): { title: string; line: string; bad: boolean } {
  const odd = r.junk.length ? ` It also fires ${list(r)}.` : '';
  if (r.grenades === r.total) return { title: 'Not one hole', line: r.knocked ? `All ${DRUM} grenades. Almo is hugging it.` : `All ${DRUM} grenades, and none on the floor. Almo is hugging it.`, bad: false };
  const few = r.total - r.grenades <= 12, pfft = r.duds ? ` ${r.duds === 1 ? 'One has' : `${r.duds} have`} no top.` : '';
  return { title: `${r.grenades} of ${r.total} grenades`, line: `${r.gaps ? few ? 'Almo will hear a click now and then.' : 'Almo will hear a lot of clicks.' : 'No holes in it.'}${pfft}${odd}`, bad: !few };
}

/** The end of the line on the bridge. */
export const belted = (r: FeedResult): string => `with ${r.grenades} grenades${r.junk.length ? ` and ${r.junk.length === 1 ? THINGS[r.junk[0]] : 'some lunch'}` : ''}`;
/** The line on the Codes screen. */
export const filled = (r: FeedResult): [string, string] => [`${r.grenades} of ${r.total} grenades`, `, ${r.gaps === 1 ? '1 hole' : r.gaps ? `${r.gaps} holes` : 'no holes'}${r.duds ? `, ${r.duds} without a top` : ''}${r.junk.length ? `, and ${list(r)}` : ''}`];
