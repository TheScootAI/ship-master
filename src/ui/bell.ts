import { POINTS, type BellResult } from '../game/bell';

/** What the monitor says once the pod is away. */
export function tallyOf(r: BellResult): { title: string; line: string; bad: boolean } {
  const { best, rang, charges, total } = r;
  if (!rang) return { title: 'Sent as it is', line: `${best} of ${POINTS}, and nobody asked what the charges are for.`, bad: true };
  if (charges < total) return { title: 'Hammer away', line: `The bell is broken, and ${charges} of ${total} charges went along.`, bad: charges < total / 2 };
  return { title: 'It works', line: `${best} by hand. With a charge on, right through the bell. All ${total} charges packed.`, bad: false };
}
/** The end of the line on the bridge. */
export const hammered = (r: BellResult): string => (r.charges ? `with ${r.charges === r.total ? '' : `${r.charges} of `}${r.total} charges` : 'without a single charge');
/** The line on the Codes screen. */
export const belled = (r: BellResult): [string, string] => [`${r.best} of ${POINTS} by hand`, r.rang ? `, ${r.charges} of ${r.total} charges packed` : ', and the bell never rang'];
