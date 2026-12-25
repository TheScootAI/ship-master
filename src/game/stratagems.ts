import raw from '../data/stratagems.json';

export type Arrow = 'up' | 'down' | 'left' | 'right';
export type Beam = 'red' | 'blue';

export interface Stratagem {
  id: string;
  name: string;
  beam: Beam;
  code: Arrow[];
  /** Base cooldown in seconds, before SHARED.cooldownScale. */
  cooldown: number;
  fallTime: number;
  /** Fraction of map width. */
  blastRadius: number;
  minigame: string;
  icon: string;
}

export const STRATAGEMS = raw as Stratagem[];
export const byId = new Map(STRATAGEMS.map((s) => [s.id, s]));

/** The stratagem whose full code is exactly these arrows, if there is one. */
export function decode(arrows: readonly Arrow[]): Stratagem | undefined {
  return STRATAGEMS.find((s) => s.code.length === arrows.length && s.code.every((a, i) => a === arrows[i]));
}
