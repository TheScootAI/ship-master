import type { LoadResult } from '../game/load';
import type { PartKind } from '../game/parts';

const NAMES: Record<PartKind, [one: string, more: string]> = {
  gun: ['gun', 'guns'], box: ['ammo box', 'ammo boxes'], belt: ['ammo belt', 'ammo belts'], tube: ['second launcher', 'launchers'], rocket: ['rocket', 'rockets'],
  pack: ['backpack', 'backpacks'], crate: ['ammo', 'ammo'], grenade: ['grenade', 'grenades'], stim: ['stim', 'stims'],
};
const listed = (missing: PartKind[]): string => {
  const names = [...new Set(missing)].map((k) => NAMES[k][missing.filter((m) => m === k).length > 1 ? 1 : 0]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0];
};

/** What the monitor says once the hatch is shut. */
export function verdictOf(r: LoadResult): { title: string; line: string } {
  const { cargo, missing, diver, total, seconds } = r, lost = (k: PartKind) => missing.filter((m) => m === k).length;
  if (seconds !== null) return { title: seconds < 5 ? 'Express delivery' : 'Packed', line: `All in, in ${seconds.toFixed(1)} s.` };
  if (!missing.length) return { title: 'Timed out', line: 'Nobody was sure, so it launched itself.' };
  if (missing.length === total) return { title: 'Empty pod', line: `${diver} gets a very nice box.` };
  if (lost('gun')) return { title: 'No gun', line: `${diver} can throw the bullets.` };
  if (lost('tube') === 2) return { title: 'No launchers', line: `${diver} can throw the ${lost('rocket') || total < 4 ? 'rocket' : 'rockets'}.` };
  if (lost('tube')) return { title: 'One launcher', line: `${diver} had better not miss.` };
  if (lost('pack')) return { title: 'No backpack', line: `${diver} is going to need big pockets.` };
  if (missing.length === total - 1 && cargo === 'machinegun') return { title: 'No ammo', line: `${diver} gets a heavy stick.` };
  return { title: 'Hatch shut', line: `It left without the ${listed(missing)}.` };
}

/** The end of the line on the bridge: how the pod that is on its way was packed. */
export const packing = (r: LoadResult): string => (r.seconds !== null ? `packed in ${r.seconds.toFixed(1)} s` : !r.missing.length ? 'launched by itself' : r.missing.length === r.total ? 'empty' : `without the ${listed(r.missing)}`);
