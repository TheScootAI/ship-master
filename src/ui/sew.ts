import { LOOSE, PIECES, type SewResult } from '../game/sew';

const NAMES = { sleeve: 'The sleeve for the pole', stars: 'The row of stars', laurels: 'The laurels', globe: 'The globe' };
const percent = (v: number) => `${Math.round(v * 100)}%`;

/** What the monitor says once it hangs there. */
export function tallyOf(r: SewResult): { title: string; line: string; bad: boolean } {
  const { pieces, total, straight, each, snapped } = r, loose = PIECES.filter((_, i) => i < pieces && each[i] < LOOSE), needles = snapped ? ` ${snapped === 1 ? 'One needle' : `${snapped} needles`} lost to pins.` : '';
  if (pieces < total) return { title: pieces ? `${pieces} of ${total} pieces sewn on` : 'Held together with tape', line: `The rest is on with tape. From far away nobody will see it.${needles}`, bad: true };
  if (loose.length) return { title: `Stitches ${percent(straight)} straight`, line: `${loose.length === 1 ? `${NAMES[loose[0]]} hangs a bit loose.` : `${loose.length} pieces hang a bit loose.`}${needles}`, bad: loose.length > 1 };
  return { title: straight > 0.9 && !snapped ? 'One true flag' : 'The flag is up', line: `Stitches ${percent(straight)} straight.${needles}`, bad: false };
}
/** The end of the line on the bridge. */
export const sewn = (r: SewResult): string => (r.pieces < r.total ? `held together with ${r.pieces ? 'some tape' : 'tape'}` : `with ${percent(r.straight)} straight stitches`);
/** The line on the Codes screen. */
export const stitched = (r: SewResult): [string, string] => [`${r.pieces} of ${r.total} pieces`, `, ${percent(r.straight)} straight${r.snapped ? `, ${r.snapped} ${r.snapped === 1 ? 'needle' : 'needles'} broken` : ''}`];
