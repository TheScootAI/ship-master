import type { MinesResult } from '../game/mines';

const loose = (n: number) => (n === 1 ? 'one is loose on the floor' : `${n} are loose on the floor`);

/** What the monitor says once the pod is shut. */
export function tallyOf(r: MinesResult): { title: string; line: string } {
  const { placed, total, dropped, seconds } = r, left = total - placed;
  if (seconds !== null) {
    if (!dropped) return { title: 'Not one dropped', line: `All ${total} mines in, in ${seconds.toFixed(1)} s.` };
    return { title: dropped > 5 ? 'Do not move' : 'Watch your step', line: `All ${total} mines in, and ${loose(dropped)}.` };
  }
  const short = left === 1 ? 'one hole short' : `${left} holes short`;
  if (dropped > 5) return { title: 'Do not move', line: `The pod left ${short}, and ${loose(dropped)}.` };
  if (left <= 4) return { title: 'So close', line: `It left ${short}.` };
  return { title: left >= total / 3 ? 'Mostly holes' : 'Pod away', line: `It left with ${placed} of ${total} mines${dropped ? `, and ${loose(dropped)}` : ''}.` };
}

/** The end of the line on the bridge: how the mine pod that is on its way was filled. */
export const mining = (r: MinesResult): string => (r.seconds !== null ? `filled in ${r.seconds.toFixed(1)} s` : `with ${r.placed} of ${r.total} mines`);
