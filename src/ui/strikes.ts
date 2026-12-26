import type { RunResult, StrikeKind } from '../game/skirmish';

/** "Almo", "Almo and Axeboy", "Almo, UncleBob and Axeboy". */
const names = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);
const secs = (s: number) => `${s.toFixed(1)} s`;

interface Words {
  title: string;
  /** On its practice button. */
  short: string;
  hint: string;
  burned: string;
  verdict: (r: RunResult) => { title: string; line: string };
}

const swept = (r: RunResult, good: string, poor: string, line: string) => ({
  title: r.destroyed === r.total ? 'Area clear' : r.score >= 0.7 ? good : r.score >= 0.35 ? 'Some got away' : poor,
  line: r.burned.length ? `${names(r.burned)} ${r.burned.length > 1 ? 'were not targets' : 'was not a target'}.` : line,
});

/** Everything the screen says about each red strike. */
export const STRIKES: Record<StrikeKind, Words> = {
  laser: {
    title: 'Orbital Laser', short: 'Laser', hint: 'Slide anywhere to steer. Don\'t burn the divers.', burned: 'You burned',
    verdict: (r) => swept(r, 'Good burn', 'Nice light show', `${r.diver} thinks it aims itself.`),
  },
  salvo: {
    title: 'Orbital 380mm', short: '380', hint: 'Tap where each shell goes. Mind the divers.', burned: 'You shelled',
    verdict: (r) => swept(r, 'Good shooting', 'Nice craters', `${r.diver} was sure it would miss.`),
  },
  rhythm: {
    title: 'Orbital Airburst', short: 'Airburst', hint: 'Tap each arrow on its pad.', burned: 'You hit',
    verdict: (r) => {
      const { hits, notes, streak } = r.rhythm!, kept = hits / notes;
      return { ...swept(r, '', '', `${hits} of ${notes} arrows, best streak ${streak}.`), title: kept >= 0.8 || r.destroyed === r.total ? 'Right on the beat' : kept >= 0.5 ? 'Nearly dancing' : 'Two left thumbs' };
    },
  },
  rail: {
    title: 'Orbital Railcannon', short: 'Railcannon', hint: 'Quick, tap the largest one.', burned: 'You hit',
    verdict: ({ rail }) => {
      if (!rail) return { title: '', line: '' };
      if (rail.seconds === null) return { title: 'Too slow', line: `It got bored and shot a ${rail.hit}.` };
      return rail.right ? { title: 'Biggest one down', line: `${rail.hit}, in ${secs(rail.seconds)}.` }
        : { title: 'Not the biggest', line: rail.hit === rail.largest ? `There was a bigger ${rail.hit}.` : `You hit a ${rail.hit}. The ${rail.largest} noticed.` };
    },
  },
};

export const burnedLine = (r: RunResult) => `${STRIKES[r.strike].burned} ${r.burned.length > 1 ? `${r.burned.length} divers` : r.burned[0]}!`;

/** One line for the bridge once a strike is over: a bold part, then the rest. */
export function report(r: RunResult): [string, string] {
  if (r.rail) return [`${r.rail.hit} destroyed`, r.rail.right ? ` for ${r.diver}, ${secs(r.rail.seconds!)}` : `, but the largest got away`];
  return [`${r.destroyed} of ${r.total}`, ` destroyed${r.burned.length ? `, and ${names(r.burned)}` : ` for ${r.diver}`}`];
}
