// Every tuning number from the plan's Difficulty table lives here.
import type { BotKind } from './laser';

export type DifficultyId = 'recruit' | 'standard' | 'veteran';

/** How the computer reveals the answer after a correct code. You can always pick without it. */
export type DecodeHelp = 'light-tile' | 'name';

export interface Difficulty {
  label: string;
  blurb: string;
  beamsMin: number;
  beamsMax: number;
  beamSeconds: number;
  drift: 'slow' | 'medium' | 'fast';
  margins: 'wide' | 'normal' | 'tight';
  help: DecodeHelp;
  replacements: number;
}

export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  recruit: {
    label: 'Recruit', blurb: 'One call at a time. Entering a code lights its tile.',
    beamsMin: 1, beamsMax: 1, beamSeconds: 45, drift: 'slow', margins: 'wide', help: 'light-tile', replacements: 8,
  },
  standard: {
    label: 'Standard', blurb: 'Two calls at a time. Entering a code names it.',
    beamsMin: 2, beamsMax: 2, beamSeconds: 30, drift: 'medium', margins: 'normal', help: 'name', replacements: 5,
  },
  veteran: {
    label: 'Veteran', blurb: 'Three calls at a time. Best if you know the codes.',
    beamsMin: 3, beamsMax: 4, beamSeconds: 25, drift: 'fast', margins: 'tight', help: 'name', replacements: 3,
  },
};

/** The divers on the surface. Squad size is however many names are here (keep it above beamsMax). */
export const SQUAD = ['Axeboy', 'Almo', 'UncleBob', 'Ballgame68', 'Firo-Agent'];

export const SHARED = {
  tickSeconds: 1 / 60,
  /** A second tap on the same tile this soon is a double tap, not an answer to the next call. */
  doubleTapSeconds: 0.4,
  missionSeconds: 180,
  rushSeconds: 45,
  cooldownScale: 0.25,
  accuracy: { deadOn: 0.05, good: 0.12 },
};

/** Orbital Laser: how long it burns, how wide it is (meters), and what is waiting below. */
export const LASER: Record<DifficultyId, { seconds: number; radius: number; bots: Record<BotKind, number> }> = {
  recruit: { seconds: 18, radius: 2.7, bots: { trooper: 8, berserker: 1, devastator: 1, strider: 1, hulk: 1, tank: 0, fabricator: 0 } },
  standard: { seconds: 16, radius: 2.3, bots: { trooper: 9, berserker: 2, devastator: 2, strider: 1, hulk: 1, tank: 1, fabricator: 0 } },
  veteran: { seconds: 16, radius: 2, bots: { trooper: 10, berserker: 3, devastator: 2, strider: 2, hulk: 1, tank: 1, fabricator: 1 } },
};
