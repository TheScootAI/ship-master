import type { CatchResult } from '../game/catch';

const times = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;
/** What the monitor says once the pod is gone. */
export function tallyOf(r: CatchResult): { title: string; line: string; bad: boolean } {
  const { shells, total, dropped, junk, saved } = r, boss = saved ? '' : ' Nobody caught the chief.', odd = junk ? ` ${junk === 1 ? 'One thing in there is' : `${junk} things in there are`} not a shell.` : '';
  if (!shells) return { title: 'An empty pod', line: `It can still fall on somebody.${boss}`, bad: true };
  if (shells < total) return { title: `${shells} of ${total} shells`, line: `The rest are on the floor. Walk carefully.${odd}${boss}`, bad: shells < total * 0.6 };
  return { title: dropped || junk ? 'Full pod' : 'Clean sheet', line: `${dropped ? `All ${total} shells, and ${dropped} more on the floor.` : `All ${total} shells, and not one on the floor.`}${odd}${boss}`, bad: false };
}

/** The end of the line on the bridge. */
export const caught = (r: CatchResult): string => (r.shells === r.total && r.junk ? `with ${r.total} shells and a surprise` : r.shells ? `with ${times(r.shells, 'shell', 'shells')} in it` : 'with nothing in it');
/** The line on the Codes screen. */
export const bounced = (r: CatchResult): [string, string] => [`${r.shells} of ${r.total} shells`, `, ${r.dropped} dropped${r.saved ? ', chief saved' : ', and the chief'}`];
