import type { TrayResult } from '../game/tray';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`), trays = (n: number) => `${n} ${n === 1 ? 'tray' : 'trays'}`;

/** What the monitor says once the sentry is gone. */
export function tallyOf(r: TrayResult): { title: string; line: string } {
  const flew = r.blasts ? `Into the lockers: ${times(r.blasts)}.` : 'Nobody flew, until it was over.';
  if (r.down === r.total) return r.blasts > 2 ? { title: 'Fed, and well done', line: `All ${r.total} bots down. So is the crew. ${flew}` } : { title: 'Well fed', line: `All ${r.total} bots down. ${flew}` };
  return { title: r.down < r.total * 0.6 ? 'Still hungry' : 'Almost full', line: `${r.down} of ${r.total} bots down, with ${trays(r.trays)}. ${r.blasts ? flew : 'At least nobody flew.'}` };
}
/** The end of the line on the bridge. */
export const fed = (r: TrayResult): string => `fed ${trays(r.trays)}${r.blasts ? `, and the crew flew ${times(r.blasts)}` : ''}`;
/** The line on the Codes screen. */
export const loaded = (r: TrayResult): [string, string] => [`${r.down} of ${r.total} bots`, `, ${fed(r)}`];
