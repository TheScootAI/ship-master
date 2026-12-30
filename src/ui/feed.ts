import { BELTS, type FeedResult } from '../game/feed';

/** What went into the belt instead, by its number. */
export const THINGS = { beltlauncher: ['a banana', 'a bottle of ketchup', 'a mug of tea'], maxigun: ['a box of crayons', 'a hot dog', 'a bunch of carrots'] };
const list = (r: FeedResult): string => { const names = [...new Set(r.junk)].map((n) => THINGS[r.belt][n]); return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`; };
export const count = (n: number): string => n.toLocaleString('en-US');

/** What the monitor says once the backpack is gone. */
export function tallyOf(r: FeedResult): { title: string; line: string; bad: boolean } {
  const { each } = BELTS[r.belt], odd = r.junk.length ? ` It also fires ${list(r)}.` : '', few = (r.total - r.loaded) / each <= 12, title = `${count(r.loaded)} of ${count(r.total)}`;
  if (r.belt === 'maxigun') {
    if (r.loaded === r.total) return { title: 'Not one gap', line: `All ${count(r.total)} rounds. That is forty seconds without letting go.`, bad: false };
    const back = r.duds ? ` ${r.duds * each} bullets will come out backwards.` : '';
    return { title: `${title} rounds`, line: `${r.gaps ? (few ? 'It will hiccup now and then.' : 'It will hiccup a lot.') : 'No gaps in it.'}${back}${odd}`, bad: !few };
  }
  if (r.loaded === r.total) return { title: 'Not one hole', line: r.knocked ? `All ${r.total} grenades. Almo is hugging it.` : `All ${r.total} grenades, and none on the floor. Almo is hugging it.`, bad: false };
  const pfft = r.duds ? ` ${r.duds === 1 ? 'One has' : `${r.duds} have`} no top.` : '';
  return { title: `${title} grenades`, line: `${r.gaps ? (few ? 'Almo will hear a click now and then.' : 'Almo will hear a lot of clicks.') : 'No holes in it.'}${pfft}${odd}`, bad: !few };
}

const unit = (r: FeedResult): string => (r.belt === 'maxigun' ? 'rounds' : 'grenades');
/** The end of the line on the bridge. */
export const belted = (r: FeedResult): string => `with ${count(r.loaded)} ${unit(r)}${r.junk.length ? ` and ${r.junk.length === 1 ? THINGS[r.belt][r.junk[0]] : 'some lunch'}` : ''}`;
/** The line on the Codes screen. */
export const filled = (r: FeedResult): [string, string] => { const hole = r.belt === 'maxigun' ? 'gap' : 'hole'; return [`${count(r.loaded)} of ${count(r.total)} ${unit(r)}`, `, ${r.gaps === 1 ? `1 ${hole}` : r.gaps ? `${r.gaps} ${hole}s` : `no ${hole}s`}${r.duds ? (r.belt === 'maxigun' ? `, ${r.duds * BELTS.maxigun.each} backwards` : `, ${r.duds} without a top`) : ''}${r.junk.length ? `, and ${list(r)}` : ''}`]; };
