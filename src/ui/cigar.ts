import { LIGHTS, type CigarResult } from '../game/cigar';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** What the monitor says when the sentry has gone down to its pod. */
export function tallyOf({ lit, singes, late }: CigarResult): { title: string; line: string; bad: boolean } {
  if (late) return { title: 'He used a match', line: `${lit} of ${LIGHTS} lights. The sentry will practice on the enemy.`, bad: true };
  return { title: singes ? 'Lit, and a bit burnt' : 'It learned some manners', line: singes ? `Three lights, and the general caught fire ${times(singes)}. He did not mind.` : 'Three lights, and not a hair out of place.', bad: false };
}
/** The end of the line on the bridge. */
export const mannered = ({ singes, late }: CigarResult): string => (late ? 'still learning' : singes ? 'and the general is only a bit burnt' : 'with perfect manners');
/** The line on the Codes screen. */
export const kindled = ({ lit, singes }: CigarResult): [string, string] => [`${lit} of ${LIGHTS} lights`, singes ? `, and he caught fire ${times(singes)}` : ', and nobody got burnt'];
