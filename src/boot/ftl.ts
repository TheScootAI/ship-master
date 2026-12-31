import type planets from '../data/planets.json';

export type Planet = (typeof planets)[number];

/** The loading screen, which is already up when the game's own code starts. See early.js. */
interface Ftl {
  planet: Planet;
  load(n: number): void;
  readonly ready: boolean;
  readonly jumping: boolean;
  clear(): void;
}
declare global {
  interface Window { ftl?: Ftl; /** Matches while a phone lies on its side, and the game waits. See early.js. */ tilted?: MediaQueryList }
  interface WindowEventMap { 'ftl-jump': Event; 'ftl-arrive': Event }
}

/** Share of the bar for getting the game here. The rest is for building its 3D rooms. */
export const FETCHED = 0.7;
export const ftl = window.ftl ?? null;
