import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { Packer } from './packer';

// No speakers here. Every line is over in a second.
vi.mock('../src/ui/sound', () => ({ playVoice: (_: string, began: () => void) => { began(); return () => {}; }, honk: () => () => {}, warmHorns: () => {} }));
vi.mock('../src/ui/clips', () => ({ clipSeconds: () => 1 }));
import { begin, comment, onCaption } from '../src/ui/voice';

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Packs a whole resupply, and writes down what is said and how many boxes were shut by then. */
function listen(aim?: number): { text: string; shut: number }[] {
  const g = new Game('recruit', 4), heard: { text: string; shut: number }[] = [];
  g.practice('resupply');
  const run = g.pack!, bot = new Packer(run, 0.14, aim === undefined ? undefined : () => aim);
  const off = onCaption((c) => { if (c) heard.push({ text: c.text, shut: run.done }); });
  g.onEvent = (e) => comment(e, g);
  begin(g);
  for (let i = 0; i < 60 * 200 && g.pack; i++) { bot.step(); g.advance(1 / 60); vi.advanceTimersByTime(1000 / 60); }
  off();
  expect(g.pack, 'the packing never ended').toBeNull();
  return heard;
}

describe('what is said over the packing', () => {
  it('is a line at the first box, and the next one when the pod is shut', () => {
    const heard = listen();
    expect(heard.map((h) => h.text)).toEqual(['Resupply requested. Four boxes. Please make it fit.', 'It\'ll fit.', 'And they said it couldn\'t be done!']);
    expect(heard.map((h) => h.shut)).toEqual([0, 0, 4]);
  });
  it('is not more than that for someone who jumps too hard, except over the first box and from inside the pod', () => {
    const heard = listen(1);
    expect(heard.filter((h) => h.shut === 0).length).toBeGreaterThan(2);
    expect(heard.filter((h) => h.shut > 0 && h.shut < 4)).toEqual([]);
    expect(heard.filter((h) => h.shut === 4)[0].text).toMatch(/still on it/);
  });
});
