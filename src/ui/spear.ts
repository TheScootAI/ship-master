import type { SpearResult } from '../game/spear';

const kicked = (n: number): string => (n === 1 ? 'He kicked once.' : `He kicked ${n} times.`);
/** What the monitor says once the case is gone. */
export function tallyOf(r: SpearResult): { title: string; line: string; bad: boolean } {
  const { spears, full, total, kicks } = r, bad = spears < total - 3;
  if (spears < total) return { title: `${spears} of ${total} spears`, line: `The rest are still dry.${kicks ? ` ${kicked(kicks)}` : ''}`, bad };
  if (full < total) return { title: 'All twelve in the case', line: `${total - full} of them could have used more gas.${kicks ? ` ${kicked(kicks)}` : ''}`, bad };
  return { title: 'Twelve full spears', line: kicks ? kicked(kicks) : 'And Stinky never found out.', bad };
}
/** The end of the line on the bridge. */
export const gassed = (r: SpearResult): string => `with ${r.spears === r.total ? r.spears : `${r.spears} of ${r.total}`} spears full of Stinky`;
/** The line on the Codes screen. */
export const dipped = (r: SpearResult): [string, string] => [`${r.spears} of ${r.total} spears`, `, ${r.kicks ? `kicked ${r.kicks === 1 ? 'once' : `${r.kicks} times`}` : 'not one kick'}`];
