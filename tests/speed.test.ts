import { describe, expect, it } from 'vitest';
import { SpeedLog } from '../src/speed';

const shelf = () => { const kept = new Map<string, string>(); return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } }; };
/** So many frames in this place, this long each. */
const play = (log: SpeedLog, from: number, place: string, frames: number, ms: number) => { for (let i = 0; i < frames; i++) { log.frame(from += ms, place); log.worked(3); } return from; };

describe('speed log', () => {
  it('says where it was slow, and what the game did when it stopped', () => {
    const log = new SpeedLog('v', 'phone');
    let t = play(log, 1000, 'code', 100, 16.7);
    log.doing('made hall 300');
    log.frame(t += 400, 'code'); log.tap(250);
    t = play(log, t, 'tesla', 60, 50);
    const text = log.text();
    expect(text).toMatch(/code x1 .*worst 400.*taps 1 late 250\/250/);
    expect(text).toMatch(/tesla x1 3s: 20 fps, slow 100\.0%/);
    expect(text).toMatch(/0:02 code 400 ms: made hall 300/);
  });
  it('does not take a phone that was put away for a slow one', () => {
    const log = new SpeedLog('v', 'phone'), t = play(log, 1000, 'code', 50, 16);
    log.away(true); log.away(false);
    play(log, t + 600_000, 'code', 50, 16);
    expect(log.text()).toMatch(/worst 16,/);
    expect(log.text()).not.toContain('Stops');
  });
  it('keeps the visits before, and says which one was cut off', () => {
    const store = shelf(), one = new SpeedLog('v', 'phone', store);
    play(one, 0, 'code', 9, 16); one.away(true);
    const two = new SpeedLog('v', 'phone', store);
    play(two, 0, 'code', 9, 16); two.save();
    const text = new SpeedLog('v', 'phone', store).text();
    expect(text).toMatch(/A visit before, CUT OFF/); expect(text).toMatch(/A visit before:/);
  });
  it('stays short enough to paste, however long the visit', () => {
    const store = shelf(), log = new SpeedLog('v', 'phone', store);
    let t = 0;
    for (let i = 0; i < 400; i++) { t = play(log, t, `place ${i % 60}`, 10, 1000); log.doing('made a room 300'); log.note('picture 390x763 at 2.00'); }
    expect(log.text().length).toBeLessThan(20_000);
  });
});
