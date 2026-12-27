import { DOGS } from '../game/config';
import type { RaceResult } from '../game/race';

export const PLACES = ['1st', '2nd', '3rd', '4th', '5th'];

/** What the monitor says once the race is over. */
export function rosette(r: RaceResult): { title: string; line: string } {
  const name = DOGS[r.dog].name, targets = `${r.shot} of ${r.dummies} targets.`;
  if (r.late) return { title: 'Off the leash', line: `The pod leaves now. The ${name} will finish its training on the job.` };
  const line = r.dressed ? `${targets} The underpants will be returned.` : r.bumps > 3 ? `${targets} The ship will need some paint.` : `${targets} It took ${r.seconds!.toFixed(1)} s.`;
  return { title: r.place === 1 ? 'Best in show' : r.good ? `Good dog, ${PLACES[r.place - 1]} place` : `Bad dog, ${PLACES[r.place - 1]} place`, line };
}

/** The end of the line on the bridge: what kind of dog is on its way. */
export const trainedAs = (r: RaceResult): string => (r.late ? 'half trained' : r.place === 1 ? 'best in show' : r.good ? 'house-trained' : 'not house-trained');
