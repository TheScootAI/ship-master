import type { CurlResult } from '../game/curl';

/** What the monitor says once the general has asked. */
export function tallyOf(r: CurlResult): { title: string; line: string; bad: boolean } {
  const { reps, total, arms } = r;
  if (reps === total) return { title: 'Pumped up', line: `All ${total} reps, and ${arms} centimeters of arm. One Commando has been found.`, bad: false };
  return { title: reps * 2 < total ? 'Noodle arms' : 'Nearly pumped', line: `${reps} of ${total} reps, and ${arms} centimeters of arm. It looked bigger in the mirror.`, bad: reps * 2 < total };
}
/** The end of the line on the bridge. */
export const lifted = (r: CurlResult): string => `and the arms are ${r.arms} centimeters now`;
/** The line on the Codes screen. */
export const pumped = (r: CurlResult): [string, string] => [`${r.reps} of ${r.total} reps`, `, and arms of ${r.arms} centimeters`];
