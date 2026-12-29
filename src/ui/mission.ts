import type { Fall } from '../game/mission';
import type { Tale } from '../game/lift';
import { CAST, LINES, type Cast } from './lines';

/** Bad news for the bar. */
export const fell = (name: string, why: Fall): string => ({
  wrong: `Wrong pod. The bots got ${name}!`, hit: `That one hit ${name}!`, poor: `Not enough. The bots got ${name}!`, light: `Too light! The bots got ${name}!`, ambush: `Ambush! The bots got ${name}!`,
})[why];

export const waited = (seconds: number): string => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

/** What one of them tells you, up in the hangar: a line of theirs in lines.ts. The number makes it the same every time it is asked. */
export function telling({ diver, about, deed, why }: Tale, n: number): { who: Cast; what: string; i: number; text: string } {
  const who = CAST[diver], what = about === 'saved' ? `got${deed!.sent}` : about === 'down' ? (why === 'wrong' || why === 'hit' ? `new${why}` : 'newlost') : about === 'frank' ? 'traffic' : 'glad';
  return line(who, what, n);
}
/** One line of somebody's. */
export function line(who: Cast, what: string, n: number): { who: Cast; what: string; i: number; text: string } {
  const all = (LINES[who] as Record<string, string[]>)[what], i = Math.abs(n) % all.length;
  return { who, what, i, text: all[i] };
}
