import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { Stower } from './stower';

// No speakers here. Every line is over in a second.
vi.mock('../src/ui/sound', () => ({ playVoice: (_: string, began: () => void) => { began(); return () => {}; }, honk: () => () => {}, warmHorns: () => {} }));
vi.mock('../src/ui/clips', () => ({ clipSeconds: () => 1 }));
import { begin, comment, onCaption } from '../src/ui/voice';

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('what the crew says about a twisted belt', () => {
  it('is something at the first twist and at every third one after it, as Scott asked', () => {
    for (const level of ['standard', 'veteran'] as const) for (const seed of [1, 2, 3]) {
      const g = new Game(level, seed), heard: string[] = []; g.practice('machinegun');
      const run = g.stow!, bot = new Stower(run); let twists = 0;
      const off = onCaption((c) => { if (c && /twist/i.test(c.text)) heard.push(`${twists}: ${c.text}`); });
      g.onEvent = (e) => { if (e === 'stow-twist') twists++; comment(e, g); };
      begin(g);
      for (let i = 0; i < 60 * 60 && g.stow; i++) { bot.step(); g.advance(1 / 60); vi.advanceTimersByTime(1000 / 60); }
      off();
      expect(twists).toBeGreaterThan(3);
      expect(heard).toEqual(["1: Stop! It's twisted! Give it a flick!", '4: Another twist! Who winds these?!', '7: Another twist! Who winds these?!'].filter((s) => parseInt(s) <= twists));
    }
  });
});
