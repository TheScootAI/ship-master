import raw from '../data/stratagems.json';

export type Arrow = 'up' | 'down' | 'left' | 'right';
export type Beam = 'red' | 'blue';
export type PodColor = 'yellow' | 'blue' | 'green';

export interface Stratagem {
  id: string;
  name: string;
  /** The light over the spot: red for a strike, blue for everything else. For its code and its key, use colorOf. */
  beam: Beam;
  /** Color of the pod it is dropped in. Strikes have none. */
  pod?: PodColor;
  /** Only if its icon has another color than its pod or its light. */
  color?: PodColor;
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
/** The color of its icon, and so of its code and its key. */
export const colorOf = (s: Stratagem): Beam | PodColor => s.color ?? s.pod ?? s.beam;

/** The stratagem whose full code is exactly these arrows, if there is one. */
export function decode(arrows: readonly Arrow[]): Stratagem | undefined {
  return STRATAGEMS.find((s) => s.code.length === arrows.length && s.code.every((a, i) => a === arrows[i]));
}
