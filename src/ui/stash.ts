import type { Filling, StashResult, StashRun } from '../game/stash';

/** What a shell sounds like, in one word. */
export const NOISES: Record<Filling, string> = { smoke: 'Fffff.', sheep: 'Baa!', soup: 'Slosh!', popcorn: 'Pop pop!', laundry: 'Flop.', party: 'Toot!', candy: 'Squish.' };

const INSTEAD: Record<Exclude<Filling, 'smoke'>, string> = {
  sheep: 'They asked for smoke and got a sheep.', soup: 'They asked for smoke and got soup.', popcorn: 'They asked for smoke and got a snack.',
  laundry: 'They asked for smoke and got somebody\'s laundry.', party: 'They asked for smoke and got a party.', candy: 'They asked for smoke and got dessert.',
};

/** What the screen says once it is down there. */
export function tallyOf(r: StashResult): { title: string; line: string } {
  if (r.fired === null) return { title: 'No smoke', line: 'He slept through it. Again.' };
  if (r.fired !== 'smoke') return { title: 'Not smoke', line: INSTEAD[r.fired] };
  const n = r.misfires.length;
  return { title: 'Smoke delivered', line: n ? `After ${n === 1 ? 'one surprise' : `${n} surprises`} in the room.` : r.byItself ? 'The button got tired of waiting.' : `In ${r.seconds!.toFixed(1)} s, after 31 years.` };
}

/** The end of the line on the bridge. */
export const sentAs = (r: StashResult): string => (r.fired === null ? 'who is still waiting for it' : r.fired === 'smoke' ? 'who cannot see a thing' : 'and it was not smoke');

/** What to do now, in a few words, and whether it is bad news. */
export function advice(run: StashRun): [string, boolean] {
  const { phase, held, time: t } = run;
  if (phase === 'wake') return [run.open ? 'Rub off the cobwebs.' : '', false];
  if (run.late && phase !== 'away') return ['Out of time! Send anything!', true];
  if (phase === 'load') return [run.grabbed ? 'No, wait!' : '', true];
  if (phase === 'bang') return [t > run.phaseAt + 0.5 ? 'That was not smoke.' : '', true];
  if (phase === 'ready') return [t > run.phaseAt + 0.8 ? 'He can\'t. You press it!' : 'That is smoke!', false];
  if (phase !== 'hunt') return ['', false];
  if (!held) return ['Tap a shell to take it down.', false];
  if (!run.settled) return ['', false];
  if (!held.read) return ['Rub the dust off the label.', false];
  if (held.worn) return [held.shaken ? 'Was that smoke?' : 'No label left. Shake it!', false];
  return ['Just a cloud means smoke.', false];
}
