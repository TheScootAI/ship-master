import { describe, expect, it } from 'vitest';
import { SHARED } from '../src/game/config';
import { Game, type GameEvent } from '../src/game/game';
import { byId } from '../src/game/stratagems';
import { send } from './drive';

const fresh = () => { const g = new Game('standard', 5), heard: GameEvent[] = []; g.miniGames = false; g.breathers = true; g.onEvent = (e) => heard.push(e); return { g, heard }; };
/** Seconds until somebody calls. */
const wait = (g: Game) => { const from = g.seconds; for (let i = 0; i < 1200 && g.rest !== null; i++) g.advance(1 / 60); return g.seconds - from; };

describe('the breather after a delivery', () => {
  it('starts when the pod is down, and nobody can be answered in it', () => {
    const { g, heard } = fresh(); send(g, 'eat');
    const { calls } = g.stats, id = g.active.stratagemId;
    g.advance(0.2); g.lock(id === 'laser' ? 'eat' : 'laser'); g.lock(id); g.arrow(byId.get(id)!.code[0]);
    expect(g.stats.calls).toBe(calls); expect(g.active.entered).toEqual([]); expect(g.errorLeft).toBe(0);
    expect(wait(g)).toBeCloseTo(byId.get('eat')!.fallTime + SHARED.breatherSeconds - 0.2, 0);
    expect(heard.indexOf('landed')).toBeLessThan(heard.indexOf('next-call'));
    expect(g.active.workSeconds).toBe(0); // it costs nobody a quick call
    g.lock(id); expect(g.stats.correct).toBe(2);
  });
  it('waits for your seat, and for what has to be ready first', () => {
    const { g } = fresh(); let at: 'away' | 'busy' | 'ready' = 'away'; g.seat = () => at;
    send(g, 'laser');
    for (let i = 0; i < 300; i++) g.advance(1 / 60);
    expect(g.rest).toBe(0); at = 'busy';
    for (let i = 0; i < 300; i++) g.advance(1 / 60);
    expect(g.rest).toBeGreaterThan(4); at = 'ready'; g.advance(1 / 30); expect(g.rest).toBeNull();
  });
  it('is not there before the first call, after a wrong pick, or once they want to go home', () => {
    const { g } = fresh(); expect(g.rest).toBeNull();
    g.active.stratagemId = 'eat'; g.lock('laser'); expect(g.rest).toBeNull(); g.advance(SHARED.errorSeconds); for (let i = 0; i < 180; i++) g.advance(1 / 60);
    g.mission.progress = 0.999; send(g, 'eat'); expect(g.homeward).toBe(true); expect(g.rest).toBeNull();
  });
});
