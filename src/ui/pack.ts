import { BOXES, ORDERS, type PackResult, type Stuff } from '../game/pack';

const NAMES: Record<Stuff, [one: string, many: string]> = {
  mag: ['magazine', 'magazines'], stim: ['stim', 'stims'], grenade: ['grenade', 'grenades'], shell: ['shell', 'shells'], rocket: ['rocket', 'rockets'], belt: ['ammo belt', 'ammo belts'], mug: ['cup of tea', 'cups of tea'], flag: ['flag', 'flags'], boot: ['boot', 'boots'],
};
/** What has to go into one box, as a list to read out. */
export function contents(box: number): string {
  const all = (Object.entries(ORDERS[box].stuff) as [Stuff, number][]).map(([kind, n]) => `${n} ${NAMES[kind][n === 1 ? 0 : 1]}`);
  return `${all.slice(0, -1).join(', ')} and ${all.at(-1)}.`;
}

const things = (n: number) => `${n} ${n === 1 ? 'thing' : 'things'}`;

/** What the monitor says once the pod is gone. */
export function tallyOf(r: PackResult): { title: string; line: string } {
  const left = r.total - r.things, time = r.seconds === null ? '' : ` in ${r.seconds.toFixed(1)} s`;
  if (r.stowaway) return { title: 'Man overboard', line: `${r.things} things, four boxes and one packer are on their way down.` };
  if (r.boxes === BOXES) return !left ? { title: 'How?!?', line: `${r.things} things in four small boxes${time}.` } : { title: 'Mostly in', line: `${r.things} things in four boxes. ${things(left)} left on the floor.` };
  if (!r.boxes) return { title: 'An empty pod', line: 'It left without a single box.' };
  return { title: 'Out of time', line: `The pod left with ${r.boxes} of ${BOXES} boxes.` };
}

/** The end of the line on the bridge: how the resupply that is on its way was packed. */
export const packedUp = (r: PackResult): string => (r.stowaway ? 'with the packer in it' : r.boxes < BOXES ? `with ${r.boxes} of ${BOXES} boxes` : `with ${r.things} things in it, somehow`);
