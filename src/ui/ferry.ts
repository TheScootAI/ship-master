import type { FerryResult } from '../game/ferry';

const trooper = (n: number) => `${n} trooper${n === 1 ? '' : 's'}`;
/** What the monitor says once the ramp is up. The samples come first, because they came first. */
export function deliveredBy(r: FerryResult): { title: string; line: string; bad: boolean } {
  const { samples, dropped, crew, lost, kept, dents, downed } = r, title = `${samples} super samples secured`;
  const extra = 'Also on board: 4 Helldivers.';
  if (kept > 2) return { title, line: `${extra} And ${trooper(kept)} who should have got out.`, bad: false };
  if (crew) return { title, line: `${extra} ${trooper(dropped)} dropped off, and ${crew === 1 ? 'one man' : `${crew} men`} from the hangar crew.`, bad: false };
  if (lost > 2) return { title, line: `${extra} ${trooper(dropped)} dropped off, ${lost} a bit early.`, bad: false };
  return { title, line: `${extra} ${trooper(dropped)} delivered${downed ? `, ${downed} gunship${downed === 1 ? '' : 's'} shot down` : ''}${dents ? '' : ', not a scratch on her'}.`, bad: false };
}
/** The line on the Codes screen. */
export const ferried = (r: FerryResult): [string, string] => [`${r.dropped} of ${r.total} troopers`, r.dents ? `, hit ${r.dents === 1 ? 'once' : `${r.dents} times`}` : ', never hit'];
