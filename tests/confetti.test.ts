import { describe, expect, it } from 'vitest';
import { CARD, ConfettiRun, FUSE_END, MATCHBOX, OPENS, split, type ConfettiEvent } from '../src/game/confetti';
import { Game } from '../src/game/game';
import { byId } from '../src/game/stratagems';
import { Clerk } from './clerk';

const LEVELS = ['recruit', 'standard', 'veteran'] as const;
const play = (r: ConfettiRun, hand: { step(): void } | null, seconds = 90) => { const seen: ConfettiEvent[] = []; for (let i = 0; i < seconds * 60 && !r.over; i++) { hand?.step(); seen.push(...r.step()); } return seen; };
const until = (r: ConfettiRun, done: () => boolean, hand: { step(): void } | null = null) => { for (let i = 0; i < 6000 && !done(); i++) { hand?.step(); r.step(); } expect(done()).toBe(true); };
const area = (o: { x: number; y: number }[]) => Math.abs(o.reduce((s, p, i) => { const q = o[(i + 1) % o.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
/** One quick swipe, in steps as a finger makes them. */
const swipe = (r: ConfettiRun, x0: number, y0: number, x1: number, y1: number) => { r.touch(x0, y0); for (let i = 1; i <= 8; i++) r.drag(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8); r.lift(); };

describe('Orbital Confetti', () => {
  it('has the code it had in Helldivers 2', () => expect(byId.get('confetti')!.code.join(' ')).toBe('right down down up up down down up up'));

  it('splits an outline without losing any paper', () => {
    const o = [{ x: -1, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }], [a, b] = split(o, { x: -2, y: -0.3 }, { x: 2, y: 0.7 });
    expect(area(a) + area(b)).toBeCloseTo(4);
    expect(area(a)).toBeGreaterThan(1);
  });

  it('cuts where the finger went, and keeps all of the paper', () => {
    const r = new ConfettiRun('standard', 3, 'Almo');
    until(r, () => r.open);
    swipe(r, -1, 0, 1, 0.1);
    expect(r.left).toHaveLength(2);
    swipe(r, 0, -1.2, 0.05, 1.2); // through both halves in one go
    expect(r.left).toHaveLength(4);
    expect(r.left.reduce((s, p) => s + p.area, 0)).toBeCloseTo(CARD.w * CARD.h);
  });

  it('finishes a cut that is nearly through, and forgets one that hardly began', () => {
    const r = new ConfettiRun('standard', 3, 'Almo');
    until(r, () => r.open);
    swipe(r, -1, 0, -0.45, 0);
    expect(r.left).toHaveLength(1);
    swipe(r, -1, 0, 0.3, 0);
    expect(r.left).toHaveLength(2);
    swipe(r, 0, 0.4, 0, 1.2); // from the middle of a piece outward
    expect(r.left).toHaveLength(3);
  });

  it.each(LEVELS)('%s: somebody with a steady hand gets a good score', (level) => {
    for (let seed = 1; seed <= 12; seed++) {
      const r = new ConfettiRun(level, seed, 'Almo'), seen = play(r, new Clerk(r));
      expect(r.over).toBe(true);
      expect(r.late).toBe(false);
      expect(r.result).toMatchObject({ burst: 'good', chunks: 0, lost: 0, twice: 0, counted: r.rules.uncounted });
      expect(r.result.pieces).toBeGreaterThan(r.cards.length * 6);
      expect(r.result.score).toBeGreaterThan(0.75);
      expect(r.filled).toBeCloseTo(1);
      expect(seen.filter((e) => e === 'party-burst')).toHaveLength(1);
      expect(seen.filter((e) => e === 'party-told')).toHaveLength(1);
      expect(seen.filter((e) => e === 'card-done')).toHaveLength(r.cards.length);
    }
  });

  it('minds the votes that nobody has counted', () => {
    const r = new ConfettiRun('veteran', 5, 'Almo'), seen = play(r, new Clerk(r, 0.4, 0.5, false));
    expect(r.result.lost).toBe(2);
    expect(seen.filter((e) => e === 'vote-lost')).toHaveLength(2);
    const good = new ConfettiRun('veteran', 5, 'Almo');
    play(good, new Clerk(good, 0.4));
    expect(good.result.score).toBeGreaterThan(r.result.score + 0.1);
  });

  it('counts a card once, and calls the second time fraud', () => {
    const r = new ConfettiRun('standard', 3, 'Almo');
    until(r, () => r.open);
    expect(r.card!.stamps).toBe(1);
    r.stamp(); r.stamp(); // a double tap is one stamp
    expect(r.result.twice).toBe(1);
    expect(r.card!.stamps).toBe(2);
    swipe(r, -1, 0, 1, 0);
    until(r, () => r.time > r.card!.stampedAt + 1);
    r.stamp(); // too late: it is in two pieces
    expect(r.card!.stamps).toBe(2);
  });

  it('wants a quick stroke on the box before the match burns', () => {
    const r = new ConfettiRun('standard', 3, 'Almo'), y = (MATCHBOX.strip[0] + MATCHBOX.strip[1]) / 2;
    until(r, () => r.phase === 'match', new Clerk(r));
    const stroke = (seconds: number) => { r.touch(MATCHBOX.x - 0.35, y); for (let i = 1; i <= seconds * 60; i++) { r.drag(MATCHBOX.x - 0.35 + (0.7 * i) / (seconds * 60), y); r.step(); } };
    stroke(1.5);
    expect(r.lit).toBe(false);
    r.lift(); r.touch(FUSE_END.x, FUSE_END.y);
    for (let i = 0; i < 30; i++) r.step();
    expect(r.phase).toBe('match'); // a cold match lights nothing
    r.lift(); stroke(0.3);
    expect(r.lit).toBe(true);
    r.drag(FUSE_END.x, FUSE_END.y);
    for (let i = 0; i < 12; i++) r.step();
    expect(r.phase).toBe('fuse');
  });

  it('the match goes out, except on Recruit', () => {
    for (const [level, burns] of [['standard', false], ['recruit', true]] as const) {
      const r = new ConfettiRun(level, 3, 'Almo');
      until(r, () => r.lit, new Clerk(r));
      r.lift();
      for (let i = 0; i < 60 * 7 && r.phase === 'match'; i++) r.step();
      expect(r.lit).toBe(burns);
    }
  });

  it.each([[-0.8, 'low'], [0.5, 'good'], [1.25, 'high'], [9, 'room']] as const)('sent %s of the way through the green, it goes off %s', (at, where) => {
    const r = new ConfettiRun('standard', 4, 'Almo'), seen = play(r, new Clerk(r, 0.45, at));
    expect(r.result.burst).toBe(where);
    expect(seen.includes('party-room')).toBe(where === 'room');
    expect(seen.includes('party-low')).toBe(where === 'low');
    if (where !== 'good') expect(r.result.score).toBeLessThan(0.8);
  });

  it('leaves without you when the time is up, with whole cards in it', () => {
    const r = new ConfettiRun('standard', 4, 'Almo'), seen = play(r, null);
    expect(r.late).toBe(true);
    expect(seen).toContain('last-seconds');
    expect(r.result).toMatchObject({ chunks: 4, pieces: 0, lost: 1, burst: 'room', seconds: null });
    expect(r.result.score).toBeLessThan(0.1);
  });

  it('on Recruit nothing happens because of the time: the fuse goes out, and there is another one', () => {
    const r = new ConfettiRun('recruit', 4, 'Almo');
    for (let i = 0; i < 60 * 120; i++) r.step();
    expect(r.at).toBe(0);
    until(r, () => r.phase === 'fuse', new Clerk(r));
    until(r, () => r.phase === 'match');
    play(r, new Clerk(r));
    expect(r.result.burst).toBe('good');
  });

  it('can be played without a finger', () => {
    const r = new ConfettiRun('standard', 4, 'Almo');
    let turn = false, wait = 0;
    play(r, { step: () => { if (r.time < wait) return; if (r.phase === 'cut' && r.open) { if (!r.card!.stamps) r.stamp(); else r.chop(turn = !turn); wait = r.time + 0.25; } else if (r.phase === 'match') { r.ignite(); wait = r.time + 0.4; } else if (r.green) r.send(); } });
    expect(r.result).toMatchObject({ burst: 'good', lost: 0, chunks: 0 });
  });

  it('opens on a call, holds everything up, and pays', () => {
    const g = new Game('standard', 7);
    g.active.stratagemId = 'confetti';
    g.lock('confetti');
    expect(g.away).toBe(true);
    const clerk = new Clerk(g.confetti!);
    for (let i = 0; i < 60 * 60 && g.confetti; i++) { clerk.step(); g.advance(1 / 60); }
    expect(g.confetti).toBeNull();
    expect(g.lastConfetti!.requestId).toBe(g.lastPick!.requestId);
    expect(g.lastPay!.total).toBeGreaterThan(150);
    expect(OPENS).toBeLessThan(1.5);
  });
});
