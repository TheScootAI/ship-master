import type { JetResult } from '../game/jet';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** What went wrong on the way, or that nothing did. */
const mishaps = (r: JetResult): string => [r.bumps && `hit something ${times(r.bumps)}`, r.falls && `fell in the paint ${times(r.falls)}`].filter(Boolean).join(' and ');

/** What the monitor says once the box is gone. */
export function tallyOf(r: JetResult): { title: string; line: string } {
  if (!r.home) return { title: 'Out of time', line: `The pack went without its pilot, who got ${Math.round(r.way * 100)}% of the way.` };
  const said = mishaps(r);
  return said ? { title: 'Test passed', line: `The pilot ${said}. It still counts.` } : { title: 'A perfect test', line: 'Not a scratch, and not a drop of paint. Two parts are missing.' };
}
/** The end of the line on the bridge. */
export const renamed = (r: JetResult): string => (r.home ? (r.falls ? `, with a little blue paint on it` : `, two parts lighter`) : ', without its pilot');
/** The line on the Codes screen. */
export const crossed = (r: JetResult): [string, string] => [r.home ? 'Made it to the box' : `${Math.round(r.way * 100)}% of the way`, mishaps(r) ? `, and ${mishaps(r)}` : ', without a scratch'];
