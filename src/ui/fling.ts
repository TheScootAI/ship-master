import type { FlingResult } from '../game/fling';

/** What the monitor says once the gun is gone. */
export function tallyOf(r: FlingResult): { title: string; line: string } {
  const far = r.record ? ` The record is ${r.record} m.` : '';
  if (r.down === r.total) return { title: 'Nobody saw that', line: r.flung === r.down ? `${r.down} tanks, and not one hard landing.${far}` : `${r.down} tanks, and ${r.flung - r.down} hard ${r.flung - r.down === 1 ? 'landing' : 'landings'}.${far}` };
  if (!r.flung) return { title: 'Back to work', line: 'And nobody even got a turn.' };
  return { title: 'Back to work', line: `${r.down} of ${r.total} tanks.${far}` };
}

/** The end of the line on the bridge. */
export const sprung = (r: FlingResult): string => (r.record ? `throws a person ${r.record} m` : 'only used as intended');
/** The line on the Codes screen. */
export const thrown = (r: FlingResult): [string, string] => [`${r.down} of ${r.total} tanks`, `, ${r.flung} flung${r.record ? `, record ${r.record} m` : ''}`];
