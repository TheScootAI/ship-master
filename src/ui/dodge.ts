import type { DodgeResult } from '../game/dodge';

const bumps = (n: number) => (n === 1 ? 'one ride on the barrel' : `${n} rides on the barrel`);
/** What the monitor says once the pod is away. */
export function tallyOf(r: DodgeResult): { title: string; line: string; bad: boolean } {
  const { switches, total, hits, shaves } = r;
  if (switches < total) return { title: 'Plug pulled', line: `${switches} of ${total} switches${hits ? `, and ${bumps(hits)}` : ''}. It was never off.`, bad: true };
  return { title: 'It is off', line: hits ? `With ${bumps(hits)}.` : shaves ? `Never hit, and ${shaves === 1 ? 'one close shave' : `${shaves} close shaves`}.` : 'And it never hit anybody.', bad: false };
}
/** The end of the line on the bridge. */
export const calmed = (r: DodgeResult): string => (r.switches === r.total ? 'and it has stopped turning' : 'still a little dizzy');
/** The line on the Codes screen. */
export const ducked = (r: DodgeResult): [string, string] => [`${r.switches} of ${r.total} switches`, r.hits ? `, ${bumps(r.hits)}` : ', and never hit'];
