import type { FluidResult } from '../game/fluid';

const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const warps = (n: number) => `${NUMBER[n] ?? n} ${n === 1 ? 'warp' : 'warps'}`;

/** What the monitor says once the pack is gone. */
export function tallyOf(r: FluidResult): { title: string; line: string } {
  if (!r.loads) return { title: 'Just a backpack', line: r.pops ? `No fluid in it. The assistant has had all ${warps(r.pops)}.` : 'No dark fluid in it. It has never been this safe.' };
  const had = r.pops ? ` The assistant has already had ${warps(r.pops)}.` : '';
  if (r.loads < r.total) return { title: 'Not quite full', line: `Good for ${warps(r.loads)}.${had || ' Choose well.'}` };
  if (r.pops) return { title: 'Pack ready', line: `Good for ${warps(r.loads)}.${had}` };
  if (r.lost) return { title: 'Pack ready', line: `Good for ${warps(r.loads)}. ${r.lost === 1 ? 'One thing is' : 'A few things are'} somewhere else now.` };
  return { title: 'Steady hands', line: `Good for ${warps(r.loads)}. Nobody and nothing was lost.` };
}

/** The end of the line on the bridge: how often the pack can be used. */
export const warping = (r: FluidResult): string => (r.loads ? `good for ${r.loads < r.total ? 'only ' : ''}${warps(r.loads)}` : 'with nothing in it');
/** On the Codes screen, once it has been played. */
export const poured = (r: FluidResult): [string, string] => [`${r.loads} of ${r.total} drops`, `${r.pops ? `, ${r.pops === 1 ? '1 explosion' : `${r.pops} explosions`}` : ', no explosions'}${r.lost ? `, ${r.lost} ${r.lost === 1 ? 'thing' : 'things'} lost` : ''}`];
