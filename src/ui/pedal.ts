import type { PedalResult } from '../game/pedal';

const seconds = (n: number) => `${n} ${n === 1 ? 'second' : 'seconds'}`;

/** What the monitor says once the relay is gone. */
export function tallyOf(r: PedalResult): { title: string; line: string } {
  if (!r.charge) return { title: 'No shield', line: 'The relay left empty. It will look very nice down there.' };
  if (r.sooty) return { title: 'Well done', line: `And so is the rider. ${seconds(r.charge)} of shield left.` };
  if (r.charge < r.full) return { title: 'Some shield', line: `${seconds(r.charge)} of it. A full one has ${r.full}.` };
  return { title: 'Shield charged', line: `${seconds(r.charge)}, all by leg.${r.pops ? ` It popped ${r.pops === 1 ? 'once' : `${r.pops} times`}.` : r.seconds === null ? '' : ` It took ${r.seconds.toFixed(1)} s.`}` };
}

/** The end of the line on the bridge: how long the shield that is on its way will last. */
export const lasting = (r: PedalResult): string => (r.charge ? `good for ${r.charge < r.full ? 'only ' : ''}${r.charge} s of shield` : 'with nothing in it');
