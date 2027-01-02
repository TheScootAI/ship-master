import type { LatchResult } from '../game/latch';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** What the monitor says once the gun has been tried. */
export function tallyOf(r: LatchResult): { title: string; line: string } {
  const hit = r.misses ? `A rail got away ${times(r.misses)}.` : 'No rail ever got away.';
  if (r.locks === r.total) return { title: r.misses > 6 ? 'Locked, in the end' : 'Rails locked', line: `All ${r.total} catches hold. ${hit}` };
  return { title: r.locks < r.total * 0.6 ? 'Loose rails' : 'Almost locked', line: `${r.locks} of ${r.total} catches hold. The rest is up to the springs.` };
}
/** The end of the line on the bridge. */
export const locked = (r: LatchResult): string => (r.locks === r.total ? 'with both rails locked' : `with ${r.locks} of ${r.total} catches locked`);
/** The line on the Codes screen. */
export const railed = (r: LatchResult): [string, string] => [`${r.locks} of ${r.total} catches`, r.misses ? `, and a rail got away ${times(r.misses)}` : ', and no rail got away'];
