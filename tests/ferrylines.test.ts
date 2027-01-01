import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { Copilot } from './copilot';

// No speakers here. Every line is over in a second.
vi.mock('../src/ui/sound', () => ({ playVoice: (_: string, began: () => void) => { began(); return () => {}; }, honk: () => () => {}, warmHorns: () => {} }));
vi.mock('../src/ui/clips', () => ({ clipSeconds: () => 1 }));
import { LINES } from '../src/ui/lines';
import { comment, onCaption } from '../src/ui/voice';

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('on the new extraction nobody says a line twice, and only one remark is made about the shields', () => {
  let hits = 0;
  for (const seed of [1, 2, 3, 4, 5]) {
    const g = new Game('veteran', seed), heard: string[] = []; g.practiceFerry();
    for (let i = 0; i < 600 && !g.ferry; i++) g.advance(1 / 60);
    const run = g.ferry!, pilot = new Copilot(run, 0.8, 3, 4, seed % 2 === 0), off = onCaption((c) => { if (c) heard.push(c.text); });
    g.onEvent = (e) => comment(e, g);
    for (let i = 0; i < 60 * 200 && g.ferry; i++) { pilot.step(); g.advance(1 / 60); vi.advanceTimersByTime(1000 / 60); }
    off(); hits += run.dents;
    expect(heard.length).toBeGreaterThan(12); expect(heard.filter((t, i) => heard.indexOf(t) !== i)).toEqual([]);
    expect(heard.filter((t) => LINES.frank.scratch.includes(t)).length).toBe(Math.min(1, run.dents));
  }
  expect(hits).toBeGreaterThan(10);
});
