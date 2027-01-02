import type { ShockKind } from './fluid';
import type { CutOut } from './spin';
// Every tuning number from the plan's Difficulty table lives here.
import { Rng } from './rng';
import type { Tempo } from './beat';
import type { Foe } from './drill';
import type { PartKind } from './parts';
import type { BotKind } from './skirmish';

export type DifficultyId = 'recruit' | 'standard' | 'veteran';

/** How the computer reveals the answer after a correct code. You can always pick without it. */
export type DecodeHelp = 'light-tile' | 'name';

export interface Difficulty {
  label: string;
  blurb: string;
  beamSeconds: number;
  drift: 'slow' | 'medium' | 'fast';
  margins: 'wide' | 'normal' | 'tight';
  help: DecodeHelp;
  replacements: number;
}

/**
 * The three paces: one call at a time on all of them. Recruit has no time limits in the mini-games, Standard has them,
 * and Veteran has shorter ones. The level of a mission sets its pace (`paceOf` in shop.ts); the names are only used in here. Below, `seconds: Infinity` means
 * no limit: nothing ends because of the time, and no clock is shown. What is timing by its nature stays.
 */
export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  recruit: {
    label: 'None', blurb: 'No time limits. A code lights its tile.',
    beamSeconds: 45, drift: 'slow', margins: 'wide', help: 'light-tile', replacements: 8,
  },
  standard: {
    label: 'Normal', blurb: 'Normal time limits',
    beamSeconds: 30, drift: 'medium', margins: 'normal', help: 'name', replacements: 5,
  },
  veteran: {
    label: 'Short', blurb: 'Short time limits',
    beamSeconds: 25, drift: 'fast', margins: 'tight', help: 'name', replacements: 3,
  },
};

/** The divers on the surface. Squad size is however many names are here (keep it above SHARED.calls). */
export const SQUAD = ['Axeboy', 'Almo', 'UncleBob', 'Ballgame68', 'Firo-Argent', 'Fibi'];
/** Everybody's favorites: nobody else ever asks for one of these. Whoever has just bought one, or gets it lent, has that diver in the squad (`muster` in squad.ts). */
export const FAVORITES: Readonly<Record<string, string>> = { barrage380: 'Almo', beltlauncher: 'Almo', cluster: 'UncleBob', frv: 'Ballgame68', supplyfrv: 'Ballgame68', incinerator: 'Ballgame68' };

/** How many of each diver there have been, before you came along. */
export const COPIES: Record<string, number> = { Axeboy: 112, Almo: 23, UncleBob: 47, Ballgame68: 67, 'Firo-Argent': 6, Fibi: 31 };

export const SHARED = {
  /** How many divers call at once, on every level. */
  calls: 1,
  tickSeconds: 1 / 60,
  /** A second tap on the same tile this soon is a double tap, not an answer to the next call. */
  doubleTapSeconds: 0.4,
  /** A wrong pick crashes the computer for this long. */
  errorSeconds: 2,
  /** From the moment you are back in your seat until somebody calls again, the landing of the pod included: time for a word from whoever asked, and to load what comes next. */
  breatherSeconds: 1.8,
  /** A pod is down this soon after its mini-game, whatever it is, so that it lands within the breather. */
  hurrySeconds: 1.7,
  rushSeconds: 45,
  cooldownScale: 0.25,
  accuracy: { deadOn: 0.05, good: 0.12 },
};

/**
 * Requisition slips. A right pick, how quickly it was made, the streak, and how well the
 * mini-game went (its score, 0 to 1, times `job`), all times the level.
 */
export const PAY = {
  /** Friendly fire: what every Helldiver costs that your own strike kills. */
  fine: 1000,
  pick: 50, quick: 50, streak: 5, streakMost: 50, job: 200,
  level: { recruit: 1, standard: 1.5, veteran: 2 } satisfies Record<DifficultyId, number>,
  /** Seconds a call may take and still get all of `quick`, and when none of it is left. */
  quickSeconds: { recruit: { fast: 4, slow: 15 }, standard: { fast: 3, slow: 12 }, veteran: { fast: 2.5, slow: 10 } } satisfies Record<DifficultyId, { fast: number; slow: number }>,
};

/**
 * Part of the score of some mini-games is for time to spare. Without a time limit there is none to have,
 * so finishing gets this share of that part: enough for a top grade, and less than a quick hand gets on Standard.
 */
export const UNTIMED = 0.75;

/** Orbital Laser: how long it burns, how wide it is (meters), and what is waiting below. */
export const LASER: Record<DifficultyId, { seconds: number; radius: number; bots: Partial<Record<BotKind, number>> }> = {
  recruit: { seconds: Infinity, radius: 2.7, bots: { trooper: 8, berserker: 1, devastator: 1, strider: 1, hulk: 1 } },
  standard: { seconds: 16, radius: 2.3, bots: { trooper: 9, berserker: 2, devastator: 2, strider: 1, hulk: 1, tank: 1 } },
  veteran: { seconds: 14, radius: 2, bots: { trooper: 10, berserker: 3, devastator: 2, strider: 2, hulk: 1, tank: 1, fabricator: 1 } },
};

/**
 * The barrages. The two HE ones are told apart the way Scott put it: the 380 reaches further and
 * hits wider but loads slowly, the 120 has a small circle and quick hands.
 * The napalm is slower than either, and its fire is the point. `reload` is
 * seconds from one shell to the next, `flight` from the tap to the bang, and `reach`
 * how far from the middle of the circle a shell can go (meters, half the real barrage area).
 */
export const GUNS = {
  salvo: { reload: 1.5, flight: 1.1, reach: 18 },
  salvo120: { reload: 0.9, flight: 0.8, reach: 13 },
  napalm: { reload: 2, flight: 1.2, reach: 15 },
};
/** All barrages: seconds of firing, or how many shells where there is no time limit (as many as fit in the 15 seconds), how wide each blast is (meters), and what is waiting below. */
export const SALVO: Record<DifficultyId, { seconds: number; shells: number; radius: number; bots: Partial<Record<BotKind, number>> }> = {
  recruit: { seconds: Infinity, shells: 10, radius: 7.5, bots: { trooper: 12, berserker: 3, devastator: 3, strider: 1, hulk: 1 } },
  standard: { seconds: 15, shells: Infinity, radius: 7, bots: { trooper: 17, berserker: 5, devastator: 4, strider: 2, hulk: 2, tank: 1 } },
  veteran: { seconds: 13, shells: Infinity, radius: 6.5, bots: { trooper: 19, berserker: 6, devastator: 5, strider: 3, hulk: 2, tank: 2, fabricator: 1 } },
};
export const SALVO120: typeof SALVO = {
  recruit: { seconds: Infinity, shells: 16, radius: 5.8, bots: { trooper: 13, berserker: 3, devastator: 2, strider: 1, hulk: 1 } },
  standard: { seconds: 13, shells: Infinity, radius: 5.4, bots: { trooper: 18, berserker: 5, devastator: 4, strider: 2, hulk: 2, tank: 1 } },
  veteran: { seconds: 11, shells: Infinity, radius: 5, bots: { trooper: 20, berserker: 6, devastator: 5, strider: 3, hulk: 2, tank: 1 } },
};
/** Here `radius` is how far the fire from one shell runs. */
export const NAPALM: typeof SALVO = {
  recruit: { seconds: Infinity, shells: 13, radius: 7, bots: { trooper: 12, berserker: 3, devastator: 2, strider: 1 } },
  standard: { seconds: 22, shells: Infinity, radius: 6.8, bots: { trooper: 14, berserker: 4, devastator: 3, strider: 1, hulk: 1 } },
  veteran: { seconds: 19, shells: Infinity, radius: 6.6, bots: { trooper: 16, berserker: 5, devastator: 4, strider: 2, hulk: 1 } },
};
export const BARRAGES: Record<keyof typeof GUNS, typeof SALVO> = { salvo: SALVO, salvo120: SALVO120, napalm: NAPALM };

/** Orbital Railcannon: seconds to choose. After that it takes the smallest target by itself. Scott chose the 0.75. */
export const RAIL_SECONDS: Record<DifficultyId, number> = { recruit: Infinity, standard: 0.75, veteran: 0.6 };
/**
 * Orbital Airburst as a rhythm game: how fast the beat is, how long the tune
 * runs, how long an arrow takes to fall, how close a tap must be (seconds),
 * and how often an arrow falls between beats or beside another one.
 */
export const RHYTHM: Record<DifficultyId, Tempo & { between: number; pairs: number }> = {
  recruit: { bpm: 96, beats: 28, fall: 2, perfect: 0.085, good: 0.19, between: 0, pairs: 0, bots: { trooper: 17, berserker: 3, devastator: 2 } },
  standard: { bpm: 112, beats: 32, fall: 1.7, perfect: 0.075, good: 0.16, between: 0.3, pairs: 0.25, bots: { trooper: 21, berserker: 5, devastator: 4, strider: 2 } },
  veteran: { bpm: 128, beats: 40, fall: 1.4, perfect: 0.065, good: 0.135, between: 0.55, pairs: 0.45, bots: { trooper: 26, berserker: 8, devastator: 5, strider: 3 } },
};

/**
 * Orbital Gatling Barrage, one tap to one beat. `bars` are the rhythms it can
 * play, in beats, plainest first; the tune ends on the last one.
 */
export const GATLING: Record<DifficultyId, Tempo & { bars: number[][] }> = {
  recruit: { bpm: 92, beats: 20, fall: 2.1, perfect: 0.085, good: 0.19, bars: [[0, 1, 2], [0, 1, 2, 3]], bots: { trooper: 18, berserker: 3, devastator: 1 } },
  standard: { bpm: 108, beats: 24, fall: 1.8, perfect: 0.075, good: 0.15, bars: [[0, 1, 2], [0, 1, 2, 3], [0, 1, 2, 2.5, 3], [0, 0.5, 1, 2, 2.5, 3]], bots: { trooper: 25, berserker: 6, devastator: 4 } },
  veteran: { bpm: 120, beats: 28, fall: 1.6, perfect: 0.06, good: 0.12, bars: [[0, 1, 2, 3], [0, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 2.5, 3], [0, 0.5, 1.5, 2, 2.5, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3]], bots: { trooper: 28, berserker: 12, devastator: 6 } },
};

/**
 * Eagle Airstrike: the plane's speed (meters per second) and how hard it turns
 * (radians per second), how far off course it starts (radians), how wide each
 * bomb hits and how far apart they land (meters).
 */
export const EAGLE: Record<DifficultyId, { seconds: number; speed: number; turn: number; from: number; radius: number; gap: number; bots: Partial<Record<BotKind, number>> }> = {
  recruit: { seconds: Infinity, speed: 50, turn: 0.85, from: 1.1, radius: 6.8, gap: 4.2, bots: { trooper: 10, berserker: 2, devastator: 2, tank: 1 } },
  standard: { seconds: 19, speed: 58, turn: 0.85, from: 1.4, radius: 6.4, gap: 4.2, bots: { trooper: 11, berserker: 3, devastator: 3, hulk: 1, tank: 1 } },
  veteran: { seconds: 16, speed: 68, turn: 0.9, from: 1.7, radius: 6, gap: 4.2, bots: { trooper: 12, berserker: 4, devastator: 3, hulk: 2, tank: 1, fabricator: 1 } },
};

/**
 * Pelican delivery: seconds for all of it, how far from the light still counts as over it
 * (meters), how hard the wind pushes, how much the flight computer pulls it back over the
 * light, how fast the winch runs (meters per second), and how much a hit from a bot hurts.
 */
export const PELICAN: Record<DifficultyId, { seconds: number; ring: number; wind: number; help: number; winch: number; sting: number; bots: Partial<Record<BotKind, number>> }> = {
  recruit: { seconds: Infinity, ring: 3.6, wind: 0.7, help: 0.7, winch: 2.9, sting: 0.5, bots: { trooper: 11, berserker: 1, devastator: 2 } },
  standard: { seconds: 32, ring: 3.3, wind: 1.5, help: 0.45, winch: 2.5, sting: 0.75, bots: { trooper: 14, berserker: 3, devastator: 3, strider: 1 } },
  veteran: { seconds: 28, ring: 2.4, wind: 2.4, help: 0, winch: 2.3, sting: 0.65, bots: { trooper: 16, berserker: 4, devastator: 4, strider: 2, hulk: 2 } },
};

/**
 * Eagle 500kg: flown like the Airstrike, with one bomb that sits in the ground for `fuse` seconds
 * before it goes off. Its shock wave runs out to `reach` meters, and Eagle-1 has to be past it.
 */
export const HEAVY: Record<DifficultyId, (typeof EAGLE)[DifficultyId] & { fuse: number; reach: number }> = {
  recruit: { seconds: Infinity, speed: 50, turn: 0.85, from: 1.1, radius: 14, gap: 0, fuse: 1.4, reach: 205, bots: { trooper: 8, devastator: 3, hulk: 1, tank: 1 } },
  standard: { seconds: 19, speed: 58, turn: 0.85, from: 1.4, radius: 13, gap: 0, fuse: 1.1, reach: 225, bots: { trooper: 9, berserker: 2, devastator: 2, hulk: 2, tank: 1, fabricator: 1 } },
  veteran: { seconds: 16, speed: 68, turn: 0.9, from: 1.7, radius: 12, gap: 0, fuse: 0.85, reach: 250, bots: { trooper: 10, berserker: 3, devastator: 2, hulk: 2, tank: 1, factory: 1 } },
};

type Flown = Omit<(typeof EAGLE)[DifficultyId], 'from' | 'gap'>;
/**
 * Eagle Cluster Bomb: a column of bots `length` meters long that bends `swing` meters to either side,
 * with the squad in a `gap` in the middle of it. `radius` is how wide each of the 64 bomblets hits.
 */
export const CLUSTER: Record<DifficultyId, Flown & { length: number; gap: number; swing: number }> = {
  recruit: { seconds: Infinity, speed: 38, turn: 1, radius: 2.9, length: 70, gap: 0, swing: 3, bots: { trooper: 20, berserker: 4, devastator: 3 } },
  standard: { seconds: 15, speed: 42, turn: 1.1, radius: 2.8, length: 100, gap: 30, swing: 4.5, bots: { trooper: 22, berserker: 5, devastator: 4, strider: 1 } },
  veteran: { seconds: 13, speed: 48, turn: 1.25, radius: 2.7, length: 104, gap: 29, swing: 6, bots: { trooper: 24, berserker: 7, devastator: 5, strider: 2 } },
};

/**
 * Eagle Smoke Strike: `radius` is how wide one cloud gets, `gap` how far apart they stand, and
 * `off` how far to the side of the lane she starts (meters).
 */
export const SMOKE: Record<DifficultyId, Flown & { gap: number; off: number }> = {
  recruit: { seconds: Infinity, speed: 48, turn: 0.9, radius: 6.4, gap: 6, off: 50, bots: { trooper: 9, devastator: 3 } },
  standard: { seconds: 17, speed: 54, turn: 0.9, radius: 5.8, gap: 6, off: 70, bots: { trooper: 10, devastator: 4, strider: 1 } },
  veteran: { seconds: 14, speed: 64, turn: 1, radius: 5.2, gap: 6, off: 90, bots: { trooper: 11, devastator: 5, strider: 2, hulk: 1 } },
};

/** Eagle Gas Strike: `drift` is how far the wind carries a cloud while it is any use, `radius` how wide it gets and `gap` how far apart the three land (meters). */
export const GAS: Record<DifficultyId, Flown & { from: number; gap: number; drift: number }> = {
  recruit: { seconds: Infinity, speed: 48, turn: 0.85, from: 0.7, radius: 7.6, gap: 9, drift: 12, bots: { trooper: 12, devastator: 3, hulk: 1 } },
  standard: { seconds: 18, speed: 56, turn: 0.85, from: 1, radius: 7.2, gap: 9, drift: 17, bots: { trooper: 12, berserker: 3, devastator: 3, hulk: 1 } },
  veteran: { seconds: 15, speed: 66, turn: 0.95, from: 1.3, radius: 6.8, gap: 9, drift: 21, bots: { trooper: 13, berserker: 4, devastator: 4, hulk: 2 } },
};

/**
 * Eagle 110mm Rocket Pods: `ring` is how wide the area is that the pods look at, `loads` how many salvos of
 * six rockets she has (3 in Helldivers 2, and 4 with the bigger weapons bay), `swing` how far to the side of each
 * other the three marks stand (meters). `lines` are the marks she comes to and what stands beside each, which is
 * larger; `near` is how close, in parts of the ring: below 1 the two fit in it together.
 */
export const ROCKETS: Record<DifficultyId, Flown & { ring: number; loads: number; swing: number; near: number; lines: [BotKind, 'rock' | 'wreck' | 'mech' | null][][] }> = {
  recruit: { seconds: Infinity, speed: 34, turn: 1, radius: 5, ring: 12.5, loads: 4, swing: 6, near: 0.95, bots: { trooper: 11, berserker: 2, devastator: 2, hulk: 1, tank: 2 }, lines: [
    [['tank', null], ['hulk', 'mech'], ['tank', 'rock']], [['tank', null], ['tank', 'rock'], ['hulk', 'mech']], [['tank', null], ['hulk', 'rock'], ['tank', 'wreck']],
  ] },
  standard: { seconds: 21, speed: 39, turn: 1.1, radius: 4.8, ring: 12, loads: 3, swing: 7.5, near: 0.78, bots: { trooper: 12, berserker: 3, devastator: 3, hulk: 1, tank: 1, factory: 1 }, lines: [
    [['tank', 'rock'], ['hulk', 'mech'], ['factory', null]], [['hulk', 'mech'], ['tank', 'wreck'], ['factory', 'rock']], [['tank', 'wreck'], ['factory', 'rock'], ['hulk', 'mech']],
  ] },
  veteran: { seconds: 18, speed: 46, turn: 1.25, radius: 4.5, ring: 11.5, loads: 3, swing: 9, near: 0.68, bots: { trooper: 13, berserker: 4, devastator: 4, hulk: 1, tank: 1, factory: 1 }, lines: [
    [['hulk', 'mech'], ['tank', 'rock'], ['factory', 'rock']], [['tank', 'wreck'], ['hulk', 'mech'], ['factory', 'rock']], [['factory', 'rock'], ['tank', 'wreck'], ['hulk', 'mech']],
  ] },
};

/**
 * Eagle Strafing Run: a row of bots `length` meters long on a road that bends `swing` meters to either side. She loses
 * `sink` meters a second in the dive, and can still get out of it clean `slack` seconds after the guns have passed the
 * end of the row; the alarm starts `warn` seconds before that. `kick` is how far one tap turns her nose (radians), and
 * `radius` how wide each round hits.
 */
export const STRAFE: Record<DifficultyId, Flown & { length: number; swing: number; sink: number; slack: number; warn: number; kick: number }> = {
  recruit: { seconds: Infinity, speed: 32, turn: 1, radius: 2.5, length: 104, swing: 1.5, sink: 7.5, slack: 0.9, warn: 1.6, kick: 0.058, bots: { trooper: 21, berserker: 3, devastator: 3, hulk: 1 } },
  standard: { seconds: 15, speed: 36, turn: 1.1, radius: 2.5, length: 114, swing: 2.5, sink: 9, slack: 0.35, warn: 1.15, kick: 0.1, bots: { trooper: 22, berserker: 4, devastator: 4, strider: 1, hulk: 1, tank: 1 } },
  veteran: { seconds: 13, speed: 40, turn: 1.1, radius: 2.4, length: 118, swing: 3, sink: 10.5, slack: 0.22, warn: 0.95, kick: 0.12, bots: { trooper: 22, berserker: 6, devastator: 5, strider: 2, hulk: 2, tank: 1 } },
};

/**
 * Orbital Railcannon: who is down there, on each level. `closest` is
 * how near in size the runner-up may come to the largest (1 would be the same).
 */
export const RAIL: Record<DifficultyId, { closest: number; line: (seed: number) => Partial<Record<BotKind, number>> }> = {
  recruit: { closest: 0.7, line: (seed) => [
    { trooper: 7, berserker: 2, devastator: 2, hulk: 1 }, { trooper: 7, devastator: 2, strider: 2, tank: 1 }, { trooper: 6, devastator: 2, hulk: 2, factory: 1 },
  ][new Rng(seed ^ 77).int(3)] },
  standard: { closest: 0.8, line: (seed) => [
    { trooper: 8, berserker: 2, devastator: 3, hulk: 4 }, { trooper: 8, devastator: 2, strider: 2, hulk: 2, tank: 3 }, { trooper: 7, berserker: 2, hulk: 2, tank: 2, factory: 1 },
  ][new Rng(seed ^ 77).int(3)] },
  veteran: { closest: 0.86, line: (seed) => [
    { trooper: 9, berserker: 3, devastator: 3, hulk: 6 }, { trooper: 8, devastator: 3, strider: 2, hulk: 3, tank: 4 }, { trooper: 7, berserker: 2, hulk: 2, tank: 3, factory: 2 },
  ][new Rng(seed ^ 77).int(3)] },
};

/**
 * Orbital Precision Strike: seconds before it fires by itself, how long the sight
 * takes from one stop to the next, how many of its passes only come close, how wide
 * the blast is (meters), and what it is for. One of `prey` is down there, among the rest.
 */
export const PRECISION: Record<DifficultyId, { seconds: number; leg: number; feints: number; radius: number; prey: BotKind[]; bots: Partial<Record<BotKind, number>> }> = {
  recruit: { seconds: Infinity, leg: 1.7, feints: 0, radius: 6.5, prey: ['fabricator', 'tank'], bots: { trooper: 9, berserker: 1, devastator: 1 } },
  standard: { seconds: 5, leg: 1.2, feints: 0.3, radius: 6.5, prey: ['tank', 'fabricator', 'hulk'], bots: { trooper: 10, berserker: 2, devastator: 2 } },
  veteran: { seconds: 4.2, leg: 1.05, feints: 0.4, radius: 6.5, prey: ['hulk', 'tank'], bots: { trooper: 11, berserker: 3, devastator: 3 } },
};

/**
 * Orbital EMS Strike: seconds to tune in all of its waves (one for each kind of bot down there), how far
 * off a wave may be before it counts for nothing, how far yours strays while it does not fit, and how fast.
 */
export const EMS: Record<DifficultyId, { seconds: number; fit: number; drift: number; pace: number; bots: Partial<Record<BotKind, number>> }> = {
  recruit: { seconds: Infinity, fit: 0.38, drift: 0.055, pace: 0.9, bots: { trooper: 9, devastator: 4 } },
  standard: { seconds: 20, fit: 0.31, drift: 0.075, pace: 1.1, bots: { trooper: 10, devastator: 5 } },
  veteran: { seconds: 18, fit: 0.265, drift: 0.085, pace: 1.4, bots: { trooper: 11, devastator: 5, hulk: 3 } },
};

/**
 * Loading a pod: seconds before the hatch shuts, how close a part must be to lock in
 * (the inside of a pod is 2.8 wide), and the most turns any small part needs.
 */
export const LOAD: Record<DifficultyId, { seconds: number; snap: number; taps: number }> = {
  recruit: { seconds: Infinity, snap: 0.75, taps: 2 }, standard: { seconds: 14, snap: 0.6, taps: 3 }, veteran: { seconds: 12, snap: 0.48, taps: 3 },
};
/** The EAT-17 has only its two launchers to pack, so its pod leaves sooner. */
export const LAUNCHERS: Record<DifficultyId, { seconds: number }> = { recruit: { seconds: Infinity }, standard: { seconds: 8 }, veteran: { seconds: 6 } };
/** The stratagems whose pods are loaded by hand, and what goes in beside the gun, the two launchers or the backpack. */
export type CargoId = 'machinegun' | 'eat' | 'supplypack' | 'portablehellbomb';
export const CARGO: Record<CargoId, Record<DifficultyId, PartKind[]>> = {
  machinegun: { recruit: ['box', 'box', 'box'], standard: ['box', 'box', 'box'], veteran: ['box', 'box', 'box'] },
  eat: { recruit: [], standard: [], veteran: [] },
  portablehellbomb: { recruit: [], standard: [], veteran: [] },
  supplypack: { recruit: ['crate'], standard: ['crate', 'grenade'], veteran: ['crate', 'grenade', 'stim'] },
};

/**
 * Teaching a sentry: seconds the first and the last lot of plates stay up, how much each bot
 * past the first adds, how much later a plate may come up than the one beside it, and what
 * comes up. A lot is [bots, divers]; the first one always opens. A spy is a Trooper in a cape.
 * With `waits`, a lot with bots in it stays up until you have shot them all; one of only divers goes by itself.
 */
export const DRILL: Record<DifficultyId, { show: [number, number]; waits: boolean; extra: number; late: number; lots: [bots: number, divers: number][]; bots: Foe[] }> = {
  recruit: {
    show: [2, 1.5], waits: true, extra: 0.4, late: 0.1, lots: [[1, 0], [1, 0], [1, 1], [1, 1], [1, 1], [1, 1], [0, 1], [2, 0], [2, 1], [0, 2]],
    bots: ['trooper', 'trooper', 'trooper', 'trooper', 'devastator', 'devastator', 'devastator', 'berserker', 'berserker', 'berserker'],
  },
  standard: {
    show: [1.6, 1.1], waits: false, extra: 0.3, late: 0.18, lots: [[1, 0], [1, 1], [1, 1], [1, 1], [2, 1], [2, 1], [2, 1], [1, 2], [1, 2], [0, 2], [0, 1], [2, 2]],
    bots: ['trooper', 'trooper', 'trooper', 'trooper', 'devastator', 'devastator', 'devastator', 'berserker', 'berserker', 'berserker', 'hulk', 'hulk', 'spy', 'spy'],
  },
  veteran: {
    show: [1.3, 0.85], waits: false, extra: 0.26, late: 0.26, lots: [[1, 0], [1, 1], [1, 1], [2, 1], [2, 1], [2, 1], [1, 2], [1, 2], [1, 3], [2, 2], [2, 2], [3, 1], [0, 2], [0, 3]],
    bots: ['trooper', 'trooper', 'trooper', 'trooper', 'trooper', 'devastator', 'devastator', 'devastator', 'devastator', 'berserker', 'berserker', 'berserker', 'hulk', 'hulk', 'spy', 'spy', 'spy', 'spy', 'spy'],
  },
};

/**
 * Wheeling a backpack to its pod: seconds to get to the end of the hall, how long that is and how fast the
 * cart rolls (meters), how much the pile sways, the room to spare in each gap, and how far apart they come.
 * Without a bump it takes 16 seconds, and with one into everything about 20: whoever gets there is in time.
 */
export interface CartRules { seconds: number; length: number; speed: number; sway: number; room: number; apart: number }
/** How many boxes the computer wants answered. With `trick`, the last one is worded the other way around. */
export interface AskRules { boxes: number; trick: boolean }
export const CART: Record<DifficultyId, CartRules> = {
  recruit: { seconds: Infinity, length: 80, speed: 5, sway: 0.5, room: 0.95, apart: 8.5 },
  standard: { seconds: 21, length: 90, speed: 5.8, sway: 0.58, room: 0.75, apart: 8 },
  veteran: { seconds: 20.5, length: 104, speed: 6.6, sway: 0.6, room: 0.62, apart: 8.4 },
};

/**
 * The same trip with a Portable Hellbomb on the cart, just as long. `fuse` is what its screen counts down from once it is
 * armed, and nothing stops it (Helldivers Wiki: 10); with a lot of hall to go it starts a little higher. Without a time
 * limit only another knock makes it count. `sprint` is how fast the cart goes from then on, and `touchy` how hard it
 * takes every knock.
 */
export const HAUL: Record<DifficultyId, CartRules & AskRules & { fuse: number; sprint: number; touchy: number }> = {
  recruit: { seconds: Infinity, length: 80, speed: 5, sway: 0.2, room: 0.95, apart: 8.5, boxes: 2, trick: false, fuse: 10, sprint: 7.5, touchy: 0.55 },
  standard: { seconds: 28, length: 90, speed: 6, sway: 0.2, room: 0.7, apart: 8, boxes: 3, trick: false, fuse: 10, sprint: 10, touchy: 0.8 },
  veteran: { seconds: 27, length: 104, speed: 6.8, sway: 0.2, room: 0.6, apart: 8.4, boxes: 3, trick: true, fuse: 9, sprint: 11.5, touchy: 1 },
};

/**
 * What an Eagle can carry. `loads` is how many times it can use each kind before it has to come
 * back (one more with the bigger weapons bay), and `drops` is what one use lets go of. Both are
 * the numbers on the Helldivers Wiki, 2026-12-26. One item in the hangar is one load.
 * `long` and `round` are the size of that item in meters: end to end, and its radius.
 */
export type AmmoId = 'strafing' | 'airstrike' | 'cluster' | 'napalm' | 'smoke' | 'gas' | 'rockets' | 'heavy';
export const AMMO: Record<AmmoId, { name: string; loads: number; drops: string; long: number; round: number }> = {
  strafing: { name: 'Strafing Run', loads: 4, drops: '100 rounds', long: 1.6, round: 0.25 },
  airstrike: { name: 'Airstrike', loads: 2, drops: '6 bombs', long: 1.45, round: 0.25 },
  cluster: { name: 'Cluster Bomb', loads: 4, drops: '8 bombs of 8 bomblets', long: 1.45, round: 0.28 },
  napalm: { name: 'Napalm', loads: 2, drops: '4 bombs', long: 1.65, round: 0.25 },
  smoke: { name: 'Smoke', loads: 2, drops: '8 bombs', long: 1.3, round: 0.25 },
  gas: { name: 'Gas', loads: 2, drops: '3 bombs', long: 1.35, round: 0.27 },
  rockets: { name: 'Rocket Pods', loads: 3, drops: '6 rockets', long: 1.15, round: 0.31 },
  heavy: { name: '500kg', loads: 1, drops: '1 bomb', long: 2.1, round: 0.37 },
};

/**
 * Reloading an Eagle: seconds before it has to leave, how many kinds it asks for and how many
 * loads that comes to, whether it has the bigger weapons bay, how much lies around, how many
 * more of the right ones there are than it needs, and whether the order has pictures.
 */
export const REARM: Record<DifficultyId, { seconds: number; kinds: [number, number]; loads: [number, number]; extra: number; lying: number; spare: number; pictures: boolean }> = {
  recruit: { seconds: Infinity, kinds: [1, 2], loads: [3, 4], extra: 0, lying: 18, spare: 2, pictures: true },
  standard: { seconds: 28, kinds: [2, 3], loads: [5, 6], extra: 0, lying: 25, spare: 1, pictures: true },
  veteran: { seconds: 26, kinds: [2, 3], loads: [7, 8], extra: 1, lying: 32, spare: 0, pictures: false },
};

/**
 * Wiring a Tesla Tower: how many wires, seconds for all of them, how close the bare tip of a plug
 * may come to something live, how near a plug must be to its socket to go in (units; the board
 * is 6 across), how many pairs of posts spark, how often and for how long, and how many wires
 * would have to cross an earlier one if you went straight.
 */
export const WIRE: Record<DifficultyId, { wires: number; seconds: number; touch: number; snap: number; gaps: number; every: number; burns: number; knots: [number, number]; lit: boolean }> = {
  recruit: { wires: 4, seconds: Infinity, touch: 0.19, snap: 0.5, gaps: 1, every: 3, burns: 0.8, knots: [1, 2], lit: true },
  standard: { wires: 5, seconds: 28, touch: 0.22, snap: 0.42, gaps: 2, every: 2.7, burns: 0.9, knots: [2, 3], lit: false },
  veteran: { wires: 6, seconds: 26, touch: 0.25, snap: 0.36, gaps: 3, every: 2.4, burns: 0.9, knots: [3, 5], lit: false },
};

/**
 * Loading a mine pod: seconds before it closes, seconds it takes to turn around once, how many of the
 * eight holes in each panel are still empty, and how often the turntable changes its mind.
 */
export const MINES: Record<DifficultyId, { seconds: number; turn: number; empty: number; backs: number }> = {
  recruit: { seconds: Infinity, turn: 9, empty: 4, backs: 0 },
  standard: { seconds: 24, turn: 7.5, empty: 6, backs: 0 },
  veteran: { seconds: 22, turn: 6.2, empty: 7, backs: 2 },
};
/** Eighteen big ones instead of forty-eight, three to a panel, so everything goes faster. */
export const TANK_MINES: typeof MINES = {
  recruit: { seconds: Infinity, turn: 7.5, empty: 2, backs: 0 },
  standard: { seconds: 15, turn: 5.6, empty: 3, backs: 0 },
  veteran: { seconds: 12, turn: 4.4, empty: 3, backs: 1 },
};
export type MineKind = 'mines' | 'incendiary' | 'gasmines' | 'tankmines';
/** The minefields, by the id of their stratagem: how many holes across and down in a panel. The counts are those of Helldivers 2. */
export const MINE_PODS: Record<MineKind, { columns: number; rows: number; rules: typeof MINES }> = {
  mines: { columns: 2, rows: 4, rules: MINES },
  incendiary: { columns: 2, rows: 4, rules: MINES },
  gasmines: { columns: 2, rows: 4, rules: MINES },
  tankmines: { columns: 1, rows: 3, rules: TANK_MINES },
};

/**
 * Loading a fresh clone's memories: seconds the clone will hold still (they only run while a memory
 * is waiting for you), how many rings each memory comes in besides the middle (the outermost is always right), how many memories there
 * are and how many of those a Helldiver is better off without, how close a ring has to be to click in
 * and how fast the loose ones slip around (radians, and radians a second).
 */
export const CLONE: Record<DifficultyId, { seconds: number; rings: number; memories: number; bad: [number, number]; snap: number; slip: number }> = {
  recruit: { seconds: Infinity, rings: 2, memories: 4, bad: [1, 1], snap: 0.28, slip: 0 },
  standard: { seconds: 30, rings: 3, memories: 5, bad: [1, 2], snap: 0.24, slip: 0 },
  veteran: { seconds: 24, rings: 3, memories: 6, bad: [2, 3], snap: 0.18, slip: 0.22 },
};

/**
 * Packing the resupply: seconds before the pod leaves (Recruit has no clock), how many good jumps each of the
 * four boxes takes, seconds to go all the way down into a crouch, how many things too much of a crouch throws
 * out, how long a shut lid waits for its latches, and the mission level that a practice is like.
 */
export const PACK: Record<DifficultyId, { seconds: number; jumps: [number, number, number, number]; crouch: number; spills: number; holds: number; like: number }> = {
  recruit: { seconds: Infinity, jumps: [2, 2, 3, 3], crouch: 1.15, spills: 1, holds: 3.5, like: 3 },
  standard: { seconds: 35, jumps: [2, 3, 3, 4], crouch: 1, spills: 2, holds: 2.2, like: 6 },
  veteran: { seconds: 33, jumps: [2, 3, 4, 4], crouch: 0.8, spills: 3, holds: 1.5, like: 10 },
};
/**
 * The green part of the crouch, that makes a good jump. `seconds` is how long you have to let go in the first box,
 * on mission levels 1 to 10, and `middle` where that is in the crouch. In each box, `left` is how much of it there
 * still is, and `far` how far it drifts from the middle, on level 1 and on level 10. A slow swing and a quick one
 * together make that drift, each of them a bit different in every box, so that there is no rhythm to learn.
 */
export const GREEN = {
  seconds: [0.26, 0.21, 0.17, 0.15, 0.14, 0.13, 0.12, 0.11, 0.105, 0.1], middle: 0.68,
  left: [1, 0.86, 0.73, 0.6], far: [[0, 0.05, 0.08, 0.11], [0, 0.09, 0.13, 0.17]],
  slow: [1.4, 1.9], quick: [0.75, 1], share: 0.55,
} as const;

/**
 * Charging the shield by bicycle: seconds until the grenade (Recruit has no clock), how many pushes a second
 * are right in each of the three gears and in the sprint for the grenade, how fast the bubble grows and sinks (of all of it, a second), how fast it
 * overheats, how many seconds a whole bubble takes to fill the relay, and when the crew throws something: seconds
 * from the start, or on Recruit seconds after the last one, once the bubble is well up.
 */
export const PEDAL: Record<DifficultyId, { seconds: number; gears: [number, number][]; sprint: [number, number]; grows: number; sinks: number; heats: number; fills: number; throws: number[] }> = {
  recruit: { seconds: Infinity, gears: [[1.8, 4.6], [2.2, 5], [2.6, 5.4]], sprint: [3.4, 8.5], grows: 0.36, sinks: 0.28, heats: 0.3, fills: 13, throws: [2.5, 3.5] },
  standard: { seconds: 27, gears: [[2.4, 4.6], [3, 5.2], [3.6, 5.8]], sprint: [4.8, 9], grows: 0.3, sinks: 0.42, heats: 0.4, fills: 14, throws: [5.5, 10, 14, 18] },
  veteran: { seconds: 24, gears: [[2.9, 4.5], [3.7, 5.3], [4.5, 6.1]], sprint: [5.8, 9.5], grows: 0.28, sinks: 0.55, heats: 0.55, fills: 13, throws: [4.5, 8, 11.5, 12, 15.5, 18] },
};

/**
 * Filling a gas shell at the stinky charger's cage: seconds until the lid goes on by itself (Recruit has no clock),
 * how long a sac swells before it blows and how long it blows, how long he rests between two, how much gas a full
 * shell takes (one ordinary puff is 1), and how often there are two at once. When he has had enough of it and rams the
 * bars: seconds from the start, or on Recruit after how many puffs; and how long he warns first. Then the last big
 * one: how much it is, how long it blows, and how far his rear end swings meanwhile (1 is all the way). And how many
 * turns the lid takes, and how much of the gas gets out a second until then.
 */
export const STINK: Record<DifficultyId, { seconds: number; swells: number; blows: number; rests: number; takes: number; pairs: number; rams: number[]; warns: number; big: number; bigBlows: number; swing: number; turns: number; leaks: number }> = {
  recruit: { seconds: Infinity, swells: 1.25, blows: 1.7, rests: 0.3, takes: 11, pairs: 0, rams: [3], warns: 2.2, big: 3.5, bigBlows: 3, swing: 0.55, turns: 3, leaks: 0.02 },
  standard: { seconds: 33, swells: 0.8, blows: 1.15, rests: 0.05, takes: 15.5, pairs: 0.2, rams: [6.5, 15.5], warns: 1.35, big: 4, bigBlows: 2.8, swing: 0.85, turns: 4, leaks: 0.05 },
  veteran: { seconds: 28, swells: 0.64, blows: 0.95, rests: 0, takes: 14.2, pairs: 0.45, rams: [4.5, 11, 16], warns: 1.1, big: 4, bigBlows: 2.6, swing: 1, turns: 5, leaks: 0.08 },
};

/** The same for the Sterilizer's four canisters. They are smaller, so they fill quicker (Scott, Dec 31, 2026). */
export const CANISTERS: typeof STINK = {
  recruit: { ...STINK.recruit, takes: 8 }, standard: { ...STINK.standard, takes: 11.2 }, veteran: { ...STINK.veteran, takes: 10.2 },
};

/**
 * Looking for the smoke: seconds until something has to go down there (Recruit has no clock), how many shells are on
 * the shelves, which one of those you look at is the smoke, and how many of the labels up to it have lost their paint.
 */
export const STASH: Record<DifficultyId, { seconds: number; shells: number; smokeAt: number[]; worn: number }> = {
  recruit: { seconds: Infinity, shells: 6, smokeAt: [3], worn: 0 },
  standard: { seconds: 40, shells: 7, smokeAt: [3, 4], worn: 1 },
  veteran: { seconds: 33, shells: 8, smokeAt: [4, 5], worn: 2 },
};

/**
 * Racing the drones through the ship: seconds until the pods leave (Recruit has no clock), how fast they fly with no
 * wind behind them (meters a second), how wide the hoops are, how much room there is beside things in the way (`spare` around
 * the best line, `way` for the middle of the drone from side to side, less only in a small room), how far
 * apart everything comes, how much of it is in the way, and how fast each of the four others is next to that speed.
 */
export const RACE: Record<DifficultyId, { seconds: number; speed: number; hoop: number; spare: number; way: number; apart: number; full: number; rivals: [number, number, number, number]; bots: number }> = {
  recruit: { seconds: Infinity, speed: 10.4, hoop: 1.3, spare: 0.5, way: 2.6, apart: 14, full: 0.6, rivals: [0.94, 1.01, 1.08, 1.15], bots: 7 },
  standard: { seconds: 38, speed: 11.8, hoop: 1.15, spare: 0.36, way: 2.3, apart: 13, full: 0.85, rivals: [1.04, 1.11, 1.17, 1.23], bots: 8 },
  veteran: { seconds: 34, speed: 13.2, hoop: 1, spare: 0.26, way: 2, apart: 12.5, full: 1, rivals: [1.1, 1.17, 1.23, 1.29], bots: 9 },
};
export type DogId = 'guarddog' | 'rover' | 'hotdog' | 'k9' | 'dogbreath';
/**
 * The five drones, by the id of their stratagem. Each one shoots by itself at the cardboard bots that it is lined up
 * with, as they do on the ground: `reach` is from how far (meters), `wide` how far off the line still counts, `aims` how
 * long it takes to be sure (seconds), and `chain` how many more a shot jumps to. `pace` and `grip` are how it flies.
 */
export const DOGS: Record<DogId, { name: string; gun: 'rifle' | 'laser' | 'flame' | 'arc' | 'gas'; reach: number; wide: number; aims: number; chain: number; pace: number; grip: number }> = {
  guarddog: { name: 'Guard Dog', gun: 'rifle', reach: 22, wide: 0.65, aims: 0.16, chain: 0, pace: 1, grip: 1 },
  rover: { name: 'Rover', gun: 'laser', reach: 32, wide: 0.5, aims: 0.3, chain: 0, pace: 1.03, grip: 0.92 },
  hotdog: { name: 'Hot Dog', gun: 'flame', reach: 10, wide: 1.2, aims: 0.05, chain: 0, pace: 0.99, grip: 1.04 },
  k9: { name: 'K-9', gun: 'arc', reach: 15, wide: 1.45, aims: 0.42, chain: 2, pace: 1, grip: 0.97 },
  dogbreath: { name: 'Dog Breath', gun: 'gas', reach: 8.5, wide: 1.4, aims: 0.05, chain: 0, pace: 0.98, grip: 1.06 },
};

/**
 * Orbital Confetti: seconds until the shell has to be lit (Recruit has no clock), how many old voting cards go in and how
 * many of those nobody has counted yet, how small a piece has to be (a share of the card), how fast a match has to
 * move to catch (meters a second) and how long it burns, how many seconds the fuse takes, and which part of it is the
 * right moment to send the shell.
 */
export const CONFETTI: Record<DifficultyId, { seconds: number; cards: number; uncounted: number; fine: number; strike: number; match: number; fuse: number; green: [number, number] }> = {
  recruit: { seconds: Infinity, cards: 3, uncounted: 1, fine: 1 / 7, strike: 0.7, match: Infinity, fuse: 6.4, green: [0.62, 0.86] },
  standard: { seconds: 30, cards: 4, uncounted: 1, fine: 1 / 9, strike: 1.1, match: 6, fuse: 4.8, green: [0.68, 0.84] },
  veteran: { seconds: 27, cards: 5, uncounted: 2, fine: 1 / 12, strike: 1.4, match: 4, fuse: 3.8, green: [0.74, 0.85] },
};

/**
 * Eagle Fly-By: seconds until the big finish (Recruit has no clock), how fast she flies (meters a second), how much
 * morale the squad can take, and how many seconds somebody goes on asking for the same thing.
 */
export const FLYBY: Record<DifficultyId, { seconds: number; speed: number; takes: number; waits: number }> = {
  recruit: { seconds: Infinity, speed: 25, takes: 125, waits: Infinity },
  standard: { seconds: 32, speed: 27, takes: 205, waits: 8 },
  veteran: { seconds: 28, speed: 30, takes: 205, waits: 6 },
};

/**
 * The Hellbomb: seconds until it has to leave (Recruit has no clock), how fast its rings turn (radians a second), how wide
 * the gaps in them are and how many each ring has (from the outside in), which rings have a vane that sweeps the way
 * around and which a spark across their gaps (`every` so many seconds, for as long as it `burns`), how many touches it
 * takes, how many rods hold it and how many notches each goes in, and how many seconds it takes to lean all the way.
 * With `waits` it never leans quite that far.
 */
export const CORE: Record<DifficultyId, { seconds: number; turns: number; gap: number; gaps: [number, number, number]; vanes: number[]; sparks: number[]; every: number; burns: number; nerves: number; rods: number; notches: number; leans: number; waits: boolean }> = {
  recruit: { seconds: Infinity, turns: 0.24, gap: 1.15, gaps: [4, 2, 1], vanes: [], sparks: [], every: 3, burns: 0, nerves: 4, rods: 3, notches: 2, leans: 2.4, waits: true },
  standard: { seconds: 30, turns: 0.36, gap: 0.98, gaps: [3, 2, 1], vanes: [2], sparks: [1], every: 2.8, burns: 0.8, nerves: 3, rods: 4, notches: 2, leans: 1.3, waits: false },
  veteran: { seconds: 26, turns: 0.46, gap: 0.86, gaps: [3, 2, 1], vanes: [1, 2], sparks: [1], every: 2.5, burns: 0.9, nerves: 2, rods: 5, notches: 2, leans: 1.05, waits: false },
};

/**
 * Getting a Warp Pack ready: seconds until the pod leaves (Recruit has no clock), how fast a drop of dark fluid gets
 * angry when it sloshes and how fast it calms down (of all it can take, a second), how much going into the pack stirs
 * it up, what touching something does to it, and how hard it pulls at things. For each of the three trips: how many
 * things float about, and what shakes the drop on the way; how long that can be seen coming, and how hard it hits
 * (meters a second).
 */
export const FLUID: Record<DifficultyId, { seconds: number; rises: number; calms: number; stirs: number; shocked: number; pulls: number; floats: [number, number, number]; shocks: [ShockKind[], ShockKind[], ShockKind[]]; warns: number; kick: number }> = {
  recruit: { seconds: Infinity, rises: 0.75, calms: 0.5, stirs: 0.15, shocked: 0.2, pulls: 1.5, floats: [0, 2, 3], shocks: [[], ['sneeze'], ['guns']], warns: 1.9, kick: 1.2 },
  standard: { seconds: 30, rises: 1.15, calms: 0.42, stirs: 0.3, shocked: 0.24, pulls: 3, floats: [1, 3, 4], shocks: [['sneeze'], ['guns'], ['sneeze', 'guns']], warns: 1.3, kick: 1.75 },
  veteran: { seconds: 27, rises: 1.35, calms: 0.45, stirs: 0.36, shocked: 0.33, pulls: 4, floats: [2, 4, 5], shocks: [['sneeze'], ['guns', 'sneeze'], ['sneeze', 'guns']], warns: 1.05, kick: 2 },
};

/**
 * Breaking in an HMG Emplacement: seconds until the pod leaves (Recruit has no clock), how fast somebody can push it
 * around (radians a second, stiff and then broken in) and how many times around that takes, how many times around the
 * same way makes them dizzy, how far off the gunner still fires (radians). Then the cut-outs: which ones come, how long
 * after each other, how long they roll, how many of them circle, and whether they are polite and wait instead of squirting paint.
 */
export const SPIN: Record<DifficultyId, { seconds: number; speed: [number, number]; turns: number; dizzy: number; cone: number; cutouts: CutOut[]; every: number; rolls: number; circle: number; waits: boolean }> = {
  recruit: { seconds: Infinity, speed: [1.25, 2.5], turns: 3.5, dizzy: 1.2, cone: 0.17, cutouts: ['trooper', 'trooper', 'devastator', 'trooper', 'berserker', 'trooper', 'hulk'], every: 2.6, rolls: 11, circle: 0, waits: true },
  standard: { seconds: 34, speed: [1.1, 2.6], turns: 4.5, dizzy: 0.82, cone: 0.13, cutouts: ['trooper', 'trooper', 'devastator', 'trooper', 'berserker', 'devastator', 'trooper', 'trooper', 'berserker', 'hulk'], every: 2.7, rolls: 7.6, circle: 2, waits: false },
  veteran: { seconds: 30, speed: [1.1, 2.7], turns: 5, dizzy: 0.9, cone: 0.11, cutouts: ['trooper', 'devastator', 'berserker', 'trooper', 'devastator', 'berserker', 'trooper', 'hulk', 'berserker', 'trooper', 'devastator', 'hulk'], every: 2.1, rolls: 6.2, circle: 4, waits: false },
};

/**
 * Feeding a Rocket Sentry: seconds until the pod leaves (Recruit has no clock), how many cardboard bots there are, one volley
 * each and two volleys to a tray, and the seconds between two volleys: it turns to the next one, then nothing happens, then it whines.
 */
export const TRAY: Record<DifficultyId, { seconds: number; bots: number; turn: number; clear: number; warn: number }> = {
  recruit: { seconds: Infinity, bots: 8, turn: 0.8, clear: 1.5, warn: 1.05 },
  standard: { seconds: 52, bots: 12, turn: 0.65, clear: 0.95, warn: 0.8 },
  veteran: { seconds: 46, bots: 14, turn: 0.5, clear: 0.65, warn: 0.62 },
};

/**
 * Getting the light into a Quasar Cannon: seconds until the pod leaves (Recruit has no clock), how many gulps it takes, how long it is seen
 * coming that the light will fight, and how long the beam can hold it while it does. Then, for each third of the gulps: how fast it comes when
 * it is pulled, how fast it wanders, the seconds of pulling between two fights, and how long a fight is.
 */
export const GLOW: Record<DifficultyId, { seconds: number; gulps: number; warn: number; gives: number; pull: number[]; speed: number[]; every: number[]; lasts: number[] }> = {
  recruit: { seconds: Infinity, gulps: 3, warn: 0.7, gives: 1, pull: [0.5, 0.5, 0.52], speed: [0.12, 0.2, 0.28], every: [1.7, 1.6, 1.5], lasts: [1, 1, 1.1] },
  standard: { seconds: 28, gulps: 3, warn: 0.5, gives: 0.6, pull: [0.52, 0.56, 0.6], speed: [0.16, 0.3, 0.42], every: [1.5, 1.3, 1.1], lasts: [0.9, 1, 1.1] },
  veteran: { seconds: 22, gulps: 3, warn: 0.38, gives: 0.42, pull: [0.56, 0.62, 0.68], speed: [0.2, 0.36, 0.5], every: [1.4, 1.15, 0.95], lasts: [0.85, 0.95, 1.05] },
};

/**
 * The last test of a jet pack: seconds until the pod leaves (Recruit has no clock), how many things to fly between before and after the first
 * part falls off, how much room there is between them, how many things to hop across after the second, how wide those are, and how many of them roll.
 */
export const JET: Record<DifficultyId, { seconds: number; gates: [number, number]; gap: number; hops: number; wide: number; carts: number }> = {
  recruit: { seconds: Infinity, gates: [4, 2], gap: 3.7, hops: 5, wide: 2.1, carts: 0 },
  standard: { seconds: 50, gates: [5, 3], gap: 3.2, hops: 6, wide: 1.75, carts: 1 },
  veteran: { seconds: 45, gates: [6, 3], gap: 2.8, hops: 7, wide: 1.4, carts: 2 },
};

/**
 * Six grenades in a peaceful circle: seconds until the pod leaves (Recruit has no clock), seconds of pulling that a charge takes, how long everybody
 * breathes out when they are upset and when they are calm, and how long they breathe in. Then how long a thumb may go on into a breath, how many seconds
 * of pulling after that a grenade puts up with, how long before a gasp there is a sign of it, and at which grenades somebody gasps.
 */
export const HUSH: Record<DifficultyId, { seconds: number; work: number; out: [number, number]; in: number; grace: number; temper: number; warn: number; gasps: number[] }> = {
  recruit: { seconds: Infinity, work: 1.2, out: [1.7, 2.7], in: 1.35, grace: 0.24, temper: 0.7, warn: 1, gasps: [3, 4] },
  standard: { seconds: 52, work: 1.35, out: [1.35, 2.4], in: 1.2, grace: 0.18, temper: 0.46, warn: 0.8, gasps: [2, 3, 4, 5] },
  veteran: { seconds: 46, work: 1.25, out: [1.2, 2.3], in: 1.05, grace: 0.15, temper: 0.34, warn: 0.62, gasps: [1, 2, 3, 4, 5] },
};

/**
 * Pumping up for the Commando: seconds of lifting (Recruit has no clock), reps in each of the two sets, half of how long a green part is, of the whole
 * way, and how much of the way the weight goes in a second, up and back, at the first rep and after the last one.
 */
export const CURL: Record<DifficultyId, { seconds: number; reps: number; green: number; rise: [number, number]; fall: [number, number] }> = {
  recruit: { seconds: Infinity, reps: 6, green: 0.135, rise: [0.6, 0.78], fall: [0.62, 0.82] },
  standard: { seconds: 36, reps: 8, green: 0.11, rise: [0.68, 1.1], fall: [0.72, 1.15] },
  veteran: { seconds: 28, reps: 8, green: 0.09, rise: [0.82, 1.3], fall: [0.85, 1.35] },
};

/**
 * Locking the rails of a Railgun: seconds until the pod leaves (Recruit has no clock), how many catches each rail has, how far beside the middle of
 * one a rail may be, in meters, and how long a thumb can hold a rail before it slips. Then, for each catch: how far it goes up and down, in meters, and how fast.
 */
export const LATCH: Record<DifficultyId, { seconds: number; catches: number; room: number; holds: number; sways: number[]; pace: number[] }> = {
  recruit: { seconds: Infinity, catches: 5, room: 0.021, holds: Infinity, sways: [0, 0.01, 0.013, 0.016, 0.018], pace: [0, 1.3, 1.4, 1.4, 1.5] },
  standard: { seconds: 46, catches: 6, room: 0.016, holds: 3.4, sways: [0, 0.014, 0.018, 0.022, 0.025, 0.028], pace: [0, 1.6, 1.9, 2.1, 2.4, 2.6] },
  veteran: { seconds: 38, catches: 6, room: 0.014, holds: 2.6, sways: [0.008, 0.02, 0.024, 0.027, 0.03, 0.033], pace: [1.6, 2.1, 2.4, 2.6, 2.9, 3.1] },
};

/**
 * Folding a Grenadier Battlement: seconds until the pod leaves (Recruit has no clock), how long a wing stays quiet after
 * a push (from, to), how long it shakes before it springs open and how many panels that costs, how many times longer it
 * stays quiet when it was caught at the very last moment, how many seconds sooner a wing shakes for each panel that
 * goes in on the other side, and whether both may shake at once. Then how many times a wing jerks while the belt runs, and
 * how little warning that gives (seconds). A jerk costs one panel.
 */
export const FOLD: Record<DifficultyId, { seconds: number; quiet: [number, number]; warns: number; loses: number; calmer: number; nudge: number; both: boolean; jerks: number; sudden: number }> = {
  recruit: { seconds: Infinity, quiet: [3.8, 5.6], warns: 2, loses: 1, calmer: 2, nudge: 0.5, both: false, jerks: 1, sudden: 0.8 },
  standard: { seconds: 36, quiet: [2.4, 3.8], warns: 1.35, loses: 2, calmer: 1.9, nudge: 0.9, both: false, jerks: 2, sudden: 0.6 },
  veteran: { seconds: 33, quiet: [2, 3.3], warns: 1.05, loses: 2, calmer: 1.8, nudge: 0.9, both: true, jerks: 2, sudden: 0.5 },
};

/**
 * The crew plays with an Anti-Tank Emplacement: seconds until a diver calls for it (Recruit has no clock), how many plywood
 * tanks there are and how many stand up at once, how fast the ones that drive go (meters a second) and how many of all
 * do, how far off a volunteer still goes through one (meters, sideways and ahead), and how much of the way is shown.
 */
export const FLING: Record<DifficultyId, { seconds: number; tanks: number; up: number; speed: number; drive: number; near: [number, number]; shows: 'all' | 'spot' | 'start' }> = {
  recruit: { seconds: Infinity, tanks: 5, up: 2, speed: 0.6, drive: 1, near: [1.7, 2.8], shows: 'all' },
  standard: { seconds: 32, tanks: 7, up: 2, speed: 1.15, drive: 4, near: [1.45, 2.3], shows: 'spot' },
  veteran: { seconds: 28, tanks: 8, up: 3, speed: 1.6, drive: 6, near: [1.35, 2], shows: 'start' },
};

/** What the crew catches shells for. */
export type MortarKind = 'mortar' | 'emsmortar' | 'gasmortar';
/**
 * Shells for a mortar come down the shaft of a broken lift, and two of the crew catch them in a sheet: seconds until the
 * pod has to go (Recruit has no clock), how many shells it takes, how hard they fall (meters a second, every second),
 * seconds between two of them at first and at the end, how long the arm goes back before a throw, how close to the
 * middle of the sheet counts as the very middle (meters), how many other things come down, how many are in the air at
 * once, and how fast the two can run (meters a second).
 */
export const CATCH: Record<DifficultyId, { seconds: number; total: number; g: number; gap: [number, number]; wind: number; perfect: number; junk: number; most: number; speed: number }> = {
  recruit: { seconds: Infinity, total: 8, g: 5, gap: [3.2, 2.5], wind: 0.9, perfect: 0.16, junk: 1, most: 2, speed: 5.5 },
  standard: { seconds: 40, total: 12, g: 8, gap: [2.1, 1.3], wind: 0.6, perfect: 0.12, junk: 2, most: 3, speed: 6.5 },
  veteran: { seconds: 36, total: 16, g: 10.5, gap: [1.7, 1], wind: 0.45, perfect: 0.09, junk: 3, most: 4, speed: 7.5 },
};

/**
 * Two tanks of fuel, before General Brasch gets here: seconds until he does (Recruit has no clock), how much of a tank
 * comes out of the hose every second, how much foam comes with it at first and after three seconds in one go, how fast
 * foam settles, how often a tank burps and how much foam that is, and how much of a puddle is mopped up every second.
 */
export const PUMP: Record<DifficultyId, { seconds: number; rate: number; foam: [number, number]; settle: number; burps: number; burp: number; mop: number }> = {
  recruit: { seconds: Infinity, rate: 0.2, foam: [0.45, 1.1], settle: 0.9, burps: 1, burp: 0.16, mop: 0.25 },
  standard: { seconds: 27, rate: 0.19, foam: [0.6, 1.25], settle: 0.75, burps: 2, burp: 0.2, mop: 0.12 },
  veteran: { seconds: 23, rate: 0.2, foam: [0.65, 1.4], settle: 0.75, burps: 3, burp: 0.24, mop: 0.09 },
};
/**
 * A light for General Brasch: seconds in all (Recruit has no clock, and it only runs while he waits for a light), how many
 * seconds the flame has to be on the cigar, how close to its end counts (meters), how much is lost every second that it
 * is not, how lively he is (1 is once in a second and a half), how long before he draws on it you can see that coming,
 * and how fast the flame gets longer (meters a second).
 */
export const CIGAR: Record<DifficultyId, { seconds: number; needs: number; near: number; lively: number; warns: number; quick: number }> = {
  recruit: { seconds: Infinity, needs: 2.2, near: 0.085, lively: 0.6, warns: 0.9, quick: 2.2 },
  standard: { seconds: 22, needs: 2.8, near: 0.065, lively: 1.15, warns: 0.6, quick: 2.4 },
  veteran: { seconds: 20, needs: 3, near: 0.055, lively: 1.5, warns: 0.45, quick: 2.6 },
};
/**
 * The strength tester: seconds in all (Recruit has no clock, and it only runs while there is something to do), how much one tap
 * charges and how much of that leaks away every second, how much is lost every second while they wait for the green, how long the
 * needle takes from one end to the other, and half the width of the green, of 1, for each of the three tries.
 */
export const BELL: Record<DifficultyId, { seconds: number; tap: number; leak: number; drain: number; sweep: number; green: [number, number, number] }> = {
  recruit: { seconds: Infinity, tap: 0.1, leak: 0.08, drain: 0, sweep: 1.35, green: [0.15, 0.13, 0.115] },
  standard: { seconds: 30, tap: 0.09, leak: 0.14, drain: 0.04, sweep: 1.05, green: [0.11, 0.095, 0.08] },
  veteran: { seconds: 24, tap: 0.08, leak: 0.18, drain: 0.06, sweep: 0.85, green: [0.09, 0.075, 0.06] },
};

/** The two shields that are carried: a slab of steel, and a wall of light. */
export type ShieldKind = 'ballistic' | 'directional';
/**
 * Testing one of them in the middle of the sentries: how many times they fire before the rocket; how long after lighting up each kind fires
 * the first time; how long after the one before it, at first and at the end; how long before that one is done the next one lights up;
 * and whether they wait until he looks (Recruit). Nothing else is timed, so no clock is shown: `seconds` only says whether time counts at all.
 */
export const PARRY: Record<DifficultyId, { seconds: number; volleys: number; first: number; react: readonly [number, number]; lead: number; waits: boolean }> = {
  recruit: { seconds: Infinity, volleys: 8, first: 1.6, react: [1.2, 1.2], lead: 0, waits: true },
  standard: { seconds: 50, volleys: 12, first: 1.35, react: [0.82, 0.5], lead: 0.45, waits: false },
  veteran: { seconds: 40, volleys: 14, first: 1.05, react: [0.62, 0.34], lead: 0.55, waits: false },
};

/**
 * Washing the windows of the hangar bay with a Hover Pack: seconds until somebody needs it (Recruit has no clock), how many of its six seconds
 * it hovers, of 1, and whether whoever wears it drops when the tank is empty or comes down gently; how many spots take longer, and how often
 * the crew leaves its noses on the glass.
 */
export const WASH: Record<DifficultyId, { seconds: number; tank: number; drops: boolean; spots: number; visits: number }> = {
  recruit: { seconds: Infinity, tank: 1.5, drops: false, spots: 2, visits: 1 },
  standard: { seconds: 48, tank: 1, drops: true, spots: 3, visits: 1 },
  veteran: { seconds: 42, tank: 0.9, drops: true, spots: 4, visits: 1 },
};

/**
 * An airburst rocket is a missile full of grenades, and they go in by hand, from a crate: seconds until the pod has to go
 * (Recruit has no clock), how many come out of the crate every second at first and after a while, how far whoever holds
 * a missile sways with it (radians), how many grenades have lost their pin and after how many seconds those go off, and
 * how much of the way to the middle of an opening the crate finds by itself.
 */
export const CRAM: Record<DifficultyId, { seconds: number; flow: [number, number]; sway: number; live: number; fuse: number; help: number }> = {
  recruit: { seconds: Infinity, flow: [6, 9], sway: 0.05, live: 2, fuse: Infinity, help: 0.8 },
  standard: { seconds: 35, flow: [8, 13], sway: 0.11, live: 3, fuse: 3.4, help: 0.6 },
  veteran: { seconds: 30, flow: [10, 16], sway: 0.145, live: 5, fuse: 2.6, help: 0.35 },
};
/**
 * A Spear and the W.A.S.P. learn in a simulator what to lock onto: seconds for all of it (Recruit has no clock), how long
 * somebody has to stay in the circle for a lock, how long a triangle outlives leaving it, how far a group walks to each side
 * in meters and how fast, and how far each of them strays from their place in it.
 */
export const SEEK: Record<'spear' | 'wasp', Record<DifficultyId, { seconds: number; lock: number; keeps: number; roam: number; pace: number; mill: number }>> = {
  wasp: {
    recruit: { seconds: Infinity, lock: 0.5, keeps: 3, roam: 2, pace: 0.8, mill: 0.35 },
    standard: { seconds: 40, lock: 0.75, keeps: 1.6, roam: 5, pace: 1.7, mill: 0.5 },
    veteran: { seconds: 30, lock: 0.95, keeps: 1, roam: 8, pace: 2.6, mill: 0.65 },
  },
  spear: {
    recruit: { seconds: Infinity, lock: 0.7, keeps: 3, roam: 3, pace: 1, mill: 0.5 },
    standard: { seconds: 40, lock: 1, keeps: 1.6, roam: 8, pace: 2.4, mill: 0.7 },
    veteran: { seconds: 30, lock: 1.25, keeps: 1, roam: 13, pace: 3.8, mill: 0.9 },
  },
};

/**
 * The new scope on the Anti-Materiel Rifle: seconds until the pod has to go (Recruit has no clock), how big the bull is and how far
 * off the scope starts at every distance (in clicks), how much the rifle sways, whether it goes back by itself to where it lay for
 * the last shot when a wheel is turned and how far it slips after a shot when it does not.
 */
export const ZERO: Record<DifficultyId, { seconds: number; bull: number; off: [number, number]; sway: number; helped: boolean; slip: number }> = {
  recruit: { seconds: Infinity, bull: 1.75, off: [5, 8], sway: 0.5, helped: true, slip: 0 },
  standard: { seconds: 45, bull: 1.5, off: [5, 9], sway: 1, helped: true, slip: 0 },
  veteran: { seconds: 38, bull: 1.3, off: [6, 10], sway: 1.3, helped: false, slip: 3 },
};
/**
 * The Autocannon Sentry that will not stop turning: seconds until the pod has to go (Recruit has no clock, and it stands still while nothing is up to you),
 * how fast the barrel turns for each of the three switches, in radians a second, how fast he walks, in meters a second, how long he has to stand at each
 * switch, and after how many rounds the barrel stops short or comes back, where 0 is never.
 */
export const DODGE: Record<DifficultyId, { seconds: number; turn: readonly number[]; walk: number; work: readonly number[]; tricks: readonly number[] }> = {
  recruit: { seconds: Infinity, turn: [1.9, 2.1, 2.3], walk: 0.5, work: [2, 2.4, 2.8], tricks: [0, 0, 3] },
  standard: { seconds: 38, turn: [2.5, 2.8, 3.2], walk: 0.48, work: [2.2, 2.9, 3.4], tricks: [0, 2, 2] },
  veteran: { seconds: 32, turn: [3, 3.4, 3.9], walk: 0.5, work: [2.4, 3, 3.7], tricks: [2, 2, 1] },
};
/** What gets its light put straight on the bench. */
export type PrismGun = 'lasercannon' | 'lasersentry';
/**
 * The crystals of a Laser Cannon, and of a Laser Sentry: seconds until the pod has to go (Recruit has no clock), and for each of its three trays how many corners the
 * way through has, how many crystals are not on it, and how many things are bolted down in between.
 */
export const PRISM: Record<DifficultyId, { seconds: number; bent: readonly number[]; spare: readonly number[]; bolted: readonly number[] }> = {
  recruit: { seconds: Infinity, bent: [4, 4, 6], spare: [1, 2, 3], bolted: [0, 1, 1] },
  standard: { seconds: 45, bent: [4, 6, 6], spare: [2, 3, 5], bolted: [1, 1, 2] },
  veteran: { seconds: 38, bent: [4, 6, 8], spare: [3, 5, 6], bolted: [1, 2, 2] },
};
/** The Apex is wound up before every shot: how many turns that takes, and how many seconds more there are for it. */
export const CRANKED: Record<DifficultyId, { turns: number; seconds: number }> = { recruit: { turns: 1.5, seconds: 0 }, standard: { turns: 2, seconds: 12 }, veteran: { turns: 2.5, seconds: 12 } };

/**
 * The belt of the Belt-Fed Grenade Launcher runs past, and its holes have to be filled before the drum swallows them: seconds
 * until all of it is in (Recruit has no clock: there the belt waits for whoever is late), how many links a second it does at
 * first where nothing is timed, how many of the 60 links somebody has filled already, and how many have something else in them.
 */
export const FEED: Record<DifficultyId, { seconds: number; pace: number; done: number; junk: number; topless: number }> = {
  recruit: { seconds: Infinity, pace: 1.7, done: 14, junk: 3, topless: 4 },
  standard: { seconds: 27, pace: 0, done: 13, junk: 5, topless: 8 },
  veteran: { seconds: 22.5, pace: 0, done: 12, junk: 6, topless: 9 },
};
/** The same for the Maxigun's belt, where `topless` ones are in backwards. It gets a bit more time, because less of the belt is in the picture. */
export const BULLETS: typeof FEED = {
  recruit: { ...FEED.recruit, pace: 1.5 },
  standard: { ...FEED.standard, seconds: 30 },
  veteran: { ...FEED.veteran, seconds: 25 },
};

/**
 * Sewing the One True Flag: seconds for all four pieces, how fast the machine runs at most (meters of seam a second), how far the
 * chalk line winds to either side of straight ahead (meters), how many pins are in it, and whether the machine stops in
 * front of a pin instead of running into it.
 */
export const SEW: Record<DifficultyId, { seconds: number; speed: number; weave: number; pins: number; waits: boolean }> = {
  recruit: { seconds: Infinity, speed: 0.16, weave: 0.052, pins: 3, waits: true },
  standard: { seconds: 59, speed: 0.22, weave: 0.057, pins: 4, waits: false },
  veteran: { seconds: 50, speed: 0.27, weave: 0.062, pins: 6, waits: false },
};

/**
 * The spears of the Speargun get their gas from Stinky: how many of the twelve are yours, how many seconds one has to stay in
 * him, how long he is about to turn around and how long he looks then, how many seconds he is calm in between, how far his
 * backside moves in meters (with the first spear and with the last one), and how fast.
 */
export const SPEAR: Record<DifficultyId, { seconds: number; spears: number; fills: number; warns: number; stares: number; calm: [number, number]; wags: [number, number]; pace: number }> = {
  recruit: { seconds: Infinity, spears: 6, fills: 0.9, warns: 1.1, stares: 1.3, calm: [5, 8], wags: [0, 0.1], pace: 1.3 },
  standard: { seconds: 45, spears: 8, fills: 0.9, warns: 0.8, stares: 1.4, calm: [3.2, 5.5], wags: [0.06, 0.26], pace: 1.6 },
  veteran: { seconds: 42, spears: 9, fills: 0.95, warns: 0.6, stares: 1.4, calm: [3, 4.8], wags: [0.12, 0.34], pace: 1.9 },
};

/**
 * Folding belts into cans for the machine guns: seconds for all three cans, how many twists there are in the belt for each of them, how many flicks one
 * takes, whether pulling at a twist makes it tighter, and how many links a second slide in while a full can waits for the cut.
 */
export const STOW: Record<DifficultyId, { seconds: number; twists: [number, number, number]; turns: number; tightens: boolean; creep: number }> = {
  recruit: { seconds: Infinity, twists: [1, 1, 2], turns: 3, tightens: false, creep: 0 },
  standard: { seconds: 24, twists: [1, 2, 2], turns: 3, tightens: true, creep: 0.8 },
  veteran: { seconds: 20, twists: [2, 2, 3], turns: 4, tightens: true, creep: 2 },
};

/**
 * A mission takes about 5 calls on every level (Scott, 2026-12-28), for decent work with gear that is a match, a Reinforce included.
 * One perfect call takes the squad `push` of the way, and a right one that went badly still `least` of that.
 * Below a score of `poor` the bar says that it was not enough. `unseen` is the score of a call that had nothing to play. `beat` is how long the bridge looks at what they have done
 * before Frank gets ready, in seconds.
 */
export const MISSION = { calls: 5, push: 0.25, least: 0.3, poor: 0.2, unseen: 0.8, beat: 3.6 };
/**
 * How far each thing takes them, against the usual push, and up to which mission level it is a match for the bots.
 * Above that it does less and less. What is not in here is light gear: a push of 1, up to level 3.
 */
export const GEAR: Record<string, readonly [push: number, reach: number]> = {
  hellbomb: [1.4, 10], barrage380: [1.3, 9], laser: [1.3, 10], bomb500: [1.3, 10], railcannon: [1.2, 10], napalm: [1.2, 10], rocketpods: [1.1, 9], bastion: [1.35, 10], maelstrom: [1.35, 10],
  mech: [1.25, 10], emancipator: [1.25, 10], lumberer: [1.25, 10], breakthrough: [1.25, 10], barrage120: [1.15, 7], antitank: [1.1, 9], incinerator: [1.05, 10], frv: [1, 10], supplyfrv: [1, 10],
  airburst: [1.05, 6], airstrike: [1, 6], cluster: [1, 5], ems: [0.9, 7], tesla: [1.05, 8], shield: [1, 8], mortar: [1.05, 7], emsmortar: [0.9, 9], gasmortar: [1, 9], hmg: [1.05, 8], battlement: [1, 8], warppack: [1.05, 9], airburstlauncher: [1.05, 8], antimateriel: [1.05, 7], lasercannon: [1.05, 8], lasersentry: [1.05, 9], rocketsentry: [1.1, 10], quasar: [1.15, 10], jumppack: [1.05, 9], railgun: [1.1, 8], deescalator: [1.05, 9], commando: [1.1, 9], flamesentry: [1.05, 7], apex: [1.1, 9], cremator: [1.1, 8], breachinghammer: [1.05, 8], ballistic: [1, 6], directional: [1, 7], autocannonsentry: [1.1, 8], sterilizer: [1, 6], beltlauncher: [1.1, 9], maxigun: [1.05, 8], spear: [1.15, 9], wasp: [1.1, 9], trueflag: [0.95, 8], speargun: [1.05, 7], stalwart: [1, 4], heavygun: [1.05, 8],
  rover: [1, 7], guarddog: [1, 7], hotdog: [1, 6], k9: [1, 7], dogbreath: [1, 6], eat: [1, 5], tankmines: [1.05, 8], incendiary: [1, 6], gasmines: [1, 9], hoverpack: [0.95, 8],
  resupply: [0.9, 10], reinforce: [0.9, 10], rearm: [0.9, 10], orbitalsmoke: [0.85, 6], smoke: [0.85, 6], supplypack: [0.9, 7], portablehellbomb: [1.1, 9], confetti: [0.8, 3], flyby: [0.8, 3],
};
export const LIGHT = [1, 3] as const;
/** What it loses for every level that it is too light for, and what is left of it at least. */
export const TOO_LIGHT = { step: 0.15, least: 0.34 };
/**
 * The levels of a mission. `bots` is who shows up there first, in our own order. A mission that is done pays
 * MISSION_PAY, and `bonus` times everything its calls have earned, the way the real thing does it (Helldivers Wiki, Difficulty).
 */
export const MISSION_LEVELS: readonly { bots: string; bonus: number }[] = [
  { bots: 'Troopers', bonus: 0 }, { bots: 'Jetpack troopers', bonus: 0 }, { bots: 'Devastators', bonus: 0.25 }, { bots: 'Scout Striders', bonus: 0.5 }, { bots: 'Hulks', bonus: 0.75 },
  { bots: 'Tanks', bonus: 1 }, { bots: 'Gunships', bonus: 1.5 }, { bots: 'Rocket tanks', bonus: 2 }, { bots: 'Factory Striders', bonus: 2.5 }, { bots: 'All of them at once', bonus: 3 },
];
export const TOP_LEVEL = MISSION_LEVELS.length;
export const MISSION_PAY = 200;
/** Which ammunition a stratagem uses up when the Eagle flies it. */
export const EAGLES: Record<string, AmmoId> = { strafing: 'strafing', airstrike: 'airstrike', cluster: 'cluster', smoke: 'smoke', gas: 'gas', rocketpods: 'rockets', bomb500: 'heavy' };
/** Eagle Rearm is a bit rarer than everything else: it sits out one of every so many rounds of calls. */
export const REARM_SKIPS = 3;
/** What the clock says when a Pelican is called for an extraction. */
export const EXTRACT_CLOCK = 180;
/**
 * Frank's flight to an extraction: real seconds until the clock runs out (Recruit has none), what is on his list
 * (`chores` long, `each` seconds apiece), how far ahead a peak shows, how long a call rings,
 * and how long he is left in peace between two interruptions.
 */
export const FLIGHT: Record<DifficultyId, { seconds: number; chores: number; each: number; ahead: number; ring: number; peace: [number, number]; wide: number }> = {
  recruit: { seconds: Infinity, chores: 3, each: 4.6, ahead: 4.2, ring: 2.4, peace: [2.3, 3.1], wide: 1.7 },
  standard: { seconds: 38, chores: 4, each: 3.8, ahead: 3, ring: 1.25, peace: [1.8, 2.6], wide: 2 },
  veteran: { seconds: 34, chores: 5, each: 2.8, ahead: 2.5, ring: 0.9, peace: [1.5, 2.4], wide: 2.3 },
};

/**
 * The new way to a squad, with troopers to drop off first. Seconds for the hangar and for each spot (Recruit has no clock), how many troopers have
 * dozed off, seconds of a leg, the gunships, the guns and their shells, how near the middle of a spot still counts, how hard the wind blows there,
 * seconds between two jumps, and blasts that knock it aside.
 */
export const FERRY: Record<DifficultyId, { board: number; asleep: number; /** Seconds down in the valley, each time. */ low: number; /** Meters a second that a sharp turn pushes it aside. */ swing: number; /** Gunships in a group (one more after the first drop), how long they stay, how quickly they move, the pause before the next group, and how many shot down make a full score, guns included. */ kills: number; /** Rounds for a dropship. */ tough: number; ships: number; stays: number; lively: number; rest: number; /** Seconds from one anti-air gun to the next, from one shell to the next, and how long somebody aims. */ bases: number; flak: number; aim: number; /** How near the middle of the Pelican a shell hurts, in meters: about when the small circle is on it. */ blast: number; spot: number; wind: number; jump: number; kicks: number; hover: number }> = {
  recruit: { board: Infinity, asleep: 0, low: 12, swing: 2, kills: 28, tough: 5, ships: 2, stays: 7, lively: 0.7, rest: 0.5, bases: 5.6, flak: 2.6, aim: 1.6, blast: 3.2, spot: 3.3, wind: 1.5, jump: 0.42, kicks: 0, hover: Infinity },
  standard: { board: 16, asleep: 1, low: 13, swing: 3.6, kills: 46, tough: 6, ships: 3, stays: 5.5, lively: 1, rest: 0.3, bases: 5, flak: 1.7, aim: 1.15, blast: 3.6, spot: 2.7, wind: 2.5, jump: 0.42, kicks: 1, hover: 9 },
  veteran: { board: 12, asleep: 2, low: 14, swing: 5.5, kills: 52, tough: 7, ships: 3, stays: 4.6, lively: 1.3, rest: 0.15, bases: 4.6, flak: 1.25, aim: 0.95, blast: 4, spot: 2.3, wind: 3.6, jump: 0.4, kicks: 2, hover: 7 },
};
