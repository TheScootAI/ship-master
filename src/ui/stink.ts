import type { StinkResult } from '../game/stink';

const seconds = (n: number) => `${n} ${n === 1 ? 'second' : 'seconds'}`;

/** What the monitor says once the shell is gone. */
export function tallyOf(r: StinkResult): { title: string; line: string } {
  if (!r.lasts) return { title: 'Fresh air', line: 'The shell left empty. The bots will be so confused.' };
  if (r.lasts >= r.full) return { title: 'Full shell', line: `${seconds(r.lasts)} of gas. Do not open indoors.` };
  if (r.fill >= 0.6) return { title: 'Gas away', line: `${seconds(r.lasts)} of gas are in the shell. The rest is in the crew.` };
  return { title: 'Mostly air', line: `${seconds(r.lasts)} of gas. A full one has ${r.full}.` };
}

/** The end of the line on the bridge: how long the cloud lasts. */
export const smelling = (r: StinkResult): string => (r.lasts ? `with ${r.lasts < r.full ? 'only ' : ''}${r.lasts} s of gas in it` : 'with nothing but air in it');
