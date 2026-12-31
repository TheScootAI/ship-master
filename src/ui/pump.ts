import type { PumpResult } from '../game/pump';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** What the monitor says once the general has moved on. */
export function tallyOf(r: PumpResult): { title: string; line: string; bad: boolean } {
  const { fuel, total, spills, burnt } = r;
  if (burnt === 'tanks') return { title: 'He got here first', line: `An open tank and a lit cigar. ${fuel} of ${total} seconds of fuel are left.`, bad: true };
  if (burnt === 'floor') return { title: 'Full, and a bit burnt', line: 'The caps were on in time. The floor was not dry in time.', bad: false };
  return { title: 'Both tanks full', line: spills ? `It foamed over ${times(spills)}, but the floor was dry when he got here.` : `${total} seconds of fire, and not a drop on the floor.`, bad: false };
}
/** The end of the line on the bridge. */
export const fueled = (r: PumpResult): string => `with ${r.fuel === r.total ? '' : `${r.fuel} of `}${r.total} seconds of fire`;
/** The line on the Codes screen. */
export const pumped = (r: PumpResult): [string, string] => [`${r.fuel} of ${r.total} seconds of fire`, r.burnt === 'tanks' ? ', and he lit it' : r.spills ? `, foamed over ${times(r.spills)}` : ', nothing spilled'];
