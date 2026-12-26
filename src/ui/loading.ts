import type { LoadResult } from '../game/load';
import type { PartKind } from '../game/parts';

const NAMES: Record<PartKind, string> = { gun: 'gun', box: 'ammo box', belt: 'ammo belt' };
const listed = (missing: PartKind[]): string => {
  const names = [...new Set(missing)].map((k) => (missing.filter((m) => m === k).length > 1 ? `${NAMES[k]}es` : NAMES[k]));
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0];
};

/** What the monitor says once the hatch is shut. */
export function verdictOf(r: LoadResult): { title: string; line: string } {
  const { missing, diver, total, seconds } = r;
  if (seconds !== null) return { title: seconds < 5 ? 'Express delivery' : 'Packed', line: `All in, in ${seconds.toFixed(1)} s.` };
  if (missing.length === total) return { title: 'Empty pod', line: `${diver} gets a very nice box.` };
  if (missing.includes('gun')) return { title: 'No gun', line: `${diver} can throw the bullets.` };
  if (missing.length === total - 1) return { title: 'No ammo', line: `${diver} gets a heavy stick.` };
  return { title: 'Hatch shut', line: `It left without the ${listed(missing)}.` };
}

/** The end of the line on the bridge: how the pod that is on its way was packed. */
export const packing = (r: LoadResult): string => (r.seconds !== null ? `packed in ${r.seconds.toFixed(1)} s` : r.missing.length === r.total ? 'empty' : `without the ${listed(r.missing)}`);
