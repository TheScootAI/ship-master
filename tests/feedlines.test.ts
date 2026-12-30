import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BeltKind } from '../src/game/feed';
import { Game } from '../src/game/game';
import { Feeder } from './feeder';

// No speakers here. Every line is over in a second.
vi.mock('../src/ui/sound', () => ({ playVoice: (_: string, began: () => void) => { began(); return () => {}; }, honk: () => () => {}, warmHorns: () => {} }));
vi.mock('../src/ui/clips', () => ({ clipSeconds: () => 1 }));
import { begin, comment, onCaption } from '../src/ui/voice';

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Fills a whole belt, with somebody who taps out what does not belong there or with nobody at all, and writes down what is said. */
function listen(belt: BeltKind, hands: boolean, seed: number): string[] {
  const g = new Game('standard', seed), heard: string[] = [];
  g.practice(belt);
  const run = g.feed!, bot = new Feeder(run, 0.27), off = onCaption((c) => { if (c) heard.push(c.text); });
  g.onEvent = (e) => comment(e, g);
  begin(g);
  for (let i = 0; i < 60 * 90 && g.feed; i++) { if (hands) bot.step(); g.advance(1 / 60); vi.advanceTimersByTime(1000 / 60); }
  for (let i = 0; i < 60 * 12; i++) { g.advance(1 / 60); vi.advanceTimersByTime(1000 / 60); }
  off();
  expect(g.feed, 'the belt never ended').toBeNull();
  return heard;
}

describe('what is said over the belts', () => {
  it('is nothing about lunch at the Maxigun, as Scott asked', () => {
    for (const hands of [true, false]) for (const seed of [1, 2, 3, 4]) { const heard = listen('maxigun', hands, seed); expect(heard.length).toBeGreaterThan(2); expect(heard.join(' | ')).not.toMatch(/lunch|snack|edible/i); }
  });
  it('is still something about lunch at the grenade belt', () => { expect([1, 2, 3, 4].flatMap((s) => listen('beltlauncher', true, s))).toContain('Hey, that was my lunch!'); });
});
