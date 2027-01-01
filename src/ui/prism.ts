import { FAR, type Burnt, type PrismResult } from '../game/prism';

const WHAT: Record<Burnt, string> = { mug: 'the coffee', cake: 'the cake', toaster: 'the toast', plant: 'the plant', crew: 'one engineer' };
const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
/** What the monitor says once it is gone. */
export function tallyOf(r: PrismResult): { title: string; line: string; bad: boolean } {
  const { aligned, rounds, turns, burnt } = r, hot = burnt.length ? ` It also heated ${list(burnt.map((b) => WHAT[b]))}.` : '';
  if (!aligned) return { title: 'Still crooked', line: `The light comes out somewhere. Nobody knows where.${hot}`, bad: true };
  if (aligned < rounds) return { title: `Straight up to ${FAR[aligned - 1]} meters`, line: `Farther than that, it wanders off.${hot}`, bad: aligned === 1 };
  return { title: 'Light straightened', line: burnt.length ? `Three out of three, in ${turns} turns.${hot}` : `Three out of three, in ${turns} turns, and nothing else got hot.`, bad: false };
}
/** The end of the line on the bridge. */
export const straightened = (r: PrismResult): string => (r.aligned ? `straight up to ${FAR[r.aligned - 1]} meters` : 'with crooked light');
/** The line on the Codes screen. */
export const lined = (r: PrismResult): [string, string] => [`${r.aligned} of ${r.rounds} straight`, `, ${r.turns} ${r.turns === 1 ? 'turn' : 'turns'}${r.burnt.length ? `, ${r.burnt.length} heated` : ''}`];
