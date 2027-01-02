import type { WashResult } from '../game/wash';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** What the monitor says once the pod is away. */
export function tallyOf(r: WashResult): { title: string; line: string; bad: boolean } {
  const { panes, total, falls } = r;
  return { title: panes === total ? 'Spotless. Almost' : panes * 2 >= total ? 'Clean enough' : 'Hover Pack away', line: `${panes} of ${total} panes clean.${falls ? ` Out of fuel up there ${times(falls)}.` : ''}`, bad: panes * 2 < total };
}
/** The end of the line on the bridge. */
export const rinsed = (r: WashResult): string => (r.panes === r.total ? 'and the windows are clean' : `with ${r.total - r.panes} of ${r.total} panes still dirty`);
/** The line on the Codes screen. */
export const washed = (r: WashResult): [string, string] => [`${r.panes} of ${r.total} panes clean`, r.falls ? `, fell ${times(r.falls)}` : ''];
