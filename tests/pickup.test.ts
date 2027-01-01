import { describe, expect, it } from 'vitest';
import { SQUAD } from '../src/game/config';
import { Game, type GameEvent } from '../src/game/game';
import { PICKUP, Pickup, clashes, randomCode } from '../src/game/pickup';
import { Rng } from '../src/game/rng';
import { STRATAGEMS, decode, type Arrow } from '../src/game/stratagems';
import { CAST, LINES } from '../src/ui/lines';
import { pickUp } from './drive';

const other = (a: Arrow): Arrow => (a === 'up' ? 'down' : 'up');
const heard = (p: Pickup) => { while (p.arrived < p.code.length) p.step(1 / 60); };

describe('an extraction code', () => {
  it('is a new one every time, and never one that a stratagem has or starts with', () => {
    const rng = new Rng(3), seen = new Set<string>();
    for (const length of Object.values(PICKUP.arrows)) for (let i = 0; i < 400; i++) {
      const code = randomCode(rng, length);
      expect(code).toHaveLength(length); expect(decode(code)).toBeUndefined();
      for (const s of STRATAGEMS) { const n = Math.min(s.code.length, length); expect(s.code.slice(0, n).join()).not.toBe(code.slice(0, n).join()); }
      seen.add(code.join());
    }
    expect(seen.size).toBeGreaterThan(700); // of 1200, and there are not that many of five arrows
    expect(clashes(STRATAGEMS[0].code)).toBe(true); expect(clashes(STRATAGEMS[0].code.slice(0, 3))).toBe(true);
  });
  it('comes in arrow by arrow, and only what has come in counts', () => {
    const p = new Pickup('standard', new Rng(1), 'Fibi'), said = [...p.step(1 / 60)];
    expect(said).toEqual(['extract-call']); expect(p.press(p.code[0])).toBeNull();
    while (p.arrived < 2) said.push(...p.step(1 / 60));
    expect([p.press(p.code[0]), p.press(p.code[1]), p.press(p.code[2])]).toEqual(['arrow', 'arrow', null]);
    while (p.arrived < p.code.length) said.push(...p.step(1 / 60));
    expect(said.filter((e) => e === 'extract-arrow')).toHaveLength(p.code.length - 1); expect(said.at(-1)).toBe('extract-known');
  });
  it('starts over at a wrong arrow, and is the same one then', () => {
    const p = new Pickup('recruit', new Rng(2), 'Almo'); heard(p);
    const { code } = p;
    p.press(code[0]); expect(p.press(other(code[1]))).toBe('wrong-arrow'); expect(p.entered).toEqual([]);
    expect(code.map((a) => p.press(a)).at(-1)).toBe('extract-ready'); expect(p.code).toBe(code);
  });
  it('waits for ever, for the code and for the call', () => {
    const p = new Pickup('veteran', new Rng(2), 'Almo');
    for (let i = 0; i < 60 * 300; i++) p.step(1 / 60);
    expect(p.phase).toBe('code'); for (const a of p.code) p.press(a);
    expect(p.call()).toBeNull(); // the tap of the last arrow
    for (let i = 0; i < 60 * 300; i++) p.step(1 / 60);
    expect(p.phase).toBe('ready'); expect(p.call()).toBe('pickup-ring'); expect(p.call()).toBeNull();
    const said: string[] = []; while (!p.over) said.push(...p.step(1 / 60));
    expect(said).toEqual(['pickup-yes']);
  });
  it('has words for everybody who can ask', () => { for (const name of SQUAD) for (const what of ['home', 'beacon']) expect((LINES[CAST[name]] as Record<string, string[]>)[what], name).toHaveLength(1); expect(LINES.frank.fetch.length).toBeGreaterThan(2); });
});

describe('from the Codes screen', () => {
  it('is the code, the call, and then the flight, for no pay', () => {
    const g = new Game('standard', 9), said: GameEvent[] = [];
    g.onEvent = (e) => said.push(e); g.practicePickup();
    const { calls } = g.stats; g.lock('laser'); expect(g.stats.calls).toBe(calls);
    pickUp(g); expect(g.frank).not.toBeNull(); expect(said).toContain('extract-ready');
    while (g.frank) { g.frank.step(); g.advance(1 / 60); }
    expect(g.lastPay).toMatchObject({ practice: true, total: 0 }); expect(g.mission.flown).toBe(false); expect(g.pickup).toBeNull();
  });
});
