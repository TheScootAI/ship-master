import { describe, expect, it } from 'vitest';
import { byId } from '../src/game/stratagems';
import { FIGURES, FLARES, FlybyRun, INTRO, LOW, type Figure, type FlybyEvent } from '../src/game/flyby';
import { Rng } from '../src/game/rng';
import { Game } from '../src/game/game';
import { applauded, cheered, FIGURE, tallyOf } from '../src/ui/flyby';
import { Ace, strokes } from './ace';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const play = (r: FlybyRun, hand: { step(): void } | null, seconds = 180) => { const seen: FlybyEvent[] = []; for (let i = 0; i < seconds * 60 && !r.over; i++) { hand?.step(); seen.push(...r.step()); } return seen; };
const wait = (r: FlybyRun, seconds: number) => { const seen: FlybyEvent[] = []; for (let i = 0; i < seconds * 60; i++) seen.push(...r.step()); return seen; };
/** Draws one figure in one go, and lets her fly it. */
const draw = (r: FlybyRun, is: Figure) => {
  if (is === 'roll') { r.roll(); return wait(r, 1); }
  const seen: FlybyEvent[] = [], line = strokes(r, is);
  r.touch(line[0].x, line[0].y);
  for (const p of line.slice(1)) { r.drag(p.x, p.y); seen.push(...r.step()); }
  r.lift();
  while (r.route.length) seen.push(...r.step());
  return seen;
};
const figures = (seen: string[]) => seen.filter((e) => e.startsWith('fig-') && e !== 'fig-again').map((e) => e.slice(4));

describe('Eagle Fly-By', () => {
  it('has the code and the cooldown it had in Helldivers 2', () => {
    const s = byId.get('flyby')!;
    expect(s.code.join(' ')).toBe('up down down up up down down up');
    expect(s.cooldown).toBe(15);
  });

  it.each([false, true])('tells every figure from the line she flew (wide screen: %s)', (wide) => {
    for (const is of FIGURES) {
      const r = new FlybyRun('recruit', 5, 'Almo', wide);
      wait(r, INTRO + 0.1);
      expect(figures(draw(r, is)), is).toContain(is);
      expect(r.morale, is).toBeGreaterThan(0);
    }
  });

  it('knows quick and crooked ones, begun anywhere, in either direction', () => {
    const rng = new Rng(3), any = (a: number, b: number) => a + rng.next() * (b - a), missed = { loop: 0, eight: 0 };
    for (let n = 0; n < 120; n++) for (const is of ['loop', 'eight'] as const) {
      const r = new FlybyRun('standard', 5, 'Almo'), way = n % 2 ? 1 : -1, from = any(0, 6.3), wide = is === 'loop' ? any(4.5, 13) : any(6, 13), tall = wide * (is === 'loop' ? any(0.7, 1.3) : any(0.4, 0.65)), y = any(14, 34), ticks = any(20, 130);
      wait(r, INTRO + any(0.1, 6));
      const line = Array.from({ length: 50 }, (_, i) => { const a = from + way * any(6.25, 6.45) * (i / 49); return { x: wide * Math.sin(a) + any(-0.3, 0.3), y: y + tall * (is === 'loop' ? Math.cos(a) : Math.sin(2 * a)) + any(-0.3, 0.3) }; });
      r.touch(line[0].x, line[0].y);
      for (let i = 1, k = 1; i < line.length; k++) { for (; i < line.length && i / line.length <= k / ticks; i++) r.drag(line[i].x, line[i].y); r.step(); }
      r.lift();
      while (r.route.length) r.step();
      wait(r, 0.3);
      if (!r.done.some((d) => d.is === is)) missed[is]++;
      expect(r.done.length).toBeLessThan(4);
    }
    expect(missed.loop).toBeLessThan(4);
    expect(missed.eight).toBeLessThan(6);
  });

  it('gives nothing for what she does on her own', () => {
    const r = new FlybyRun('standard', 3, 'Almo'), seen = play(r, null);
    expect(figures(seen)).toEqual([]);
    expect(r.over).toBe(true);
    expect(r.result).toMatchObject({ morale: 0, figures: 0, heard: 0, score: 0 });
  });

  it('is worth less when they have just seen it, and more for something new right after', () => {
    const same = new FlybyRun('recruit', 5, 'Almo'), mix = new FlybyRun('recruit', 5, 'Almo');
    for (const r of [same, mix]) { wait(r, INTRO + 0.1); r.roll(); wait(r, 1); }
    same.roll(); wait(same, 1);
    draw(mix, 'buzz');
    expect(same.done[1].again).toBe(true);
    expect(same.done[1].gain).toBeLessThan(same.done[0].gain / 2);
    expect(mix.done[1].links).toBe(1);
  });

  it('lets the divers shout for something, and pays well for it', () => {
    const r = new FlybyRun('standard', 5, 'Almo'), seen = wait(r, INTRO + 4);
    expect(seen).toContain('request');
    const { is } = r.request!, heard = is === 'roll' ? (r.roll(), wait(r, 1)) : draw(r, is);
    expect(heard).toContain('request-done');
    expect(r.done.find((d) => d.wished)!.is).toBe(is);
    expect(r.result.heard).toBe(1);
  });
  it('they do not wait forever, except on Recruit', () => {
    for (const level of LEVELS) { const r = new FlybyRun(level, 5, 'Almo'); wait(r, INTRO + 4); const first = r.request; wait(r, 8.5); expect(r.request === first).toBe(level === 'recruit'); }
  });

  it('never flies her into the ground, whatever is drawn', () => {
    const r = new FlybyRun('recruit', 2, 'Almo');
    wait(r, INTRO + 0.1);
    let lowest = 99;
    for (let i = 0; i < 40; i++) { r.touch(((i * 7) % 30) - 15, i % 2 ? -20 : 45); r.drag(((i * 11) % 30) - 15, -30); for (let k = 0; k < 90; k++) { r.step(); lowest = Math.min(lowest, r.plane.y); } }
    expect(lowest).toBeGreaterThan(2);
    expect(lowest).toBeLessThan(LOW);
  });

  it.each(LEVELS)('%s: a varied show ends with a full bar, or close to it', (level) => {
    for (const seed of [1, 2, 3]) {
      const r = new FlybyRun(level, seed, 'Fibi'), seen = play(r, new Ace(r));
      expect(r.over).toBe(true);
      expect(r.result.score).toBeGreaterThan(0.6);
      expect(seen.filter((e) => e === 'finale')).toHaveLength(1);
      expect(seen.indexOf('boom')).toBeGreaterThan(seen.indexOf('finale-in'));
      expect(r.squad).toContain('Fibi');
      expect(tallyOf(r.result).bad).toBe(false);
    }
  });
  it('one trick is not a show', () => {
    const r = new FlybyRun('standard', 4, 'Almo'); play(r, new Ace(r, 0.2, 'roll'));
    expect(r.result.score).toBeLessThan(0.3);
    expect(tallyOf(r.result).bad).toBe(true);
  });
  it('waits for you on Recruit', () => { const r = new FlybyRun('recruit', 4, 'Almo'); wait(r, 200); expect(r.open).toBe(true); });

  it('has flares for the big finish, a few by herself and the rest from the button', () => {
    const alone = new FlybyRun('standard', 4, 'Almo'); play(alone, null);
    const busy = new FlybyRun('standard', 4, 'Almo'); play(busy, { step: () => { if (busy.showers) busy.roll(); } });
    expect(alone.flares.length).toBe(4);
    expect(busy.flares.length).toBe(FLARES);
    expect(busy.result.score).toBe(alone.result.score); // they are only for fun
  });

  it('flies with the arrow keys too, and stays in the picture', () => {
    const r = new FlybyRun('recruit', 4, 'Almo'); wait(r, INTRO + 0.1);
    for (const push of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) { r.push = push; wait(r, 5); expect(Math.abs(r.plane.x)).toBeLessThan(r.half + 12); expect(r.plane.y).toBeLessThan(r.top + 7); }
  });

  it('says how it went, and hurts nobody', () => {
    const r = new FlybyRun('standard', 4, 'Almo'); play(r, new Ace(r));
    expect(tallyOf(r.result).line).toContain('0\u00a0of\u00a07');
    expect(cheered(r.result)).toContain('enemies destroyed 0 of 7');
    expect(applauded(r.result)[0]).toMatch(/^Morale \d+%$/);
    for (const is of FIGURES) expect(FIGURE[is].wish.endsWith('!')).toBe(true);
  });

  it('runs from the console and hands its result back', () => {
    const g = new Game('standard', 9);
    g.active.stratagemId = 'flyby';
    g.lock('flyby');
    expect(g.flyby).not.toBeNull();
    const ace = new Ace(g.flyby!);
    for (let i = 0; i < 90 * 60 && g.flyby; i++) { ace.step(); g.advance(1 / 60); }
    expect(g.flyby).toBeNull();
    expect(g.lastFlyby!.requestId).toBe(g.lastPick!.requestId);
    expect(g.lastPay!.total).toBeGreaterThan(0);
  });
});
