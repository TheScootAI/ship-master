import type { SpinResult } from '../game/spin';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** What the monitor says once the gun is gone. */
export function tallyOf(r: SpinResult): { title: string; line: string } {
  const now = `A full turn took ${r.was.toFixed(1)} s. Now it takes ${r.turn.toFixed(1)}.`;
  if (r.down === r.total) return { title: 'Broken in', line: `${now} ${r.falls ? 'Walking straight takes a little longer.' : 'The crew member is still turning.'}` };
  if (!r.down) return { title: 'Still stiff', line: `It hit nothing. ${r.painted ? 'The paint suits it.' : 'Place it wisely.'}` };
  return { title: r.painted > 2 ? 'Pink, but it turns' : 'It turns', line: `${r.down} of ${r.total} bots down. ${now}` };
}

/** The end of the line on the bridge: how quick the gun on its way turns. */
export const turning = (r: SpinResult): string => `once around in ${r.turn.toFixed(1)} s`;
/** The line on the Codes screen. */
export const broken = (r: SpinResult): [string, string] => [`${r.down} of ${r.total} bots`, `, ${turning(r)}${r.falls ? `, dizzy ${times(r.falls)}` : ''}`];
