import type { Fall } from '../game/mission';
import { LINES, type Cast } from './lines';

/** Bad news for the bar. */
export const fell = (name: string, why: Fall): string => ({
  hit: `That one hit ${name}!`, poor: `Not enough. The bots got ${name}!`, light: `Too light! The bots got ${name}!`, ambush: `Ambush! The bots got ${name}!`,
})[why];

export const waited = (seconds: number): string => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

/** One line of somebody's. */
export function line(who: Cast, what: string, n: number): { who: Cast; what: string; i: number; text: string } {
  const all = (LINES[who] as Record<string, string[]>)[what], i = Math.abs(n) % all.length;
  return { who, what, i, text: all[i] };
}
