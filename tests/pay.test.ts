import { endless } from './endless';
import { describe, expect, it } from 'vitest';
import { PAY } from '../src/game/config';
import { Game } from '../src/game/game';
import { payFor } from '../src/game/pay';
import { RhythmRun } from '../src/game/rhythm';
import { byId } from '../src/game/stratagems';
import { packed } from '../src/game/load';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const right = { requestId: 1, correct: true, seconds: 1, streak: 1 };
/** Plays until this is asked for, without the mini-games. */
function asking(id: string): Game {
  const g = endless('standard', 7);
  g.miniGames = false;
  while (g.active.stratagemId !== id) { g.lock(g.active.stratagemId); g.advance(0.25); g.advance(0.25); }
  g.miniGames = true;
  return g;
}

describe('requisition slips', () => {
  it.each(LEVELS)('%s: every slip adds up, in fives, and doing better never pays less', (level) => {
    let last = -1;
    for (let score = 0; score <= 1.001; score += 0.05) {
      const pay = payFor(level, right, score);
      expect(pay.lines.reduce((n, l) => n + l.amount, 0)).toBe(pay.total);
      expect(pay.total % 5).toBe(0);
      expect(pay.total).toBeGreaterThanOrEqual(last);
      last = pay.total;
    }
    expect(last).toBe((PAY.pick + PAY.quick + PAY.job) * PAY.level[level]);
  });
  it('pays more for a quicker call, a longer streak and a harder level', () => {
    const total = (level: typeof LEVELS[number], seconds: number, streak: number) => payFor(level, { ...right, seconds, streak }, null).total;
    expect(total('standard', 2, 1)).toBeGreaterThan(total('standard', 8, 1));
    expect(total('standard', 60, 1)).toBe(PAY.pick * PAY.level.standard);
    expect(total('standard', 2, 6)).toBeGreaterThan(total('standard', 2, 2));
    expect(total('standard', 2, 500)).toBe(total('standard', 2, 11));
    expect(total('veteran', 2, 1)).toBeGreaterThan(total('recruit', 2, 1));
  });
  it('pays nothing for the wrong stratagem, however well it is delivered', () => {
    expect(payFor('veteran', { ...right, correct: false, streak: 0 }, 1)).toMatchObject({ total: 0, lines: [], grade: 'rejected' });
  });
  it('pays half for practice, and only for the mini-game', () => {
    expect(payFor('recruit', null, 1)).toMatchObject({ practice: true, total: PAY.job / 2, lines: [{ for: 'job' }] });
    expect(payFor('recruit', null, 0)).toMatchObject({ total: 0, grade: 'tolerated' });
  });
  it('pays an extraction in a shift in full, with no pick behind it', () => {
    expect(payFor('recruit', null, 1, false)).toMatchObject({ practice: false, total: PAY.job, lines: [{ for: 'job' }] });
  });
  it('values a pod by what is in it, then by the time to spare', () => {
    expect(packed(3, 3, 5, 20, 0.35)).toBe(1);
    expect(packed(3, 3, 18, 20, 0.35)).toBeLessThan(1);
    expect(packed(3, 3, 20, 20, 0.35)).toBeGreaterThan(packed(2, 3, null, 20, 0.35));
    expect(packed(0, 3, null, 20, 0.35)).toBe(0);
    const untimed = packed(3, 3, 500, Infinity, 0.35); // no limit, so it does not matter how long it took
    expect(untimed).toBeGreaterThan(0.85); expect(untimed).toBeLessThan(1);
  });
  it('counts keeping time in the Airburst, not only what it hits', () => {
    const play = (every: number) => { const run = new RhythmRun('standard', 5, 'Almo'); let i = 0; const seen = new Set(); while (!run.over) { for (const n of run.notes) if (!seen.has(n) && run.time >= n.at) { seen.add(n); if (i++ % every) run.tap(n.lane); } run.step(); } return run.result; };
    const all = play(Infinity), half = play(2);
    expect(half.score).toBeLessThan(all.score - 0.3);
  });
});

describe('getting paid', () => {
  it('pays at once when there is no mini-game', () => {
    const g = asking('shield'), before = g.stats.earned, events: string[] = [];
    g.miniGames = false;
    g.onEvent = (e) => events.push(e);
    g.lock('shield');
    expect(events).toEqual(['locked-right', 'paid']);
    expect(g.lastPay!.total).toBeGreaterThan(0);
    expect(g.stats.earned).toBe(before + g.lastPay!.total);
  });
  it.each(['laser', 'machinegun', 'supplypack', 'sentry'])('%s: pays once, when the mini-game is over', (id) => {
    const g = asking(id), before = g.stats.earned, events: string[] = [], asked = g.active.id;
    expect(byId.has(id)).toBe(true);
    g.onEvent = (e) => events.push(e);
    g.lock(id);
    expect(events).not.toContain('paid');
    for (let i = 0; g.away && i < 1000; i++) { g.cart?.answer(true); g.advance(0.1); }
    expect(events.filter((e) => e === 'paid')).toHaveLength(1);
    expect(events.indexOf('paid')).toBe(events.indexOf('run-done') + 1);
    expect(g.lastPay).toMatchObject({ requestId: asked, practice: false });
    expect(g.lastPay!.score).not.toBeNull();
    expect(g.stats.earned).toBe(before + g.lastPay!.total);
  });
  it('a wrong pick is settled at nothing', () => {
    const g = asking('reinforce'), before = g.stats.earned, events: string[] = [];
    g.miniGames = false;
    g.onEvent = (e) => events.push(e);
    g.lock('shield');
    expect(events).toEqual(['locked-wrong', 'unpaid']);
    expect(g.stats.earned).toBe(before);
  });
  it('practice does not carry over the pick before it', () => {
    const g = new Game('standard', 3);
    g.practice('railcannon');
    while (g.away) g.advance(0.1);
    expect(g.lastPay!.practice).toBe(true);
  });
});
