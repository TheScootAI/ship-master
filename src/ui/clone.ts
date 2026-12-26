import type { CloneResult, CloneRun, Memory, MemoryId } from '../game/clone';
import { isGood } from '../game/clone';

/** What each memory is called, and what it does to a diver when it is gone, or when it is there and should not be. */
const ABOUT: Record<MemoryId, { name: string; odd: string }> = {
  salute: { name: 'How to salute', odd: 'salutes with a foot' },
  planet: { name: 'What we fight for', odd: 'fights for nobody in particular' },
  rifle: { name: 'Which end goes bang', odd: 'holds the gun backward' },
  stim: { name: 'Where the needle goes', odd: 'drinks the stims' },
  grenade: { name: 'When to let go', odd: 'hangs on to grenades' },
  squad: { name: 'The names of the squad', odd: 'calls everybody Steve' },
  tea: { name: 'Two sugars, no milk', odd: 'asks for coffee' },
  dog: { name: 'A very good dog', odd: 'has forgotten who is a good boy' },
  death: { name: 'How it ended last time', odd: 'flinches at campfires' },
  tanks: { name: 'The room full of copies', odd: 'wants to know who is in the tanks' },
  flower: { name: 'The bot that was nice', odd: 'waves at the bots' },
  beach: { name: 'The vacation they promised', odd: 'has packed for the beach' },
};

/** A letter that nobody has remembered yet. */
export const HIDDEN = '_';

/** The name of the memory in the port. It gets clearer with every ring that is in. */
export function nameOf(m: Memory): string {
  const { name } = ABOUT[m.id], known = m.in.filter(Boolean).length / m.in.length;
  if (m.fate !== 'waiting' || known === 1) return name;
  return [...name].map((c, i) => (c === ' ' || ((i * 7 + 3) % 10) / 10 < known * 0.9 ? c : HIDDEN)).join('');
}

/** What the computer makes of what you did with it. */
export const fateOf = (m: Memory): { word: string; bad: boolean } =>
  m.fate === 'loaded' ? (isGood(m.id) ? { word: 'Loaded', bad: false } : { word: 'Loaded. Oh dear', bad: true })
    : isGood(m.id) ? { word: 'Gone. That was a good one', bad: true } : { word: 'Never happened', bad: false };

/** One short line of help. */
export function helpFor(run: CloneRun): string {
  if (run.time < 1.9 || run.ended) return '';
  if (run.twisting) return 'Turn it to lock it.';
  if (!run.memory) return '';
  if (run.at === 0) return 'Turn the rings until it fits.';
  return 'Bad for morale? Forget it.';
}

const join = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
/** What the monitor says once the hose is off. */
export function wakingOf(r: CloneResult): { title: string; line: string; bad: boolean } {
  const { fallen: who, copy, missing, knows, seconds } = r, odd = [...knows, ...missing].map((m) => ABOUT[m].odd);
  if (!odd.length) return { title: 'Good as new', line: `${who} No. ${copy + 1} remembers everything that matters.`, bad: false };
  const title = knows.length ? (missing.length ? 'Not quite right' : 'Knows too much') : missing.length > 2 ? 'Mostly blank' : 'Close enough';
  return { title, line: `${seconds === null ? 'Out of time. ' : ''}${who} No. ${copy + 1} ${join(odd.slice(0, 2))}.`, bad: true };
}

/** The end of the line on the bridge: who is on the way down, and in what state. */
export function wokenAs(r: CloneResult): string {
  const odd = [...r.knows, ...r.missing][0];
  return odd ? `${r.fallen} is back, but ${ABOUT[odd].odd}` : `${r.fallen} is back, good as new`;
}
