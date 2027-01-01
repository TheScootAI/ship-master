import type { GunKind, ParryResult } from '../game/parry';

const BY: Record<GunKind, string> = { machinegun: 'the Machine Gun', laser: 'the laser', flame: 'the flames', autocannon: 'the Autocannon', rocket: 'the rocket' };
const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
/** What the monitor says once the pod is away. */
export function tallyOf(r: ParryResult): { title: string; line: string; bad: boolean } {
  const { stopped, total, past } = r, got = past.length ? ` He also met ${list(past.map((g) => BY[g]))}.` : ' Then came the rocket.';
  return { title: stopped === total ? 'Shield approved' : stopped * 2 >= total ? 'The shield is fine' : 'The shield is fine. He is not', line: `Stopped ${stopped} of ${total}.${got}`, bad: stopped * 2 < total };
}
/** The end of the line on the bridge. */
export const shielded = (r: ParryResult): string => (r.stopped === r.total ? 'tested against everything' : `tested, and ${r.total - r.stopped} of ${r.total} got past it`);
/** The line on the Codes screen. */
export const parried = (r: ParryResult): [string, string] => [`${r.stopped} of ${r.total} stopped`, r.past.length ? `, hit by ${list(r.past.map((g) => BY[g]))}` : ', and then a rocket'];
