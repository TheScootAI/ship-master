import { CANS, type StowGun, type StowResult, type StowRun } from '../game/stow';
import { count } from './feed';

export const GUN_NAMES: Record<StowGun, string> = { machinegun: 'Machine Gun', stalwart: 'Stalwart', heavygun: 'Heavy Machine Gun' };
const cans = (n: number): string => (n === 1 ? '1 can' : `${n} cans`);

/** What the monitor says once the gun is gone. */
export function tallyOf(r: StowResult): { title: string; line: string; bad: boolean } {
  const { diver, short, long, tight } = r, all = r.cans === CANS;
  if (!all) return { title: `${count(r.loaded)} of ${count(r.total)} rounds`, line: r.cans ? `${r.cans === 1 ? 'One full can' : 'Two full cans'}. The rest is still on the reel.` : `${diver} gets a heavy stick.`, bad: true };
  if (!short && !long) return { title: `All ${count(r.total)} rounds`, line: tight ? 'Cut to the bullet, with a small knot somewhere.' : 'Folded like a flag. Super Earth is proud.', bad: false };
  const bits = [long && `${long === 1 ? 'One lid' : `${long} lids`} would not shut.`, short && `${short === 1 ? 'One can' : cans(short)} will rattle.`].filter(Boolean);
  return { title: `${count(r.loaded)} of ${count(r.total)} rounds`, line: bits.join(' '), bad: false };
}
/** The end of the line on the bridge. */
export const gunSent = (r: StowResult): string => `with ${r.cans === CANS ? 'three full cans' : r.cans ? cans(r.cans) : 'no full can'}`;
/** The line on the Codes screen. */
export const canned = (r: StowResult): [string, string] => [`${r.cans} of ${CANS} cans`, `, ${count(r.loaded)} of ${count(r.total)} rounds${r.short + r.long ? `, ${r.short + r.long} cut wrong` : ''}`];

/** What to do about it, in a word or two, and whether it is bad news. */
export function advice(run: StowRun): [string, boolean] {
  const { time: t, phase, can, layer } = run, since = t - run.since, last = run.now.cut;
  if (!run.open) return [run.late && !run.ended ? 'Time! The pod is leaving.' : '', run.late];
  if (phase === 'twist') return t - run.tightAt < 1.1 ? ['Do not pull! Flick up and down.', true] : ['Twisted! Flick up and down.', false];
  if (phase === 'cut') return since > 0.25 ? ['Full! Swipe the yellow link.', false] : ['', false];
  if (phase === 'shut' && last) return last.off > 0 ? [`${last.off} links too long!`, true] : last.off < 0 ? [`${-last.off} links too short!`, true] : ['Clean cut!', false];
  return [can === 0 && layer < 3 ? 'Swipe left and right to fold it in.' : '', false];
}
