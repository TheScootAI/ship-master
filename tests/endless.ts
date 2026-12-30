import type { DifficultyId } from '../src/game/config';
import { Game } from '../src/game/game';

/** A squad that never gets anywhere and never gets hurt, for tests of what the calls themselves do over a long time. */
export function endless(level: DifficultyId, seed: number, squad = ['Axeboy', 'Almo', 'UncleBob', 'Ballgame68']): Game {
  const g = new Game(level, seed, { goal: 'factory', squad });
  g.mission.report = () => { g.mission.down = null; return { n: 0, from: 0, to: 0, step: null, light: false, poor: false, down: null, why: null, back: null }; };
  return g;
}
