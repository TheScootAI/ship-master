import { SQUAD } from './config';

/** Four of the divers, drawn anew each time the page opens: who sits in the pods at the start, in the order of their colors. */
export const LANDING = [...SQUAD].map((name) => ({ name, at: Math.random() })).sort((a, b) => a.at - b.at).slice(0, 4)
  .map(({ name }, i) => ({ name, id: `${name[0]}${i + 1}` }));
